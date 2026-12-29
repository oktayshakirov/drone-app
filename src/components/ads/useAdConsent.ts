import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const TRACKING_CONSENT_KEY = "trackingConsent";

/** Reads stored consent; until a consent UI exists, ads use non-personalized by default. */
export function useAdConsent() {
  const [consent, setConsent] = useState<"granted" | "denied" | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(TRACKING_CONSENT_KEY).then((stored) => {
      setConsent((stored as "granted" | "denied" | null) ?? null);
    });
  }, []);

  return {
    consent,
    requestNonPersonalizedAdsOnly: consent !== "granted",
  };
}

/** The user's answer to the ads question, and a way to change it later in the settings. */
export function useAdsChoice() {
  /** Null until the question has been answered. */
  const [personalized, setPersonalized] = useState<boolean | null>(null);
  /** Goes up with every answer: the banner starts again and follows it. */
  const [version, setVersion] = useState(0);

  const reload = useCallback(async () => {
    const stored = await AsyncStorage.getItem(TRACKING_CONSENT_KEY).catch(() => null);
    setPersonalized(stored == null ? null : stored === "granted");
    setVersion((n) => n + 1);
  }, []);

  const choose = useCallback(
    async (allowed: boolean) => {
      await AsyncStorage.setItem(TRACKING_CONSENT_KEY, allowed ? "granted" : "denied");
      await reload();
    },
    [reload],
  );

  return { personalized, version, reload, choose };
}
