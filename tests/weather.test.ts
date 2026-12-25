import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { fetchWeather } from "../src/api/weather";

const env = { proxyBaseUrl: "https://proxy.test/weather", retryMax: 0 };
const ok = () => Response.json({ current: {}, hourly: [] });

beforeEach(() => {
  mock.method(console, "info", () => {});
  mock.method(console, "warn", () => {});
});
afterEach(() => mock.restoreAll());

test("asks the proxy for the position", async () => {
  const call = mock.method(globalThis, "fetch", async () => ok());
  await fetchWeather(52.52, 13.4, env);
  const url = new URL(String(call.mock.calls[0]!.arguments[0]));
  assert.equal(url.origin, "https://proxy.test");
  assert.equal(url.searchParams.get("lat"), "52.52");
});

test("two screens asking for the same place share one request", async () => {
  const call = mock.method(globalThis, "fetch", async () => ok());
  const [a, b] = await Promise.all([
    fetchWeather(52.521, 13.401, env),
    fetchWeather(52.522, 13.402, env),
  ]);
  assert.equal(call.mock.callCount(), 1);
  assert.equal(a, b);
});

test("a short outage is retried", async () => {
  let calls = 0;
  mock.method(globalThis, "fetch", async () =>
    ++calls === 1 ? new Response("", { status: 503 }) : ok(),
  );
  await fetchWeather(10, 10, { ...env, retryMax: 1 });
  assert.equal(calls, 2);
});

test("a refused request is not retried and says so in plain words", async () => {
  const call = mock.method(globalThis, "fetch", async () => new Response("", { status: 403 }));
  await assert.rejects(
    fetchWeather(20, 20, { ...env, retryMax: 3 }),
    /authentication failed/,
  );
  assert.equal(call.mock.callCount(), 1);
});

test("the kill switch stops every request", async () => {
  const call = mock.method(globalThis, "fetch", async () => ok());
  await assert.rejects(fetchWeather(30, 30, { ...env, weatherDisabled: true }));
  assert.equal(call.mock.callCount(), 0);
});
