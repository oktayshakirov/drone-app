/**
 * Unit conversions for weather display, written the way the app's language writes them.
 */
import { oneDecimal, t } from "../i18n";

const MPS_TO_MPH = 2.23694;
const METRES_TO_STATUTE_MILES = 0.000621371;

export function mpsToMph(mps: number): number {
  return mps * MPS_TO_MPH;
}

export function metresToStatuteMiles(m: number): number {
  return m * METRES_TO_STATUTE_MILES;
}

const MPS_TO_KMH = 3.6;
const MPS_TO_KNOTS = 1.94384;

export function mpsToKmh(mps: number): number {
  return mps * MPS_TO_KMH;
}
export function mpsToKnots(mps: number): number {
  return mps * MPS_TO_KNOTS;
}

export function formatWindMph(mph: number): string {
  return `${Math.round(mph)} mph`;
}

/** Format wind speed from m/s to the selected unit (one decimal for consistency). */
export function formatWind(
  mps: number,
  unit: "mph" | "kmh" | "ms" | "knots",
): string {
  switch (unit) {
    case "mph": {
      const mph = mpsToMph(mps);
      return `${oneDecimal(mph)} mph`;
    }
    case "kmh": {
      const kmh = mpsToKmh(mps);
      return `${oneDecimal(kmh)} ${t("units.kmh")}`;
    }
    case "ms":
      return `${oneDecimal(mps)} ${t("units.ms")}`;
    case "knots": {
      const kt = mpsToKnots(mps);
      return `${oneDecimal(kt)} kt`;
    }
    default:
      return `${oneDecimal(mpsToMph(mps))} mph`;
  }
}

export function formatVisibility(meters: number): string {
  const miles = metresToStatuteMiles(meters);
  return `${oneDecimal(miles)} mi`;
}

export function formatVisibilityMeters(meters: number): string {
  return `${oneDecimal(meters / 1000)} ${t("units.km")}`;
}

/** Format visibility in mi or km based on units. */
export function formatVisibilityWithUnits(
  meters: number,
  useImperial: boolean,
): string {
  if (useImperial) {
    const miles = metresToStatuteMiles(meters);
    return `${oneDecimal(miles)} mi`;
  }
  return `${oneDecimal(meters / 1000)} ${t("units.km")}`;
}

export function celsiusToFahrenheit(c: number): number {
  return (c * 9) / 5 + 32;
}

export function formatTemp(celsius: number | null, useFahrenheit: boolean): string {
  if (celsius == null) return '—';
  const value = useFahrenheit ? celsiusToFahrenheit(celsius) : celsius;
  const unit = useFahrenheit ? '°F' : '°C';
  return `${Math.round(value)}${unit}`;
}

export function formatPercent(value: number | null): string {
  if (value == null) return '—';
  return `${Math.round(value)}%`;
}

/** The 16 compass points, clockwise from north. */
export function compassPoints(): string[] {
  return t("units.compass").split(" ");
}

export function degreesToCardinal(deg: number | null): string {
  if (deg == null) return '—';
  return compassPoints()[Math.round(deg / 22.5) % 16];
}

/** Hours and minutes of a moment, in the phone's time zone or in the given one. */
function clockTime(d: Date, timeZone?: string): [hours: number, minutes: number] {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone,
      }).formatToParts(d);
      const part = (type: string) =>
        Number(parts.find((p) => p.type === type)?.value ?? NaN);
      const [hours, minutes] = [part("hour"), part("minute")];
      if (!Number.isNaN(hours) && !Number.isNaN(minutes)) return [hours % 24, minutes];
    } catch {
      // A zone this phone doesn't know: use its own.
    }
  }
  return [d.getHours(), d.getMinutes()];
}

/**
 * Format ISO date-time string as short time for sunrise/sunset. use24h: "18:30" vs "6:30 PM".
 * With a time zone the time is the one on a clock at that place.
 */
export function formatSunTime(
  isoString: string | null,
  use24h = false,
  timeZone?: string,
): string {
  if (!isoString) return "—";
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return "—";
    const [hours, mins] = clockTime(d, timeZone);
    if (use24h) {
      return `${hours.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
    }
    const am = hours < 12;
    const h = hours % 12 || 12;
    return `${h}:${mins.toString().padStart(2, "0")} ${am ? "AM" : "PM"}`;
  } catch {
    return "—";
  }
}
