import React, { useState, useCallback, useEffect, useRef } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  Pressable,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { caps } from "../../i18n";
import { useT } from "../../i18n/useT";
import { placeSearchUrl } from "../../utils/placeSearch";

const SEARCH_DEBOUNCE_MS = 300;

interface SearchResult {
  lat: string;
  lon: string;
  display_name: string;
  type?: string;
}

interface LocationPickerModalProps {
  visible: boolean;
  onClose: () => void;
  onSelect: (location: {
    latitude: number;
    longitude: number;
    placeName: string | null;
  }) => void;
  onUseCurrent: () => void;
  currentPlaceName: string | null;
}

export function LocationPickerModal({
  visible,
  onClose,
  onSelect,
  onUseCurrent,
  currentPlaceName,
}: LocationPickerModalProps) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  /** The text the shown results belong to, so "nothing found" waits for an answer. */
  const [searchedFor, setSearchedFor] = useState("");
  const latestSearch = useRef(0);

  const searchPlaces = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    const search = ++latestSearch.current;
    setSearching(true);
    setSearchError(false);
    try {
      const res = await fetch(placeSearchUrl(trimmed), {
        headers: { "User-Agent": "DronePal/1.0" },
      });
      if (!res.ok) throw new Error("Search failed");
      const data = await res.json();
      if (search !== latestSearch.current) return;
      setResults(Array.isArray(data) ? data : []);
    } catch {
      if (search !== latestSearch.current) return;
      setSearchError(true);
      setResults([]);
    }
    setSearchedFor(trimmed);
    setSearching(false);
  }, []);

  useEffect(() => {
    if (!visible || !query.trim()) {
      latestSearch.current++;
      if (!visible) setQuery("");
      setResults([]);
      setSearching(false);
      setSearchError(false);
      setSearchedFor("");
      return;
    }
    const t = setTimeout(() => {
      searchPlaces(query);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query, visible, searchPlaces]);

  const handleSelect = (item: SearchResult) => {
    Keyboard.dismiss();
    onSelect({
      latitude: parseFloat(item.lat),
      longitude: parseFloat(item.lon),
      placeName: item.display_name || null,
    });
    onClose();
  };

  const handleUseCurrent = () => {
    Keyboard.dismiss();
    onUseCurrent();
    onClose();
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <Pressable className="flex-1 bg-black/60 justify-start" onPress={onClose} accessible={false}>
          <Pressable
            className="bg-card border-b border-border rounded-b-3xl max-h-[88%] w-full"
            style={{ paddingTop: Math.max(insets.top, 12) }}
            onPress={(e) => e.stopPropagation()}
            accessible={false}
          >
            <View className="w-12 h-1 bg-slate-600 rounded-full self-center mb-3" />
            <View className="px-4 pb-6 shrink">
              <Text className="section-label mb-2">{caps(t("location.choose"))}</Text>
              <TextInput
                className="bg-surface border border-border rounded-xl px-4 py-3 text-white text-base mb-3"
                placeholder={t("location.placeholder")}
                placeholderTextColor="#64748b"
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
                autoCorrect={false}
                clearButtonMode="while-editing"
              />
            {searching && (
              <View className="py-4 items-center">
                <ActivityIndicator size="small" color="#94a3b8" />
              </View>
            )}
            {searchError && (
              <Text className="text-danger-red text-sm mb-2">
                {t("location.failed")}
              </Text>
            )}
            {currentPlaceName && (
              <TouchableOpacity
                onPress={handleUseCurrent}
                className="flex-row items-center gap-3 py-3 px-3 rounded-xl bg-surface/80 border border-border mb-3"
                activeOpacity={0.7}
              >
                <Ionicons name="locate" size={22} color="#94a3b8" />
                <View className="flex-1">
                  <Text className="text-white font-medium">
                    {t("location.useCurrent")}
                  </Text>
                  <Text
                    className="text-slate-400 text-sm mt-0.5"
                    numberOfLines={1}
                  >
                    {currentPlaceName}
                  </Text>
                </View>
              </TouchableOpacity>
            )}
            {!searching && results.length > 0 && (
              <FlatList
                data={results}
                keyExtractor={(item) =>
                  `${item.lat}-${item.lon}-${item.display_name}`
                }
                className="max-h-64"
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <TouchableOpacity
                    onPress={() => handleSelect(item)}
                    className="py-3 px-3 rounded-lg border-b border-border/50"
                    activeOpacity={0.7}
                  >
                    <Text className="text-white" numberOfLines={2}>
                      {item.display_name}
                    </Text>
                  </TouchableOpacity>
                )}
              />
            )}
            {!searching &&
              searchedFor.length > 0 &&
              searchedFor === query.trim() &&
              results.length === 0 &&
              !searchError && (
                <Text className="text-slate-400 text-sm py-4">
                  {t("location.none")}
                </Text>
              )}
          </View>
        </Pressable>
      </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
