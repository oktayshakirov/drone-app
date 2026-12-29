import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from "react";
import {
  Modal,
  View,
  Text,
  Pressable,
  Platform,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
  Switch,
} from "react-native";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import type MapView from "react-native-maps";
import { Ionicons } from "@expo/vector-icons";
import { useSettings } from "../../contexts/SettingsContext";
import {
  MAP_AIRPORT_LEGEND_ENTRIES,
  airportTypeToLegendKey,
} from "../../constants/airportColors";
import { PLACE_COLORS, PLACE_KINDS } from "../../constants/placeKinds";
import type { Airport } from "../../utils/airports";
import type { Place } from "../../utils/places";
import { formatVisibilityWithUnits } from "../../utils/conversions";
import type { MapType } from "../../types/settings";
import {
  MapSearchBar,
  NoFlyZoneMapView,
  airportsInArea,
  areaFits,
  areaForRegion,
  checkPoint,
  isValidMapCoordinate,
  pickAirportsToDraw,
  pickPlacesToDraw,
  DEFAULT_LATITUDE_DELTA,
  DEFAULT_LONGITUDE_DELTA,
  SEARCH_DEBOUNCE_MS,
  type MapLayer,
  type MapRegion,
  type SearchResult,
  type ZoneCheck,
} from "../map";
import type { TextKey } from "../../i18n";
import { useT } from "../../i18n/useT";
import { placeSearchUrl } from "../../utils/placeSearch";

const FALLBACK_TOP_INSET = Platform.select({
  ios: 47,
  android: 24,
  default: 0,
});

const MAP_TYPE_OPTIONS: { value: MapType; label: TextKey }[] = [
  { value: "standard", label: "map.standard" },
  { value: "hybrid", label: "map.satellite" },
];

const FALLBACK_USER_COORD = { lat: 20, lng: 0 };

/** Everything the legend can show or hide. */
const LAYERS: readonly { key: MapLayer; color: string }[] = [
  ...MAP_AIRPORT_LEGEND_ENTRIES,
  ...PLACE_KINDS.map((key) => ({ key, color: PLACE_COLORS[key] })),
];
const allLayers = () =>
  Object.fromEntries(LAYERS.map(({ key }) => [key, true])) as Record<MapLayer, boolean>;

/** Keeps "2.6 km" on one line. */
const NO_BREAK_SPACE = "\u00a0";
/** Closer than this it would say "0.0 km". */
const MIN_DISTANCE_M = 50;
/** More lines would cover the map; the most important ones come first. */
const MAX_FINDINGS = 3;
const CHECK_TEXTS = {
  prohibited: { title: "map.prohibited", detail: null },
  caution: { title: "map.caution", detail: "map.cautionDetail" },
  unknown: { title: "map.unknown", detail: "map.unknownDetail" },
} as const satisfies Record<ZoneCheck["level"], { title: TextKey; detail: TextKey | null }>;

interface MapModalProps {
  visible: boolean;
  onClose: () => void;
  latitude: number;
  longitude: number;
  isPro?: boolean;
  showPaywall?: () => Promise<void>;
  revenueCatAvailable?: boolean;
}

function regionAt(latitude: number, longitude: number): MapRegion {
  return {
    latitude,
    longitude,
    latitudeDelta: DEFAULT_LATITUDE_DELTA,
    longitudeDelta: DEFAULT_LONGITUDE_DELTA,
  };
}

export function MapModal({
  visible,
  onClose,
  latitude,
  longitude,
  isPro = true,
  showPaywall,
  revenueCatAvailable = false,
}: MapModalProps) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent={Platform.OS === "android"}
    >
      <SafeAreaProvider>
        <View style={styles.background}>
          <MapModalContent
            visible={visible}
            latitude={latitude}
            longitude={longitude}
            onClose={onClose}
            isPro={isPro}
            showPaywall={showPaywall}
            revenueCatAvailable={revenueCatAvailable}
          />
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

function MapModalContent({
  visible,
  latitude,
  longitude,
  onClose,
  isPro,
  showPaywall,
  revenueCatAvailable,
}: MapModalProps & { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { settings, setMapType } = useSettings();
  const isNative = Platform.OS === "ios" || Platform.OS === "android";
  const topInset = insets.top > 0 ? insets.top : FALLBACK_TOP_INSET;
  const bottomInset = insets.bottom > 0 ? insets.bottom : 0;

  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const t = useT();
  const [mapTypeMenuVisible, setMapTypeMenuVisible] = useState(false);
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState<TextKey | null>(null);

  const userLatResolved = isValidMapCoordinate(latitude, longitude)
    ? latitude
    : FALLBACK_USER_COORD.lat;
  const userLngResolved = isValidMapCoordinate(latitude, longitude)
    ? longitude
    : FALLBACK_USER_COORD.lng;

  const mapType = settings.mapType;

  const mapRef = useRef<React.ComponentRef<typeof MapView> | null>(null);
  const initialRegion = useMemo(
    () => regionAt(userLatResolved, userLngResolved),
    [userLatResolved, userLngResolved],
  );
  const [area, setArea] = useState(() => areaForRegion(initialRegion));
  const onRegionChangeComplete = useCallback((region: MapRegion) => {
    if (!isValidMapCoordinate(region.latitude, region.longitude)) return;
    setArea((current) =>
      areaFits(current, region) ? current : areaForRegion(region),
    );
  }, []);
  const centerOnRegion = useCallback((lat: number, lng: number) => {
    mapRef.current?.animateToRegion(regionAt(lat, lng), 350);
  }, []);

  const [layersSheetVisible, setLayersSheetVisible] = useState(false);
  const [shownLayers, setShownLayers] = useState(allLayers);

  const isTypeShown = useCallback(
    (airport: Airport) => shownLayers[airportTypeToLegendKey(airport.type)],
    [shownLayers],
  );
  const placesToDraw = useMemo(
    () => pickPlacesToDraw(area, (place: Place) => shownLayers[place.kind]),
    [area, shownLayers],
  );
  const airportsToDraw = useMemo(
    () =>
      pickAirportsToDraw(airportsInArea(area).filter(isTypeShown), {
        lat: (area.box.south + area.box.north) / 2,
        lon: (area.box.west + area.box.east) / 2,
      }),
    [area, isTypeShown],
  );
  const [selectedPoint, setSelectedPoint] = useState<{
    latitude: number;
    longitude: number;
    check: ZoneCheck;
  } | null>(null);
  const selectPoint = useCallback((lat: number, lon: number) => {
    setSelectedPoint({ latitude: lat, longitude: lon, check: checkPoint(lat, lon) });
  }, []);

  const runSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearching(true);
    setSearchMessage(null);
    try {
      const res = await fetch(placeSearchUrl(trimmed), {
        headers: { "User-Agent": "DronePal/1.0" },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Search failed");
      const data = (await res.json()) as SearchResult[];
      if (!controller.signal.aborted) {
        const found = Array.isArray(data) ? data : [];
        setSearchResults(found);
        setSearchMessage(found.length === 0 ? "location.none" : null);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError" && !controller.signal.aborted) {
        setSearchResults([]);
        setSearchMessage("location.failed");
      }
    } finally {
      if (!controller.signal.aborted) setSearching(false);
    }
  }, []);

  useEffect(() => {
    setSearchMessage(null);
    if (!searchQuery.trim()) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      setSearching(false);
      return;
    }
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => {
      runSearch(searchQuery);
      searchDebounceRef.current = null;
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [searchQuery, runSearch]);

  useEffect(() => {
    if (!visible) {
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
      setSearchVisible(false);
      setSearchQuery("");
      setSearchResults([]);
      setSearching(false);
      setMapTypeMenuVisible(false);
      setLayersSheetVisible(false);
      setShownLayers(allLayers());
      setSelectedPoint(null);
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
  }, [visible]);

  const handleMapPress = useCallback(
    (point: { latitude: number; longitude: number }) =>
      selectPoint(point.latitude, point.longitude),
    [selectPoint],
  );

  const handleCenterLocation = useCallback(() => {
    if (!isValidMapCoordinate(latitude, longitude)) return;
    centerOnRegion(latitude, longitude);
  }, [latitude, longitude, centerOnRegion]);

  const onSelectSearchResult = useCallback(
    (item: SearchResult) => {
      const lat = parseFloat(item.lat);
      const lon = parseFloat(item.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        centerOnRegion(lat, lon);
        selectPoint(lat, lon);
        setSearchVisible(false);
        setSearchQuery("");
        setSearchResults([]);
        Keyboard.dismiss();
      }
    },
    [centerOnRegion, selectPoint],
  );

  const searchResultKeyExtractor = useCallback(
    (item: SearchResult) => `${item.lat}-${item.lon}-${item.display_name}`,
    [],
  );

  const checkDetail = selectedPoint
    ? CHECK_TEXTS[selectedPoint.check.level].detail
    : null;

  return (
    <View
      style={[
        styles.container,
        { paddingTop: topInset, paddingBottom: bottomInset },
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.title}>{t("map.title")}</Text>
        <Pressable
          onPress={onClose}
          style={styles.closeButton}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityRole="button"
          accessibilityLabel={t("map.close")}
        >
          <Ionicons name="close" size={24} color="#94a3b8" />
        </Pressable>
      </View>

      <MapSearchBar
        visible={searchVisible}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        searchResults={searchResults}
        searching={searching}
        message={searchMessage ? t(searchMessage) : null}
        onSelectResult={onSelectSearchResult}
        keyExtractor={searchResultKeyExtractor}
      />

      {isNative ? (
        <View style={styles.mapWrapper}>
          <NoFlyZoneMapView
            latitude={userLatResolved}
            longitude={userLngResolved}
            airports={airportsToDraw}
            places={placesToDraw}
            mapRef={mapRef}
            initialRegion={initialRegion}
            onRegionChangeComplete={onRegionChangeComplete}
            mapType={mapType}
            onMapPress={handleMapPress}
            selectedPoint={
              selectedPoint
                ? {
                    latitude: selectedPoint.latitude,
                    longitude: selectedPoint.longitude,
                    color: selectedPoint.check.color,
                  }
                : null
            }
          />
          {selectedPoint ? (
            <View
              style={[
                styles.zoneStatusBar,
                selectedPoint.check.level === "prohibited" &&
                  styles.zoneStatusBarProhibited,
              ]}
              accessible
              accessibilityLiveRegion="polite"
            >
              <Text style={styles.zoneStatusMainText}>
                {t(CHECK_TEXTS[selectedPoint.check.level].title)}
              </Text>
              {selectedPoint.check.findings
                .slice(0, MAX_FINDINGS)
                .map(({ layer, color, name, metres }) => (
                  <View key={layer} style={styles.zoneStatusRow}>
                    <View
                      style={[styles.zoneStatusDot, { backgroundColor: color }]}
                    />
                    <Text style={styles.zoneStatusFinding} numberOfLines={2}>
                      {t(`map.type.${layer}`)}
                      {name ? `: ${name}` : ""}
                      {metres >= MIN_DISTANCE_M
                        ? ` · ${formatVisibilityWithUnits(
                            metres,
                            settings.units === "imperial",
                          ).replace(" ", NO_BREAK_SPACE)}`
                        : ""}
                    </Text>
                  </View>
                ))}
              {checkDetail ? (
                <Text style={styles.zoneStatusSubText}>{t(checkDetail)}</Text>
              ) : null}
            </View>
          ) : null}

          {mapTypeMenuVisible && (
            <Pressable
              style={styles.mapTypeMenuBackdrop}
              onPress={() => setMapTypeMenuVisible(false)}
              accessibilityLabel={t("map.closeMenu")}
              accessibilityRole="button"
            />
          )}

          <Pressable
            style={styles.legend}
            onPress={() => {
              setMapTypeMenuVisible(false);
              setLayersSheetVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={t("map.typesButton")}
          >
            {LAYERS.map((entry) => (
              <View
                key={entry.key}
                style={[
                  styles.legendRow,
                  !shownLayers[entry.key] && styles.legendRowDimmed,
                ]}
              >
                <View
                  style={[styles.legendDot, { backgroundColor: entry.color }]}
                />
                <Text style={styles.legendLabel}>
                  {t(`map.type.${entry.key}`)}
                </Text>
              </View>
            ))}
          </Pressable>

          <Modal
            visible={layersSheetVisible}
            transparent
            animationType="fade"
            onRequestClose={() => setLayersSheetVisible(false)}
            statusBarTranslucent={Platform.OS === "android"}
          >
            <View style={styles.layersOverlay}>
              <Pressable
                style={styles.layersBackdrop}
                onPress={() => setLayersSheetVisible(false)}
                accessibilityLabel={t("map.closeMenu")}
                accessibilityRole="button"
              />
              <View style={styles.layersCard} accessibilityViewIsModal>
                <Text style={styles.layersTitle}>{t("map.typesOnMap")}</Text>
                <Text style={styles.layersSubtitle}>
                  {t("map.typesHint")}
                </Text>
                {LAYERS.map((entry) => (
                  <View key={entry.key} style={styles.layersRow}>
                    <View style={styles.layersRowLeft}>
                      <View
                        style={[
                          styles.legendDot,
                          { backgroundColor: entry.color },
                        ]}
                      />
                      <Text style={styles.layersRowLabel}>
                        {t(`map.type.${entry.key}`)}
                      </Text>
                    </View>
                    <Switch
                      value={shownLayers[entry.key]}
                      onValueChange={(on) =>
                        setShownLayers((prev) => ({
                          ...prev,
                          [entry.key]: on,
                        }))
                      }
                      trackColor={{ false: "#334155", true: "#d4a46a" }}
                      thumbColor={
                        shownLayers[entry.key]
                          ? "#fff"
                          : "#94a3b8"
                      }
                      ios_backgroundColor="#334155"
                      accessibilityLabel={t("map.showType", {
                        type: t(`map.type.${entry.key}`),
                      })}
                    />
                  </View>
                ))}
                <Text style={styles.layersCredit}>
                  © OpenStreetMap contributors
                </Text>
                <Pressable
                  style={styles.layersDoneButton}
                  onPress={() => setLayersSheetVisible(false)}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.done")}
                >
                  <Text style={styles.layersDoneText}>{t("common.done")}</Text>
                </Pressable>
              </View>
            </View>
          </Modal>

          {mapTypeMenuVisible && (
            <View style={styles.mapTypeMenu} pointerEvents="box-none">
              {MAP_TYPE_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.value}
                  style={[
                    styles.mapTypeOption,
                    mapType === opt.value && styles.mapTypeOptionActive,
                  ]}
                  onPress={() => {
                    setMapType(opt.value);
                    setMapTypeMenuVisible(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t(opt.label)}
                  accessibilityState={{ selected: mapType === opt.value }}
                >
                  <Text
                    style={[
                      styles.mapTypeOptionText,
                      mapType === opt.value && styles.mapTypeOptionTextActive,
                    ]}
                  >
                    {t(opt.label)}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.mapButtons}>
            <Pressable
              onPress={() => setMapTypeMenuVisible((v) => !v)}
              style={styles.mapButton}
              accessibilityRole="button"
              accessibilityLabel={t("map.mapType")}
              accessibilityState={{ expanded: mapTypeMenuVisible }}
            >
              <Ionicons
                name="layers"
                size={22}
                color={mapTypeMenuVisible ? "#cbd5e1" : "#94a3b8"}
              />
            </Pressable>
            <Pressable
              onPress={() => {
                if (!isPro && revenueCatAvailable && showPaywall) {
                  showPaywall();
                } else {
                  setSearchVisible((v) => !v);
                }
              }}
              style={styles.mapButton}
              accessibilityRole="button"
              accessibilityLabel={t("map.searchPlace")}
              accessibilityState={{ expanded: searchVisible }}
            >
              <Ionicons
                name="search"
                size={22}
                color={searchVisible ? "#cbd5e1" : "#94a3b8"}
              />
            </Pressable>
            <Pressable
              onPress={handleCenterLocation}
              style={styles.mapButton}
              accessibilityRole="button"
              accessibilityLabel={t("map.centerMe")}
            >
              <Ionicons name="locate" size={22} color="#94a3b8" />
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.placeholder}>
          <Ionicons name="map-outline" size={48} color="#64748b" />
          <Text style={styles.placeholderText}>
            {t("map.unavailable")}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: "#181818" },
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
    color: "#fff",
  },
  closeButton: {
    padding: 8,
    margin: -8,
  },
  mapWrapper: { flex: 1, position: "relative" },
  mapTypeMenuBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "transparent",
    zIndex: 5,
  },
  legend: {
    position: "absolute",
    top: 12,
    right: 12,
    zIndex: 10,
    flexDirection: "column",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.3)",
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLabel: {
    fontSize: 11,
    color: "#94a3b8",
  },
  legendRowDimmed: {
    opacity: 0.4,
  },
  layersOverlay: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  layersBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  layersCard: {
    backgroundColor: "#1e293b",
    borderRadius: 14,
    padding: 18,
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.35)",
    maxWidth: 400,
    width: "100%",
    alignSelf: "center",
    zIndex: 1,
    elevation: 8,
  },
  layersTitle: {
    fontSize: 18,
    fontWeight: "600",
    color: "#f8fafc",
    marginBottom: 6,
  },
  layersSubtitle: {
    fontSize: 13,
    color: "#94a3b8",
    lineHeight: 18,
    marginBottom: 16,
  },
  layersRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(148,163,184,0.25)",
  },
  layersRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
    marginRight: 12,
  },
  layersRowLabel: {
    fontSize: 15,
    color: "#e2e8f0",
    flex: 1,
  },
  layersCredit: {
    fontSize: 11,
    color: "#64748b",
    marginTop: 12,
  },
  layersDoneButton: {
    marginTop: 18,
    paddingVertical: 12,
    alignItems: "center",
  },
  layersDoneText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#94a3b8",
  },
  mapTypeMenu: {
    position: "absolute",
    bottom: 160,
    right: 12,
    zIndex: 15,
    paddingVertical: 6,
    paddingHorizontal: 4,
    backgroundColor: "rgba(0,0,0,0.85)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.3)",
    minWidth: 120,
  },
  mapTypeOption: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 6,
  },
  mapTypeOptionActive: {
    backgroundColor: "rgba(148,163,184,0.2)",
  },
  mapTypeOptionText: {
    fontSize: 14,
    color: "#94a3b8",
  },
  mapTypeOptionTextActive: {
    color: "#e2e8f0",
    fontWeight: "600",
  },
  mapButtons: {
    position: "absolute",
    bottom: 16,
    right: 12,
    zIndex: 10,
    flexDirection: "column",
    gap: 8,
  },
  mapButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(0,0,0,0.75)",
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  zoneStatusBar: {
    position: "absolute",
    left: 12,
    right: 68,
    // Leaves the name of the map maker free, which has to stay readable.
    bottom: 34,
    zIndex: 10,
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    gap: 4,
    backgroundColor: "rgba(15,23,42,0.92)",
    borderColor: "rgba(148,163,184,0.45)",
  },
  zoneStatusBarProhibited: {
    backgroundColor: "rgba(127,29,29,0.92)",
    borderColor: "rgba(239,68,68,0.6)",
  },
  zoneStatusRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
  },
  zoneStatusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginTop: 4,
  },
  zoneStatusMainText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#f8fafc",
  },
  zoneStatusFinding: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    color: "#f1f5f9",
  },
  zoneStatusSubText: {
    fontSize: 11,
    lineHeight: 15,
    color: "#cbd5e1",
  },
  placeholder: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 12,
  },
  placeholderText: {
    fontSize: 16,
    color: "#94a3b8",
    textAlign: "center",
  },
});
