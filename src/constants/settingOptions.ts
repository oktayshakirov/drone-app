import type { Translate } from "../i18n";
import type { TimeFormat, Units, WindUnit } from "../types/settings";
import { WEIGHT_CLASS_OPTIONS, type WeightClassId } from "./droneThresholds";

/** Choices shared by the settings window and the first-start screens. */

interface Option<T> {
  id: T;
  label: string;
}

export function unitOptions(t: Translate): Option<Units>[] {
  return [
    { id: "imperial", label: t("units.imperial") },
    { id: "metric", label: t("units.metric") },
  ];
}

export function windOptions(t: Translate): Option<WindUnit>[] {
  return [
    { id: "mph", label: "mph" },
    { id: "kmh", label: t("units.kmh") },
    { id: "ms", label: t("units.ms") },
    { id: "knots", label: t("units.knots") },
  ];
}

export function timeOptions(t: Translate): Option<TimeFormat>[] {
  return [
    { id: "12h", label: t("units.h12") },
    { id: "24h", label: t("units.h24") },
  ];
}

export function weightClassOptions(t: Translate): Option<WeightClassId>[] {
  return WEIGHT_CLASS_OPTIONS.map(({ id, label }) => ({
    id,
    label: label.replace(/k?g\b/g, (unit) => t(unit === "kg" ? "units.kg" : "units.g")),
  }));
}
