import { afterAll, describe, expect, it } from "vitest";
import { AppError } from "../../src/common/errors.js";
import { runDomainTransaction } from "../../src/db/transaction.js";
import { prepareDayPlacement } from "../../src/modules/scheduling/schedule-guard.js";
import {
  createTestBus,
  guardVersion,
  openTestDatabase,
  placeHold,
  placeMaintenance,
  daysOf,
  span,
  wib,
} from "./helpers.js";

const db = openTestDatabase();
const now = wib("2026-12-10T08:00:00");
afterAll(() => db.close());

const codeOf = (result: PromiseSettledResult<unknown>) =>
  result.status === "rejected" ? (result.reason as AppError).code : "OK";

describe("DB-AC-06: concurrent submits on an empty schedule", () => {
  it("10 parallel HOLDs on the same bus/interval → exactly one wins", async () => {
    const busId = await createTestBus(db, now);
    const occupied = span("2026-12-20T06:00:00", "2026-12-21T22:00:00");
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => placeHold(db, { busId, occupied, now })),
    );
    const codes = results.map(codeOf);
    expect(codes.filter((c) => c === "OK")).toHaveLength(1);
    expect(codes.filter((c) => c === "SCHEDULE_CONFLICT")).toHaveLength(9);
    // The winner occupies the two WIB dates of its interval, nothing else.
    expect(await daysOf(db, busId)).toHaveLength(2);
    expect(await guardVersion(db, busId)).toBe(2);
  });
});

describe("DB-AC-05: per-day (busDays) rules on real data", () => {
  it("accepts different dates and different buses, rejects the same date", async () => {
    const busA = await createTestBus(db, now);
    const busB = await createTestBus(db, now);
    const morning = span("2026-12-20T06:00:00", "2026-12-20T12:00:00");
    await placeHold(db, { busId: busA, occupied: morning, now });
    await expect(
      placeHold(db, {
        busId: busA,
        occupied: span("2026-12-21T06:00:00", "2026-12-21T18:00:00"),
        now,
      }),
    ).resolves.toBeTypeOf("string");
    await expect(
      placeHold(db, { busId: busB, occupied: morning, now }),
    ).resolves.toBeTypeOf("string");
    // Same WIB date, non-overlapping hours: still one bus per day (laporan busDays).
    await expect(
      placeHold(db, {
        busId: busA,
        occupied: span("2026-12-20T14:00:00", "2026-12-20T18:00:00"),
        now,
      }),
    ).rejects.toMatchObject({ code: "SCHEDULE_CONFLICT" });
    expect(await daysOf(db, busA)).toHaveLength(2);
  });
  it("a trip ending exactly at 00:00 does not occupy the next date", async () => {
    const busId = await createTestBus(db, now);
    await placeHold(db, {
      busId,
      occupied: span("2026-12-26T06:00:00", "2026-12-27T00:00:00"),
      now,
    });
    await expect(
      placeHold(db, {
        busId,
        occupied: span("2026-12-27T06:00:00", "2026-12-27T10:00:00"),
        now,
      }),
    ).resolves.toBeTypeOf("string");
  });
  it("detects overlap across months and keys each day by its own month", async () => {
    const busId = await createTestBus(db, now);
    await placeHold(db, {
      busId,
      occupied: span("2026-12-31T20:00:00", "2027-01-02T08:00:00"),
      now,
    });
    await expect(
      placeHold(db, {
        busId,
        occupied: span("2027-01-01T06:00:00", "2027-01-01T10:00:00"),
        now,
      }),
    ).rejects.toMatchObject({ code: "SCHEDULE_CONFLICT" });
    const days = await daysOf(db, busId);
    expect(days.map((d) => [d.date, d.monthKey])).toEqual(
      expect.arrayContaining([
        ["2026-12-31", "2026-12"],
        ["2027-01-01", "2027-01"],
        ["2027-01-02", "2027-01"],
      ]),
    );
    expect(days).toHaveLength(3);
  });
  it("refuses periods longer than the technical day limit", async () => {
    const busId = await createTestBus(db, now);
    await expect(
      placeHold(db, {
        busId,
        occupied: span("2027-02-01T06:00:00", "2027-05-01T06:00:00"),
        now,
      }),
    ).rejects.toMatchObject({ code: "INVALID_INTERVAL" });
  });
});

describe("DB-AC-07: every writer goes through the same guard", () => {
  it("maintenance vs HOLD in parallel → exactly one wins", async () => {
    const busId = await createTestBus(db, now);
    const occupied = span("2026-12-22T06:00:00", "2026-12-22T18:00:00");
    const results = await Promise.allSettled([
      placeMaintenance(db, { busId, occupied, now }),
      placeHold(db, { busId, occupied, now }),
      placeMaintenance(db, { busId, occupied, now }),
      placeHold(db, { busId, occupied, now }),
    ]);
    expect(results.map(codeOf).filter((c) => c === "OK")).toHaveLength(1);
    expect(await daysOf(db, busId)).toHaveLength(1);
  });
  it("an expired HOLD no longer blocks and is reported as stale", async () => {
    const busId = await createTestBus(db, now);
    const occupied = span("2026-12-23T06:00:00", "2026-12-23T18:00:00");
    await placeHold(db, { busId, occupied, now, holdMinutes: 30 });
    const later = new Date(now.getTime() + 31 * 60_000);
    const stale = await runDomainTransaction(db.firestore, async (tx) => {
      const placement = await prepareDayPlacement(db.firestore, tx, {
        busId,
        occupied,
        now: later,
        correlationId: "check",
      });
      return placement.staleBookingIds.length;
    });
    expect(stale).toBe(1);
    await expect(
      placeHold(db, { busId, occupied, now: later }),
    ).resolves.toBeTypeOf("string");
  });
  it("rolls back every write when the transaction fails after placing busDays", async () => {
    const busId = await createTestBus(db, now);
    const occupied = span("2026-12-24T06:00:00", "2026-12-24T18:00:00");
    await expect(
      runDomainTransaction(db.firestore, async (tx) => {
        const placement = await prepareDayPlacement(db.firestore, tx, {
          busId,
          occupied,
          now,
          correlationId: "rollback",
        });
        placement.commit({
          kind: "MAINTENANCE",
          state: "BLOCKED",
          bookingId: null,
          maintenanceId: "maintenance-rollback",
          holdExpiresAt: null,
          reason: "Akan gagal",
          createdBy: "emulator-test",
        });
        throw new AppError(
          "POLICY_NOT_CONFIGURED",
          "Simulasi gagal setelah tulis",
        );
      }),
    ).rejects.toMatchObject({ code: "POLICY_NOT_CONFIGURED" });
    expect(await daysOf(db, busId)).toHaveLength(0);
    expect(await guardVersion(db, busId)).toBe(1);
  });
  it("rejects writers on a bus without a guard", async () => {
    await expect(
      placeHold(db, {
        busId: "bus-tanpa-guard",
        occupied: span("2026-12-25T06:00:00", "2026-12-25T08:00:00"),
        now,
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
