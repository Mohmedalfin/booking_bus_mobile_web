import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { parseEnv } from "../../src/config/env.js";
import { createDatabase } from "../../src/db/client.js";
import { COLLECTIONS } from "../../src/db/collections.js";
import { runDomainTransaction } from "../../src/db/transaction.js";
import {
  newScheduleGuard,
  prepareDayPlacement,
} from "../../src/modules/scheduling/schedule-guard.js";
import type { Interval } from "../../src/common/wib-time.js";

export const PROJECT_ID = "demo-mahendra-booking";

export function openTestDatabase() {
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8085") {
    throw new Error(
      "Emulator test wajib dijalankan lewat firebase emulators:exec (127.0.0.1:8085)",
    );
  }
  return createDatabase(
    parseEnv({
      NODE_ENV: "test",
      FIREBASE_MODE: "emulator",
      FIREBASE_PROJECT_ID: PROJECT_ID,
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8085",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      CORS_ORIGINS: "http://localhost:5173",
    }),
  );
}

export type TestDatabase = ReturnType<typeof openTestDatabase>;

/** A fresh bus ID + guard per test keeps tests independent without wiping data. */
export async function createTestBus(db: TestDatabase, now: Date) {
  const busId = `test-bus-${randomUUID()}`;
  await db.firestore
    .collection(COLLECTIONS.scheduleGuards)
    .doc(busId)
    .create(newScheduleGuard(busId, now));
  return busId;
}

export const wib = (iso: string) => new Date(`${iso}+07:00`);
export const span = (start: string, end: string): Interval => ({
  start: wib(start),
  end: wib(end),
});

/** Mirrors how submit (PH-04) will use the primitive: guard + overlap check + HOLD. */
export function placeHold(
  db: TestDatabase,
  input: {
    busId: string;
    occupied: Interval;
    now: Date;
    holdMinutes?: number;
    maxAttempts?: number;
  },
) {
  const bookingId = `test-booking-${randomUUID()}`;
  return runDomainTransaction(
    db.firestore,
    async (tx) => {
      const placement = await prepareDayPlacement(db.firestore, tx, {
        busId: input.busId,
        occupied: input.occupied,
        now: input.now,
        correlationId: bookingId,
      });
      return placement.commit({
        kind: "BOOKING",
        state: "HOLD",
        bookingId,
        maintenanceId: null,
        holdExpiresAt: Timestamp.fromMillis(
          input.now.getTime() + (input.holdMinutes ?? 60) * 60_000,
        ),
        reason: null,
        createdBy: "emulator-test",
      })[0]!;
    },
    { maxAttempts: input.maxAttempts ?? 25 },
  );
}

export function placeMaintenance(
  db: TestDatabase,
  input: { busId: string; occupied: Interval; now: Date },
) {
  return runDomainTransaction(
    db.firestore,
    async (tx) => {
      const placement = await prepareDayPlacement(db.firestore, tx, {
        ...input,
        correlationId: `maintenance-${randomUUID()}`,
      });
      return placement.commit({
        kind: "MAINTENANCE",
        state: "BLOCKED",
        bookingId: null,
        maintenanceId: `test-maintenance-${randomUUID()}`,
        holdExpiresAt: null,
        reason: "Servis berkala (uji)",
        createdBy: "emulator-test",
      })[0]!;
    },
    { maxAttempts: 25 },
  );
}

export async function daysOf(db: TestDatabase, busId: string) {
  const snapshot = await db.firestore
    .collection(COLLECTIONS.busDays)
    .where("busId", "==", busId)
    .get();
  return snapshot.docs.map((doc) => doc.data());
}

export async function guardVersion(db: TestDatabase, busId: string) {
  return (
    await db.firestore.collection(COLLECTIONS.scheduleGuards).doc(busId).get()
  ).get("version") as number;
}
