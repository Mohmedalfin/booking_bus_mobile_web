import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { parseEnv } from "../src/config/env.js";
import { createDatabase } from "../src/db/client.js";
import { initializeApp, deleteApp } from "firebase/app";
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  getDoc,
  doc,
  terminate,
} from "firebase/firestore";

const projectId = "demo-mahendra-booking";
assert.equal(process.env.GCLOUD_PROJECT, projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8085");
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
const database = createDatabase(
  parseEnv({
    ...process.env,
    NODE_ENV: "test",
    FIREBASE_MODE: "emulator",
    FIREBASE_PROJECT_ID: projectId,
    CORS_ORIGINS: "http://localhost:5173",
  }),
);
const client = initializeApp(
  { projectId, apiKey: "emulator-only-key", appId: "emulator-only-app" },
  "client-smoke",
);
const auth = getAuth(client);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
const store = getFirestore(client);
connectFirestoreEmulator(store, "127.0.0.1", 8085);
let uid: string | undefined;
const email = `firebase-smoke-${randomUUID()}@example.invalid`;
const password = `Emulator-Only-${randomUUID()}`;
try {
  const user = await createUserWithEmailAndPassword(auth, email, password);
  uid = user.user.uid;
  console.log("PASS: synthetic user created only in Auth emulator");
  await signOut(auth);
  assert.equal(auth.currentUser, null);
  const signedIn = await signInWithEmailAndPassword(auth, email, password);
  assert.equal(signedIn.user.uid, uid);
  console.log(
    "PASS: explicit Email/Password sign-in after sign-out in emulator",
  );
  const token = await signedIn.user.getIdToken();
  const decoded = await database.auth.verifyIdToken(token);
  assert.equal(decoded.uid, uid);
  assert.equal(decoded.aud, projectId);
  assert.equal(decoded.iss, `https://securetoken.google.com/${projectId}`);
  console.log("PASS: Admin SDK verifies emulator ID token uid/audience/issuer");
  await database.checkReady();
  assert.equal(
    (await database.firestore.doc("_health/readiness").get()).exists,
    false,
  );
  console.log("PASS: Admin Firestore read without creating documents");
  await assert.rejects(
    getDoc(doc(store, "_health/readiness")),
    (error: unknown) => {
      return (
        error instanceof Error &&
        "code" in error &&
        error.code === "permission-denied"
      );
    },
  );
  console.log("PASS: authenticated direct client read denied by Rules");
} finally {
  try {
    await signOut(auth);
    if (uid) {
      await database.auth.deleteUser(uid);
      await assert.rejects(database.auth.getUser(uid), (error: unknown) => {
        return (
          error instanceof Error &&
          "code" in error &&
          error.code === "auth/user-not-found"
        );
      });
      console.log(
        "PASS: synthetic emulator user deleted; lookup confirms user-not-found",
      );
    }
  } finally {
    await terminate(store);
    await deleteApp(client);
    await database.close();
  }
}
