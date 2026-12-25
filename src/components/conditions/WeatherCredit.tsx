import React from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useT } from "../../i18n/useT";

/** Apple's page with everyone whose data is in Apple Weather. */
const DATA_SOURCES_URL =
  "https://developer.apple.com/weatherkit/data-source-attribution/";

/**
 * Apple's rule for every app that shows its weather data: the Apple Weather trademark and the link to
 * the other data sources. Both have to stay on the main screen.
 */
export function WeatherCredit() {
  const t = useT();
  return (
    <View className="mt-8 pt-4 border-t border-border items-center gap-2">
      <View className="flex-row items-center justify-center gap-1.5">
        <Text className="text-slate-500 text-xs font-bold">
          {t("home.poweredBy")}
        </Text>
        <View className="px-2">
          <Ionicons name="logo-apple" size={14} color="#94a3b8" />
        </View>
        {/* Apple's trademark: shown next to its logo and never translated. */}
        <Text className="text-slate-500 text-xs font-bold">Weather</Text>
      </View>
      <Pressable
        onPress={() => {
          Linking.openURL(DATA_SOURCES_URL).catch(() => undefined);
        }}
        accessibilityRole="link"
        hitSlop={{ top: 6, bottom: 12, left: 16, right: 16 }}
        className="active:opacity-70"
      >
        <Text className="text-slate-500 text-xs underline">
          {t("home.dataSources")}
        </Text>
      </Pressable>
    </View>
  );
}
