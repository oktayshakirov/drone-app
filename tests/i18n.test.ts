import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { CAMERA_TUTORIAL_IDS } from "./helpers/tutorialIds";
import { DEFAULT_SETTINGS } from "../src/types/settings";
import { timeOptions, weightClassOptions, windOptions } from "../src/constants/settingOptions";
import { getInfo } from "../src/constants/metricCopy";
import { regionalSettingsFor } from "../src/i18n/device";
import {
  caps,
  getLanguage,
  getTranslate,
  isLanguageCode,
  LANGUAGES,
  pickLanguage,
  setLanguage,
  subscribeToLanguage,
  t,
  TEXTS,
  type LanguageCode,
  type TextKey,
} from "../src/i18n";
import {
  degreesToCardinal,
  formatVisibilityWithUnits,
  formatWind,
} from "../src/utils/conversions";
import { conditionCodeToIcon, conditionCodeToLabel } from "../src/utils/weatherCondition";

const root = join(import.meta.dirname, "..");
const codes = LANGUAGES.map(({ id }) => id);
const keys = Object.keys(TEXTS.en) as TextKey[];
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();

afterEach(() => setLanguage("en"));

test("every language has every text, with the same values to fill in", () => {
  for (const code of codes) {
    assert.deepEqual(Object.keys(TEXTS[code]).sort(), [...keys].sort(), code);
    for (const key of keys) {
      const text: string = TEXTS[code][key];
      assert.ok(text.trim().length > 0, `${code} ${key} is empty`);
      assert.equal(placeholders(text), placeholders(TEXTS.en[key]), `${code} ${key}`);
      assert.equal(text.split("\n").length, TEXTS.en[key].split("\n").length, `${code} ${key}`);
    }
  }
});

test("no longer text was left in English", () => {
  // "Imperial" is the same word in German, Spanish and Portuguese; Polish uses N, E, S and W.
  const allowed: TextKey[] = ["units.imperial", "units.compass"];
  for (const code of codes.filter((c) => c !== "en")) {
    const same = keys.filter(
      (key) =>
        TEXTS.en[key].length > 14 &&
        TEXTS[code][key] === TEXTS.en[key] &&
        !allowed.includes(key),
    );
    assert.deepEqual(same, [], code);
  }
});

test("the app names stay as they are in every language", () => {
  for (const name of ["DronePal", "Drone Pal", "TikTok"]) {
    for (const key of keys.filter((k) => TEXTS.en[k].includes(name))) {
      // The partnership mail opens with a greeting that not every language addresses by name.
      if (key === "mail.partnerBody") continue;
      for (const code of codes) assert.ok(TEXTS[code][key].includes(name), `${code} ${key}`);
    }
  }
});

test("the phone's languages decide, in their order", () => {
  assert.equal(pickLanguage(["de-DE", "en-US"]), "de");
  assert.equal(pickLanguage(["nl-NL", "tr-TR"]), "tr");
  assert.equal(pickLanguage(["pt-PT"]), "pt-BR");
  assert.equal(pickLanguage(["es-419"]), "es");
  assert.equal(pickLanguage(["bg"]), "bg");
  assert.equal(pickLanguage(["ja-JP"]), "en");
  assert.equal(pickLanguage([]), "en");
});

test("changing the language reaches the screens, but only when it really changed", () => {
  let calls = 0;
  const stop = subscribeToLanguage(() => calls++);
  const before = getTranslate();
  setLanguage("en");
  assert.equal(calls, 0);
  setLanguage("de");
  assert.equal(calls, 1);
  assert.equal(getLanguage(), "de");
  assert.notEqual(getTranslate(), before);
  assert.equal(getTranslate(), getTranslate());
  assert.equal(t("status.caution"), "Vorsicht");
  stop();
  setLanguage("en");
  assert.equal(calls, 1);
});

test("values are filled in", () => {
  setLanguage("bg");
  assert.equal(t("age.minutes", { n: 5 }), "преди 5 мин");
  assert.equal(t("onboarding.step", { n: 1, total: 6 }), "1 от 6");
});

test("a saved language that the app does not know is refused", () => {
  assert.equal(isLanguageCode("de"), true);
  assert.equal(isLanguageCode("xx"), false);
  assert.equal(isLanguageCode(undefined), false);
  assert.equal(DEFAULT_SETTINGS.language, "auto");
});

test("numbers, units and compass follow the language", () => {
  setLanguage("de");
  assert.equal(formatWind(10, "kmh"), "36,0 km/h");
  assert.equal(degreesToCardinal(90), "O");
  setLanguage("bg");
  assert.equal(formatWind(10, "ms"), "10,0 м/с");
  assert.equal(formatVisibilityWithUnits(9500, false), "9,5 км");
  assert.equal(degreesToCardinal(180), "Ю");
  setLanguage("tr");
  assert.equal(formatWind(10, "kmh"), "36,0 km/sa");
  for (const code of codes) {
    setLanguage(code);
    assert.equal(t("units.compass").split(" ").length, 16, code);
  }
});

test("Turkish capitals keep the dot on the i", () => {
  assert.equal(caps("Kp index"), "Kp index");
  setLanguage("tr");
  assert.equal(caps("Kp indeksi"), "KP İNDEKSİ");
  assert.equal(caps("Gün batımı"), "GÜN BATIMI");
});

test("settings options are in the language, and the choices behind them never change", () => {
  setLanguage("bg");
  assert.deepEqual(
    weightClassOptions(t).map(({ label }) => label),
    ["< 250 г", "250–500 г", "500 г–1 кг", "1 кг+"],
  );
  assert.deepEqual(windOptions(t).map(({ id }) => id), ["mph", "kmh", "ms", "knots"]);
  assert.deepEqual(timeOptions(t).map(({ id }) => id), ["12h", "24h"]);
});

test("a first start takes the units of the phone's region", () => {
  assert.deepEqual(regionalSettingsFor("metric", true), {
    units: "metric",
    windUnit: "kmh",
    timeFormat: "24h",
  });
  assert.deepEqual(regionalSettingsFor("uk", true), {
    units: "metric",
    windUnit: "mph",
    timeFormat: "24h",
  });
  assert.deepEqual(regionalSettingsFor("us", false), {});
  assert.deepEqual(regionalSettingsFor(null, null), {});
});

test("weather names and icons exist for every condition Apple documents", () => {
  const documented = [
    "BlowingDust", "Clear", "Cloudy", "Foggy", "Haze", "MostlyClear", "MostlyCloudy",
    "PartlyCloudy", "Smoky", "Breezy", "Windy", "Drizzle", "HeavyRain", "IsolatedThunderstorms",
    "Rain", "SunShowers", "ScatteredThunderstorms", "StrongStorms", "Thunderstorms", "Frigid",
    "Hail", "Hot", "Flurries", "Sleet", "Snow", "SunFlurries", "WintryMix", "Blizzard",
    "BlowingSnow", "FreezingDrizzle", "FreezingRain", "HeavySnow", "Hurricane", "TropicalStorm",
  ];
  for (const code of documented) assert.ok(`weather.${code}` in TEXTS.en, code);
  assert.equal(conditionCodeToIcon("HeavySnow"), "snow");
  setLanguage("pl");
  assert.equal(conditionCodeToLabel("HeavySnow"), "Silne opady śniegu");
  assert.equal(conditionCodeToLabel("SomethingNew"), "Something new");
});

test("info windows and camera guides have their texts", () => {
  for (const metric of [
    "wind", "visibility", "cloudCover", "humidity", "precipitation", "weather",
    "sunriseSunset", "uvIndex", "kpIndex", "flightConditions",
  ]) {
    assert.ok(getInfo(metric)?.body, metric);
  }
  assert.equal(getInfo("unknown"), undefined);
  assert.equal(CAMERA_TUTORIAL_IDS.length, 15);
  for (const id of CAMERA_TUTORIAL_IDS) {
    assert.ok(`tutorials.${id}.title` in TEXTS.en, id);
    assert.ok(`tutorials.${id}.body` in TEXTS.en, id);
  }
});

test("iPhone and Android know the same languages, with every native text", () => {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const names = (text: string, pattern: RegExp) =>
    [...text.matchAll(pattern)].map((match) => match[1]).sort();
  const androidFolder = (code: LanguageCode) =>
    code === "en" ? "values" : code === "pt-BR" ? "values-pt" : `values-${code}`;
  const widget = "modules/gonogo-widget/android/src/main/res";
  const sources = [
    {
      path: (code: LanguageCode) => `ios/DronePal/${code}.lproj/InfoPlist.strings`,
      pattern: /^(\w+) = "/gm,
    },
    {
      path: (code: LanguageCode) => `ios/DronePalWidget/${code}.lproj/Localizable.strings`,
      pattern: /^"([^"]+)" = "/gm,
    },
    {
      path: (code: LanguageCode) => `${widget}/${androidFolder(code)}/strings.xml`,
      pattern: /<string name="(\w+)">/g,
    },
  ];
  for (const { path, pattern } of sources) {
    const english = names(read(path("en")), pattern);
    assert.ok(english.length > 0, path("en"));
    for (const code of codes) {
      assert.ok(existsSync(join(root, path(code))), path(code));
      assert.deepEqual(names(read(path(code)), pattern), english, path(code));
    }
  }
  const project = read("ios/DronePal.xcodeproj/project.pbxproj");
  const android = read("android/app/src/main/res/xml/locales_config.xml");
  for (const code of codes) {
    assert.ok(project.includes(`${code}.lproj/InfoPlist.strings`), code);
    assert.ok(android.includes(`android:name="${code}"`), code);
  }
});
