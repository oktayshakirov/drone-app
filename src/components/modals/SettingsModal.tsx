import React from "react";
import {
  Modal,
  View,
  Text,
  Pressable,
  ScrollView,
  Linking,
  Alert,
  Platform,
  ActionSheetIOS,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import * as MailComposer from "expo-mail-composer";
import * as StoreReview from "expo-store-review";
import Constants from "expo-constants";
import * as Device from "expo-device";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import type { CustomerInfo } from "react-native-purchases";
import type {
  Settings,
  Units,
  WindUnit,
  TimeFormat,
} from "../../types/settings";
import type { WeightClassId } from "../../constants/droneThresholds";
import {
  timeOptions,
  unitOptions,
  weightClassOptions,
  windOptions,
} from "../../constants/settingOptions";
import { ENTITLEMENT_PRO } from "../../constants/revenueCat";
import { OptionList } from "../ui/OptionList";
import { LanguagePicker } from "../ui/LanguagePicker";
import { caps, getLanguage, t, type LanguageSetting } from "../../i18n";
import { useT } from "../../i18n/useT";

type ProPlan = "lifetime" | "monthly" | "pro";

function getProPlan(customerInfo: CustomerInfo | null): ProPlan {
  const entitlement = customerInfo?.entitlements?.active?.[ENTITLEMENT_PRO];
  const id = (entitlement as { productIdentifier?: string } | undefined)
    ?.productIdentifier;
  return id === "lifetime" || id === "monthly" ? id : "pro";
}

const CONTACT_EMAIL = "drone-pal@oktayshakirov.com";
const TIKTOK_URL = "https://www.tiktok.com/@drone.pal";
const APP_VERSION = Constants.expoConfig?.version ?? "—";

const APP_STORE_ID = "6760303630";
const ANDROID_PACKAGE = "com.shadev.dronepal";
const RATED_FLAG_KEY = "dronepal_hasRequestedReview";

/** Opens the public store listing where the user can read or leave a review. */
function openStoreListing() {
  const url =
    Platform.OS === "ios"
      ? `https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`
      : `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;
  Linking.openURL(url).catch(() => undefined);
}

interface MailOption {
  name: string;
  open: () => Promise<void>;
}

/** Opens the user's default mail handler (or, on Android, the system chooser). */
function openMailto(subject: string, body: string): Promise<void> {
  const mailto = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    subject,
  )}&body=${encodeURIComponent(body)}`;
  return Linking.openURL(mailto);
}

/** Last resort when no mail app exists: let the user copy our address. */
function showCopyAddressFallback() {
  Alert.alert(
    t("mail.noAppTitle"),
    t("mail.noAppBody", { email: CONTACT_EMAIL }),
    [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("mail.copyAddress"),
        onPress: () => {
          Clipboard.setStringAsync(CONTACT_EMAIL).catch(() => undefined);
        },
      },
    ],
  );
}

async function sendMail(subject: string, body: string) {
  // Android resolves mailto: to its own app chooser (incl. Gmail), so there's
  // nothing to detect — just open it.
  if (Platform.OS !== "ios") {
    try {
      await openMailto(subject, body);
    } catch {
      showCopyAddressFallback();
    }
    return;
  }

  // iOS: detect installed mail apps, with Gmail prioritized first.
  const enc = (s: string) => encodeURIComponent(s);
  const options: MailOption[] = [];

  // Gmail — note the three-slash "/co" compose path required by the app.
  const gmailUrl = `googlegmail:///co?to=${CONTACT_EMAIL}&subject=${enc(
    subject,
  )}&body=${enc(body)}`;
  try {
    if (await Linking.canOpenURL(gmailUrl)) {
      options.push({ name: "Gmail", open: () => Linking.openURL(gmailUrl) });
    }
  } catch {
    // Ignore detection failure.
  }

  // Outlook
  const outlookUrl = `ms-outlook://compose?to=${CONTACT_EMAIL}&subject=${enc(
    subject,
  )}&body=${enc(body)}`;
  try {
    if (await Linking.canOpenURL(outlookUrl)) {
      options.push({ name: "Outlook", open: () => Linking.openURL(outlookUrl) });
    }
  } catch {
    // Ignore detection failure.
  }

  // Apple Mail — only when an account is configured (so Send actually works).
  try {
    if (await MailComposer.isAvailableAsync()) {
      options.push({
        name: "Apple Mail",
        open: async () => {
          await MailComposer.composeAsync({
            recipients: [CONTACT_EMAIL],
            subject,
            body,
          });
        },
      });
    }
  } catch {
    // Ignore detection failure.
  }

  // No mail app detected: try the default handler, then copy-address fallback.
  if (options.length === 0) {
    try {
      await openMailto(subject, body);
    } catch {
      showCopyAddressFallback();
    }
    return;
  }

  // Exactly one app: open it directly, no need to ask.
  if (options.length === 1) {
    await options[0].open();
    return;
  }

  // Several apps: ask the user which one to use (Gmail listed first).
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title: t("mail.sendWith"),
      options: [...options.map((o) => o.name), t("common.cancel")],
      cancelButtonIndex: options.length,
    },
    (index) => {
      if (index < options.length) {
        options[index].open().catch(() => showCopyAddressFallback());
      }
    },
  );
}

function handleBugReport() {
  const deviceModel = Device.modelName ?? "Unknown device";
  const osVersion = `${Device.osName ?? Platform.OS} ${Device.osVersion ?? ""}`.trim();
  sendMail(
    `[Bug Report] DronePal`,
    `${t("mail.bugBody")}--- App info ---\nVersion: ${APP_VERSION}\nDevice: ${deviceModel}\nOS: ${osVersion}\nLanguage: ${getLanguage()}\n`,
  );
}

function handleFeatureRequest() {
  sendMail(
    `[Feature Request] DronePal`,
    t("mail.featureBody"),
  );
}

function handlePartnership() {
  sendMail(
    "[Partnership] DronePal",
    t("mail.partnerBody"),
  );
}

async function handleRateApp() {
  // The native in-app review prompt is silent and rate-limited by the OS: it
  // resolves successfully even when nothing is shown (e.g. the user already
  // rated or the yearly cap is hit), and there is no API to detect that.
  // So we only use it the first time, then fall back to the store listing,
  // which always works and shows the user their existing review if any.
  let alreadyRequested = false;
  try {
    alreadyRequested = (await AsyncStorage.getItem(RATED_FLAG_KEY)) === "1";
  } catch {
    // Treat storage failure as "not requested yet".
  }

  const canPrompt = !alreadyRequested && (await StoreReview.isAvailableAsync());

  if (canPrompt) {
    try {
      await StoreReview.requestReview();
      await AsyncStorage.setItem(RATED_FLAG_KEY, "1");
    } catch {
      openStoreListing();
    }
    return;
  }

  // Already prompted before (or native prompt unavailable): give clear feedback
  // and a reliable way to reach the listing.
  Alert.alert(
    t("mail.rateTitle"),
    t("mail.rateBody"),
    [
      { text: t("mail.notNow"), style: "cancel" },
      { text: t("mail.openStore"), onPress: openStoreListing },
    ],
  );
}

function handleTikTok() {
  Linking.openURL(TIKTOK_URL);
}

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
  settings: Settings;
  setUnits: (u: Units) => void;
  setWindUnit: (u: WindUnit) => void;
  setTimeFormat: (t: TimeFormat) => void;
  setCompassEnabled: (enabled: boolean) => void;
  setDroneWeightClass: (id: WeightClassId) => void;
  setLanguage: (language: LanguageSetting) => void;
  /** The answer to the ads question, null while it is open. */
  personalAds?: boolean | null;
  setPersonalAds?: (allowed: boolean) => void;
  showDevProToggle?: boolean;
  devProEnabled?: boolean;
  setDevProEnabled?: (enabled: boolean) => void;
  isPro?: boolean;
  revenueCatAvailable?: boolean;
  customerInfo?: CustomerInfo | null;
  onManageInStore?: () => Promise<void>;
  onUpgrade?: () => void;
}

type Tab = "settings" | "connect" | "plan";

export function SettingsModal({
  visible,
  onClose,
  settings,
  setUnits,
  setWindUnit,
  setTimeFormat,
  setCompassEnabled,
  setDroneWeightClass,
  setLanguage,
  personalAds = null,
  setPersonalAds,
  showDevProToggle = false,
  devProEnabled = false,
  setDevProEnabled,
  isPro = false,
  revenueCatAvailable = false,
  customerInfo = null,
  onManageInStore,
  onUpgrade,
}: SettingsModalProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const settingsScrollRef = React.useRef<ScrollView>(null);
  const [activeTab, setActiveTab] = React.useState<Tab>("settings");

  // Always start on the Settings tab each time the modal opens.
  React.useEffect(() => {
    if (visible) setActiveTab("settings");
  }, [visible]);

  // Dev builds always get the Plan tab so the dev Pro toggle stays reachable
  // even where RevenueCat is unavailable (e.g. simulators).
  const showPlanTab =
    revenueCatAvailable || (showDevProToggle && setDevProEnabled != null);
  const effectiveTab: Tab =
    activeTab === "plan" && !showPlanTab ? "settings" : activeTab;
  const plan = getProPlan(customerInfo);
  const planLabel = plan === "pro" ? "Pro" : t(`settings.${plan}`);
  const onOffOptions = [
    { id: true, label: t("common.on") },
    { id: false, label: t("common.off") },
  ];

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <Pressable className="flex-1 bg-black/60 justify-end" onPress={onClose} accessible={false}>
          <Pressable
            className="bg-card border-t border-border rounded-t-3xl max-h-[85%]"
            style={{ paddingBottom: insets.bottom }}
            onPress={(e) => e.stopPropagation()}
            accessible={false}
          >
            {/* Handle bar */}
            <View className="w-12 h-1 bg-slate-600 rounded-full self-center mt-3 mb-1" />

            {/* Header */}
            <View className="flex-row items-center justify-between px-4 pt-2 pb-3">
              <Text className="text-white text-lg font-semibold">
                {effectiveTab === "settings"
                  ? t("settings.title")
                  : effectiveTab === "connect"
                    ? t("settings.connect")
                    : t("settings.plan")}
              </Text>
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel={t("common.done")}
                className="p-2 -m-2 rounded-lg active:opacity-70"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Ionicons name="close" size={24} color="#94a3b8" />
              </Pressable>
            </View>

            {/* Tab bar */}
            <View className="flex-row mx-4 mb-4 bg-muted/40 rounded-xl p-1">
              <Pressable
                onPress={() => setActiveTab("settings")}
                className={`flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-lg ${effectiveTab === "settings" ? "bg-card" : ""}`}
              >
                <Ionicons
                  name="settings-outline"
                  size={15}
                  color={effectiveTab === "settings" ? "#fff" : "#64748b"}
                />
                <Text
                  className={`text-sm font-medium ${effectiveTab === "settings" ? "text-white" : "text-slate-500"}`}
                >
                  {t("settings.title")}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setActiveTab("connect")}
                className={`flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-lg ${effectiveTab === "connect" ? "bg-card" : ""}`}
              >
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={15}
                  color={effectiveTab === "connect" ? "#fff" : "#64748b"}
                />
                <Text
                  className={`text-sm font-medium ${effectiveTab === "connect" ? "text-white" : "text-slate-500"}`}
                >
                  {t("settings.connect")}
                </Text>
              </Pressable>
              {showPlanTab && (
                <Pressable
                  onPress={() => setActiveTab("plan")}
                  className={`flex-1 flex-row items-center justify-center gap-1.5 py-2 rounded-lg ${effectiveTab === "plan" ? "bg-card" : ""}`}
                >
                  <Ionicons
                    name="card-outline"
                    size={15}
                    color={effectiveTab === "plan" ? "#fff" : "#64748b"}
                  />
                  <Text
                    className={`text-sm font-medium ${effectiveTab === "plan" ? "text-white" : "text-slate-500"}`}
                  >
                    {t("settings.plan")}
                  </Text>
                </Pressable>
              )}
            </View>

            {/* Settings tab */}
            {effectiveTab === "settings" && (
              <ScrollView
                ref={settingsScrollRef}
                className="px-4"
                showsVerticalScrollIndicator={false}
              >
                <View className="mb-6">
                  <OptionList
                    layout="horizontal"
                    label={t("settings.weightClass")}
                    iconName="airplane-outline"
                    options={weightClassOptions(t)}
                    value={settings.droneWeightClass}
                    onSelect={setDroneWeightClass}
                    getKey={(id) => id}
                  />
                  <OptionList
                    layout="horizontal"
                    label={t("settings.units")}
                    iconName="thermometer-outline"
                    options={unitOptions(t)}
                    value={settings.units}
                    onSelect={setUnits}
                    getKey={(id) => id}
                  />
                  <OptionList
                    layout="horizontal"
                    label={t("settings.windUnit")}
                    iconName="flag-outline"
                    options={windOptions(t)}
                    value={settings.windUnit}
                    onSelect={setWindUnit}
                    getKey={(id) => id}
                  />
                  <OptionList
                    layout="horizontal"
                    label={t("settings.timeFormat")}
                    iconName="time-outline"
                    options={timeOptions(t)}
                    value={settings.timeFormat}
                    onSelect={setTimeFormat}
                    getKey={(id) => id}
                  />
                  <OptionList
                    layout="horizontal"
                    label={t("settings.compass")}
                    iconName="compass-outline"
                    options={onOffOptions}
                    value={settings.compassEnabled}
                    onSelect={setCompassEnabled}
                    getKey={(id) => (id ? "on" : "off")}
                  />
                  {/* On iPhone this is a switch in the phone's own settings. */}
                  {Platform.OS === "android" &&
                  !isPro &&
                  personalAds != null &&
                  setPersonalAds ? (
                    <OptionList
                      layout="horizontal"
                      label={t("settings.personalAds")}
                      iconName="megaphone-outline"
                      options={onOffOptions}
                      value={personalAds}
                      onSelect={setPersonalAds}
                      getKey={(id) => (id ? "on" : "off")}
                    />
                  ) : null}
                  <LanguagePicker
                    value={settings.language}
                    onSelect={setLanguage}
                    onOpened={() => settingsScrollRef.current?.scrollToEnd()}
                  />
                </View>
              </ScrollView>
            )}

            {/* Connect tab */}
            {effectiveTab === "connect" && (
              <ScrollView className="px-4" showsVerticalScrollIndicator={false}>
                <View className="mb-6">
                  <Text className="text-slate-500 text-xs mb-3 uppercase tracking-widest font-medium">
                    {caps(t("settings.feedback"))}
                  </Text>
                  <Pressable
                    onPress={handleBugReport}
                    className="flex-row items-center justify-between bg-muted/40 rounded-xl px-4 py-3 mb-2 active:opacity-70"
                  >
                    <View className="flex-row items-center gap-3">
                      <Ionicons name="bug-outline" size={20} color="#f87171" />
                      <Text className="text-white text-sm font-medium">
                        {t("settings.reportBug")}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color="#475569"
                    />
                  </Pressable>

                  <Pressable
                    onPress={handleFeatureRequest}
                    className="flex-row items-center justify-between bg-muted/40 rounded-xl px-4 py-3 active:opacity-70"
                  >
                    <View className="flex-row items-center gap-3">
                      <Ionicons name="bulb-outline" size={20} color="#facc15" />
                      <Text className="text-white text-sm font-medium">
                        {t("settings.suggestFeature")}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color="#475569"
                    />
                  </Pressable>
                </View>

                <View className="mb-6">
                  <Text className="text-slate-500 text-xs mb-3 uppercase tracking-widest font-medium">
                    {caps(t("settings.community"))}
                  </Text>
                  <Pressable
                    onPress={handleRateApp}
                    className="flex-row items-center justify-between bg-muted/40 rounded-xl px-4 py-3 mb-2 active:opacity-70"
                  >
                    <View className="flex-row items-center gap-3">
                      <Ionicons name="star-outline" size={20} color="#fb923c" />
                      <Text className="text-white text-sm font-medium">
                        {t("settings.rate")}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color="#475569"
                    />
                  </Pressable>

                  <Pressable
                    onPress={handleTikTok}
                    className="flex-row items-center justify-between bg-muted/40 rounded-xl px-4 py-3 active:opacity-70"
                  >
                    <View className="flex-row items-center gap-3">
                      <Ionicons name="logo-tiktok" size={20} color="#94a3b8" />
                      <Text className="text-white text-sm font-medium">
                        {t("settings.tiktok")}
                      </Text>
                    </View>
                    <Ionicons name="open-outline" size={16} color="#475569" />
                  </Pressable>
                </View>

                <View className="mb-6">
                  <Text className="text-slate-500 text-xs mb-3 uppercase tracking-widest font-medium">
                    {caps(t("settings.business"))}
                  </Text>
                  <Pressable
                    onPress={handlePartnership}
                    className="flex-row items-center justify-between bg-muted/40 rounded-xl px-4 py-3 active:opacity-70"
                  >
                    <View className="flex-row items-center gap-3">
                      <Ionicons
                        name="rocket-outline"
                        size={20}
                        color="#818cf8"
                      />
                      <Text className="text-white text-sm font-medium">
                        {t("settings.workWithUs")}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color="#475569"
                    />
                  </Pressable>
                </View>
              </ScrollView>
            )}

            {/* Plan tab */}
            {effectiveTab === "plan" && (
              <ScrollView className="px-4" showsVerticalScrollIndicator={false}>
                <View className="mb-4 py-3 px-4 rounded-xl bg-muted/40 border border-border">
                  <Text className="text-slate-400 text-sm">{t("settings.currentPlan")}</Text>
                  <Text className="text-white font-semibold text-lg mt-0.5">
                    {isPro ? planLabel : t("settings.free")}
                  </Text>
                </View>

                {isPro ? (
                  <>
                    {plan === "monthly" && (
                      <Pressable
                        onPress={async () => {
                          onClose();
                          await onManageInStore?.();
                        }}
                        className="flex-row items-center gap-3 py-3 px-4 rounded-xl bg-muted/40 border border-border active:opacity-80 mb-6"
                      >
                        <Ionicons
                          name="card-outline"
                          size={22}
                          color="#94a3b8"
                        />
                        <View className="flex-1">
                          <Text className="text-white font-medium">
                            {t("settings.manageIn", {
                              store:
                                Platform.OS === "ios" ? "App Store" : "Play Store",
                            })}
                          </Text>
                          <Text className="text-slate-400 text-sm mt-0.5">
                            {t("settings.manageHint")}
                          </Text>
                        </View>
                        <Ionicons
                          name="chevron-forward"
                          size={20}
                          color="#94a3b8"
                        />
                      </Pressable>
                    )}

                    {plan === "monthly" && (
                      <View className="mb-6 p-4 rounded-xl bg-safe-green/10 border border-safe-green/30">
                        <Text className="text-safe-green font-semibold mb-1">
                          {t("settings.tipTitle")}
                        </Text>
                        <Text className="text-slate-300 text-sm">
                          {t("settings.tipBody")}
                        </Text>
                      </View>
                    )}

                    {plan === "lifetime" && (
                      <View className="mb-6 p-4 rounded-xl bg-safe-green/10 border border-safe-green/30">
                        <Text className="text-safe-green font-semibold mb-1">
                          {t("settings.lifetimeTitle")}
                        </Text>
                        <Text className="text-slate-300 text-sm">
                          {t("settings.lifetimeBody")}
                        </Text>
                      </View>
                    )}
                  </>
                ) : (
                  <Pressable
                    onPress={() => {
                      onClose();
                      onUpgrade?.();
                    }}
                    className="flex-row items-center gap-3 py-3 px-4 rounded-xl bg-muted/40 border border-border active:opacity-80 mb-6"
                  >
                    <Ionicons name="rocket-outline" size={22} color="#FFC682" />
                    <View className="flex-1">
                      <Text className="text-white font-medium">
                        {t("settings.upgrade")}
                      </Text>
                      <Text className="text-slate-400 text-sm mt-0.5">
                        {t("settings.upgradeHint")}
                      </Text>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={20}
                      color="#94a3b8"
                    />
                  </Pressable>
                )}

                {showDevProToggle && setDevProEnabled ? (
                  <OptionList
                    layout="horizontal"
                    label="Pro plan (dev)"
                    iconName="flask-outline"
                    options={onOffOptions}
                    value={devProEnabled}
                    onSelect={setDevProEnabled}
                    getKey={(id) => (id ? "on" : "off")}
                  />
                ) : null}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </SafeAreaProvider>
    </Modal>
  );
}
