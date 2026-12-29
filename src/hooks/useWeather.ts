import { useState, useEffect, useCallback, useRef } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { WeatherData } from "../types/weather";
import { fetchWeather } from "../api/weather";
import type { WeatherEnv } from "../api/weather";
import { fetchCurrentKpIndex } from "../api/kpIndex";

const CACHE_TTL_MS = 10 * 60 * 1000;
/** Conditions left open on the screen count as old after this. */
const OLD_ON_SCREEN_MS = 30 * 60 * 1000;
const CLOCK_TICK_MS = 60 * 1000;

interface CachePayload {
  timestamp: number;
  data: WeatherData;
}

interface ShownWeather extends CachePayload {
  /** The place it belongs to. */
  key: string;
}

function cacheKey(lat: number, lon: number): string {
  const roundedLat = Math.round(lat * 100) / 100;
  const roundedLon = Math.round(lon * 100) / 100;
  return `weather:v2:${roundedLat},${roundedLon}`;
}

async function readCache(
  key: string,
): Promise<{ payload: CachePayload | null; age: number }> {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return { payload: null, age: Infinity };
  try {
    const payload = JSON.parse(raw) as CachePayload;
    if (!payload?.timestamp || !payload?.data) {
      return { payload: null, age: Infinity };
    }
    return { payload, age: Date.now() - payload.timestamp };
  } catch {
    return { payload: null, age: Infinity };
  }
}

async function writeCache(key: string, payload: CachePayload): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // The conditions are on the screen anyway.
  }
}

export function useWeather(
  latitude: number | null,
  longitude: number | null,
  env: WeatherEnv | null,
  isOffline: boolean = false,
): {
  /** Conditions for exactly this place, never those of the place shown before. */
  data: WeatherData | null;
  /** True when the last request failed and nothing is saved that could be shown instead. */
  failed: boolean;
  loading: boolean;
  /** Timestamp (ms) of the data currently shown, or null when none is available. */
  lastUpdated: number | null;
  /** True when the shown data is old: served from the cache, or left on the screen for a while. */
  isStale: boolean;
  refetch: () => Promise<void>;
} {
  const key =
    latitude != null && longitude != null ? cacheKey(latitude, longitude) : null;
  const [shown, setShown] = useState<ShownWeather | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [oldFromCache, setOldFromCache] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  /** Counts the requests, so a slow answer never replaces a newer one. */
  const latestRun = useRef(0);

  const load = useCallback(async (): Promise<void> => {
    if (latitude == null || longitude == null || key == null) return;
    if (env?.weatherDisabled) return;
    const run = ++latestRun.current;
    const outdated = () => run !== latestRun.current;
    const show = (payload: CachePayload, old: boolean) => {
      setShown({ key, ...payload });
      setOldFromCache(old);
      setFailedKey(null);
      setNow(Date.now());
    };

    const { payload: saved, age } = await readCache(key);
    if (outdated()) return;
    const savedIsOld = age > CACHE_TTL_MS;

    // Offline: whatever is saved, of any age. Online: only what is fresh.
    if (saved && (isOffline || !savedIsOld)) {
      show(saved, savedIsOld);
      return;
    }
    setFailedKey(null);
    if (isOffline || !env?.proxyBaseUrl?.trim()) return;

    try {
      const [weather, kpIndex] = await Promise.all([
        fetchWeather(latitude, longitude, env),
        fetchCurrentKpIndex(),
      ]);
      const payload: CachePayload = {
        timestamp: Date.now(),
        data: { ...weather, current: { ...weather.current, kpIndex } },
      };
      if (!outdated()) show(payload, false);
      await writeCache(key, payload);
    } catch {
      if (outdated()) return;
      // Fall back to what is saved, marked as old, so the screen can show its age.
      if (saved) show(saved, savedIsOld);
      else setFailedKey(key);
    }
  }, [latitude, longitude, key, env, isOffline]);

  useEffect(() => {
    void load();
  }, [load]);

  // Back in the app after a while: the answer from before may be wrong by now.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      setNow(Date.now());
      void load();
    });
    return () => subscription.remove();
  }, [load]);

  // Left open on the screen: the age has to grow.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const current = shown != null && shown.key === key ? shown : null;
  const failed = key != null && failedKey === key && current == null;

  return {
    data: current?.data ?? null,
    failed,
    loading: current == null && !failed,
    lastUpdated: current?.timestamp ?? null,
    isStale:
      current != null &&
      (oldFromCache || now - current.timestamp > OLD_ON_SCREEN_MS),
    refetch: load,
  };
}
