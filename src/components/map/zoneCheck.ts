import {
  airportTypeToLegendKey,
  getAirportCircleRadiusM,
  getAirportPinColor,
  type MapAirportLegendKey,
} from "../../constants/airportColors";
import { PLACE_COLORS, PLACE_WARNING_M } from "../../constants/placeKinds";
import { airportsInBox, boxAround, type Airport } from "../../utils/airports";
import { metresToPlace, placesInBox, type Place, type PlaceKind } from "../../utils/places";
import { distanceKm } from "./mapUtils";

/** A row of the legend: everything the map can show or hide. */
export type MapLayer = MapAirportLegendKey | PlaceKind;

export interface ZoneFinding {
  layer: MapLayer;
  color: string;
  name: string;
  /** To the middle of an airport or the edge of a place; 0 inside a place. */
  metres: number;
}

export interface ZoneCheck {
  /** There is no "allowed": the map does not know every rule. */
  level: "prohibited" | "caution" | "unknown";
  color: string;
  findings: ZoneFinding[];
}

/** Farther away than the widest circle, so every zone over a point is found. */
const SEARCH_KM = 10;
const UNKNOWN_COLOR = "#94a3b8";
const ORDER: readonly MapLayer[] = [
  "big",
  "nuclear",
  "military",
  "prison",
  "small",
  "nature",
  "seaplane",
  "heliport",
];

/**
 * What is known about a point. It looks at everything, also at what is hidden on the map: a hidden
 * airport is still an airport.
 */
export function checkPoint(
  lat: number,
  lon: number,
  box = boxAround(lat, lon, SEARCH_KM),
  airports: Airport[] = airportsInBox(box),
  places: Place[] = placesInBox(box),
): ZoneCheck {
  /** The nearest one of a kind is enough: three helipads around the corner are one warning. */
  const nearest = new Map<MapLayer, ZoneFinding>();
  const add = (finding: ZoneFinding) => {
    const known = nearest.get(finding.layer);
    // Of two areas over the same point, the one with a name says more.
    const better =
      !known ||
      finding.metres < known.metres ||
      (finding.metres === known.metres && !known.name && finding.name);
    if (better) nearest.set(finding.layer, finding);
  };

  for (const { type, name, lat: y, lon: x } of airports) {
    const metres = distanceKm(lat, lon, y, x) * 1000;
    if (metres > getAirportCircleRadiusM(type)) continue;
    add({ layer: airportTypeToLegendKey(type), color: getAirportPinColor(type), name, metres });
  }
  for (const place of places) {
    const metres = metresToPlace(lat, lon, place);
    if (metres > PLACE_WARNING_M[place.kind]) continue;
    add({ layer: place.kind, color: PLACE_COLORS[place.kind], name: place.name, metres });
  }

  const findings = [...nearest.values()].sort(
    (a, b) => ORDER.indexOf(a.layer) - ORDER.indexOf(b.layer),
  );
  const first = findings[0];
  if (!first) return { level: "unknown", color: UNKNOWN_COLOR, findings };
  return { level: first.layer === "big" ? "prohibited" : "caution", color: first.color, findings };
}
