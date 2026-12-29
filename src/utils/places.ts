/**
 * The sensitive places built into the app: src/data/places.json, made by scripts/build-places.mjs.
 * Like the airports, they need no server and no reception.
 */
import type { Box } from "./airports";

export type PlaceKind = "nuclear" | "prison" | "military" | "nature";

export interface MapPoint {
  latitude: number;
  longitude: number;
}

export interface Place {
  /** The same for every look at the same place. */
  id: string;
  kind: PlaceKind;
  /** As written on site; empty when OpenStreetMap has no name for it. */
  name: string;
  /** A single point when nobody has drawn the outline yet. */
  outline: MapPoint[];
  /** Gaps in the area, like a town inside a national park. */
  holes: MapPoint[][];
  box: Box;
}

interface PlaceData {
  /** "south,west,north,east", tile and line of every place wider than half a degree. */
  wide: string[];
  /** "latitude_longitude" of a one-degree tile -> one line per place that begins in it. */
  tiles: Record<string, string | undefined>;
}

const KINDS: Record<string, PlaceKind> = {
  n: "nuclear",
  j: "prison",
  m: "military",
  p: "nature",
};

/** A place in a tile may stick out of it by this much, see WIDE_DEGREES in the script. */
const TILE_OVERHANG = 0.5;
const PRECISION = 10_000;

const parsedTiles = new Map<string, Place[]>();
let wideList: { box: Box; tile: string; line: string; place?: Place }[] | null = null;

/** Loaded with the first look at the map, not when the app starts. */
function placeData(): PlaceData {
  return require("../data/places.json");
}

/** Reads the polyline code written by the script; the outline ends where it began. */
function decode(text: string, south: number, west: number): MapPoint[] {
  const points: MapPoint[] = [];
  let at = 0;
  let y = 0;
  let x = 0;
  const next = () => {
    let value = 0;
    let shift = 0;
    let part: number;
    do {
      part = text.charCodeAt(at++) - 63;
      value |= (part & 0x1f) << shift;
      shift += 5;
    } while (part >= 0x20);
    return value & 1 ? ~(value >> 1) : value >> 1;
  };
  while (at < text.length) {
    y += next();
    x += next();
    points.push({ latitude: south + y / PRECISION, longitude: west + x / PRECISION });
  }
  return points;
}

function boxOf(points: MapPoint[]): Box {
  const box = { south: 90, west: 180, north: -90, east: -180 };
  for (const { latitude, longitude } of points) {
    box.south = Math.min(box.south, latitude);
    box.north = Math.max(box.north, latitude);
    box.west = Math.min(box.west, longitude);
    box.east = Math.max(box.east, longitude);
  }
  return box;
}

function readLine(line: string, tile: string, index: number): Place {
  const [south, west] = tile.split("_").map(Number) as [number, number];
  const [title, shapes] = line.split("\t") as [string, string];
  const rings = shapes.split(" ");
  const outline = decode(rings[0]!, south, west);
  return {
    id: `${tile}:${index}`,
    kind: KINDS[title[0]!]!,
    name: title.slice(1),
    outline,
    holes: rings.slice(1).map((ring) => decode(ring.slice(1), south, west)),
    box: boxOf(outline),
  };
}

function readTile(tile: string): Place[] {
  const known = parsedTiles.get(tile);
  if (known) return known;
  const lines = placeData().tiles[tile];
  if (!lines) return [];
  const places = lines.split("\n").map((line, i) => readLine(line, tile, i));
  parsedTiles.set(tile, places);
  return places;
}

function wide() {
  wideList ??= placeData().wide.map((entry) => {
    const [edges, tile, ...line] = entry.split("\t") as [string, string, ...string[]];
    const [south, west, north, east] = edges.split(",").map(Number) as [number, number, number, number];
    return { box: { south, west, north, east }, tile, line: line.join("\t") };
  });
  return wideList;
}

const touches = (a: Box, b: Box, shift: number) =>
  a.south <= b.north && a.north >= b.south && a.west + shift <= b.east && a.east + shift >= b.west;

/** The same place on the other side of the date line. */
function moved(place: Place, shift: number): Place {
  if (shift === 0) return place;
  const move = (points: MapPoint[]) =>
    points.map((p) => ({ latitude: p.latitude, longitude: p.longitude + shift }));
  const { box } = place;
  return {
    ...place,
    outline: move(place.outline),
    holes: place.holes.map(move),
    box: { ...box, west: box.west + shift, east: box.east + shift },
  };
}

/** Every place that touches the box. `onlyWide` leaves out what is too small to see from far away. */
export function placesInBox(box: Box, onlyWide = false): Place[] {
  const found: Place[] = [];
  for (const shift of [-360, 0, 360]) {
    if (box.west - shift > 180 || box.east - shift < -180) continue;
    wide().forEach((entry, i) => {
      if (!touches(entry.box, box, shift)) return;
      entry.place ??= readLine(entry.line, entry.tile, -1 - i);
      found.push(moved(entry.place, shift));
    });
  }
  if (onlyWide) return found;
  for (let south = Math.floor(box.south - TILE_OVERHANG); south <= box.north; south++) {
    for (let west = Math.floor(box.west - TILE_OVERHANG); west <= box.east; west++) {
      const shift = Math.floor((west + 180) / 360) * 360;
      for (const place of readTile(`${south}_${west - shift}`)) {
        if (touches(place.box, box, shift)) found.push(moved(place, shift));
      }
    }
  }
  return found;
}

function inside(lat: number, lon: number, ring: MapPoint[]): boolean {
  let result = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (
      a.latitude > lat !== b.latitude > lat &&
      lon <
        ((b.longitude - a.longitude) * (lat - a.latitude)) / (b.latitude - a.latitude) +
          a.longitude
    ) {
      result = !result;
    }
  }
  return result;
}

/** 0 inside the place, otherwise the way to its nearest edge. */
export function metresToPlace(lat: number, lon: number, place: Place): number {
  if (inside(lat, lon, place.outline) && !place.holes.some((hole) => inside(lat, lon, hole))) {
    return 0;
  }
  const perLat = 111_200;
  const perLon = perLat * Math.cos((lat * Math.PI) / 180);
  let nearest = Infinity;
  for (const ring of [place.outline, ...place.holes]) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = (ring[j]!.longitude - lon) * perLon;
      const ay = (ring[j]!.latitude - lat) * perLat;
      const dx = (ring[i]!.longitude - lon) * perLon - ax;
      const dy = (ring[i]!.latitude - lat) * perLat - ay;
      const length2 = dx * dx + dy * dy;
      const along = length2 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length2)) : 0;
      nearest = Math.min(nearest, Math.hypot(ax + along * dx, ay + along * dy));
    }
  }
  return nearest;
}

/** Where the icon goes: the middle of the area, or a point of the outline when that lies outside. */
export function iconPoint(place: Place): MapPoint {
  const { outline, box } = place;
  const middle = {
    latitude: (box.south + box.north) / 2,
    longitude: (box.west + box.east) / 2,
  };
  if (outline.length < 3 || inside(middle.latitude, middle.longitude, outline)) return middle;
  return outline[0]!;
}
