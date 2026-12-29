import assert from "node:assert/strict";
import { test } from "node:test";
import {
  WEIGHT_CLASS_OPTIONS,
  getThresholdsForWeightClass,
} from "../src/constants/droneThresholds";
import { en } from "../src/i18n/texts/en";
import type { CurrentWeatherSummary, HourlyForecastItem } from "../src/types/weather";
import {
  evaluateSafety,
  findNextGoTime,
  getConditionBreakdown,
} from "../src/utils/goNoGo";
import { conditionCodeToIcon } from "../src/utils/weatherCondition";

const mph = (value: number) => value / 2.23694;
const small = getThresholdsForWeightClass("sub250");

function weather(change: Partial<CurrentWeatherSummary> = {}): CurrentWeatherSummary {
  return {
    conditionCode: "Clear",
    wind: { speedMps: mph(5), gustMps: mph(8), directionDegrees: 90 },
    visibilityMeters: 10000,
    cloudCoverPercent: 10,
    temperatureCelsius: 18,
    humidityPercent: 50,
    dewPointCelsius: null,
    pressureHpa: 1015,
    uvIndex: 3,
    precipitationChancePercent: 0,
    precipitationType: null,
    sunrise: null,
    sunset: null,
    kpIndex: 2,
    ...change,
  };
}

const wind = (speed: number, gust: number | null) => ({
  speedMps: mph(speed),
  gustMps: gust == null ? null : mph(gust),
  directionDegrees: null,
});

test("a calm, clear day is a go", () => {
  assert.equal(evaluateSafety(weather(), small), "green");
});

test("strong gusts, bad visibility and a geomagnetic storm are each a no-go", () => {
  assert.equal(evaluateSafety(weather({ wind: wind(5, 19) }), small), "red");
  assert.equal(evaluateSafety(weather({ visibilityMeters: 999 }), small), "red");
  assert.equal(evaluateSafety(weather({ kpIndex: 7 }), small), "red");
});

test("steady wind, likely rain, Kp 5 and strong sun are each a caution", () => {
  assert.equal(evaluateSafety(weather({ wind: wind(11, 12) }), small), "yellow");
  assert.equal(evaluateSafety(weather({ precipitationChancePercent: 31 }), small), "yellow");
  assert.equal(evaluateSafety(weather({ kpIndex: 5 }), small), "yellow");
  assert.equal(evaluateSafety(weather({ uvIndex: 8 }), small), "yellow");
});

test("rain or snow right now is a caution, even when the chance of rain is low", () => {
  for (const code of ["Drizzle", "Rain", "SunShowers", "Sleet", "WintryMix", "Flurries", "SunFlurries", "Snow"]) {
    const now = weather({ conditionCode: code, precipitationChancePercent: 10 });
    assert.equal(evaluateSafety(now, small), "yellow", code);
  }
});

test("heavy rain, ice, hail and storms are a no-go for every drone", () => {
  for (const code of [
    "HeavyRain", "FreezingDrizzle", "FreezingRain", "HeavySnow", "BlowingSnow", "Blizzard", "Hail",
    "Thunderstorms", "IsolatedThunderstorms", "ScatteredThunderstorms", "StrongStorms",
    "TropicalStorm", "Hurricane",
  ]) {
    const now = weather({ conditionCode: code, precipitationChancePercent: 0 });
    for (const { thresholds } of WEIGHT_CLASS_OPTIONS) {
      assert.equal(evaluateSafety(now, thresholds), "red", code);
    }
  }
});

test("every kind of weather with rain, snow or storms in its icon has a rule", () => {
  const codes = Object.keys(en)
    .filter((key) => key.startsWith("weather."))
    .map((key) => key.slice("weather.".length));
  assert.ok(codes.length > 30);
  for (const code of codes) {
    const wet = ["rainy", "snow", "thunderstorm"].includes(conditionCodeToIcon(code));
    const status = evaluateSafety(weather({ conditionCode: code }), small);
    // "Frigid" has the snow icon, but it only means very cold.
    assert.equal(status !== "green", wet && code !== "Frigid", code);
  }
  assert.equal(evaluateSafety(weather({ conditionCode: null }), small), "green");
  assert.equal(evaluateSafety(weather({ conditionCode: "SomethingNew" }), small), "green");
});

test("the weather line says why", () => {
  const line = (code: string) =>
    getConditionBreakdown(weather({ conditionCode: code }), small, {
      useImperial: false,
      windUnit: "kmh",
    })[0];
  assert.deepEqual(
    [line("HeavyRain").value, line("HeavyRain").status, line("HeavyRain").detail],
    ["Heavy rain", "red", "No-go in severe weather"],
  );
  assert.equal(line("Rain").detail, "Caution in rain or snow");
  assert.equal(line("Clear").status, "green");
});

test("a no-go wins over a caution", () => {
  const both = weather({ uvIndex: 9, wind: wind(11, 25) });
  assert.equal(evaluateSafety(both, small), "red");
});

test("without a gust reading the steady wind counts as the gust", () => {
  assert.equal(evaluateSafety(weather({ wind: wind(19, null) }), small), "red");
});

test("heavier drones tolerate at least as much wind as lighter ones", () => {
  for (let i = 1; i < WEIGHT_CLASS_OPTIONS.length; i += 1) {
    const lighter = WEIGHT_CLASS_OPTIONS[i - 1]!.thresholds;
    const heavier = WEIGHT_CLASS_OPTIONS[i]!.thresholds;
    assert.ok(heavier.windGustMphRed >= lighter.windGustMphRed);
    assert.ok(heavier.windSpeedMphYellow >= lighter.windSpeedMphYellow);
  }
});

test("the breakdown never disagrees with the overall verdict", () => {
  const order = { green: 0, yellow: 1, red: 2 };
  const cases = [
    weather(),
    weather({ wind: wind(11, 12) }),
    weather({ wind: wind(5, 30) }),
    weather({ kpIndex: 6, uvIndex: 9 }),
    weather({ visibilityMeters: 200, precipitationChancePercent: 90 }),
    weather({ conditionCode: "Rain" }),
    weather({ conditionCode: "Thunderstorms", wind: wind(11, 12) }),
  ];
  for (const current of cases) {
    const worst = getConditionBreakdown(current, small, {
      useImperial: false,
      windUnit: "kmh",
    }).reduce((a, b) => (order[b.status] > order[a.status] ? b : a));
    assert.equal(worst.status, evaluateSafety(current, small));
  }
});

test("the next go time is the first future hour that is green", () => {
  const hour = (offset: number, gust: number): HourlyForecastItem => ({
    date: new Date(Date.now() + offset * 3600_000).toISOString(),
    windSpeedMps: mph(5),
    windGustMps: mph(gust),
    windDirectionDegrees: null,
    cloudCoverPercent: null,
    precipitationChancePercent: 0,
    temperatureCelsius: null,
  });
  const good = hour(3, 10);
  const found = findNextGoTime([hour(-1, 5), hour(1, 30), hour(2, 25), good], small);
  assert.equal(found?.toISOString(), good.date);
  assert.equal(findNextGoTime([hour(1, 30)], small), null);
  // An hour with rain or storms is skipped, whatever its chance of rain says.
  const rain = { ...hour(1, 10), conditionCode: "Rain" };
  assert.equal(findNextGoTime([rain, good], small)?.toISOString(), good.date);
  assert.equal(findNextGoTime([{ ...good, date: "not a date" }], small), null);
});

test("a value nobody delivered is not listed as a good one", () => {
  const breakdown = getConditionBreakdown(
    weather({
      kpIndex: null,
      uvIndex: null,
      visibilityMeters: null,
      precipitationChancePercent: null,
    }),
    small,
    { useImperial: false, windUnit: "kmh" },
  );
  const value = (id: string) => breakdown.find((item) => item.id === id)?.value;
  for (const id of ["kpIndex", "uvIndex", "visibility", "precipitation"]) {
    assert.equal(value(id), "—", id);
  }
  assert.equal(value("weather"), "Clear");
});
