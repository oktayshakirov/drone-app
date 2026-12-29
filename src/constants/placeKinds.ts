import type { PlaceKind } from "../utils/places";

/** Rows of the legend, most important first. */
export const PLACE_KINDS: readonly PlaceKind[] = ["nuclear", "military", "prison", "nature"];

export const PLACE_COLORS: Record<PlaceKind, string> = {
  nuclear: "#ec4899",
  military: "#ef4444",
  prison: "#cbd5e1",
  nature: "#22c55e",
};

/** Icons of MaterialCommunityIcons. */
export const PLACE_ICONS = {
  nuclear: "radioactive",
  military: "shield-star",
  prison: "handcuffs",
  nature: "pine-tree",
} as const satisfies Record<PlaceKind, string>;

/**
 * How close to a place a tap still brings a warning. No law sets these for the whole world: many
 * countries keep drones away from the surroundings too, and from far around a nuclear power station.
 * It is also never less than the outlines are simplified by, see scripts/build-places.mjs.
 */
export const PLACE_WARNING_M: Record<PlaceKind, number> = {
  nuclear: 5000,
  military: 500,
  prison: 500,
  nature: 500,
};
