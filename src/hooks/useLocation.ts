import { useState, useEffect, useCallback, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface LocationCoords {
  latitude: number;
  longitude: number;
}

const LAST_LOCATION_KEY = 'dronepal_lastDeviceLocation';
/** Back in the app after this long, the phone is asked again where it is. */
const LOCATE_AGAIN_MS = 10 * 60 * 1000;

/** Same precision the weather cache uses (~1.1km), to avoid redundant refetches. */
function coordKey(lat: number, lon: number): string {
  return `${Math.round(lat * 100) / 100},${Math.round(lon * 100) / 100}`;
}

async function persist(lat: number, lon: number, name: string | null) {
  try {
    await AsyncStorage.setItem(
      LAST_LOCATION_KEY,
      JSON.stringify({ latitude: lat, longitude: lon, placeName: name }),
    );
  } catch {
    // Persisting the last location is best-effort.
  }
}

/** City states have the same city and region: "Berlin, Germany", not "Berlin, Berlin, Germany". */
function withoutRepeats(name: string): string {
  return [...new Set(name.split(', '))].join(', ');
}

/** Name of the place, or its coordinates when nobody knows the name right now. */
async function placeNameAt(lat: number, lon: number): Promise<{ name: string; known: boolean }> {
  try {
    const [address] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
    const parts = [address?.city, address?.region, address?.country].filter(Boolean);
    const name = withoutRepeats(parts.join(', '));
    if (name) return { name, known: true };
  } catch {
    // No connection, or too many questions in a short time.
  }
  return { name: `${lat.toFixed(2)}, ${lon.toFixed(2)}`, known: false };
}

/**
 * Where the phone is now. With GPS on, Android's extra question about "Location Accuracy" is not needed:
 * it would come back on every start, and refusing it would look as if there was no access at all.
 */
async function currentPosition(): Promise<LocationCoords> {
  const { gpsAvailable, networkAvailable } = await Location.getProviderStatusAsync();
  const gpsOnly = Platform.OS === 'android' && gpsAvailable === true && !networkAvailable;
  const { coords } = await Location.getCurrentPositionAsync({
    // Balanced uses wifi/cell (fast) and is plenty for weather, which rounds to ~1km.
    accuracy: gpsOnly ? Location.Accuracy.High : Location.Accuracy.Balanced,
    mayShowUserSettingsDialog: !gpsOnly,
  });
  return coords;
}

export function useLocation(): {
  coords: LocationCoords | null;
  placeName: string | null;
  devicePlaceName: string | null;
  /** True when the place was chosen by hand, so it may be in another time zone. */
  isPicked: boolean;
  /** True when the phone gives no location: access refused, or no fix and nothing saved from before. */
  unavailable: boolean;
  loading: boolean;
  /** True after the OS location permission prompt has returned (granted or denied). Use to sequence other modals (e.g. ads consent). */
  foregroundPermissionResolved: boolean;
  setPickedLocation: (location: { latitude: number; longitude: number; placeName: string | null }) => void;
  clearPickedLocation: () => void;
} {
  const [deviceCoords, setDeviceCoords] = useState<LocationCoords | null>(null);
  const [devicePlaceName, setDevicePlaceName] = useState<string | null>(null);
  const [pickedCoords, setPickedCoords] = useState<LocationCoords | null>(null);
  const [pickedPlaceName, setPickedPlaceName] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  /** Goes up when access was allowed in the phone's settings after all, and starts the search again. */
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [foregroundPermissionResolved, setForegroundPermissionResolved] =
    useState(false);
  /** The rounded place already shown, so a finer fix of the same place changes nothing. */
  const appliedKey = useRef<string | null>(null);
  const lastFixAt = useRef(0);

  const coords = pickedCoords ?? deviceCoords;
  const placeName = pickedCoords ? pickedPlaceName : devicePlaceName;

  const setPickedLocation = useCallback(
    (location: { latitude: number; longitude: number; placeName: string | null }) => {
      setPickedCoords({ latitude: location.latitude, longitude: location.longitude });
      setPickedPlaceName(location.placeName ?? null);
    },
    [],
  );

  const clearPickedLocation = useCallback(() => {
    setPickedCoords(null);
    setPickedPlaceName(null);
  }, []);

  const lookUpName = useCallback(async (lat: number, lon: number) => {
    const { name, known } = await placeNameAt(lat, lon);
    if (coordKey(lat, lon) !== appliedKey.current) return;
    setDevicePlaceName(name);
    if (known) void persist(lat, lon, name);
  }, []);

  /** Shows the phone's own place, skipping the work when it rounds to the one already shown. */
  const applyDeviceLocation = useCallback((lat: number, lon: number): boolean => {
    lastFixAt.current = Date.now();
    const key = coordKey(lat, lon);
    if (key === appliedKey.current) return false;
    appliedKey.current = key;
    setDeviceCoords({ latitude: lat, longitude: lon });
    // The old name belongs to the old place.
    setDevicePlaceName(null);
    void persist(lat, lon, null);
    void lookUpName(lat, lon);
    return true;
  }, [lookUpName]);

  useEffect(() => {
    let cancelled = false;

    function apply(lat: number, lon: number) {
      const moved = applyDeviceLocation(lat, lon);
      // A place picked while there was no location was only a stand-in.
      if (moved && attempt > 0) clearPickedLocation();
    }

    async function init() {
      // 1. Instant: hydrate from the persisted last location so cached weather
      //    can render immediately instead of waiting for a GPS fix.
      try {
        const raw = await AsyncStorage.getItem(LAST_LOCATION_KEY);
        if (raw && !cancelled) {
          const saved = JSON.parse(raw) as Partial<LocationCoords> & {
            placeName?: string | null;
          };
          if (saved?.latitude != null && saved?.longitude != null) {
            appliedKey.current = coordKey(saved.latitude, saved.longitude);
            setDeviceCoords({ latitude: saved.latitude, longitude: saved.longitude });
            if (saved.placeName) setDevicePlaceName(withoutRepeats(saved.placeName));
            else void lookUpName(saved.latitude, saved.longitude);
            setLoading(false);
          }
        }
      } catch {
        // Ignore hydration errors; we'll fetch a fresh location below.
      }

      // 2. Permission (instant after the first grant; shows the dialog only once).
      let status: Location.PermissionStatus;
      try {
        const result = await Location.requestForegroundPermissionsAsync();
        status = result.status;
      } catch {
        if (!cancelled) {
          setUnavailable(appliedKey.current == null);
          setLoading(false);
        }
        return;
      } finally {
        if (!cancelled) setForegroundPermissionResolved(true);
      }
      if (cancelled) return;
      if (status !== 'granted') {
        // Also with a place saved from before: it may be the wrong one by now, so choosing has to work.
        setUnavailable(true);
        setLoading(false);
        return;
      }

      // 3. Fast: last known position needs no satellite fix — usually instant.
      try {
        const last = await Location.getLastKnownPositionAsync();
        if (last && !cancelled) {
          apply(last.coords.latitude, last.coords.longitude);
          setLoading(false);
        }
      } catch {
        // Fall through to a fresh fix.
      }

      // 4. Refine in the background with a fresh fix.
      try {
        const fresh = await currentPosition();
        if (cancelled) return;
        apply(fresh.latitude, fresh.longitude);
      } catch {
        // If we already have coords (hydrated or last-known), keep showing them.
        if (!cancelled) setUnavailable(appliedKey.current == null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    setUnavailable(false);
    setLoading(true);
    init();
    return () => { cancelled = true; };
  }, [attempt, applyDeviceLocation, clearPickedLocation, lookUpName]);

  // Back in the app: search again if access is allowed now, or if the pilot may have moved meanwhile.
  useEffect(() => {
    if (!foregroundPermissionResolved) return;
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state !== 'active') return;
      try {
        const { granted } = await Location.getForegroundPermissionsAsync();
        if (granted === unavailable) {
          setAttempt((n) => n + 1);
        } else if (granted && Date.now() - lastFixAt.current > LOCATE_AGAIN_MS) {
          const here = await currentPosition();
          applyDeviceLocation(here.latitude, here.longitude);
        }
      } catch {
        // Keep showing the place from before; its name is on the screen.
      }
    });
    return () => subscription.remove();
  }, [foregroundPermissionResolved, unavailable, applyDeviceLocation]);

  return {
    coords,
    placeName,
    devicePlaceName,
    isPicked: pickedCoords != null,
    unavailable,
    loading,
    foregroundPermissionResolved,
    setPickedLocation,
    clearPickedLocation,
  };
}
