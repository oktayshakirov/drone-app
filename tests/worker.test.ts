import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import worker from "../backend/src/index";

let privateKey = "";
before(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const der = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  privateKey = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(der).toString("base64")}\n-----END PRIVATE KEY-----`;
});
afterEach(() => mock.restoreAll());

function setup(cached?: { ageSeconds: number; weather: unknown }) {
  const store = new Map<string, string>();
  const env = {
    WEATHERKIT_TEAM_ID: "TEAM",
    WEATHERKIT_SERVICE_ID: "SERVICE",
    WEATHERKIT_KEY_ID: "KEY",
    WEATHERKIT_PRIVATE_KEY: privateKey,
    WEATHER_CACHE: {
      get: async (key: string) => {
        if (cached && key.startsWith("wx:")) {
          return { fetchedAt: Date.now() - cached.ageSeconds * 1000, weather: cached.weather };
        }
        const hit = store.get(key);
        return hit ? JSON.parse(hit) : null;
      },
      put: async (key: string, value: string) => void store.set(key, value),
    },
  };
  const get = (path: string) =>
    worker.fetch(new Request(`https://proxy.test${path}`), env as never);
  return { get, store };
}

const apple = {
  currentWeather: { windSpeed: 36, cloudCover: 0.5, humidity: 0.4 },
  forecastHourly: { hours: [{ forecastStart: "2026-06-21T10:00:00Z", conditionCode: "Rain", windSpeed: 18, precipitationChance: 0.2 }] },
  forecastDaily: { days: [{ sunrise: "2026-06-21T02:43:00Z", sunset: "2026-06-21T19:33:00Z" }] },
};

test("converts Apple's units to what the app shows", async () => {
  mock.method(globalThis, "fetch", async () => Response.json(apple));
  const { get } = setup();
  const body = (await (await get("/weather?lat=52.5&lon=13.4")).json()) as any;
  assert.equal(body.current.wind.speedMps, 10);
  assert.equal(body.current.wind.gustMps, null);
  assert.equal(body.current.cloudCoverPercent, 50);
  assert.equal(body.current.precipitationChancePercent, 20);
  assert.equal(body.current.sunset, "2026-06-21T19:33:00Z");
  assert.equal(body.hourly[0].windSpeedMps, 5);
  assert.equal(body.hourly[0].conditionCode, "Rain");
});

test("two pilots at the same spot both get an answer", async () => {
  mock.method(globalThis, "fetch", async () => Response.json(apple));
  const { get } = setup();
  const answers = await Promise.all([
    get("/weather?lat=52.5&lon=13.4"),
    get("/weather?lat=52.5&lon=13.4"),
  ]);
  const bodies = await Promise.all(answers.map((r) => r.json()));
  assert.deepEqual(bodies[0], bodies[1]);
});

test("a fresh cache entry saves the paid request", async () => {
  const call = mock.method(globalThis, "fetch", async () => Response.json(apple));
  const { get } = setup({ ageSeconds: 60, weather: { cached: true } });
  assert.deepEqual(await (await get("/weather?lat=1&lon=1")).json(), { cached: true });
  assert.equal(call.mock.callCount(), 0);
});

test("old weather beats no weather when Apple is down", async () => {
  mock.method(globalThis, "fetch", async () => new Response("", { status: 503 }));
  const stale = setup({ ageSeconds: 3600, weather: { cached: true } });
  assert.deepEqual(await (await stale.get("/weather?lat=1&lon=1")).json(), { cached: true });
  assert.equal((await setup().get("/weather?lat=1&lon=1")).status, 502);
});

test("bad positions and unknown datasets never reach Apple", async () => {
  const call = mock.method(globalThis, "fetch", async () => Response.json(apple));
  const { get } = setup();
  for (const path of [
    "/weather",
    "/weather?lat=abc&lon=1",
    "/weather?lat=91&lon=1",
    "/weather?lat=1&lon=1&datasets=forecastNextHour",
  ]) {
    assert.equal((await get(path)).status, 400, path);
  }
  assert.equal((await get("/other")).status, 404);
  assert.equal(call.mock.callCount(), 0);
});

test("airports come from the next server when the first one fails", async () => {
  let calls = 0;
  mock.method(globalThis, "fetch", async () =>
    ++calls === 1
      ? new Response("", { status: 504 })
      : Response.json({
          elements: [
            { lat: 52.36, lon: 13.5, tags: { aeroway: "aerodrome", iata: "BER", name: "Berlin" } },
            { center: { lat: 52.4, lon: 13.1 }, tags: { aeroway: "helipad" } },
            { tags: { aeroway: "helipad" } },
          ],
        }),
  );
  const { get } = setup();
  const list = (await (await get("/airports?lat=52.5&lon=13.4")).json()) as any[];
  assert.deepEqual(list.map((a) => a.type), ["medium_airport", "heliport"]);
});
