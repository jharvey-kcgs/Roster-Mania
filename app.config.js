// Same two-variant pattern as League Base: two real, separate App Store
// Connect apps share this one codebase — UAT (TestFlight, all regular
// builds) and Store (App Store submission only) — distinguished purely by
// the APP_VARIANT env var that eas.json's "store" build profile sets.
//
// Default (no env var — a plain `eas build` runs the "production" profile,
// which extends "uat"): UAT.
//   name: "Roster Mania (UAT)"
//   bundleIdentifier / package: com.JHarvey.RosterMania
//
// APP_VARIANT=production (only ever set by `eas build --profile store`):
// Store.
//   name: "Roster Mania" (fall back to "My Roster Mania" if the name is
//     taken in App Store Connect)
//   bundleIdentifier / package: com.JHarvey.RosterManiaStore
//
// Both bundle identifiers are permanent once Apple registers them.
//
// extra.eas.projectId is intentionally missing: run `eas init`, then paste
// the projectId it prints into the `extra.eas` block below by hand (eas-cli
// can't write to a dynamic config like this one).

const IS_STORE = process.env.APP_VARIANT === 'production';

// The user-facing version lives in version.json so it can be bumped by script
// on every build (see scripts/bump-version.js and the build:* npm scripts).
// The build NUMBER is separate — EAS increments that itself (autoIncrement).
const { version: APP_VERSION } = require('./version.json');

module.exports = {
  expo: {
    name: IS_STORE ? 'Roster Mania' : 'Roster Mania (UAT)',
    slug: 'roster-mania',
    scheme: 'rostermania',
    version: APP_VERSION,
    orientation: 'portrait',
    userInterfaceStyle: 'dark',
    assetBundlePatterns: ['**/*'],
    // Icon background and splash/adaptive-icon backgrounds all use the logo's navy (#0B1F4B)
    // so the icon square blends into them. The app's own screens use the darker
    // colors.bg from src/theme/colors.ts.
    icon: './assets/icon.png',
    ios: {
      // true means App Store Connect will ask for a separate iPad
      // screenshot set (2048 x 2732px) — same as League Base.
      supportsTablet: true,
      // Answers App Store Connect's encryption-compliance prompt
      // permanently. Accurate: this app makes no network requests at all
      // and uses no custom or third-party encryption.
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
      },
      bundleIdentifier: IS_STORE ? 'com.JHarvey.RosterManiaStore' : 'com.JHarvey.RosterMania',
    },
    android: {
      package: IS_STORE ? 'com.JHarvey.RosterManiaStore' : 'com.JHarvey.RosterMania',
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-icon.png',
        backgroundColor: '#0B1F4B',
      },
    },
    plugins: [
      'expo-router',
      'expo-font',
      [
        'expo-splash-screen',
        {
          image: './assets/icon.png',
          imageWidth: 200,
          backgroundColor: '#0B1F4B',
        },
      ],
    ],
    extra: {
      variant: IS_STORE ? 'store' : 'uat',
      eas: {
        projectId: 'c461d650-774f-4e89-b48b-b449b17172d9',
      },
    },
  },
};
