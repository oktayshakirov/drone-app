import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
} from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type {
  Settings,
  Units,
  WindUnit,
  TimeFormat,
  MapType,
} from "../types/settings";
import type { WeightClassId } from "../constants/droneThresholds";
import { DEFAULT_SETTINGS } from "../types/settings";
import { isLanguageCode, type LanguageSetting } from "../i18n";
import { applyLanguage, regionalSettings } from "../i18n/device";

// Start in the phone's language; the saved choice follows once it is loaded.
applyLanguage("auto");

const SETTINGS_STORAGE_KEY = "@dronepal/settings";

interface SettingsContextValue {
  settings: Settings;
  setUnits: (u: Units) => void;
  setWindUnit: (u: WindUnit) => void;
  setTimeFormat: (t: TimeFormat) => void;
  setCompassEnabled: (enabled: boolean) => void;
  setMapType: (mapType: MapType) => void;
  setDroneWeightClass: (id: WeightClassId) => void;
  setLanguage: (language: LanguageSetting) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function mergeWithDefaults(loaded: Partial<Settings> | null): Settings {
  // Nothing saved means a first start: begin with the units of the phone's region.
  if (!loaded || typeof loaded !== "object") {
    return { ...DEFAULT_SETTINGS, ...regionalSettings() };
  }
  const merged = { ...DEFAULT_SETTINGS, ...loaded };
  return isLanguageCode(merged.language) ? merged : { ...merged, language: "auto" };
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_STORAGE_KEY)
      .then((raw) => {
        try {
          const loaded = raw ? (JSON.parse(raw) as Partial<Settings>) : null;
          const merged = mergeWithDefaults(loaded);
          applyLanguage(merged.language);
          setSettings(merged);
        } catch {
          setSettings(DEFAULT_SETTINGS);
        }
      })
      .finally(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  }, [hydrated, settings]);

  // Phone language changed while the app was in the background: follow it.
  useEffect(() => {
    applyLanguage(settings.language);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") applyLanguage(settings.language);
    });
    return () => subscription.remove();
  }, [settings.language]);

  const setUnits = useCallback((units: Units) => {
    setSettings((s) => {
      // Keep the wind unit in step with the units system so picking
      // "Metric" alone doesn't leave wind in mph (and vice versa).
      // Specialty wind units (m/s, knots) are an explicit choice and stay.
      let windUnit = s.windUnit;
      if (units === "metric" && s.windUnit === "mph") windUnit = "kmh";
      if (units === "imperial" && s.windUnit === "kmh") windUnit = "mph";
      return { ...s, units, windUnit };
    });
  }, []);

  const setWindUnit = useCallback((windUnit: WindUnit) => {
    setSettings((s) => ({ ...s, windUnit }));
  }, []);

  const setTimeFormat = useCallback((timeFormat: TimeFormat) => {
    setSettings((s) => ({ ...s, timeFormat }));
  }, []);

  const setCompassEnabled = useCallback((compassEnabled: boolean) => {
    setSettings((s) => ({ ...s, compassEnabled }));
  }, []);

  const setMapType = useCallback((mapType: MapType) => {
    setSettings((s) => ({ ...s, mapType }));
  }, []);

  const setDroneWeightClass = useCallback((droneWeightClass: WeightClassId) => {
    setSettings((s) => ({ ...s, droneWeightClass }));
  }, []);

  const setLanguage = useCallback((language: LanguageSetting) => {
    applyLanguage(language);
    setSettings((s) => ({ ...s, language }));
  }, []);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        setUnits,
        setWindUnit,
        setTimeFormat,
        setCompassEnabled,
        setMapType,
        setDroneWeightClass,
        setLanguage,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}
