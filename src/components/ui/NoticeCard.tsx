import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

interface NoticeAction {
  label: string;
  onPress: () => void;
}

interface NoticeCardProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  text?: string;
  /** The first one is highlighted. */
  actions: NoticeAction[];
}

/** Takes the place of the conditions when there is nothing to show, says why and offers a way out. */
export function NoticeCard({ icon, title, text, actions }: NoticeCardProps) {
  return (
    <View className="rounded-xl border border-border bg-card px-5 py-8 items-center">
      <Ionicons name={icon} size={36} color="#94a3b8" />
      <Text className="mt-3 text-white text-base font-semibold text-center">
        {title}
      </Text>
      {text ? (
        <Text className="mt-2 text-slate-400 text-sm leading-5 text-center">
          {text}
        </Text>
      ) : null}
      <View className="mt-5 w-full max-w-sm gap-2">
        {actions.map(({ label, onPress }, index) => (
          <Pressable
            key={label}
            onPress={onPress}
            accessibilityRole="button"
            className={`rounded-lg px-4 py-3 items-center active:opacity-80 ${
              index === 0
                ? "bg-[rgba(255,198,130,0.8)]"
                : "border border-border bg-surface"
            }`}
          >
            <Text
              className={`text-sm font-semibold text-center ${
                index === 0 ? "text-black" : "text-slate-200"
              }`}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
