import type { Settings } from "../types/settings";
import { pickLanguage, setLanguage, type LanguageSetting } from "./index";

type Localization = typeof import("expo-localization");

/**
 * The phone's language settings. Loaded this way because app versions up to 1.6.0 were built
 * without this module: an over-the-air update there falls back to English instead of crashing.
 */
function localization(): Localization | null {
  try {
    return require("expo-localization") as Localization;
  } catch {
    return null;
  }
}

function phoneLocales() {
  try {
    return localization()?.getLocales() ?? [];
  } catch {
    return [];
  }
}

/** Switch the app to the chosen language, or to the phone's language for "auto". */
export function applyLanguage(setting: LanguageSetting): void {
  setLanguage(
    setting === "auto"
      ? pickLanguage(phoneLocales().map((locale) => locale.languageTag))
      : setting,
  );
}

type RegionalSettings = Pick<Settings, "units" | "windUnit" | "timeFormat">;

/** Units and clock that fit the phone's region, for the first start. The user can change them. */
export function regionalSettings(): Partial<RegionalSettings> {
  const locale = phoneLocales()[0];
  if (!locale) return {};
  let uses24h: boolean | null = null;
  try {
    uses24h = localization()?.getCalendars()[0]?.uses24hourClock ?? null;
  } catch {
    // Keep the default clock.
  }
  return regionalSettingsFor(locale.measurementSystem, uses24h);
}

export function regionalSettingsFor(
  measurementSystem: "metric" | "us" | "uk" | null,
  uses24h: boolean | null,
): Partial<RegionalSettings> {
  return {
    // The UK measures wind in mph but temperature in °C.
    ...(measurementSystem === "metric" ? { units: "metric", windUnit: "kmh" } : null),
    ...(measurementSystem === "uk" ? { units: "metric", windUnit: "mph" } : null),
    ...(uses24h ? { timeFormat: "24h" } : null),
  };
}
