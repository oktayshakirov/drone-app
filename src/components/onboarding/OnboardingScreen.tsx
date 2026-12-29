import React, { useEffect } from "react";
import {
  BackHandler,
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Pressable,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { useOnboarding } from "../../contexts/OnboardingContext";
import { useSettings } from "../../contexts/SettingsContext";
import {
  timeOptions,
  unitOptions,
  weightClassOptions,
  windOptions,
} from "../../constants/settingOptions";
import { useT } from "../../i18n/useT";
import { OptionList } from "../ui/OptionList";

const ACCENT = "#FFC682";
const STATUS_GREEN_COLOR = "#22c55e";
const STATUS_YELLOW_COLOR = "#eab308";
const STATUS_RED_COLOR = "#ef4444";
/** Below this height the pages are set tighter, so that nothing ends up under the dots. */
const SHORT_SCREEN = 700;

function getStepIcon(stepId: string): keyof typeof Ionicons.glyphMap {
  switch (stepId) {
    case "go-n-go":
      return "flag-outline";
    case "forecast-map":
      return "map";
    case "weight":
      return "scale-outline";
    case "preferences":
      return "options-outline";
    case "done":
      return "rocket-outline";
    default:
      return "airplane";
  }
}

export function OnboardingScreen() {
  const t = useT();
  const {
    isOnboardingActive,
    currentStep,
    totalSteps,
    nextStep,
    previousStep,
    completeOnboarding,
    skipOnboarding,
    getCurrentStepData,
  } = useOnboarding();
  const {
    settings,
    setUnits,
    setWindUnit,
    setTimeFormat,
    setDroneWeightClass,
  } = useSettings();

  const stepData = getCurrentStepData();
  const isShort = useWindowDimensions().height < SHORT_SCREEN;

  // Android's back button goes to the page before; on the first page it leaves the app as usual.
  const canGoBack = isOnboardingActive && currentStep > 0;
  useEffect(() => {
    if (!canGoBack) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      previousStep();
      return true;
    });
    return () => subscription.remove();
  }, [canGoBack, previousStep]);

  if (!isOnboardingActive || !stepData) return null;

  const isFirstStep = currentStep === 0;
  const isLastStep = currentStep === totalSteps - 1;
  const isSettingsStep = stepData.type !== "feature";

  const handleNext = () => {
    if (isLastStep) completeOnboarding();
    else nextStep();
  };

  return (
    <View style={styles.overlay}>
      <StatusBar style="light" />
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={skipOnboarding}
            style={styles.skipButton}
            hitSlop={12}
          >
            <Text style={styles.skipText}>{t("onboarding.skip")}</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            stepData.id === "done" && styles.scrollContentCentered,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {stepData.type !== "preferences" && (
            <View style={[styles.iconContainer, isShort && styles.iconContainerShort]}>
              {stepData.id === "welcome" ? (
                <Image
                  source={require("../../../assets/splash-icon.png")}
                  style={[styles.splashIcon, isShort && styles.splashIconShort]}
                  resizeMode="contain"
                />
              ) : (
                <Ionicons
                  name={getStepIcon(stepData.id)}
                  size={isShort ? 56 : 80}
                  color={ACCENT}
                />
              )}
            </View>
          )}

          <Text style={styles.title}>{t(stepData.title)}</Text>
          {stepData.description ? (
            <Text style={[styles.description, isShort && styles.descriptionShort]}>
              {t(stepData.description)}
            </Text>
          ) : null}

          {stepData.id === "go-n-go" && (
            <View style={styles.statusIndicators}>
              <View style={styles.statusIndicatorItem}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: STATUS_GREEN_COLOR },
                  ]}
                />
                <Text style={styles.statusLabel}>{t("status.go")}</Text>
                <Text style={styles.statusSublabel}>{t("onboarding.safeToFly")}</Text>
              </View>
              <View style={styles.statusIndicatorItem}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: STATUS_YELLOW_COLOR },
                  ]}
                />
                <Text style={styles.statusLabel}>{t("status.caution")}</Text>
                <Text style={styles.statusSublabel}>{t("onboarding.checkFirst")}</Text>
              </View>
              <View style={styles.statusIndicatorItem}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: STATUS_RED_COLOR },
                  ]}
                />
                <Text style={styles.statusLabel}>{t("status.noGo")}</Text>
                <Text style={styles.statusSublabel}>{t("onboarding.doNotFly")}</Text>
              </View>
            </View>
          )}

          {stepData.id === "forecast-map" && (
            <View style={styles.noFlyVisual}>
              <View style={styles.noFlyZoneItem}>
                <View
                  style={[
                    styles.noFlyBubble,
                    { backgroundColor: "rgba(239, 68, 68, 0.35)" },
                  ]}
                >
                  <Text style={styles.noFlyEmoji}>✈️</Text>
                </View>
                <Text style={styles.noFlyZoneLabel}>{t("onboarding.airports")}</Text>
                <Text style={styles.noFlyZoneSublabel}>{t("onboarding.restricted")}</Text>
              </View>
              <View style={styles.noFlyZoneItem}>
                <View
                  style={[
                    styles.noFlyBubble,
                    { backgroundColor: "rgba(236, 72, 153, 0.35)" },
                  ]}
                >
                  <Text style={styles.noFlyEmoji}>🚁</Text>
                </View>
                <Text style={styles.noFlyZoneLabel}>{t("onboarding.heliports")}</Text>
                <Text style={styles.noFlyZoneSublabel}>{t("onboarding.restricted")}</Text>
              </View>
              <View style={styles.noFlyZoneItem}>
                <View
                  style={[
                    styles.noFlyBubble,
                    { backgroundColor: "rgba(234, 179, 8, 0.35)" },
                  ]}
                >
                  <Text style={styles.noFlyEmoji}>⚠️</Text>
                </View>
                <Text style={styles.noFlyZoneLabel}>{t("status.caution")}</Text>
                <Text style={styles.noFlyZoneSublabel}>{t("onboarding.checkRules")}</Text>
              </View>
            </View>
          )}

          {stepData.type === "weightClass" && (
            <View style={styles.pickerBlock}>
              <OptionList
                options={weightClassOptions(t)}
                value={settings.droneWeightClass}
                onSelect={setDroneWeightClass}
                getKey={(id) => id}
              />
            </View>
          )}

          {stepData.type === "preferences" && (
            <View style={styles.preferencesBlock}>
              <Text style={styles.preferencesLabel}>{t("settings.units")}</Text>
              <OptionList
                options={unitOptions(t)}
                value={settings.units}
                onSelect={setUnits}
                getKey={(id) => id}
              />
              <Text style={styles.preferencesLabel}>{t("breakdown.windSpeed")}</Text>
              <OptionList
                options={windOptions(t)}
                value={settings.windUnit}
                onSelect={setWindUnit}
                getKey={(id) => id}
              />
              <Text style={styles.preferencesLabel}>{t("settings.timeFormat")}</Text>
              <OptionList
                options={timeOptions(t)}
                value={settings.timeFormat}
                onSelect={setTimeFormat}
                getKey={(id) => id}
              />
            </View>
          )}
        </ScrollView>

        <View style={styles.dots}>
          {Array.from({ length: totalSteps }, (_, i) => (
            <View
              key={i}
              style={[styles.dot, i === currentStep && styles.dotActive]}
            />
          ))}
        </View>

        <View style={styles.footer}>
          {!isFirstStep && (
            <TouchableOpacity
              onPress={previousStep}
              style={styles.backButton}
              activeOpacity={0.8}
            >
              <Ionicons name="chevron-back" size={24} color="#94a3b8" />
              <Text style={styles.backText}>{t("onboarding.back")}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={handleNext}
            style={[
              styles.primaryButton,
              isFirstStep && styles.primaryButtonFull,
            ]}
            activeOpacity={0.8}
          >
            <Text style={styles.primaryButtonText}>
              {isLastStep ? t("onboarding.getStarted") : t("onboarding.next")}
            </Text>
            {!isLastStep && (
              <Ionicons name="chevron-forward" size={20} color="#000" />
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.stepCounter}>
          {t("onboarding.step", { n: currentStep + 1, total: totalSteps })}
        </Text>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#000000",
    zIndex: 10000,
  },
  container: {
    flex: 1,
    backgroundColor: "#000000",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  skipButton: {
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  skipText: {
    color: "#94a3b8",
    fontSize: 16,
    fontWeight: "500",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  scrollContentCentered: {
    flexGrow: 1,
    justifyContent: "center",
  },
  iconContainer: {
    alignItems: "center",
    marginBottom: 32,
  },
  iconContainerShort: {
    marginBottom: 16,
  },
  splashIcon: {
    width: 200,
    height: 200,
  },
  splashIconShort: {
    width: 150,
    height: 150,
  },
  title: {
    fontSize: 26,
    fontWeight: "700",
    color: "#fff",
    textAlign: "center",
    marginBottom: 12,
    paddingHorizontal: 8,
  },
  description: {
    fontSize: 18,
    color: "#94a3b8",
    textAlign: "center",
    lineHeight: 27,
    marginBottom: 28,
    paddingHorizontal: 4,
  },
  descriptionShort: {
    fontSize: 16,
    lineHeight: 23,
    marginBottom: 20,
  },
  statusIndicators: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "flex-start",
    gap: 20,
    marginBottom: 32,
    paddingHorizontal: 8,
  },
  statusIndicatorItem: {
    flex: 1,
    alignItems: "center",
    maxWidth: 100,
  },
  statusDot: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginBottom: 10,
  },
  statusLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: "#f1f5f9",
    marginBottom: 2,
    textAlign: "center",
  },
  statusSublabel: {
    fontSize: 12,
    color: "#94a3b8",
    textAlign: "center",
  },
  noFlyVisual: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "flex-start",
    gap: 20,
    marginBottom: 32,
    paddingHorizontal: 8,
  },
  noFlyZoneItem: {
    flex: 1,
    alignItems: "center",
    maxWidth: 100,
  },
  noFlyBubble: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 10,
  },
  noFlyEmoji: {
    fontSize: 26,
  },
  noFlyZoneLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#f1f5f9",
    marginBottom: 2,
    textAlign: "center",
  },
  noFlyZoneSublabel: {
    fontSize: 11,
    color: "#94a3b8",
    textAlign: "center",
  },
  preferencesBlock: {
    marginBottom: 24,
    gap: 16,
  },
  preferencesLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#94a3b8",
    marginBottom: 6,
    marginTop: 4,
  },
  pickerBlock: {
    marginBottom: 24,
  },
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    marginBottom: 24,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#334155",
  },
  dotActive: {
    width: 24,
    backgroundColor: ACCENT,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 24,
    paddingBottom: 12,
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 4,
  },
  backText: {
    color: "#94a3b8",
    fontSize: 16,
    fontWeight: "500",
  },
  primaryButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: ACCENT,
  },
  primaryButtonFull: {
    flex: 1,
  },
  primaryButtonText: {
    color: "#000",
    fontSize: 17,
    fontWeight: "600",
  },
  stepCounter: {
    textAlign: "center",
    color: "#64748b",
    fontSize: 13,
    marginBottom: 16,
  },
});
