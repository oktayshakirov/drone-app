/**
 * Writes src/data/places.json, the sensitive places built into the app: national parks and strict
 * nature reserves, military areas, prisons and nuclear power stations in OpenStreetMap, with simplified outlines.
 * Run `yarn places` before a release. PLACES_CACHE=<folder> keeps the answers for the next try.
 *
 * The data is © OpenStreetMap contributors, under the Open Database License (ODbL).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const OUTPUT = new URL("../src/data/places.json", import.meta.url);
const CACHE = process.env.PLACES_CACHE;
/** Free public servers, often busy: when all of them fail, try again an hour later. */
const SERVERS = process.env.OVERPASS_URL
  ? [process.env.OVERPASS_URL]
  : [
      "https://overpass-api.de/api/interpreter",
      "https://overpass.private.coffee/api/interpreter",
    ];

/** Most important first: a place that is two things is written down as the first one. */
const KINDS = {
  n: ['nwr["plant:source"~"(^|;)nuclear(;|$)"]'],
  j: ["nwr[amenity=prison]"],
  m: ["nwr[landuse=military]"],
  p: [
    "wr[boundary=national_park]",
    'wr[boundary=protected_area][protect_class~"^(1|1a|1b|2)$"]',
    'wr[boundary=protected_area][protection_title~"^(National Park|Nationalpark|Parc national|Parque nacional|Parco nazionale)$",i]',
  ],
};
/** From west to east, so that no single answer gets too big. */
const BANDS = [-180, -30, 8, 20, 40, 100, 180];

/** Smaller than this and without a name, a military area is a bunker or a mapping leftover. */
const MIN_UNNAMED_MILITARY_M2 = 20_000;
/** The same for a nature reserve: a third of a kilometre across. */
const MIN_NATURE_M2 = 100_000;
/** A gap in an area counts from this size on; smaller ones would only cost room. */
const MIN_HOLE_M2 = 1_000_000;
/** Longer than this in any direction, an area is in the list that every look-up reads. */
const WIDE_DEGREES = 0.5;
const PRECISION = 10_000;
const METRES_PER_DEGREE = 111_200;

async function askBand(kind, west, east) {
  const file = CACHE && join(CACHE, `${kind}_${west}.json`);
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, "utf8")).elements;
  const box = `(-90,${west},90,${east})`;
  const query =
    `[out:json][timeout:80][maxsize:900000000];` +
    `(${KINDS[kind].map((filter) => `${filter}${box};`).join("")});out geom;`;
  // The servers share their time out between everybody: after a "too many", wait and ask again.
  for (const server of [...SERVERS, ...SERVERS]) {
    try {
      const response = await fetch(server, {
        method: "POST",
        headers: { "User-Agent": "places-build-script/1.0" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(100_000),
      });
      const text = await response.text();
      // A query that ran out of time or memory still answers 200, with a remark and half the data.
      if (response.ok && !/"remark"\s*:/.test(text.slice(-500))) {
        if (file) {
          mkdirSync(CACHE, { recursive: true });
          writeFileSync(file, text);
        }
        return JSON.parse(text).elements;
      }
      console.warn(`${server} answered ${response.status}, trying the next one`);
      if (response.status === 429) await wait(20_000);
    } catch (error) {
      console.warn(`${server} failed (${error.message}), trying the next one`);
    }
  }
  throw new Error(`No server answered for ${kind} from ${west}`);
}

const isGone = (tags) =>
  ["abandoned", "disused", "demolished", "razed", "ruins"].some((key) => tags[key] === "yes") ||
  (tags.historic && tags.historic !== "no") ||
  tags.tourism === "museum" ||
  (tags.end_date && Number.parseInt(tags.end_date, 10) < new Date().getFullYear());

/** Joins the pieces of an outline that share an end; an outline that never closes is left out. */
function closedRings(lines) {
  const open = lines.map((line) => line.slice());
  const rings = [];
  const same = (a, b) => a.lat === b.lat && a.lon === b.lon;
  while (open.length > 0) {
    let ring = open.pop();
    for (;;) {
      if (ring.length > 3 && same(ring[0], ring.at(-1))) {
        rings.push(ring);
        break;
      }
      const end = ring.at(-1);
      const next = open.findIndex((line) => same(line[0], end) || same(line.at(-1), end));
      if (next < 0) break;
      const [line] = open.splice(next, 1);
      if (!same(line[0], end)) line.reverse();
      ring = ring.concat(line.slice(1));
    }
  }
  return rings;
}

function boundsOf(points) {
  let [south, west, north, east] = [90, 180, -90, -180];
  for (const { lat, lon } of points) {
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    west = Math.min(west, lon);
    east = Math.max(east, lon);
  }
  return { south, west, north, east };
}

function areaM2(ring) {
  const shrink = Math.cos((ring[0].lat * Math.PI) / 180);
  let sum = 0;
  for (let i = 1; i < ring.length; i++) {
    sum += (ring[i].lon - ring[i - 1].lon) * (ring[i].lat + ring[i - 1].lat - 2 * ring[0].lat);
  }
  return Math.abs(sum / 2) * METRES_PER_DEGREE ** 2 * shrink;
}

/** Douglas-Peucker: drops the points that move the outline by less than `metres`. */
function simplify(ring, metres) {
  const shrink = Math.cos((ring[0].lat * Math.PI) / 180);
  const xy = ring.map((p) => [p.lon * METRES_PER_DEGREE * shrink, p.lat * METRES_PER_DEGREE]);
  const keep = new Uint8Array(ring.length);
  // A ring starts where it ends, so it is cut into two halves at the farthest point.
  let far = 0;
  let farthest = -1;
  xy.forEach(([x, y], i) => {
    const d = Math.hypot(x - xy[0][0], y - xy[0][1]);
    if (d > farthest) [far, farthest] = [i, d];
  });
  keep[0] = keep[far] = keep[ring.length - 1] = 1;
  const parts = [[0, far], [far, ring.length - 1]];
  while (parts.length > 0) {
    const [from, to] = parts.pop();
    const [ax, ay] = xy[from];
    const [dx, dy] = [xy[to][0] - ax, xy[to][1] - ay];
    const length2 = dx * dx + dy * dy;
    let worst = metres;
    let at = -1;
    for (let i = from + 1; i < to; i++) {
      const [px, py] = [xy[i][0] - ax, xy[i][1] - ay];
      const along = length2 ? Math.min(1, Math.max(0, (px * dx + py * dy) / length2)) : 0;
      const off = Math.hypot(px - along * dx, py - along * dy);
      if (off > worst) [worst, at] = [off, i];
    }
    if (at > 0) {
      keep[at] = 1;
      parts.push([from, at], [at, to]);
    }
  }
  return ring.filter((_, i) => keep[i]);
}

/** The well-known polyline code: the way from point to point, in printable characters. */
function encode(ring, south, west) {
  let text = "";
  let [lastY, lastX] = [0, 0];
  const add = (value) => {
    let rest = value < 0 ? ~(value << 1) : value << 1;
    while (rest >= 0x20) {
      text += String.fromCharCode((0x20 | (rest & 0x1f)) + 63);
      rest >>= 5;
    }
    text += String.fromCharCode(rest + 63);
  };
  // The last point repeats the first one; the app closes the outline again.
  for (const point of ring.slice(0, -1)) {
    const y = Math.round((point.lat - south) * PRECISION);
    const x = Math.round((point.lon - west) * PRECISION);
    add(y - lastY);
    add(x - lastX);
    [lastY, lastX] = [y, x];
  }
  return text;
}

function outlinesOf(element) {
  if (element.type === "way") return { outer: closedRings([element.geometry ?? []]), inner: [] };
  const lines = (role) =>
    (element.members ?? [])
      .filter((m) => m.type === "way" && m.geometry && (role === "inner") === (m.role === "inner"))
      .map((m) => m.geometry.filter(Boolean));
  return { outer: closedRings(lines("outer")), inner: closedRings(lines("inner")) };
}

function insideRing(point, ring) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = [ring[i - 1], ring[i]];
    if (
      a.lat > point.lat !== b.lat > point.lat &&
      point.lon < ((b.lon - a.lon) * (point.lat - a.lat)) / (b.lat - a.lat) + a.lon
    ) {
      inside = !inside;
    }
  }
  return inside;
}

const tiles = new Map();
const wide = [];
const seen = new Set();
const counts = {};

function add(kind, name, rings, bounds) {
  const isWide = bounds.north - bounds.south > WIDE_DEGREES || bounds.east - bounds.west > WIDE_DEGREES;
  const south = Math.floor(bounds.south);
  const west = Math.floor(bounds.west);
  const line = `${kind}${name}\t${rings
    .map(({ ring, hole }) => (hole ? "!" : "") + encode(ring, south, west))
    .join(" ")}`;
  counts[kind] = (counts[kind] ?? 0) + 1;
  const key = `${south}_${west}`;
  if (isWide) {
    const edges = [bounds.south, bounds.west, bounds.north, bounds.east].map((v) => v.toFixed(2));
    wide.push(`${edges.join(",")}\t${key}\t${line}`);
    return;
  }
  if (!tiles.has(key)) tiles.set(key, []);
  tiles.get(key).push(line);
}

for (const kind of Object.keys(KINDS)) {
  for (let band = 0; band + 1 < BANDS.length; band++) {
    for (const element of await askBand(kind, BANDS[band], BANDS[band + 1])) {
      const id = `${element.type}${element.id}`;
      const tags = element.tags ?? {};
      if (seen.has(id) || isGone(tags)) continue;
      seen.add(id);
      const name = (tags.name ?? "").replace(/\s+/g, " ").trim();

      if (element.type === "node") {
        const point = { lat: element.lat, lon: element.lon };
        if (kind === "m" && !name) continue;
        add(kind, name, [{ ring: [point, point] }], boundsOf([point]));
        continue;
      }

      const { outer, inner } = outlinesOf(element);
      const holes = inner.filter((ring) => areaM2(ring) >= MIN_HOLE_M2);
      const total = outer.reduce((sum, ring) => sum + areaM2(ring), 0);
      if (kind === "m" && !name && total < MIN_UNNAMED_MILITARY_M2) continue;
      for (const ring of outer) {
        const size = areaM2(ring);
        // Rocks and islets of a park: next to a big part of the same area they change nothing.
        if (outer.length > 1 && size < total / 100) continue;
        if (kind === "p" && size < MIN_NATURE_M2) continue;
        // About three hundredths of the width: hardly visible on a map that shows the whole area.
        const metres = Math.min(500, Math.max(12, Math.sqrt(size) / 30));
        const slim = simplify(ring, metres);
        if (slim.length < 4) continue;
        const rings = [{ ring: slim }];
        for (const hole of holes) {
          if (areaM2(hole) < size / 100 || !insideRing(hole[0], ring)) continue;
          const slimHole = simplify(hole, metres);
          if (slimHole.length >= 4) rings.push({ ring: slimHole, hole: true });
        }
        add(kind, name, rings, boundsOf(slim));
      }
    }
  }
}

const size = (data) =>
  data.wide.length + Object.values(data.tiles).reduce((sum, lines) => sum + lines.split("\n").length, 0);
const data = {
  wide: wide.sort(),
  tiles: Object.fromEntries(
    [...tiles].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, lines]) => [key, lines.sort().join("\n")]),
  ),
};
const before = existsSync(OUTPUT) ? size(JSON.parse(readFileSync(OUTPUT, "utf8"))) : 0;
const after = size(data);
if (after < before * 0.97) {
  throw new Error(`Only ${after} places instead of ${before}: an answer was cut off. Nothing written.`);
}
// One place or tile per line keeps the changes of a later run readable in Git.
writeFileSync(
  OUTPUT,
  `{"wide":[\n${data.wide.map((line) => JSON.stringify(line)).join(",\n")}\n],"tiles":{\n${Object.entries(data.tiles)
    .map(([key, lines]) => `${JSON.stringify(key)}:${JSON.stringify(lines)}`)
    .join(",\n")}\n}}\n`,
);
console.log(`${after} places (${before} before) written to src/data/places.json`, counts);
