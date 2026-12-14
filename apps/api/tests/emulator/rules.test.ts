import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertFails,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, it } from "vitest";
import { PROJECT_ID } from "./helpers.js";

// NF-01 (emulator part): clients never touch Firestore directly; everything goes
// through the API. Admin SDK bypasses Rules, so this only proves the client path.
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host: "127.0.0.1",
      port: 8085,
      rules: readFileSync(
        resolve(import.meta.dirname, "../../../../firestore.rules"),
        "utf8",
      ),
    },
  });
});
afterAll(async () => env.cleanup());

const contexts = () => ({
  unauthenticated: env.unauthenticatedContext().firestore(),
  customer: env
    .authenticatedContext("rules-customer", { email: "c@test.local" })
    .firestore(),
  adminClaim: env
    .authenticatedContext("rules-admin", { admin: true, role: "admin" })
    .firestore(),
});

describe("firestore.rules deny-all", () => {
  for (const name of ["unauthenticated", "customer", "adminClaim"] as const) {
    it(`denies ${name} client reads and writes`, async () => {
      const db = contexts()[name];
      await assertFails(getDoc(doc(db, "users/rules-customer")));
      await assertFails(
        setDoc(doc(db, "users/rules-customer"), { role: "admin" }),
      );
      await assertFails(getDocs(collection(db, "bookings")));
      await assertFails(
        setDoc(doc(db, "busDays/any-bus_2026-12-20"), { version: 1 }),
      );
      await assertFails(getDoc(doc(db, "auditLogs/x")));
    });
  }
});
