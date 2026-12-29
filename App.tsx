import React, { useState, useMemo, useEffect, useCallback } from "react";
import {
  Linking,
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Pressable,
  RefreshControl,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import {
  initialWindowMetrics,
  SafeAreaProvider,
  SafeAreaView,
} from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import Constants from "expo-constants";
import { useNetInfo } from "@react-native-community/netinfo";
import {
  toStatusIndicator,
  ConditionsGrid,
  type GridItem,
  ConditionBox,
  GoNoGoCard,
  WeatherCredit,
  CUBE_FLEX,
  WIDE_FLEX,
  InfoModal,
  type WeatherPreviewData,
  LocationPickerModal,
  MapModal,
  SettingsModal,
  CameraTutorialListModal,
  DocumentsModal,
} from "./src/components";
import { ConsentDialog, useAdsChoice } from "./src/components/ads";
import { NoticeCard } from "./src/components/ui/NoticeCard";
import {
  conditionCodeToLabel,
  conditionCodeToIcon,
} from "./src/utils/weatherCondition";
import { SettingsProvider, useSettings } from "./src/contexts/SettingsContext";
import {
  OnboardingProvider,
  useOnboarding,
} from "./src/contexts/OnboardingContext";
import { OnboardingScreen } from "./src/components/onboarding";
import { evaluateSafety, getConditionBreakdown } from "./src/utils/goNoGo";
import { getThresholdsForWeightClass } from "./src/constants/droneThresholds";
import { weightClassOptions } from "./src/constants/settingOptions";
import { useLocation } from "./src/hooks/useLocation";
import { useWeather } from "./src/hooks/useWeather";
import { useGoNotification } from "./src/hooks/useGoNotification";
import { useRevenueCat } from "./src/hooks/useRevenueCat";
import { getWeatherEnv } from "./src/utils/env";
import type { CameraTutorial } from "./src/constants/cameraTutorials";
import type { SafetyStatus } from "./src/types/weather";
import {
  formatWind,
  formatVisibility,
  formatVisibilityMeters,
  formatTemp,
  formatPercent,
  formatSunTime,
  degreesToCardinal,
} from "./src/utils/conversions";
import { timeZoneAt } from "./src/utils/timeZone";
import { t, type TextKey } from "./src/i18n";
import { useT } from "./src/i18n/useT";
import { updateGoNoGoWidget } from "./modules/gonogo-widget";

export default function App() {
  return (
    <SettingsProvider>
      <OnboardingProvider>
        <AppWithOnboarding />
      </OnboardingProvider>
    </SettingsProvider>
  );
}

function AppWithOnboarding() {
  const { isOnboardingActive, isLoading } = useOnboarding();
  if (isLoading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#000000",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" color="#f3e8db" />
      </View>
    );
  }
  if (isOnboardingActive) {
    // Without the provider the screen sometimes starts under the status bar.
    return (
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <OnboardingScreen />
      </SafeAreaProvider>
    );
  }
  return <AppContent />;
}

const LAST_FREE_REFRESH_KEY = "dronepal_lastFreeRefresh";
const FREE_REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1000;
const DEV_FORCE_PRO_KEY = "dronepal_devForcePro";

/** Human-friendly age for cached conditions, e.g. "just now", "8 min ago", "3 h ago". */
function formatRelativeAge(timestamp: number | null): string {
  if (timestamp == null) return "";
  const diffMs = Date.now() - timestamp;
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return t("age.justNow");
  if (minutes < 60) return t("age.minutes", { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("age.hours", { n: hours });
  const days = Math.floor(hours / 24);
  return days === 1 ? t("age.day") : t("age.days", { n: days });
}

const STATUS_LABELS: Record<SafetyStatus, TextKey> = {
  green: "status.go",
  yellow: "status.caution",
  red: "status.noGo",
};

function AppContent() {
  const t = useT();
  const [infoMetric, setInfoMetric] = useState<string | null>(null);
  const [locationPickerVisible, setLocationPickerVisible] = useState(false);
  const [mapModalVisible, setMapModalVisible] = useState(false);
  const [settingsModalVisible, setSettingsModalVisible] = useState(false);
  const [documentsModalVisible, setDocumentsModalVisible] = useState(false);
  const [AdBannerComponent, setAdBannerComponent] =
    useState<React.ComponentType<{ isPro: boolean }> | null>(null);
  const adsChoice = useAdsChoice();
  const [refreshing, setRefreshing] = useState(false);
  const [cameraTutorialListVisible, setCameraTutorialListVisible] =
    useState(false);
  const [cameraTutorialDetail, setCameraTutorialDetail] =
    useState<CameraTutorial | null>(null);
  const [devForcePro, setDevForcePro] = useState(false);

  const {
    settings,
    setUnits,
    setWindUnit,
    setTimeFormat,
    setCompassEnabled,
    setDroneWeightClass,
    setLanguage,
  } = useSettings();
  const {
    coords,
    placeName,
    devicePlaceName,
    isPicked,
    unavailable: locationUnavailable,
    loading: locationLoading,
    foregroundPermissionResolved,
    setPickedLocation,
    clearPickedLocation,
  } = useLocation();
  /** Sun times of a chosen place are shown in the time of that place. */
  const formatPlaceTime = useMemo(() => {
    const timeZone =
      isPicked && coords ? timeZoneAt(coords.latitude, coords.longitude) : undefined;
    return (iso: string | null, use24h?: boolean) => formatSunTime(iso, use24h, timeZone);
  }, [isPicked, coords]);
  const env = useMemo(() => getWeatherEnv(), []);
  const netInfo = useNetInfo();
  const isOffline =
    netInfo.isConnected === false || netInfo.isInternetReachable === false;
  const {
    data: weather,
    failed: weatherFailed,
    loading: weatherLoading,
    lastUpdated: weatherLastUpdated,
    isStale: weatherIsStale,
    refetch: refetchWeather,
  } = useWeather(
    coords?.latitude ?? null,
    coords?.longitude ?? null,
    env,
    isOffline,
  );

  const {
    isPro: billingIsPro,
    customerInfo,
    showPaywall,
    openStoreSubscriptions,
    isAvailable: revenueCatAvailable,
    restore,
  } = useRevenueCat();
  const isDevelopment = __DEV__;
  const isPro = billingIsPro || (isDevelopment && devForcePro);

  useEffect(() => {
    if (!isDevelopment) return;
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(DEV_FORCE_PRO_KEY);
        if (!cancelled && raw != null) {
          setDevForcePro(raw === "1");
        }
      } catch {
        // Ignore local override load issues.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDevelopment]);

  const setDevForceProEnabled = useCallback(
    (enabled: boolean) => {
      setDevForcePro(enabled);
      AsyncStorage.setItem(DEV_FORCE_PRO_KEY, enabled ? "1" : "0").catch(
        () => undefined,
      );
    },
    [setDevForcePro],
  );

  useEffect(() => {
    if (Constants.appOwnership === "expo") return;
    (async () => {
      try {
        const { default: mobileAds } =
          await import("react-native-google-mobile-ads");
        await mobileAds().initialize();
        const { AdBanner } = await import("./src/components/ads/BannerAd");
        setAdBannerComponent(() => AdBanner);
      } catch {
        // Native module not available or init failed (e.g. dev build not used).
      }
    })();
  }, []);

  // Free users: auto-refresh conditions once every 12h when app is opened.
  useEffect(() => {
    if (isPro || !revenueCatAvailable || !coords) return;
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(LAST_FREE_REFRESH_KEY);
        const last = raw ? parseInt(raw, 10) : 0;
        if (Date.now() - last >= FREE_REFRESH_INTERVAL_MS) {
          refetchWeather();
          if (!cancelled) {
            await AsyncStorage.setItem(
              LAST_FREE_REFRESH_KEY,
              String(Date.now()),
            );
          }
        }
      } catch {
        // Ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    isPro,
    revenueCatAvailable,
    coords?.latitude,
    coords?.longitude,
    refetchWeather,
  ]);

  const handlePullToRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      // Refreshing is part of Pro, but the first conditions are not.
      if (weather && !isPro && revenueCatAvailable) {
        await showPaywall();
      } else {
        await refetchWeather();
      }
    } finally {
      setRefreshing(false);
    }
  }, [weather, isPro, revenueCatAvailable, showPaywall, refetchWeather]);

  const heroMinMax = useMemo(() => {
    if (!weather?.hourly?.length)
      return {
        minCelsius: null as number | null,
        maxCelsius: null as number | null,
      };
    const temps = weather.hourly
      .slice(0, 24)
      .map((h) => h.temperatureCelsius)
      .filter((t): t is number => t != null);
    if (temps.length === 0) return { minCelsius: null, maxCelsius: null };
    return { minCelsius: Math.min(...temps), maxCelsius: Math.max(...temps) };
  }, [weather]);

  const safetyStatus = useMemo(() => {
    if (!weather) return "green" as const;
    const thresholds = getThresholdsForWeightClass(settings.droneWeightClass);
    return evaluateSafety(weather.current, thresholds);
  }, [weather, settings.droneWeightClass]);

  // Keep the home screen widget in sync with the in-app Go/No-Go card.
  // The widget is Pro-only; free users see a locked placeholder.
  useEffect(() => {
    if (!weather) return;
    updateGoNoGoWidget(safetyStatus, t(STATUS_LABELS[safetyStatus]), isPro);
  }, [weather, safetyStatus, isPro, t]);

  const { notifyArmed, toggleGoNotification } = useGoNotification({
    weather: weather ?? null,
    status: safetyStatus,
    droneWeightClass: settings.droneWeightClass,
    use24h: settings.timeFormat === "24h",
  });

  const conditionBreakdown = useMemo(() => {
    if (!weather) return null;
    const thresholds = getThresholdsForWeightClass(settings.droneWeightClass);
    return getConditionBreakdown(weather.current, thresholds, {
      useImperial: settings.units === "imperial",
      windUnit: settings.windUnit,
    });
  }, [weather, settings.droneWeightClass, settings.units, settings.windUnit, t]);

  const conditionStatus = useMemo(() => {
    if (!conditionBreakdown?.length) return null;
    const byId = Object.fromEntries(
      conditionBreakdown.map((item) => [item.id, item.status]),
    ) as Record<string, "green" | "yellow" | "red">;
    const worst = (
      a: "green" | "yellow" | "red",
      b: "green" | "yellow" | "red",
    ) =>
      a === "red" || b === "red"
        ? "red"
        : a === "yellow" || b === "yellow"
          ? "yellow"
          : "green";
    return {
      weather: byId.weather,
      visibility: byId.visibility,
      wind: worst(byId.windSpeed ?? "green", byId.windGust ?? "green"),
      precipitation: byId.precipitation,
      kpIndex: byId.kpIndex,
      uvIndex: byId.uvIndex,
    } as Record<string, "green" | "yellow" | "red">;
  }, [conditionBreakdown]);

  const weatherPreview = useMemo((): WeatherPreviewData | null => {
    if (!weather) return null;
    const useImperial = settings.units === "imperial";
    return {
      title: t("grid.weather"),
      value: conditionCodeToLabel(weather.current.conditionCode),
      iconName: conditionCodeToIcon(
        weather.current.conditionCode,
      ) as React.ComponentProps<typeof Ionicons>["name"],
      currentTemp: formatTemp(weather.current.temperatureCelsius, useImperial),
      minTemp: formatTemp(heroMinMax.minCelsius, useImperial),
      maxTemp: formatTemp(heroMinMax.maxCelsius, useImperial),
    };
  }, [weather, settings.units, heroMinMax.minCelsius, heroMinMax.maxCelsius, t]);

  const conditionsGridItems = useMemo((): GridItem[] => {
    const c = weather?.current;
    const useImperial = settings.units === "imperial";
    return [
      {
        title: t("grid.visibility"),
        value:
          c?.visibilityMeters != null
            ? useImperial
              ? formatVisibility(c.visibilityMeters)
              : formatVisibilityMeters(c.visibilityMeters)
            : "",
        metricKey: "visibility",
        shape: "cube",
      },
      {
        title: t("grid.wind"),
        value: c ? formatWind(c.wind.speedMps, settings.windUnit) : "",
        metricKey: "wind",
        shape: "wide",
        windSpeedFormatted: c
          ? formatWind(c.wind.speedMps, settings.windUnit)
          : "",
        windGustFormatted:
          c?.wind.gustMps != null
            ? formatWind(c.wind.gustMps, settings.windUnit)
            : "",
        windDirectionCardinal:
          c?.wind.directionDegrees != null
            ? degreesToCardinal(c.wind.directionDegrees)
            : "",
        directionDegrees: c?.wind.directionDegrees ?? undefined,
      },
      {
        title: t("grid.sunshine"),
        value:
          c?.sunrise && c?.sunset
            ? `${formatPlaceTime(c.sunrise, settings.timeFormat === "24h")} / ${formatPlaceTime(c.sunset, settings.timeFormat === "24h")}`
            : "",
        metricKey: "sunriseSunset",
        shape: "wide",
        sunrise: c?.sunrise ?? undefined,
        sunset: c?.sunset ?? undefined,
      },
      {
        title: t("grid.cloudCover"),
        value: c ? formatPercent(c.cloudCoverPercent) : "",
        metricKey: "cloudCover",
        shape: "cube",
      },
      {
        title: t("grid.precipitation"),
        value: c ? formatPercent(c.precipitationChancePercent) : "",
        metricKey: "precipitation",
        shape: "cube",
      },
      {
        title: t("grid.kpIndex"),
        value: c?.kpIndex != null ? String(c.kpIndex) : "",
        metricKey: "kpIndex",
        shape: "cube",
      },
      {
        title: t("grid.uvIndex"),
        value: c?.uvIndex != null ? String(c.uvIndex) : "",
        metricKey: "uvIndex",
        shape: "cube",
      },
      {
        title: t("grid.humidity"),
        value: c ? formatPercent(c.humidityPercent) : "",
        metricKey: "humidity",
        shape: "cube",
      },
      {
        title: t("grid.map"),
        value: t("grid.viewMap"),
        metricKey: "map",
        shape: "wide",
        latitude: coords?.latitude,
        longitude: coords?.longitude,
      },
      {
        title: t("grid.cameraTutorials"),
        value: t("grid.startLearning"),
        metricKey: "cameraTutorials",
        shape: "wide",
      },
    ];
  }, [
    weather,
    settings.units,
    settings.windUnit,
    settings.timeFormat,
    coords?.latitude,
    coords?.longitude,
    formatPlaceTime,
    t,
  ]);

  const noLocation = locationUnavailable && !coords;
  const loading = locationLoading || weatherLoading;
  const isInitialLoading = loading && !weather && !noLocation;
  const showHeaderRow = Boolean(coords) || isInitialLoading || noLocation;
  const showConditionsLayout = Boolean(weather) || isInitialLoading;

  const showOfflineBanner = isOffline && Boolean(weather);
  const showOfflineLoadingBanner = isOffline && !weather;
  // Online but showing older cached data (e.g. a refresh failed): let the user know.
  const showStaleBanner = !isOffline && weatherIsStale && Boolean(weather);
  const cachedAgeLabel = formatRelativeAge(weatherLastUpdated);

  return (
    <SafeAreaProvider>
      <View style={styles.background}>
        <SafeAreaView
          className="flex-1"
          style={styles.safeArea}
          edges={["top"]}
        >
          <StatusBar style="light" />
          <View style={styles.mainContent}>
            <ScrollView
              className="flex-1"
              contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={handlePullToRefresh}
                  tintColor="#94a3b8"
                />
              }
            >
              {showOfflineBanner && (
                <View className="mb-3 p-3 rounded-lg bg-slate-700/40 border border-slate-600/60 flex-row items-center gap-2">
                  <Ionicons name="cloud-offline-outline" size={16} color="#cbd5e1" />
                  <Text className="text-slate-200 text-xs flex-1">
                    {t("home.offlineSaved", { age: cachedAgeLabel })}
                  </Text>
                </View>
              )}
              {showOfflineLoadingBanner && (
                <View className="mb-3 p-3 rounded-lg bg-slate-700/40 border border-slate-600/60 flex-row items-center gap-2">
                  <Ionicons name="cloud-offline-outline" size={16} color="#cbd5e1" />
                  <Text className="text-slate-200 text-xs flex-1">
                    {t("home.offlineEmpty")}
                  </Text>
                </View>
              )}
              {showStaleBanner && (
                <View className="mb-3 p-3 rounded-lg bg-slate-700/40 border border-slate-600/60 flex-row items-center gap-2">
                  <Ionicons name="time-outline" size={16} color="#cbd5e1" />
                  <Text className="text-slate-200 text-xs flex-1">
                    {t("home.stale", { age: cachedAgeLabel })}
                  </Text>
                </View>
              )}
              {showHeaderRow && (
                <View className="flex-row items-center justify-between mb-3 py-1.5">
                  <Pressable
                    onPress={() => {
                      if (isInitialLoading) return;
                      // Free as long as the phone gives no location: there is no other way in.
                      if (!isPro && revenueCatAvailable && !locationUnavailable) {
                        showPaywall();
                      } else {
                        setLocationPickerVisible(true);
                      }
                    }}
                    className="flex-row items-center gap-2 flex-1 min-w-0 rounded-lg active:opacity-80"
                  >
                    <Ionicons name="location" size={16} color="#94a3b8" />
                    <Text
                      className="text-slate-400 text-sm flex-1"
                      numberOfLines={1}
                    >
                      {coords
                        ? (placeName ?? t("home.findingArea"))
                        : noLocation
                          ? t("location.choose")
                          : ""}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setDocumentsModalVisible(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t("documents.title")}
                    className="p-2 -m-2 mr-2 rounded-lg active:opacity-70"
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <Ionicons
                      name="document-text-outline"
                      size={22}
                      color="#94a3b8"
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => setSettingsModalVisible(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t("settings.title")}
                    className="p-2 -m-2 rounded-lg active:opacity-70"
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <Ionicons
                      name="settings-outline"
                      size={22}
                      color="#94a3b8"
                    />
                  </Pressable>
                </View>
              )}
              <LocationPickerModal
                visible={locationPickerVisible}
                onClose={() => setLocationPickerVisible(false)}
                onSelect={(loc) => {
                  setPickedLocation(loc);
                  setLocationPickerVisible(false);
                }}
                onUseCurrent={() => {
                  clearPickedLocation();
                  setLocationPickerVisible(false);
                }}
                currentPlaceName={devicePlaceName}
              />
              {noLocation && (
                <NoticeCard
                  icon="location-outline"
                  title={t("home.noLocation")}
                  text={t("home.noLocationHint")}
                  actions={[
                    {
                      label: t("home.openSettings"),
                      onPress: () => {
                        Linking.openSettings().catch(() => undefined);
                      },
                    },
                    {
                      label: t("location.choose"),
                      onPress: () => setLocationPickerVisible(true),
                    },
                  ]}
                />
              )}
              {weatherFailed && !weather && (
                <NoticeCard
                  icon="cloud-offline-outline"
                  title={t("home.loadFailed")}
                  actions={[
                    { label: t("home.tryAgain"), onPress: () => refetchWeather() },
                  ]}
                />
              )}
              {showConditionsLayout && (
                <View
                  className="flex-row gap-2 mb-4"
                  style={{ width: "100%", flexWrap: "nowrap" }}
                >
                  <View
                    className="min-w-0"
                    style={{ flexGrow: CUBE_FLEX, flexShrink: 1, flexBasis: 0 }}
                  >
                    <GoNoGoCard
                      status={weather ? safetyStatus : "green"}
                      isLoading={isInitialLoading}
                      onPress={() => {
                        if (isInitialLoading) return;
                        if (!isPro && revenueCatAvailable) {
                          showPaywall();
                        } else {
                          setInfoMetric("flightConditions");
                        }
                      }}
                    />
                  </View>
                  <View
                    className="min-w-0"
                    style={{ flexGrow: WIDE_FLEX, flexShrink: 1, flexBasis: 0 }}
                  >
                    <ConditionBox
                      title={t("grid.weather")}
                      value={
                        weather
                          ? conditionCodeToLabel(weather.current.conditionCode)
                          : ""
                      }
                      metricKey="weather"
                      shape="wide"
                      onPress={(key) => {
                        if (isInitialLoading) return;
                        if (!isPro && revenueCatAvailable) {
                          showPaywall();
                        } else {
                          setInfoMetric(key);
                        }
                      }}
                      iconName={
                        weather
                          ? (conditionCodeToIcon(
                              weather.current.conditionCode,
                            ) as React.ComponentProps<typeof Ionicons>["name"])
                          : "partly-sunny-outline"
                      }
                      currentTemp={
                        weather
                          ? formatTemp(
                              weather.current.temperatureCelsius,
                              settings.units === "imperial",
                            )
                          : ""
                      }
                      minTemp={
                        weather
                          ? formatTemp(
                              heroMinMax.minCelsius,
                              settings.units === "imperial",
                            )
                          : ""
                      }
                      maxTemp={
                        weather
                          ? formatTemp(
                              heroMinMax.maxCelsius,
                              settings.units === "imperial",
                            )
                          : ""
                      }
                      hideInfoIcon
                      statusIndicator={toStatusIndicator(conditionStatus?.weather)}
                      isLoading={isInitialLoading}
                    />
                  </View>
                </View>
              )}
              {showConditionsLayout && (
                <View className="mt-4">
                  <ConditionsGrid
                    items={conditionsGridItems}
                    onMetricPress={(key) => {
                      if (isInitialLoading) return;
                      if (key === "map") {
                        setMapModalVisible(true);
                        return;
                      }
                      if (key === "cameraTutorials") {
                        setCameraTutorialListVisible(true);
                        return;
                      }
                      if (!isPro && revenueCatAvailable) {
                        showPaywall();
                        return;
                      }
                      setInfoMetric(key);
                    }}
                    formatSunTime={formatPlaceTime}
                    use24h={settings.timeFormat === "24h"}
                    conditionStatus={isInitialLoading ? null : conditionStatus}
                    isLoading={isInitialLoading}
                    droneWeightClassLabel={
                      weightClassOptions(t).find(
                        (o) => o.id === settings.droneWeightClass,
                      )?.label ?? null
                    }
                  />
                </View>
              )}
              <WeatherCredit />
            </ScrollView>
            {AdBannerComponent && (
              <AdBannerComponent
                key={`ads-${adsChoice.version}`}
                isPro={isPro}
              />
            )}
          </View>
          <CameraTutorialListModal
            visible={cameraTutorialListVisible}
            isPro={isPro}
            selectedTutorial={cameraTutorialDetail}
            onCloseDetail={() => setCameraTutorialDetail(null)}
            onClose={() => {
              setCameraTutorialDetail(null);
              setCameraTutorialListVisible(false);
            }}
            onSelectTutorial={(tutorial) => {
              if (tutorial.access === "pro" && !isPro && revenueCatAvailable) {
                showPaywall();
                return;
              }
              setCameraTutorialDetail(tutorial);
            }}
          />
          <InfoModal
            visible={infoMetric != null}
            metricKey={infoMetric}
            onClose={() => setInfoMetric(null)}
            conditionBreakdown={
              infoMetric === "flightConditions" ? conditionBreakdown : null
            }
            conditionPreview={
              infoMetric
                ? (conditionsGridItems.find(
                    (i) => i.metricKey === infoMetric,
                  ) ?? null)
                : null
            }
            weatherPreview={infoMetric === "weather" ? weatherPreview : null}
            conditionStatus={conditionStatus}
            formatSunTime={formatPlaceTime}
            use24h={settings.timeFormat === "24h"}
            hourlyForecast={weather?.hourly ?? null}
            formatWind={formatWind}
            formatPercent={formatPercent}
            formatTemp={formatTemp}
            degreesToCardinal={degreesToCardinal}
            windUnit={settings.windUnit}
            useImperial={settings.units === "imperial"}
            latitude={coords?.latitude ?? null}
            longitude={coords?.longitude ?? null}
            goNotify={
              weather && safetyStatus !== "green"
                ? { armed: notifyArmed, onToggle: toggleGoNotification }
                : null
            }
          />
          {coords && (
            <MapModal
              visible={mapModalVisible}
              onClose={() => setMapModalVisible(false)}
              latitude={coords.latitude}
              longitude={coords.longitude}
              isPro={isPro}
              showPaywall={showPaywall}
              revenueCatAvailable={revenueCatAvailable}
            />
          )}
          <SettingsModal
            visible={settingsModalVisible}
            onClose={() => setSettingsModalVisible(false)}
            settings={settings}
            setUnits={setUnits}
            setWindUnit={setWindUnit}
            setTimeFormat={setTimeFormat}
            setCompassEnabled={setCompassEnabled}
            setDroneWeightClass={setDroneWeightClass}
            setLanguage={setLanguage}
            personalAds={adsChoice.personalized}
            setPersonalAds={adsChoice.choose}
            showDevProToggle={isDevelopment}
            devProEnabled={devForcePro}
            setDevProEnabled={setDevForceProEnabled}
            isPro={isPro}
            revenueCatAvailable={revenueCatAvailable}
            customerInfo={customerInfo}
            onManageInStore={openStoreSubscriptions}
            onUpgrade={showPaywall}
          />
          <DocumentsModal
            visible={documentsModalVisible}
            onClose={() => setDocumentsModalVisible(false)}
          />
          {foregroundPermissionResolved ? (
            <ConsentDialog onConsentCompleted={adsChoice.reload} />
          ) : null}
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: "#181818" },
  safeArea: { backgroundColor: "#181818" },
  mainContent: { flex: 1 },
});
