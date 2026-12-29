import type {
  CurrentWeatherSummary,
  DroneClassThresholds,
  HourlyForecastItem,
  SafetyStatus,
} from "../types/weather";
import type { WindUnit } from "../types/settings";
import {
  formatVisibilityWithUnits,
  formatWind,
  mpsToMph,
} from "./conversions";
import { conditionCodeToLabel } from "./weatherCondition";
import { t } from "../i18n";

/** Kp index: caution above 5, no-go above 6 (reference doc). */
const KP_YELLOW = 5;
const KP_RED = 7;
/** UV index: caution above 7 (reference doc; no strict no-go for flight). */
const UV_YELLOW = 8;
/** Shown instead of a number that nobody delivered. */
const UNKNOWN = "—";

/** What the weather itself allows, by WeatherKit condition code. Codes not listed are fine to fly in. */
const CONDITION_STATUS: Record<string, SafetyStatus> = {
  Drizzle: "yellow",
  Rain: "yellow",
  SunShowers: "yellow",
  Sleet: "yellow",
  WintryMix: "yellow",
  Flurries: "yellow",
  SunFlurries: "yellow",
  Snow: "yellow",
  HeavyRain: "red",
  FreezingDrizzle: "red",
  FreezingRain: "red",
  HeavySnow: "red",
  BlowingSnow: "red",
  Blizzard: "red",
  Hail: "red",
  Thunderstorms: "red",
  IsolatedThunderstorms: "red",
  ScatteredThunderstorms: "red",
  StrongStorms: "red",
  TropicalStorm: "red",
  Hurricane: "red",
};

function weatherCodeStatus(code: string | null): SafetyStatus {
  return (code && CONDITION_STATUS[code]) || "green";
}

export interface ConditionBreakdownItem {
  id: string;
  label: string;
  status: SafetyStatus;
  value: string;
  detail: string;
}

interface BreakdownDisplayOptions {
  useImperial: boolean;
  windUnit: WindUnit;
}

/**
 * Per-condition status for display in the flight conditions info modal.
 * Order: Weather, Visibility, Wind speed, Wind gust, Precipitation, Kp index, UV index.
 */
export function getConditionBreakdown(
  current: CurrentWeatherSummary,
  thresholds: DroneClassThresholds,
  options: BreakdownDisplayOptions,
): ConditionBreakdownItem[] {
  const windGustMph =
    current.wind.gustMps != null
      ? mpsToMph(current.wind.gustMps)
      : mpsToMph(current.wind.speedMps);
  const windSpeedMph = mpsToMph(current.wind.speedMps);
  const visibilityM = current.visibilityMeters ?? 10000;
  const precipChance = current.precipitationChancePercent ?? 0;
  const kp = current.kpIndex ?? 0;
  const uv = current.uvIndex ?? 0;

  const weatherStatus = weatherCodeStatus(current.conditionCode);
  const visibilityStatus: SafetyStatus =
    visibilityM < thresholds.visibilityMetersRed ? "red" : "green";
  const windSpeedStatus: SafetyStatus =
    windSpeedMph > thresholds.windSpeedMphYellow ? "yellow" : "green";
  const windGustStatus: SafetyStatus =
    windGustMph > thresholds.windGustMphRed ? "red" : "green";
  const precipStatus: SafetyStatus =
    precipChance > thresholds.precipitationChanceYellow ? "yellow" : "green";
  const kpStatus: SafetyStatus =
    kp >= KP_RED ? "red" : kp >= KP_YELLOW ? "yellow" : "green";
  const uvStatus: SafetyStatus = uv >= UV_YELLOW ? "yellow" : "green";

  const visibilityValue =
    current.visibilityMeters != null
      ? formatVisibilityWithUnits(visibilityM, options.useImperial)
      : UNKNOWN;
  const visibilityThresholdText = formatVisibilityWithUnits(
    thresholds.visibilityMetersRed,
    options.useImperial,
  );
  const windSpeedThresholdMps = thresholds.windSpeedMphYellow / 2.23694;
  const windGustThresholdMps = thresholds.windGustMphRed / 2.23694;
  const windSpeedThresholdText = formatWind(windSpeedThresholdMps, options.windUnit);
  const windGustThresholdText = formatWind(windGustThresholdMps, options.windUnit);

  return [
    {
      id: "weather",
      label: t("grid.weather"),
      status: weatherStatus,
      value: conditionCodeToLabel(current.conditionCode),
      detail: t(
        weatherStatus === "red" ? "breakdown.weatherNoGo" : "breakdown.weatherCaution",
      ),
    },
    {
      id: "visibility",
      label: t("grid.visibility"),
      status: visibilityStatus,
      value: visibilityValue,
      detail: t("breakdown.noGoBelow", { value: visibilityThresholdText }),
    },
    {
      id: "windSpeed",
      label: t("breakdown.windSpeed"),
      status: windSpeedStatus,
      value: formatWind(current.wind.speedMps, options.windUnit),
      detail: t("breakdown.cautionAbove", { value: windSpeedThresholdText }),
    },
    {
      id: "windGust",
      label: t("breakdown.windGust"),
      status: windGustStatus,
      value: formatWind(
        current.wind.gustMps ?? current.wind.speedMps,
        options.windUnit,
      ),
      detail: t("breakdown.noGoAbove", { value: windGustThresholdText }),
    },
    {
      id: "precipitation",
      label: t("breakdown.precipitationChance"),
      status: precipStatus,
      value: current.precipitationChancePercent != null ? `${precipChance}%` : UNKNOWN,
      detail: t("breakdown.cautionAbove", {
        value: `${thresholds.precipitationChanceYellow}%`,
      }),
    },
    {
      id: "kpIndex",
      label: t("grid.kpIndex"),
      status: kpStatus,
      value: current.kpIndex != null ? String(kp) : UNKNOWN,
      detail: t("breakdown.cautionNoGoFrom", { caution: KP_YELLOW, noGo: KP_RED }),
    },
    {
      id: "uvIndex",
      label: t("grid.uvIndex"),
      status: uvStatus,
      value: current.uvIndex != null ? String(uv) : UNKNOWN,
      detail: t("breakdown.cautionAbove", { value: UV_YELLOW - 1 }),
    },
  ];
}

/**
 * Evaluate Go/No-Go status from current weather and selected drone class thresholds.
 * Includes the weather right now, because the chance of rain can be low while it is raining.
 * Includes Kp and UV: Kp ≥7 red, Kp ≥5 yellow; UV ≥8 yellow.
 * Order: RED first, then YELLOW, then GREEN.
 */
export function evaluateSafety(
  current: CurrentWeatherSummary,
  thresholds: DroneClassThresholds,
): SafetyStatus {
  const windGustMph =
    current.wind.gustMps != null
      ? mpsToMph(current.wind.gustMps)
      : mpsToMph(current.wind.speedMps);
  const windSpeedMph = mpsToMph(current.wind.speedMps);
  const visibilityM = current.visibilityMeters ?? 10000;
  const precipChance = current.precipitationChancePercent ?? 0;
  const kp = current.kpIndex ?? 0;
  const uv = current.uvIndex ?? 0;
  const weatherStatus = weatherCodeStatus(current.conditionCode);

  if (
    weatherStatus === "red" ||
    windGustMph > thresholds.windGustMphRed ||
    visibilityM < thresholds.visibilityMetersRed ||
    kp >= KP_RED
  ) {
    return "red";
  }
  if (
    weatherStatus === "yellow" ||
    windSpeedMph > thresholds.windSpeedMphYellow ||
    precipChance > thresholds.precipitationChanceYellow ||
    kp >= KP_YELLOW ||
    uv >= UV_YELLOW
  ) {
    return "yellow";
  }
  return "green";
}

/** Build a pseudo current summary from an hourly forecast item so evaluateSafety can score it.
 *  Visibility/Kp/UV aren't forecast hourly; they fall back to evaluateSafety's benign defaults. */
function hourlyToSummary(h: HourlyForecastItem): CurrentWeatherSummary {
  return {
    conditionCode: h.conditionCode ?? null,
    wind: {
      speedMps: h.windSpeedMps,
      gustMps: h.windGustMps,
      directionDegrees: h.windDirectionDegrees,
    },
    visibilityMeters: null,
    cloudCoverPercent: h.cloudCoverPercent,
    temperatureCelsius: h.temperatureCelsius,
    humidityPercent: null,
    dewPointCelsius: null,
    pressureHpa: null,
    uvIndex: null,
    precipitationChancePercent: h.precipitationChancePercent,
    precipitationType: null,
    sunrise: null,
    sunset: null,
    kpIndex: null,
  };
}

/**
 * First upcoming time in the hourly forecast where conditions evaluate green
 * (based on the forecastable fields: weather, wind speed, gust, precipitation chance).
 * Returns null when no future hour in the forecast is green.
 */
export function findNextGoTime(
  hourly: HourlyForecastItem[],
  thresholds: DroneClassThresholds,
): Date | null {
  const now = Date.now();
  for (const h of hourly) {
    const t = new Date(h.date).getTime();
    if (Number.isNaN(t) || t <= now) continue;
    if (evaluateSafety(hourlyToSummary(h), thresholds) === "green") {
      return new Date(t);
    }
  }
  return null;
}
