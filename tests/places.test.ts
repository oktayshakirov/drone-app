import assert from "node:assert/strict";
import { test } from "node:test";
import { PLACE_WARNING_M } from "../src/constants/placeKinds";
import {
  MAX_MAP_OUTLINE_POINTS,
  MAX_MAP_RENDERED_PLACES,
  areaForRegion,
  pickPlacesToDraw,
} from "../src/components/map/airportArea";
import { isValidMapCoordinate } from "../src/components/map/mapUtils";
import { checkPoint } from "../src/components/map/zoneCheck";
import { boxAround, type Airport } from "../src/utils/airports";
import { iconPoint, metresToPlace, placesInBox, type Place } from "../src/utils/places";

const layers = (lat: number, lon: number) => checkPoint(lat, lon).findings.map((f) => f.layer);
const square = (south: number, west: number, size: number) => [
  { latitude: south, longitude: west },
  { latitude: south, longitude: west + size },
  { latitude: south + size, longitude: west + size },
  { latitude: south + size, longitude: west },
];
const place = (change: Partial<Place>): Place => ({
  id: "test",
  kind: "military",
  name: "Test",
  outline: square(0, 0, 1),
  holes: [],
  box: { south: 0, west: 0, north: 1, east: 1 },
  ...change,
});

test("known places are built in on every continent", () => {
  for (const [name, lat, lon, layer] of [
    ["Ramstein", 49.4369, 7.6003, "military"],
    ["Cattenom", 49.4158, 6.2181, "nuclear"],
    ["Yosemite", 37.7456, -119.5936, "nature"],
    ["Uluru", -25.3444, 131.0369, "nature"],
    ["Kruger", -24.0, 31.5, "nature"],
    ["Tegel prison, Berlin", 52.5733, 13.2925, "prison"],
    ["Козлодуй", 43.746, 23.7706, "nuclear"],
  ] as const) {
    assert.ok(layers(lat, lon).includes(layer), `${name}: ${layers(lat, lon)}`);
  }
});

test("the list is well formed all over the world", () => {
  // Not quite to the date line: there a place is also given with the longitudes of the other side.
  const all = placesInBox({ south: -90, west: -179.9, north: 90, east: 179.9 });
  assert.ok(all.length > 90_000, String(all.length));
  for (const p of all) {
    const ok =
      p.kind &&
      p.outline.length > 0 &&
      p.outline.every((c) => isValidMapCoordinate(c.latitude, c.longitude));
    if (!ok) assert.fail(JSON.stringify(p).slice(0, 300));
  }
});

test("the distance is 0 inside, and to the edge outside or in a gap", () => {
  const withGap = place({ holes: [square(0.4, 0.4, 0.2)] });
  assert.equal(metresToPlace(0.1, 0.1, withGap), 0);
  assert.ok(Math.abs(metresToPlace(0.5, 0.5, withGap) - 11_120) < 50);
  assert.ok(Math.abs(metresToPlace(-0.01, 0.5, withGap) - 1112) < 5);
  const point = place({ outline: [{ latitude: 0, longitude: 0 }] });
  assert.ok(Math.abs(metresToPlace(0.01, 0, point) - 1112) < 5);
});

test("a big airport is the only thing that says prohibited, and it is named", () => {
  const ber = checkPoint(52.3878, 13.5051);
  assert.equal(ber.level, "prohibited");
  assert.equal(ber.findings[0]!.layer, "big");
  assert.match(ber.findings[0]!.name, /Brandenburg/);
  assert.ok(ber.findings[0]!.metres > 0);
});

test("the town next to a nuclear power station gets a warning with the distance", () => {
  const cattenom = checkPoint(49.4057, 6.2433);
  assert.equal(cattenom.level, "caution");
  const plant = cattenom.findings.find((f) => f.layer === "nuclear")!;
  assert.ok(plant.metres > 500 && plant.metres < PLACE_WARNING_M.nuclear, String(plant.metres));
});

test("nothing known is not the same as allowed", () => {
  assert.deepEqual(checkPoint(0, -30), { level: "unknown", color: "#94a3b8", findings: [] });
});

test("one line per kind: the nearest, and with the same distance the one with a name", () => {
  const pad = (name: string, lat: number): Airport => ({ name, type: "heliport", lat, lon: 0.5 });
  const { findings } = checkPoint(
    0.5,
    0.5,
    undefined,
    [pad("far", 0.51), pad("near", 0.505)],
    [place({ name: "" }), place({ name: "Named" })],
  );
  assert.deepEqual(
    findings.map((f) => [f.layer, f.name]),
    [["military", "Named"], ["heliport", "near"]],
  );
});

test("places across the date line are found from both sides", () => {
  const box = boxAround(65, 179.9, 400);
  const here = placesInBox(box);
  const there = placesInBox({ ...box, west: box.west - 360, east: box.east - 360 });
  assert.ok(here.length > 0);
  assert.equal(here.length, there.length);
  assert.ok(here.every((p) => p.box.east >= box.west && p.box.west <= box.east));
});

test("the map never gets too much to draw, and a hidden kind is left out", () => {
  for (const [latitude, longitude] of [[52.5, 13.4], [38.9, -77.04], [59.3, 18.1], [35.7, 139.7], [30, 31.2]] as const) {
    for (const delta of [0.02, 0.06, 0.5, 1.4, 5, 60]) {
      const area = areaForRegion({ latitude, longitude, latitudeDelta: delta, longitudeDelta: delta });
      const drawn = pickPlacesToDraw(area);
      const points = drawn.reduce((sum, p) => sum + p.outline.length, 0);
      assert.ok(drawn.length <= MAX_MAP_RENDERED_PLACES);
      assert.ok(points <= MAX_MAP_OUTLINE_POINTS, `${latitude} ${delta}: ${points} points`);
      assert.ok(pickPlacesToDraw(area, (p) => p.kind !== "nature").every((p) => p.kind !== "nature"));
    }
  }
});

test("the icon sits inside its area or on its edge", () => {
  assert.deepEqual(iconPoint(place({})), { latitude: 0.5, longitude: 0.5 });
  const horseshoe = [...square(0, 0, 1), { latitude: 1, longitude: 0.1 }, { latitude: 0.1, longitude: 0.5 }];
  const at = iconPoint(place({ outline: [horseshoe[0]!, horseshoe[1]!, horseshoe[2]!, { latitude: 0.05, longitude: 0.5 }, horseshoe[3]!] }));
  assert.deepEqual(at, horseshoe[0]);
});
