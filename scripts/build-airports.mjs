/**
 * Writes src/data/airports.json, the list of airports built into the app: every aerodrome,
 * helipad, heliport and seaplane base in OpenStreetMap. Run `yarn airports` before a release.
 *
 * The data is © OpenStreetMap contributors, under the Open Database License (ODbL).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const OUTPUT = new URL("../src/data/airports.json", import.meta.url);
/** Free public servers, often busy: when all of them fail, try again an hour later. */
const SERVERS = process.env.OVERPASS_URL
  ? [process.env.OVERPASS_URL]
  : [
      "https://overpass-api.de/api/interpreter",
      "https://overpass.kumi.systems/api/interpreter",
      "https://overpass.private.coffee/api/interpreter",
    ];
/** Exact values only: "aerodrome_marking", for one, is paint on a runway. */
const AEROWAYS = ["aerodrome", "helipad", "heliport", "seaplane_base"];

async function askWorld(aeroway) {
  const query =
    `[out:csv(::lat,::lon,iata,name;false;"\t")][timeout:80];` +
    `nwr["aeroway"="${aeroway}"];out center;`;
  for (const server of SERVERS) {
    try {
      const response = await fetch(server, {
        method: "POST",
        headers: { "User-Agent": "airports-build-script/1.0" },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(90_000),
      });
      const text = await response.text();
      if (response.ok && /^-?\d+\.\d+\t/.test(text)) return text.trimEnd().split("\n");
      console.warn(`${server} answered ${response.status}, trying the next one`);
    } catch (error) {
      console.warn(`${server} failed (${error.message}), trying the next one`);
    }
  }
  throw new Error(`No server answered for ${aeroway}`);
}

function kindOf(aeroway, iata) {
  if (aeroway === "seaplane_base") return "w";
  if (aeroway !== "aerodrome") return "h";
  // An IATA code (BER, JFK) marks the airports with airline traffic.
  return /^[A-Z]{3}$/i.test(iata.trim()) ? "b" : "s";
}

/** One degree by one degree per tile; inside it, four digits are about 11 metres. */
function place(degrees) {
  const tile = Math.floor(degrees);
  return [tile, String(Math.floor((degrees - tile) * 10_000)).padStart(4, "0")];
}

function count(data) {
  return Object.values(data)
    .flatMap((tiles) => Object.values(tiles))
    .reduce((sum, lines) => sum + lines.split("\n").length, 0);
}

const tiles = { big: new Map(), other: new Map() };
for (const aeroway of AEROWAYS) {
  for (const row of await askWorld(aeroway)) {
    const [lat, lon, iata = "", name = ""] = row.split("\t");
    const kind = kindOf(aeroway, iata);
    const [south, latDigits] = place(Number(lat));
    const [west, lonDigits] = place(Number(lon));
    const group = kind === "b" ? tiles.big : tiles.other;
    const key = `${south}_${west}`;
    if (!group.has(key)) group.set(key, new Set());
    group.get(key).add(`${kind}${latDigits}${lonDigits}${name.trim()}`);
  }
}

const data = Object.fromEntries(
  Object.entries(tiles).map(([group, map]) => [
    group,
    Object.fromEntries(
      [...map].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, set]) => [key, [...set].sort().join("\n")]),
    ),
  ]),
);

const before = existsSync(OUTPUT) ? count(JSON.parse(readFileSync(OUTPUT, "utf8"))) : 0;
const after = count(data);
if (after < before * 0.97) {
  throw new Error(`Only ${after} airports instead of ${before}: an answer was cut off. Nothing written.`);
}

// One tile per line keeps the changes of a later run readable in Git.
const group = (map) =>
  Object.entries(map)
    .map(([key, lines]) => `${JSON.stringify(key)}:${JSON.stringify(lines)}`)
    .join(",\n");
writeFileSync(OUTPUT, `{"big":{\n${group(data.big)}\n},"other":{\n${group(data.other)}\n}}\n`);
console.log(`${after} airports (${before} before) written to src/data/airports.json`);
