// Cloud write probe: proves the API identity (ADC) can create, transact and delete in
// Firestore. Touches only _health/write-probe-<uuid> and always deletes it.
// Requires CONFIRM_CLOUD_WRITE_PROBE=<FIREBASE_PROJECT_ID> so it never runs by accident.
import { randomUUID } from "node:crypto";
import { loadEnv } from "../src/config/env.js";
import { createDatabase } from "../src/db/client.js";

const env = loadEnv();
if (env.FIREBASE_MODE !== "cloud") {
  throw new Error("Probe ini hanya untuk FIREBASE_MODE=cloud");
}
if (process.env.CONFIRM_CLOUD_WRITE_PROBE !== env.FIREBASE_PROJECT_ID) {
  throw new Error(
    `Set CONFIRM_CLOUD_WRITE_PROBE=${env.FIREBASE_PROJECT_ID} untuk mengonfirmasi target`,
  );
}

const db = createDatabase(env);
const ref = db.firestore.doc(`_health/write-probe-${randomUUID()}`);
const result: Record<string, unknown> = {
  projectId: env.FIREBASE_PROJECT_ID,
  document: ref.path,
};
let created = false;
try {
  await ref.create({ probe: true, counter: 0, createdAt: new Date() });
  created = true;
  result.create = "PASS";
  result.readBack = (await ref.get()).get("probe") === true ? "PASS" : "FAIL";
  await db.firestore.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    tx.update(ref, { counter: (snapshot.get("counter") as number) + 1 });
  });
  result.transaction = (await ref.get()).get("counter") === 1 ? "PASS" : "FAIL";
} catch (error) {
  result.error = (error as { code?: unknown }).code ?? (error as Error).message;
} finally {
  if (created) {
    await ref.delete();
    result.deletedAndGone = (await ref.get()).exists ? "FAIL" : "PASS";
  }
  await db.close();
}
console.log(JSON.stringify(result));
const failed = ["create", "readBack", "transaction", "deletedAndGone"].some(
  (key) => result[key] !== "PASS",
);
process.exitCode = failed ? 1 : 0;
