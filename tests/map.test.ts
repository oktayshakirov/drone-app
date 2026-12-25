import assert from "node:assert/strict";
import { test } from "node:test";
import { airportsInBox, boxAround, type Airport } from "../src/utils/airports";
import {
  airportsInArea,
  areaFits,
  areaForRegion,
  pickAirportsToDraw,
  type MapRegion,
} from "../src/components/map/airportArea";
import {
  MAX_MAP_RENDERED_AIRPORTS,
  airportKey,
  circleToPolygonCoords,
  distanceKm,
  isValidMapCoordinate,
} from "../src/components/map/mapUtils";
import { getAirportCircleRadiusM } from "../src/constants/airportColors";

const airport = (change: Partial<Airport>): Airport => ({
  name: "Test",
  type: "small_airport",
  lat: 52,
  lon: 13,
  ...change,
});

const region = (
  latitude: number,
  longitude: number,
  latitudeDelta = 0.01,
  longitudeDelta = latitudeDelta,
): MapRegion => ({ latitude, longitude, latitudeDelta, longitudeDelta });

const cities = {
  berlin: [52.52, 13.405],
  london: [51.5074, -0.1278],
  newYork: [40.71, -74.0],
  losAngeles: [34.05, -118.24],
  saoPaulo: [-23.5505, -46.6333],
  istanbul: [41.0082, 28.9784],
} as const;

test("distances match a known pair", () => {
  const berlinToHamburg = distanceKm(52.52, 13.405, 53.5511, 9.9937);
  assert.ok(Math.abs(berlinToHamburg - 255) < 3);
});

test("coordinates outside the globe are rejected", () => {
  assert.equal(isValidMapCoordinate(52, 13), true);
  assert.equal(isValidMapCoordinate(91, 13), false);
  assert.equal(isValidMapCoordinate(52, Number.NaN), false);
});

test("a no-fly circle is closed and has the right radius", () => {
  const ring = circleToPolygonCoords(52, 13, 5000);
  const first = ring[0]!;
  const last = ring.at(-1)!;
  assert.ok(Math.abs(first.latitude - last.latitude) < 1e-9);
  for (const point of ring) {
    const km = distanceKm(52, 13, point.latitude, point.longitude);
    assert.ok(Math.abs(km - 5) < 0.05);
  }
});

test("known airports are built in, at the right place and as big ones", () => {
  for (const [name, lat, lon] of [
    ["Brandenburg", 52.3667, 13.5033],
    ["Heathrow", 51.47, -0.4543],
    ["Newark", 40.6925, -74.1687],
    // Drawn in several parts in OpenStreetMap; the old server answer left these out.
    ["Havla", 50.1008, 14.26],
    ["Dulles", 38.9445, -77.4558],
    ["Congonhas", -23.6267, -46.6554],
    ["София", 42.6952, 23.4063],
  ] as const) {
    const found = airportsInBox(boxAround(lat, lon, 5)).find((a) => a.name.includes(name));
    assert.ok(found, name);
    assert.equal(found.type, "medium_airport", name);
    assert.ok(distanceKm(found.lat, found.lon, lat, lon) < 2, name);
  }
});

test("the built-in list covers the whole world and is well formed", () => {
  const all = airportsInBox({ south: -90, west: -180, north: 90, east: 180 });
  assert.ok(all.length > 110_000);
  assert.ok(airportsInBox({ south: -90, west: -180, north: 90, east: 180 }, true).length > 8000);
  for (const a of all) {
    if (!a.type || !isValidMapCoordinate(a.lat, a.lon)) assert.fail(JSON.stringify(a));
  }
});

test("a box across the date line finds both sides", () => {
  const fiji = boxAround(-17.5, 179.9, 200);
  const found = airportsInBox(fiji);
  assert.ok(found.some((a) => a.lon > 178) && found.some((a) => a.lon < -178));
  assert.deepEqual(
    airportsInBox({ ...fiji, west: fiji.west - 360, east: fiji.east - 360 }).length,
    found.length,
  );
});

test("two airports next to each other are both drawn", () => {
  const a = airport({ type: "medium_airport" });
  const b = airport({ type: "medium_airport", lat: 52.09 });
  const c = airport({ lat: 52.2 });
  assert.equal(pickAirportsToDraw([a, b, c], { lat: 52, lon: 13 }).length, 3);
});

test("a helipad inside an airport and the second pad of a hospital are not drawn again", () => {
  const big = airport({ type: "medium_airport" });
  const inside = airport({ type: "heliport", lat: 52.03 });
  const atTheEdge = airport({ type: "heliport", lat: 52.07 });
  const pad = airport({ type: "heliport", lat: 48 });
  const secondPad = airport({ type: "heliport", lat: 48.001 });
  assert.deepEqual(
    pickAirportsToDraw([inside, atTheEdge, secondPad, pad, big], { lat: 48, lon: 13 }),
    [big, pad, atTheEdge],
  );
});

test("the map never hides an airport that no drawn circle covers", () => {
  for (const [city, [lat, lon]] of Object.entries(cities)) {
    const all = airportsInBox(boxAround(lat, lon, 50));
    const drawn = pickAirportsToDraw(all, { lat, lon });
    assert.ok(drawn.length < MAX_MAP_RENDERED_AIRPORTS, city);
    for (const a of all) {
      const covered = drawn.some(
        (d) => distanceKm(a.lat, a.lon, d.lat, d.lon) * 1000 <= getAirportCircleRadiusM(d.type),
      );
      assert.ok(covered, `${city}: ${a.name} at ${a.lat}, ${a.lon}`);
    }
  }
});

test("when there are too many, the big airports stay", () => {
  const pads = Array.from({ length: 30 }, (_, i) => airport({ type: "heliport", lat: 52 + i / 10 }));
  const far = airport({ type: "medium_airport", lat: 58 });
  const drawn = pickAirportsToDraw([...pads, far], { lat: 52, lon: 13 }, 5);
  assert.deepEqual(drawn, [far, ...pads.slice(0, 4)]);
});

test("small moves keep the airports, a real move or zoom brings new ones", () => {
  const area = areaForRegion(region(52, 13));
  assert.equal(areaFits(area, region(52.01, 13.01)), true);
  assert.equal(areaFits(area, region(52, 13, 0.2)), true);
  assert.equal(areaFits(area, region(52.4, 13)), false);
  assert.equal(areaFits(area, region(52, 13, 1)), false);
  // Zooming in from far away asks again, or the small airports would be missing.
  const wide = areaForRegion(region(52, 13, 1.4));
  assert.equal(areaFits(wide, region(52, 13, 1.4)), true);
  assert.equal(areaFits(wide, region(52, 13)), false);
});

test("zoomed far out only the big airports are left", () => {
  const types = (delta: number) =>
    new Set(airportsInArea(areaForRegion(region(52.5, 13.4, delta))).map((a) => a.type));
  assert.deepEqual(types(5), new Set(["medium_airport"]));
  assert.ok(types(0.5).has("heliport"));
});

test("every zoom level and corner of the world gives a usable area", () => {
  for (const latitude of [-89, -45, 0, 45, 89]) {
    for (const longitude of [-179.9, 0, 179.9]) {
      for (const delta of [0.001, 1, 60, 180]) {
        const view = region(latitude, longitude, delta, delta * 2);
        const { box } = areaForRegion(view);
        assert.ok(box.south >= -90 && box.north <= 90 && box.south < box.north);
        assert.ok(box.west < box.east && box.east - box.west <= 360);
        assert.ok(pickAirportsToDraw(airportsInArea(areaForRegion(view)), { lat: latitude, lon: longitude }).length <= MAX_MAP_RENDERED_AIRPORTS);
      }
    }
  }
});

test("airports are told apart by type and position", () => {
  assert.notEqual(airportKey(airport({})), airportKey(airport({ lat: 52.1 })));
  assert.notEqual(airportKey(airport({})), airportKey(airport({ type: "heliport" })));
});
