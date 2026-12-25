import Constants from "expo-constants";
import type { WeatherEnv } from "../api/weather";

/**
 * Weather settings from app.config.js `extra`. The app only ever talks to our own
 * proxy; the WeatherKit credentials stay on the server (see backend/).
 */
export function getWeatherEnv(): WeatherEnv | null {
  const extra = (
    Constants.expoConfig as { extra?: Record<string, string | undefined> }
  )?.extra;
  const proxyBaseUrl = extra?.weatherProxyBaseUrl?.trim() ?? "";
  if (!proxyBaseUrl) return null;

  const retryMax = Number.parseInt(extra?.weatherRetryMax ?? "3", 10);
  const requestTimeoutMs = Number.parseInt(
    extra?.weatherRequestTimeoutMs ?? "15000",
    10,
  );
  return {
    proxyBaseUrl,
    weatherDisabled:
      (extra?.weatherDisabled ?? "false").toLowerCase() === "true",
    retryMax: Number.isFinite(retryMax) ? Math.max(0, retryMax) : 3,
    requestTimeoutMs: Number.isFinite(requestTimeoutMs)
      ? Math.max(3000, requestTimeoutMs)
      : 15000,
  };
}
