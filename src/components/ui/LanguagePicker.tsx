import React, { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getLanguage, LANGUAGES, type LanguageSetting } from "../../i18n";
import { useT } from "../../i18n/useT";
import { OptionList } from "./OptionList";

interface LanguagePickerProps {
  value: LanguageSetting;
  onSelect: (language: LanguageSetting) => void;
  /** Called once the list has its place, so the screen can scroll to it. */
  onOpened?: () => void;
}

/** Language row for the settings: shows the current choice and opens the full list on tap. */
export function LanguagePicker({
  value,
  onSelect,
  onOpened,
}: LanguagePickerProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const inUse = LANGUAGES.find(({ id }) => id === getLanguage())?.label;

  return (
    <View style={styles.section}>
      <View style={styles.labelRow}>
        <Ionicons name="language-outline" size={18} color="#94a3b8" />
        <Text style={styles.label}>{t("settings.language")}</Text>
      </View>
      <TouchableOpacity
        style={styles.current}
        onPress={() => setOpen((isOpen) => !isOpen)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.currentText} numberOfLines={1}>
          {value === "auto" ? `${t("settings.languageAuto")} (${inUse})` : inUse}
        </Text>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={18}
          color="#94a3b8"
        />
      </TouchableOpacity>
      {open && (
        <View style={styles.list} onLayout={onOpened}>
          <OptionList<LanguageSetting>
            options={[
              { id: "auto", label: t("settings.languageAuto") },
              ...LANGUAGES,
            ]}
            value={value}
            onSelect={(language) => {
              setOpen(false);
              onSelect(language);
            }}
            getKey={(id) => id}
          />
        </View>
      )}
    </View>
  );
}

/** Same look as OptionList. */
const styles = StyleSheet.create({
  section: { marginBottom: 16 },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  label: { fontSize: 14, fontWeight: "500", color: "#94a3b8" },
  current: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#262626",
    backgroundColor: "#141414",
  },
  currentText: { flex: 1, fontSize: 14, color: "#cbd5e1" },
  list: { marginTop: 8 },
});
