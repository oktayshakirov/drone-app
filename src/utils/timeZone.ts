import tzLookup from "tz-lookup";

/** Name of the time zone at a place, like "America/New_York". Undefined when it can't be told. */
export function timeZoneAt(latitude: number, longitude: number): string | undefined {
  try {
    return tzLookup(latitude, longitude);
  } catch {
    return undefined;
  }
}
