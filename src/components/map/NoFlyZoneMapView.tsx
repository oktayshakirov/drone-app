import React, { useMemo, memo, useState, useEffect } from "react";
import {
  View,
  Platform,
  StyleSheet,
} from "react-native";
import MapView, {
  Marker,
  Polygon,
  Circle,
  PROVIDER_GOOGLE,
} from "react-native-maps";
import { Ionicons } from "@expo/vector-icons";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { Airport } from "../../utils/airports";
import {
  getAirportPinColor,
  getAirportCircleRadiusM,
  getAirportCircleFillColor,
  getAirportTypeLabel,
  AIRPORT_TYPE_MARKER_ICON,
} from "../../constants/airportColors";
import { PLACE_COLORS, PLACE_ICONS } from "../../constants/placeKinds";
import { iconPoint, type Place } from "../../utils/places";
import type { MapRegion } from "./airportArea";
import { airportKey, circleToPolygonCoords } from "./mapUtils";
import type { MapType } from "../../types/settings";
import { useT } from "../../i18n/useT";

interface NoFlyZoneMapViewProps {
  latitude: number;
  longitude: number;
  /** Already reduced to the ones to draw, see pickAirportsToDraw. */
  airports: Airport[];
  /** Already reduced to the ones to draw, see pickPlacesToDraw. */
  places: Place[];
  mapRef: React.RefObject<React.ComponentRef<typeof MapView> | null>;
  initialRegion: MapRegion;
  onRegionChangeComplete: (region: MapRegion) => void;
  mapType: MapType;
  onMapPress?: (coordinate: { latitude: number; longitude: number }) => void;
  selectedPoint?: {
    latitude: number;
    longitude: number;
    color: string;
  } | null;
}

/** Numbers the sets of airports drawn since the app started. */
let lastSetId = 0;

function NoFlyZoneMapViewInner({
  latitude,
  longitude,
  airports,
  places,
  mapRef,
  initialRegion,
  onRegionChangeComplete,
  mapType,
  onMapPress,
  selectedPoint,
}: NoFlyZoneMapViewProps) {
  const t = useT();
  /**
   * ClusteredMapView + Circle/Polygon children caused AIRMap insertReactSubview crashes
   * (invalid index) when panning — the clusterer expects Marker-only children.
   * Plain MapView + a cap on the airports keeps the native tree stable and performant.
   */
  const airportOverlays = useMemo(() => {
    return airports.map((airport) => {
      const radiusM = getAirportCircleRadiusM(airport.type);
      const fillColor = getAirportCircleFillColor(airport.type, 0.3);
      const strokeColor = getAirportPinColor(airport.type);
      const icon = AIRPORT_TYPE_MARKER_ICON[airport.type];
      const stableKey = airportKey(airport);
      return {
        airport,
        stableKey,
        radiusM,
        fillColor,
        strokeColor,
        icon,
        coordinates:
          Platform.OS !== "ios"
            ? circleToPolygonCoords(airport.lat, airport.lon, radiusM)
            : null,
      };
    });
  }, [airports]);

  /**
   * When airport data updates, native Google/Apple map layers often skip repainting custom
   * markers/overlays until the user moves the map. Every new set of airports gets new keys,
   * so the native views remount with fresh geometry.
   */
  const setId = useMemo(() => ++lastSetId, [airports, places]);

  /**
   * Android draws a marker from a picture of its view. Taken too early, the picture is empty and
   * the marker stays invisible, so the pictures are refreshed for a moment after new data.
   */
  const [markersTrackView, setMarkersTrackView] = useState(true);
  useEffect(() => {
    setMarkersTrackView(true);
    const t = setTimeout(() => setMarkersTrackView(false), 750);
    return () => clearTimeout(t);
  }, [airports, places]);

  return (
    <View style={styles.wrapper}>
      <MapView
        ref={mapRef}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        mapType={mapType}
        style={styles.map}
        initialRegion={initialRegion}
        showsUserLocation={false}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        onRegionChangeComplete={onRegionChangeComplete}
        onPress={(event) => {
          const c = event.nativeEvent.coordinate;
          if (!c) return;
          onMapPress?.({ latitude: c.latitude, longitude: c.longitude });
        }}
      >
        <Marker
          coordinate={{ latitude, longitude }}
          title={t("map.currentLocation")}
          anchor={{ x: 0.5, y: 0.5 }}
          tracksViewChanges={markersTrackView}
        >
          <View style={styles.currentLocationMarker}>
            <Ionicons name="locate" size={24} color="#fff" />
          </View>
        </Marker>
        {selectedPoint ? (
          <Marker
            key="tap"
            coordinate={{
              latitude: selectedPoint.latitude,
              longitude: selectedPoint.longitude,
            }}
            accessibilityLabel={t("map.selectedPoint")}
            // The tip of the pin, not its middle, marks the place.
            anchor={{ x: 0.5, y: 0.92 }}
            centerOffset={{ x: 0, y: -17 }}
            tracksViewChanges
            zIndex={1000}
          >
            {/* Not the map's own pin: on the iPhone that one disappears when its colour changes. */}
            <View style={styles.tapMarker}>
              <Ionicons name="location" size={40} color="#fff" style={styles.tapMarkerEdge} />
              <Ionicons name="location" size={34} color={selectedPoint.color} />
            </View>
          </Marker>
        ) : null}
        {places
          .filter((place) => place.outline.length > 2)
          .map((place) => (
            <Polygon
              key={`a-${place.id}-${setId}`}
              coordinates={place.outline}
              holes={place.holes.length > 0 ? place.holes : undefined}
              fillColor={`${PLACE_COLORS[place.kind]}40`}
              strokeColor={PLACE_COLORS[place.kind]}
              strokeWidth={2}
            />
          ))}
        {places.map((place) => (
          <Marker
            key={`i-${place.id}-${setId}`}
            coordinate={iconPoint(place)}
            title={place.name || t(`map.type.${place.kind}`)}
            description={place.name ? t(`map.type.${place.kind}`) : undefined}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={markersTrackView}
          >
            <View style={[styles.placeMarker, { borderColor: PLACE_COLORS[place.kind] }]}>
              <MaterialCommunityIcons
                name={PLACE_ICONS[place.kind]}
                size={14}
                color={PLACE_COLORS[place.kind]}
              />
            </View>
          </Marker>
        ))}
        {airportOverlays.map(
          ({
            airport,
            stableKey,
            radiusM,
            fillColor,
            strokeColor,
            coordinates,
          }) =>
            Platform.OS === "ios" ? (
              <Circle
                key={`c-${stableKey}-${setId}`}
                center={{ latitude: airport.lat, longitude: airport.lon }}
                radius={radiusM}
                fillColor={fillColor}
                strokeColor={strokeColor}
                strokeWidth={2}
              />
            ) : (
              <Polygon
                key={`c-${stableKey}-${setId}`}
                coordinates={coordinates!}
                fillColor={fillColor}
                strokeColor={strokeColor}
                strokeWidth={2}
              />
            ),
        )}
        {airportOverlays.map(
          ({ airport, stableKey, strokeColor: color, icon }) => (
            <Marker
              key={`m-${stableKey}-${setId}`}
              coordinate={{
                latitude: airport.lat,
                longitude: airport.lon,
              }}
              title={airport.name || getAirportTypeLabel(airport.type)}
              description={
                airport.name ? getAirportTypeLabel(airport.type) : undefined
              }
              anchor={{ x: 0.5, y: 0.5 }}
              tracksViewChanges={markersTrackView}
            >
              <View
                style={[styles.airportMarker, { backgroundColor: color }]}
              >
                {icon.family === "ionicons" ? (
                  <Ionicons
                    name={icon.name as keyof typeof Ionicons.glyphMap}
                    size={18}
                    color="#fff"
                  />
                ) : (
                  <MaterialCommunityIcons
                    name={
                      icon.name as keyof typeof MaterialCommunityIcons.glyphMap
                    }
                    size={18}
                    color="#fff"
                  />
                )}
              </View>
            </Marker>
          ),
        )}
      </MapView>
    </View>
  );
}

export const NoFlyZoneMapView = memo(NoFlyZoneMapViewInner);

const styles = StyleSheet.create({
  wrapper: {
    flex: 1,
    position: "relative",
  },
  map: {
    flex: 1,
  },
  currentLocationMarker: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#374151",
    alignItems: "center",
    justifyContent: "center",
  },
  tapMarker: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  tapMarkerEdge: {
    position: "absolute",
  },
  placeMarker: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    backgroundColor: "#1e293b",
    alignItems: "center",
    justifyContent: "center",
  },
  airportMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});
