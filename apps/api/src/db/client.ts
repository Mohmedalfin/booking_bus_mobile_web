import {
  applicationDefault,
  deleteApp,
  initializeApp,
} from "firebase-admin/app";
import { getAppCheck } from "firebase-admin/app-check";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import type { Environment } from "../config/env.js";

export function createDatabase(env: Environment) {
  // Emulator discovery is explicit and validated before an unsigned token can be accepted.
  if (env.FIREBASE_MODE === "emulator") {
    process.env.FIRESTORE_EMULATOR_HOST = env.FIRESTORE_EMULATOR_HOST;
    process.env.FIREBASE_AUTH_EMULATOR_HOST = env.FIREBASE_AUTH_EMULATOR_HOST;
  }
  const credential =
    env.FIREBASE_MODE === "cloud" ? applicationDefault() : undefined;
  const app = initializeApp(
    {
      projectId: env.FIREBASE_PROJECT_ID,
      ...(credential ? { credential } : {}),
    },
    "mahendra-api",
  );
  const firestore = getFirestore(app);
  const auth = getAuth(app);
  return {
    firestore,
    auth,
    appCheck: getAppCheck(app),
    /** Private proof bucket; null when PROOF_STORAGE_BUCKET is not configured. */
    proofBucket: env.PROOF_STORAGE_BUCKET
      ? getStorage(app).bucket(env.PROOF_STORAGE_BUCKET)
      : null,
    async checkReady() {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          (async () => {
            // Missing/invalid ADC must fail here: once Firestore starts without
            // credentials it emits rejections outside this promise and crashes Node.
            if (credential) await credential.getAccessToken();
            await firestore.doc("_health/readiness").get();
          })(),
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(
              () => reject(new Error("Firebase readiness timed out")),
              3000,
            );
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    },
    async close() {
      await firestore.terminate();
      await deleteApp(app);
    },
  };
}
