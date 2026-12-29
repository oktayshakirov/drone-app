import {
  airportsInBox,
  boxAround,
  type Airport,
  type Box,
} from "../../utils/airports";
import { placesInBox, type Place } from "../../utils/places";
import {
  getAirportCircleRadiusM,
  getAirportTypeOverlapPriority,
} from "../../constants/airportColors";
import { distanceKm, MAX_MAP_RENDERED_AIRPORTS } from "./mapUtils";

export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

/** The part of the world whose airports are on the map: what is visible plus room to move. */
export interface AirportArea {
  box: Box;
  onlyBig: boolean;
}

/** Room around the visible map, so that small moves change nothing. */
const MIN_REACH_KM = 25;
/** Zoomed out further than this, small airports and heliports would only be a carpet of icons. */
const ONLY_BIG_ABOVE_DEGREES = 1.5;
/** A circle may stick out of a more important one by this share of its radius and still count as inside. */
const RIM = 0.25;

export function areaForRegion(region: MapRegion): AirportArea {
  const least = boxAround(region.latitude, region.longitude, MIN_REACH_KM);
  const latReach = region.latitudeDelta * 0.75;
  const lonReach = Math.min(180, region.longitudeDelta * 0.75);
  return {
    box: {
      south: Math.max(-90, Math.min(least.south, region.latitude - latReach)),
      west: Math.min(least.west, region.longitude - lonReach),
      north: Math.min(90, Math.max(least.north, region.latitude + latReach)),
      east: Math.max(least.east, region.longitude + lonReach),
    },
    onlyBig: region.latitudeDelta > ONLY_BIG_ABOVE_DEGREES,
  };
}

/** False when the map was moved or zoomed out of the area, or zoomed in so far that it needs a new one. */
export function areaFits(area: AirportArea, region: MapRegion): boolean {
  const { box } = area;
  const wanted = areaForRegion(region);
  return (
    area.onlyBig === wanted.onlyBig &&
    box.north - box.south <= (wanted.box.north - wanted.box.south) * 1.5 &&
    region.latitude - region.latitudeDelta / 2 >= box.south &&
    region.latitude + region.latitudeDelta / 2 <= box.north &&
    region.longitude - region.longitudeDelta / 2 >= box.west &&
    region.longitude + region.longitudeDelta / 2 <= box.east
  );
}

export function airportsInArea(area: AirportArea): Airport[] {
  return airportsInBox(area.box, area.onlyBig);
}

function reachM(type: Airport["type"]): number {
  return getAirportCircleRadiusM(type) * (1 - RIM);
}

/**
 * The airports to draw. One is left out only when a more important one already covers its circle,
 * like a helipad at an airport or the second pad of a hospital. Overlapping circles are no reason:
 * two airports next to each other are two zones.
 */
export function pickAirportsToDraw(
  airports: Airport[],
  center: { lat: number; lon: number },
  max = MAX_MAP_RENDERED_AIRPORTS,
): Airport[] {
  const sorted = airports
    .map((airport) => ({
      airport,
      priority: getAirportTypeOverlapPriority(airport.type),
      distance: distanceKm(airport.lat, airport.lon, center.lat, center.lon),
    }))
    .sort((a, b) => b.priority - a.priority || a.distance - b.distance);

  const picked: Airport[] = [];
  for (const { airport } of sorted) {
    if (picked.length >= max) break;
    const covered = picked.some((other) => {
      const km = (getAirportCircleRadiusM(other.type) - reachM(airport.type)) / 1000;
      return (
        Math.abs(other.lat - airport.lat) * 111 <= km &&
        distanceKm(other.lat, other.lon, airport.lat, airport.lon) <= km
      );
    });
    if (!covered) picked.push(airport);
  }
  return picked;
}

/** More outlines than this at once make the map slow. */
export const MAX_MAP_RENDERED_PLACES = 250;
/** The same for the points of their outlines, which add up when zoomed far out. */
export const MAX_MAP_OUTLINE_POINTS = 12_000;
/** Smaller than this share of the area, a place is only a dot on the map. */
const SMALLEST_SHARE = 1 / 150;
/** In an area this small, even a single building is worth drawing. */
const SHOW_ALL_BELOW_DEGREES = 1;

/** The places to draw: few and rare ones first, then the biggest. */
export function pickPlacesToDraw(
  area: AirportArea,
  isShown: (place: Place) => boolean = () => true,
  max = MAX_MAP_RENDERED_PLACES,
): Place[] {
  const { box, onlyBig } = area;
  const height = box.north - box.south;
  const smallest = height > SHOW_ALL_BELOW_DEGREES ? height * SMALLEST_SHARE : 0;
  const extent = (p: Place) => Math.max(p.box.north - p.box.south, p.box.east - p.box.west);
  const rank = (p: Place) => (p.kind === "nuclear" ? 2 : p.kind === "prison" ? 1 : 0);
  let points = 0;
  return placesInBox(box, onlyBig)
    .filter((place) => isShown(place) && (rank(place) > 0 || extent(place) >= smallest))
    .sort((a, b) => rank(b) - rank(a) || extent(b) - extent(a))
    .slice(0, max)
    .filter((place) => (points += place.outline.length) <= MAX_MAP_OUTLINE_POINTS);
}
