import type { Airport } from "../../utils/airports";

export const SEARCH_DEBOUNCE_MS = 400;

/** About 7 km from top to bottom: near enough for streets, far enough to see where a zone ends. */
export const DEFAULT_LATITUDE_DELTA = 0.06;
export const DEFAULT_LONGITUDE_DELTA = 0.06;

/** Max airports drawn as markers/circles at once — avoids native map view churn and crashes. */
export const MAX_MAP_RENDERED_AIRPORTS = 400;

export interface SearchResult {
  lat: string;
  lon: string;
  display_name: string;
}

/** True if lat/lng are usable on a map (finite and within WGS84 bounds). */
export function isValidMapCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/** Approximate a circle as a polygon (works when Circle overlay does not render). */
export function circleToPolygonCoords(
  lat: number,
  lon: number,
  radiusM: number,
  points = 32,
): Array<{ latitude: number; longitude: number }> {
  const coords: Array<{ latitude: number; longitude: number }> = [];
  const metersPerDegreeLat = 111320;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const metersPerDegreeLon = 111320 * Math.max(cosLat, 1e-5);
  for (let i = 0; i <= points; i++) {
    const angle = (i / points) * 2 * Math.PI;
    coords.push({
      latitude: lat + (radiusM / metersPerDegreeLat) * Math.cos(angle),
      longitude: lon + (radiusM / metersPerDegreeLon) * Math.sin(angle),
    });
  }
  return coords;
}

export function distanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function airportKey(a: Airport): string {
  return `${a.type}:${a.lat.toFixed(4)},${a.lon.toFixed(4)}`;
}
