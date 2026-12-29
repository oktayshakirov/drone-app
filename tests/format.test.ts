import assert from "node:assert/strict";
import { test } from "node:test";
import {
  degreesToCardinal,
  formatPercent,
  formatSunTime,
  formatTemp,
  formatVisibilityWithUnits,
  formatWind,
} from "../src/utils/conversions";
import { linesForLongWords } from "../src/utils/lines";
import { getGoldenBlueHours } from "../src/utils/sunTimes";
import { conditionCodeToLabel } from "../src/utils/weatherCondition";

test("wind is shown in the unit the pilot picked", () => {
  assert.equal(formatWind(10, "kmh"), "36.0 km/h");
  assert.equal(formatWind(10, "mph"), "22.4 mph");
  assert.equal(formatWind(10, "knots"), "19.4 kt");
  assert.equal(formatWind(10, "ms"), "10.0 m/s");
});

test("visibility and temperature follow the unit setting", () => {
  assert.equal(formatVisibilityWithUnits(1609.344, true), "1.0 mi");
  assert.equal(formatVisibilityWithUnits(1500, false), "1.5 km");
  assert.equal(formatTemp(0, true), "32°F");
  assert.equal(formatTemp(-0.4, false).replace("-0", "0"), "0°C");
});

test("missing readings show a dash, not a zero", () => {
  assert.equal(formatTemp(null, false), "—");
  assert.equal(formatPercent(null), "—");
  assert.equal(degreesToCardinal(null), "—");
  assert.equal(formatSunTime(null), "—");
  assert.equal(formatSunTime("nonsense"), "—");
});

test("wind direction wraps around north", () => {
  assert.equal(degreesToCardinal(0), "N");
  assert.equal(degreesToCardinal(359), "N");
  assert.equal(degreesToCardinal(180), "S");
  assert.equal(degreesToCardinal(292.5), "WNW");
});

test("unknown weather codes still read as words", () => {
  assert.equal(conditionCodeToLabel("MostlyClear"), "Mostly clear");
  assert.equal(conditionCodeToLabel("BlowingSnow"), "Blowing snow");
});

test("golden hour in Berlin surrounds sunset on midsummer", () => {
  const hours = getGoldenBlueHours(new Date("2026-06-21T12:00:00Z"), 52.52, 13.405);
  const sunset = Date.parse("2026-06-21T19:33:00Z");
  assert.ok(hours.eveningGolden!.start.getTime() < sunset);
  assert.ok(hours.eveningGolden!.end.getTime() > sunset);
  assert.equal(
    hours.eveningBlue!.start.getTime(),
    hours.eveningGolden!.end.getTime(),
  );
});

test("there is no blue hour under the midnight sun", () => {
  const hours = getGoldenBlueHours(new Date("2026-06-21T12:00:00Z"), 69.65, 18.96);
  assert.equal(hours.eveningBlue, null);
  assert.equal(hours.morningBlue, null);
});

test("sun times of a place far away are shown in that place's own time", () => {
  const sunset = "2026-12-28T21:34:00Z";
  assert.equal(formatSunTime(sunset, true, "America/New_York"), "16:34");
  assert.equal(formatSunTime(sunset, false, "America/New_York"), "4:34 PM");
  assert.equal(formatSunTime("2026-12-28T15:00:00Z", true, "Asia/Tokyo"), "00:00");
  assert.equal(
    formatSunTime(sunset, true, "Nowhere/Unknown"),
    formatSunTime(sunset, true),
  );
});

test("long weather words get lines of their own instead of being broken", () => {
  assert.equal(linesForLongWords("Mostly cloudy"), null);
  assert.equal(linesForLongWords(""), null);
  assert.deepEqual(linesForLongWords("Thunderstorms"), ["Thunderstorms"]);
  assert.deepEqual(linesForLongWords("Гръмотевични бури"), ["Гръмотевични", "бури"]);
  assert.deepEqual(linesForLongWords("Локални силни гръмотевични бури"), [
    "Локални силни",
    "гръмотевични бури",
  ]);
});
