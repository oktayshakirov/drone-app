import { t, type TextKey } from "../i18n";
import { en } from "../i18n/texts/en";

/** Ionicons name for each condition (sun, rain, clouds, etc.). */
const CONDITION_ICONS: Record<string, string> = {
  Clear: "sunny",
  MostlyClear: "partly-sunny",
  PartlyCloudy: "partly-sunny",
  MostlyCloudy: "cloudy",
  Cloudy: "cloudy",
  Foggy: "cloudy",
  Haze: "cloudy",
  Smoky: "cloudy",
  BlowingDust: "cloudy",
  Breezy: "partly-sunny",
  Windy: "partly-sunny",
  Drizzle: "rainy",
  Rain: "rainy",
  HeavyRain: "rainy",
  SunShowers: "rainy",
  Thunderstorms: "thunderstorm",
  IsolatedThunderstorms: "thunderstorm",
  ScatteredThunderstorms: "thunderstorm",
  StrongStorms: "thunderstorm",
  Flurries: "snow",
  Snow: "snow",
  Sleet: "snow",
  WintryMix: "snow",
  SunFlurries: "snow",
  Blizzard: "snow",
  Frigid: "snow",
  Hail: "thunderstorm",
  Hot: "sunny",
  BlowingSnow: "snow",
  HeavySnow: "snow",
  FreezingDrizzle: "rainy",
  FreezingRain: "rainy",
  Hurricane: "thunderstorm",
  TropicalStorm: "thunderstorm",
};

export function conditionCodeToLabel(code: string | null): string {
  if (!code) return "—";
  const key = `weather.${code}`;
  if (key in en) return t(key as TextKey);
  // A code Apple added later: show its own words, e.g. "HeavySnow" as "Heavy snow".
  return code
    .replace(/([A-Z])/g, " $1")
    .trim()
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
}

export function conditionCodeToIcon(code: string | null): string {
  if (!code) return "partly-sunny";
  return CONDITION_ICONS[code] ?? "partly-sunny";
}
