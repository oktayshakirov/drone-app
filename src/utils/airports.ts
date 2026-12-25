/**
 * The airports built into the app: src/data/airports.json, made by scripts/build-airports.mjs.
 * The map never waits for a server and also works without reception.
 */
export type AirportType =
  | "large_airport"
  | "medium_airport"
  | "small_airport"
  | "heliport"
  | "seaplane_base";

export interface Airport {
  /** As written on site; empty when OpenStreetMap has no name for it. */
  name: string;
  type: AirportType;
  lat: number;
  lon: number;
}

export interface Box {
  south: number;
  /** May be below -180, and east above 180, when the box crosses the date line. */
  west: number;
  north: number;
  east: number;
}

/** "latitude_longitude" of a one-degree tile -> one line per airport. */
type Tiles = Record<string, string | undefined>;
type Group = "big" | "other";

const TYPES: Record<string, AirportType> = {
  b: "medium_airport",
  s: "small_airport",
  h: "heliport",
  w: "seaplane_base",
};

const KM_PER_DEGREE = 111.2;
const parsed = new Map<string, Airport[]>();

/** Loaded with the first look at the map, not when the app starts. */
function airportData(): Record<Group, Tiles> {
  return require("../data/airports.json");
}

function readTile(group: Group, south: number, west: number): Airport[] {
  const id = `${group}:${south}_${west}`;
  const known = parsed.get(id);
  if (known) return known;
  const lines = airportData()[group][`${south}_${west}`];
  if (!lines) return [];
  const airports = lines.split("\n").map((line) => ({
    type: TYPES[line[0]!]!,
    lat: south + Number(line.slice(1, 5)) / 10_000,
    lon: west + Number(line.slice(5, 9)) / 10_000,
    name: line.slice(9),
  }));
  parsed.set(id, airports);
  return airports;
}

/** A box that reaches at least `km` from the point in every direction. */
export function boxAround(lat: number, lon: number, km: number): Box {
  const latReach = km / KM_PER_DEGREE;
  const lonReach = Math.min(
    180,
    latReach / Math.max(Math.cos((lat * Math.PI) / 180), 0.01),
  );
  return {
    south: Math.max(-90, lat - latReach),
    west: lon - lonReach,
    north: Math.min(90, lat + latReach),
    east: lon + lonReach,
  };
}

export function airportsInBox(box: Box, onlyBig = false): Airport[] {
  const groups: Group[] = onlyBig ? ["big"] : ["big", "other"];
  const found: Airport[] = [];
  for (let south = Math.floor(box.south); south <= box.north; south++) {
    for (let west = Math.floor(box.west); west <= box.east; west++) {
      const shift = Math.floor((west + 180) / 360) * 360;
      for (const group of groups) {
        for (const airport of readTile(group, south, west - shift)) {
          const lon = airport.lon + shift;
          if (
            airport.lat >= box.south &&
            airport.lat <= box.north &&
            lon >= box.west &&
            lon <= box.east
          ) {
            found.push(airport);
          }
        }
      }
    }
  }
  return found;
}
