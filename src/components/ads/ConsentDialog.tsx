import React, { useState, useEffect } from "react";
import {
  AppState,
  Modal,
  View,
  Text,
  TouchableOpacity,
  Platform,
  StyleSheet,
} from "react-native";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useT } from "../../i18n/useT";
import { TRACKING_CONSENT_KEY } from "./useAdConsent";

const COLORS = {
  background: "#181818",
  text: "#f1f5f9",
  textMuted: "#94a3b8",
  highlight: "#cbd5e1",
};

/** How often to ask again when iOS skipped the question. */
const MAX_ATTEMPTS = 3;
/** Time for the previous system window to disappear completely. */
const SETTLE_MS = 600;

/**
 * iOS shows the tracking question only while the app is active and skips it silently otherwise. Right
 * after the location question the app isn't active yet.
 */
async function waitUntilActive(): Promise<void> {
  if (AppState.currentState !== "active") {
    await new Promise<void>((resolve) => {
      const subscription = AppState.addEventListener("change", (state) => {
        if (state !== "active") return;
        subscription.remove();
        resolve();
      });
    });
  }
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
}

export interface ConsentDialogProps {
  onConsentCompleted: () => void;
}

export function ConsentDialog({ onConsentCompleted }: ConsentDialogProps) {
  const t = useT();
  const [modalVisible, setModalVisible] = useState(false);

  useEffect(() => {
    if (Platform.OS === "android") {
      AsyncStorage.getItem(TRACKING_CONSENT_KEY).then((storedConsent) => {
        if (storedConsent === null) {
          setModalVisible(true);
        } else {
          onConsentCompleted();
        }
      });
      return;
    }
    // iOS: use native ATT consent only; do not show custom dialog.
    if (Platform.OS === "ios" && Constants.appOwnership !== "expo") {
      (async () => {
        try {
          const {
            getTrackingPermissionsAsync,
            requestTrackingPermissionsAsync,
          } = await import("expo-tracking-transparency");
          let { status } = await getTrackingPermissionsAsync();
          for (let i = 0; i < MAX_ATTEMPTS && status === "undetermined"; i++) {
            await waitUntilActive();
            ({ status } = await requestTrackingPermissionsAsync());
          }
          await AsyncStorage.setItem(
            TRACKING_CONSENT_KEY,
            status === "granted" ? "granted" : "denied",
          );
        } catch {
          // Module or ATT unavailable; proceed without storing.
        }
        onConsentCompleted();
      })();
    } else {
      onConsentCompleted();
    }
  }, [onConsentCompleted]);

  const handleAllow = async () => {
    await AsyncStorage.setItem(TRACKING_CONSENT_KEY, "granted");
    setModalVisible(false);
    onConsentCompleted();
  };

  const handleDontAllow = async () => {
    await AsyncStorage.setItem(TRACKING_CONSENT_KEY, "denied");
    setModalVisible(false);
    onConsentCompleted();
  };

  if (Platform.OS !== "android") {
    return null;
  }

  return (
    <Modal
      visible={modalVisible}
      transparent
      animationType="slide"
      onRequestClose={() => setModalVisible(false)}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          <Text style={styles.title}>{t("consent.title")}</Text>
          <Text style={styles.intro}>
            {t("consent.intro")}
          </Text>

          <View style={styles.listBlock}>
            <Text style={styles.bullet}>{t("consent.item")}</Text>
          </View>

          <Text style={styles.disclaimer}>
            {t("consent.note")}
          </Text>

          <View style={styles.buttonContainer}>
            <TouchableOpacity
              onPress={handleDontAllow}
              style={styles.button}
            >
              <Text style={styles.buttonText}>{t("consent.deny")}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={handleAllow} style={styles.button}>
              <Text style={[styles.buttonText, styles.agreeButton]}>
                {t("consent.allow")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(0, 0, 0, 0.6)",
  },
  modalContainer: {
    width: "86%",
    maxWidth: 340,
    backgroundColor: COLORS.background,
    padding: 24,
    borderRadius: 14,
    elevation: 5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: COLORS.text,
    textAlign: "center",
    marginBottom: 12,
  },
  intro: {
    fontSize: 15,
    color: COLORS.textMuted,
    lineHeight: 22,
    marginBottom: 16,
  },
  listBlock: {
    marginBottom: 16,
    paddingLeft: 4,
  },
  bullet: {
    fontSize: 15,
    color: COLORS.text,
    lineHeight: 24,
    marginBottom: 2,
  },
  dataNote: {
    fontSize: 14,
    color: COLORS.textMuted,
    lineHeight: 20,
    marginBottom: 14,
  },
  disclaimer: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 19,
    fontStyle: "italic",
    marginBottom: 20,
  },
  buttonContainer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  button: {
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  buttonText: {
    fontSize: 16,
    color: COLORS.highlight,
  },
  agreeButton: {
    fontWeight: "600",
  },
});
