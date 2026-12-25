import type { ImageSourcePropType } from "react-native";

/**
 * Camera tutorials for common aerial scenarios (normal video + built-in Hyperlapse mode:
 * interval-captured frames assembled to a sped-up clip—not long-exposure photo timelapse).
 * Aligned with:
 * - 180° shutter (shutter ≈ 2× frame rate): https://www.dronesloop.club/blog/nd-filters-101
 * - ND strength chart (ND4–ND64), twilight ISO/shutter: https://rotatepilot.com/guides/drone-photography-guide
 * `access`: free = all users; pro = subscription.
 */

export type CameraTutorialAccess = "free" | "pro";

export type CameraTutorialId =
  | "night-hyperlapse"
  | "day-hyperlapse"
  | "golden-hour"
  | "bright-sunny-day"
  | "overcast-light"
  | "winter-snow"
  | "blue-hour"
  | "city-day-night"
  | "real-estate"
  | "landscape-reveal"
  | "water-ocean"
  | "fog-mood"
  | "tracking-cars-action"
  | "night-city-cinematic"
  | "sunset-silhouette";

export interface CameraTutorial {
  /** Also names its texts: `tutorials.<id>.title` and `tutorials.<id>.body`. */
  id: CameraTutorialId;
  iconName: string;
  access: CameraTutorialAccess;
  iso?: string;
  shutter?: string;
  nd?: string;
  fps?: string;
  exampleImage?: ImageSourcePropType;
}

export const CAMERA_TUTORIALS: CameraTutorial[] = [
  {
    id: "night-hyperlapse",
    iconName: "moon-outline",
    access: "free",
    fps: "24fps",
    iso: "600",
    shutter: "1/20",
    nd: "No ND",
    exampleImage: require("../../assets/tutorial-demos/night-hyperlapse.jpg"),
  },
  {
    id: "day-hyperlapse",
    iconName: "videocam-outline",
    access: "free",
    fps: "24fps",
    iso: "100",
    shutter: "1/50",
    nd: "ND16–ND32",
    exampleImage: require("../../assets/tutorial-demos/day-hyperlapse.png"),
  },
  {
    id: "golden-hour",
    iconName: "partly-sunny-outline",
    access: "free",
    fps: "24fps",
    iso: "100",
    shutter: "1/50",
    nd: "ND4–ND8",
    exampleImage: require("../../assets/tutorial-demos/golden-hour.jpg"),
  },
  {
    id: "bright-sunny-day",
    iconName: "sunny-outline",
    access: "pro",
    fps: "24fps",
    iso: "100",
    shutter: "1/50",
    nd: "ND16–ND32",
    exampleImage: require("../../assets/tutorial-demos/bright-sunny-day.jpg"),
  },
  {
    id: "overcast-light",
    iconName: "cloud-outline",
    access: "pro",
    fps: "24fps",
    iso: "100–200",
    shutter: "1/50",
    nd: "ND8–ND16",
    exampleImage: require("../../assets/tutorial-demos/overcast-light.jpg"),
  },
  {
    id: "winter-snow",
    iconName: "snow-outline",
    access: "pro",
    fps: "24fps",
    iso: "100",
    shutter: "1/50",
    nd: "ND32–ND64",
    exampleImage: require("../../assets/tutorial-demos/winter-snow.jpg"),
  },
  {
    id: "blue-hour",
    iconName: "moon-outline",
    access: "pro",
    fps: "24fps",
    iso: "400–800",
    shutter: "1/30–1/60",
    nd: "ND4 / No ND",
    exampleImage: require("../../assets/tutorial-demos/blue-hour.jpg"),
  },
  {
    id: "city-day-night",
    iconName: "business-outline",
    access: "pro",
    fps: "24fps",
    iso: "100–800",
    shutter: "1/50",
    nd: "ND16–ND32 / No ND",
    exampleImage: require("../../assets/tutorial-demos/city-day-night.png"),
  },
  {
    id: "real-estate",
    iconName: "home-outline",
    access: "pro",
    fps: "30fps",
    iso: "100",
    shutter: "1/60",
    nd: "ND8–ND16",
    exampleImage: require("../../assets/tutorial-demos/real-estate.jpg"),
  },
  {
    id: "landscape-reveal",
    iconName: "triangle-outline",
    access: "pro",
    fps: "24fps",
    iso: "100",
    shutter: "1/50",
    nd: "ND8–ND32",
    exampleImage: require("../../assets/tutorial-demos/landscape-reveal.jpg"),
  },
  {
    id: "water-ocean",
    iconName: "water-outline",
    access: "pro",
    fps: "24fps",
    iso: "100",
    shutter: "1/50",
    nd: "ND32–ND64",
    exampleImage: require("../../assets/tutorial-demos/water-ocean.jpg"),
  },
  {
    id: "fog-mood",
    iconName: "cloudy-outline",
    access: "pro",
    fps: "24fps",
    iso: "100–400",
    shutter: "1/50",
    nd: "No ND",
    exampleImage: require("../../assets/tutorial-demos/fog-mood.jpg"),
  },
  {
    id: "tracking-cars-action",
    iconName: "car-sport-outline",
    access: "pro",
    fps: "60fps",
    iso: "100–400",
    shutter: "1/120",
    nd: "ND8–ND32",
    exampleImage: require("../../assets/tutorial-demos/tracking-cars-action.jpg"),
  },
  {
    id: "night-city-cinematic",
    iconName: "business-outline",
    access: "pro",
    fps: "24fps",
    iso: "800–1600",
    shutter: "1/30–1/60",
    nd: "No ND",
    exampleImage: require("../../assets/tutorial-demos/night-city-cinematic.jpg"),
  },
  {
    id: "sunset-silhouette",
    iconName: "sunny-outline",
    access: "pro",
    fps: "24fps",
    iso: "100",
    shutter: "1/100–1/200",
    nd: "ND8–ND16",
    exampleImage: require("../../assets/tutorial-demos/sunset-silhouette.jpg"),
  },
];

export function getCameraTutorialById(id: string): CameraTutorial | undefined {
  return CAMERA_TUTORIALS.find((p) => p.id === id);
}
