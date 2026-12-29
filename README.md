# Drone Pal

Drone Pal is a pre-flight companion for drone pilots of all skill levels. Get an instant Go/No-Go assessment from real-time weather and safety data, tailored to your aircraft weight class—from sub-250g minis to heavier rigs.

> Fly with confidence. Protect your gear. Drone Pal turns your phone into a focused safety dashboard: wind, gusts, visibility, geomagnetic activity, and a streamlined no-fly reference—so you can decide faster and fly smarter.

Whether you are planning a golden-hour shoot or a quick line-of-sight flight, Drone Pal surfaces the signals that matter most before you take off.

## Demo

![Drone Pal](https://oktayshakirov.com/assets/images/projects/drone-pal.webp "Drone Pal")

<p align="center">
  <a href="https://play.google.com/store/apps/details?id=com.shadev.dronepal&pli=1"><strong>➥ Get it on Google Play</strong></a>
  &nbsp;·&nbsp;
  <a href="https://apps.apple.com/de/app/drone-pal/id6760303630?l=en-GB"><strong>➥ Download on the App Store</strong></a>
</p>

## Features

- **Weight-class thresholds** — Pick a class (under 250g through 1kg+) so wind and safety alerts match how your drone actually behaves.
- **Go / No-Go at a glance** — Green, yellow, and red status for quick decisions before launch.
- **Precision weather** — Hyper-local wind, gusts, visibility, and precipitation via **Apple WeatherKit**, through a caching Cloudflare Worker that keeps the key off the device.
- **24-hour outlook** — Hourly wind, cloud cover, and temperature to plan timing.
- **Kp index** — Geomagnetic activity for GPS reliability awareness.
- **No-fly reference map** — Airports, heliports, and caution zones as a planning aid (always verify against local rules).
- **Sun and sky** — Sunrise/sunset and UV for lighting and comfort.
- **Camera tutorials** — Scenario-based ISO / shutter / ND / WB starting points
- **Modern UI** — Expo + **NativeWind** (Tailwind), dark high-contrast theme.

> **Disclaimer:** Drone Pal is a safety reference tool. Always comply with local aviation laws and official sources before any flight.

## Stack

- **Expo** (SDK 54) + **TypeScript** + **React Native**
- **NativeWind** (Tailwind) for styling
- **expo-location** for GPS
- **Apple WeatherKit** REST API behind a **Cloudflare Worker** (JWT signing, KV cache, stale fallback)
- **react-native-maps** — map screen (**Google Maps API key** required on Android for dev/production builds)
- **RevenueCat** — subscriptions (`react-native-purchases`)
- **Google Mobile Ads** — configured via Expo plugin in `app.json`

## Installation

### Prerequisites (once per machine)

- **Node.js:** [Install Node.js](https://nodejs.org/en/download/) (LTS recommended)
- **Android Studio:** [Android Studio](https://developer.android.com/studio) (Android builds & emulator)
- **Xcode:** [Xcode](https://developer.apple.com/xcode/) (iOS builds & Simulator, macOS only)
- **CocoaPods:** for native iOS dependencies (`sudo gem install cocoapods` or your preferred setup)

### Local setup

Clone the repo, open it in your editor, and use the project terminal.

- Install dependencies

```sh
yarn install
```

- **Environment:** copy `.env.example` to `.env` and fill in the values. `.env` is gitignored.

```sh
cp .env.example .env
```

| Variable                                  | Purpose                                                                                                                                   |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `WEATHER_PROXY_BASE_URL`                  | Live weather, through the Cloudflare Worker in [`backend/`](backend/README.md).                                                            |
| `REVENUECAT_API_KEY`                      | Public SDK key (optional `REVENUECAT_API_KEY_IOS` / `REVENUECAT_API_KEY_ANDROID`).                                                        |
| `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY` | Android map screen (also read by Gradle from `.env`).                                                                                     |

The Apple WeatherKit key never goes into the app: it is a secret of the Worker. See [`backend/README.md`](backend/README.md).

- Install iOS pods (first time or after native changes)

```sh
cd ios && pod install && cd ..
```

- Start the dev server

```sh
npm start

# OR
yarn start
```

Then press **i** for iOS Simulator, **a** for Android emulator, or use a device with the Expo dev workflow.

- Run on Android (native project)

```sh
npm run android

# OR
yarn android
```

- Run on iOS (macOS)

```sh
npm run ios

# OR
yarn ios
```

## Production build

### Android

```sh
cd android
./gradlew assembleRelease
cd ..
```

Generate a signed **AAB/APK** in Android Studio or with your usual release keystore workflow.

### iOS (macOS, Xcode)

Open `ios/DronePal.xcworkspace` in Xcode and archive, or use `xcodebuild` with scheme **DronePal** and workspace **DronePal.xcworkspace**.

## Project structure

- `backend` — Cloudflare Worker for weather (its `/airports` route only serves app versions before 1.7.0)
- `src/api` — weather client, Kp index
- `src/components` — Safety gauge, weather cards, weight class selector, map-related UI, camera tutorial modals
- `src/constants` — Drone weight classes and thresholds, copy
- `src/data` — the airports and sensitive places on the map, see [Airports](#airports) and [Sensitive places](#sensitive-places)
- `src/hooks` — Location and weather hooks
- `src/types` — Weather and safety types
- `src/utils` — Go/No-Go evaluation, conversions, golden and blue hour, env helpers
- `tests` — unit tests for the logic above and the Worker

## Languages

The app speaks English, German, Spanish, French, Italian, Polish, Brazilian Portuguese, Turkish and Bulgarian. It follows the phone unless a language is picked in the settings.

- `src/i18n/texts/en.ts` is the master list. Add a text there and `yarn typecheck` names every language that still misses it.
- Components use `const t = useT()`; other code imports `t` from `src/i18n`.
- Texts the phone itself shows live in `ios/DronePal/*.lproj` (permission questions), `ios/DronePalWidget/*.lproj` and `modules/gonogo-widget/android/src/main/res/values*` (widgets).
- A new language needs a file in `src/i18n/texts`, a line in `src/i18n/index.ts`, the native files above and an entry in `android/app/src/main/res/xml/locales_config.xml`. `yarn test` checks that nothing is missing.

## Airports

The no-fly map draws about 118,000 airports, heliports and airfields from `src/data/airports.json`. The list ships inside the app, so the map is there at once and works without reception.

`yarn airports` asks OpenStreetMap for the whole world and rewrites the list. Run it before a release and look at the numbers it prints. The data is © OpenStreetMap contributors, under the [Open Database License](https://www.openstreetmap.org/copyright); the credit line in the map's airport window has to stay.

## Sensitive places

The same map draws about 108,000 military areas, prisons, nuclear power stations and strictly protected nature areas (national parks, OpenStreetMap classes 1 and 2) from `src/data/places.json`, also built in. `yarn places` rewrites the list, best together with `yarn airports`; `PLACES_CACHE=<folder>` keeps the big answers for a second try. The outlines are simplified by up to 500 metres, so a tap close to a place also brings the warning (`src/constants/placeKinds.ts`).

The map never says that a flight is allowed: it does not know every rule. `src/components/map/zoneCheck.ts` checks everything at a tapped point, also what is hidden on the map.

## Checks

```sh
yarn typecheck
yarn test
```

Both run on every push through GitHub Actions.

## Troubleshooting

- **React Native:** [React Native troubleshooting](https://reactnative.dev/docs/troubleshooting)
- **Expo:** [Expo documentation](https://docs.expo.dev/)

## License

This project is provided for viewing purposes only. All rights are reserved. No part of this project may be copied, modified, or redistributed without explicit written permission from the author.
