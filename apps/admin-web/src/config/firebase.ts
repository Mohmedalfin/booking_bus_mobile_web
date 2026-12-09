import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";

export function initializeFirebase() {
  const useEmulator = import.meta.env.VITE_USE_FIREBASE_EMULATOR === "true";
  if (useEmulator && !import.meta.env.DEV) {
    throw new Error("Auth emulator is development-only");
  }
  const options = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: useEmulator
      ? "demo-mahendra-booking"
      : import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  };
  if (
    !options.apiKey ||
    !options.projectId ||
    !options.appId ||
    !options.authDomain
  ) {
    throw new Error(
      "Firebase client configuration missing; see apps/admin-web/.env.example",
    );
  }
  const existing = getApps().length > 0;
  const app = existing ? getApp() : initializeApp(options);
  const auth = getAuth(app);
  if (!existing && useEmulator) {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", {
      disableWarnings: true,
    });
  }
  return { app, auth };
}
