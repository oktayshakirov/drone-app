import type { WeatherData } from "../types/weather";

const WEATHER_DATASETS = "currentWeather,forecastHourly,forecastDaily";
const RETRIABLE_STATUS = new Set([502, 503, 504]);
const inFlight = new Map<string, Promise<WeatherData>>();
let requestCounter = 0;

export interface WeatherEnv {
  proxyBaseUrl?: string;
  weatherDisabled?: boolean;
  retryMax?: number;
  requestTimeoutMs?: number;
}

function roundCoord(v: number): number {
  return Math.round(v * 100) / 100;
}

function safeErrorMessage(status: number, contentType: string | null): string {
  if (status === 401 || status === 403) return "Weather service authentication failed.";
  if (status === 429) return "Weather service is busy. Please try again shortly.";
  if (RETRIABLE_STATUS.has(status)) return "Weather service is temporarily unavailable.";
  if (contentType?.includes("text/html")) return "Weather service returned an unexpected response.";
  return "Weather service request failed.";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ac.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function requestProxy(
  latitude: number,
  longitude: number,
  env: WeatherEnv,
): Promise<WeatherData> {
  const base = (env.proxyBaseUrl ?? "").trim();
  if (!base) throw new Error("Weather service unavailable right now.");
  const urlObj = new URL(base);
  urlObj.searchParams.set("lat", String(latitude));
  urlObj.searchParams.set("lon", String(longitude));
  urlObj.searchParams.set("datasets", WEATHER_DATASETS);

  // Log without the coordinates: device logs should not hold the pilot's position.
  const requestId = ++requestCounter;
  const startedAt = Date.now();
  console.info(`[Weather] #${requestId} start`);
  const res = await fetchWithTimeout(
    urlObj.toString(),
    { method: "GET", headers: { Accept: "application/json" } },
    env.requestTimeoutMs ?? 15000,
  );
  console.info(
    `[Weather] #${requestId} end status=${res.status} durationMs=${Date.now() - startedAt}`,
  );
  if (!res.ok) {
    throw new Error(safeErrorMessage(res.status, res.headers.get("content-type")));
  }
  return (await res.json()) as WeatherData;
}

async function executeWithRetry(
  task: () => Promise<WeatherData>,
  maxRetries: number,
): Promise<WeatherData> {
  let attempt = 0;
  while (true) {
    try {
      return await task();
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown";
      const isRetriable =
        /temporarily unavailable|busy|aborted|abort|timed out|network request failed/i.test(
          message,
        );
      if (!isRetriable || attempt >= maxRetries) {
        if (/aborted|abort|timed out/i.test(message)) {
          throw new Error("Weather service timed out. Please try again.");
        }
        throw error;
      }
      const delay = Math.min(8000, 700 * 2 ** attempt);
      console.warn(
        `[Weather] retry attempt=${attempt + 1} delayMs=${delay} reason=${message}`,
      );
      await sleep(delay);
      attempt += 1;
    }
  }
}

/**
 * Current weather and hourly forecast for a location, through our proxy.
 * Retries transient failures and shares one request per rounded coordinate.
 */
export async function fetchWeather(
  latitude: number,
  longitude: number,
  env: WeatherEnv,
): Promise<WeatherData> {
  if (env.weatherDisabled) {
    throw new Error("Live weather is temporarily disabled.");
  }

  const key = `${roundCoord(latitude)},${roundCoord(longitude)}`;
  const existing = inFlight.get(key);
  if (existing) return existing;

  const task = executeWithRetry(
    () => requestProxy(latitude, longitude, env),
    env.retryMax ?? 3,
  );
  inFlight.set(key, task);
  try {
    return await task;
  } finally {
    inFlight.delete(key);
  }
}
