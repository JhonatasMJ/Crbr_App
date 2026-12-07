require("dotenv/config");

const appJson = require("./app.json");

const FIREBASE_ENV_KEYS = [
  "EXPO_PUBLIC_FIREBASE_API_KEY",
  "EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "EXPO_PUBLIC_FIREBASE_DATABASE_URL",
  "EXPO_PUBLIC_FIREBASE_PROJECT_ID",
  "EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  "EXPO_PUBLIC_FIREBASE_APP_ID",
];

function getFirebaseExtra() {
  return {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    databaseURL: process.env.EXPO_PUBLIC_FIREBASE_DATABASE_URL,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  };
}

const firebase = getFirebaseExtra();

const oneSignalAppId = process.env.EXPO_PUBLIC_ONESIGNAL_APP_ID;

/**
 * iOS: "production" usa o APNs de produção (TestFlight/App Store);
 * "development" usa o sandbox (builds de desenvolvimento).
 */
const oneSignalMode =
  process.env.EAS_BUILD_PROFILE === "production" ? "production" : "development";

if (process.env.EAS_BUILD === "true") {
  const missing = [...FIREBASE_ENV_KEYS, "EXPO_PUBLIC_ONESIGNAL_APP_ID"].filter(
    (key) => !process.env[key]?.trim(),
  );
  if (missing.length > 0) {
    throw new Error(
      `Build EAS sem variáveis obrigatórias. Configure em https://expo.dev (Environment variables → production): ${missing.join(", ")}`,
    );
  }
}

/** @type {import('expo/config').ExpoConfig} */
module.exports = {
  expo: {
    ...appJson.expo,
    // O plugin do OneSignal precisa ser o primeiro da lista.
    plugins: [
      ["onesignal-expo-plugin", { mode: oneSignalMode }],
      ...appJson.expo.plugins,
    ],
    extra: {
      ...appJson.expo.extra,
      firebase,
      oneSignalAppId,
    },
  },
};
