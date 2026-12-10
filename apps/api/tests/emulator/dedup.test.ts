import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { afterAll, describe, expect, it } from "vitest";
import type { AppError } from "../../src/common/errors.js";
import { COLLECTIONS, receiptDocId } from "../../src/db/collections.js";
import { paymentReceiptSchema } from "../../src/db/schemas/index.js";
import {
  checkIdempotency,
  prepareUniqueKey,
  runDomainTransaction,
} from "../../src/db/transaction.js";
import { openTestDatabase, wib } from "./helpers.js";

const db = openTestDatabase();
const now = wib("2026-12-10T08:00:00");
afterAll(() => db.close());

const codeOf = (result: PromiseSettledResult<unknown>) =>
  result.status === "rejected" ? (result.reason as AppError).code : "OK";

describe("DB-AC-04: unique keys", () => {
  it("two owners claiming the same bus code in parallel → one DUPLICATE_KEY", async () => {
    const code = `BUS-${randomUUID().slice(0, 8).toUpperCase()}`;
    const claim = (owner: string) =>
      runDomainTransaction(
        db.firestore,
        async (tx) => {
          const write = await prepareUniqueKey(db.firestore, tx, {
            kind: "busCode",
            value: code,
            ownerPath: owner,
            now,
          });
          write();
        },
        { maxAttempts: 25 },
      );
    const results = await Promise.allSettled([
      claim("buses/a"),
      claim("buses/b"),
    ]);
    expect(results.map(codeOf).sort()).toEqual(["DUPLICATE_KEY", "OK"]);
  });
  it("re-claiming by the same owner is a no-op", async () => {
    const code = `BUS-${randomUUID().slice(0, 8).toUpperCase()}`;
    const claim = () =>
      runDomainTransaction(db.firestore, async (tx) => {
        (
          await prepareUniqueKey(db.firestore, tx, {
            kind: "busCode",
            value: code,
            ownerPath: "buses/a",
            now,
          })
        )();
      });
    await claim();
    await expect(claim()).resolves.toBeUndefined();
  });
});

describe("DB-AC-08: idempotency and payment dedup", () => {
  const submit = (key: string, payload: object) =>
    runDomainTransaction(db.firestore, async (tx) => {
      const check = await checkIdempotency(db.firestore, tx, {
        uid: "uid-test",
        action: "booking.submit",
        key,
        payload,
        now,
        ttlHours: 24,
      });
      if (check.status === "replay")
        return { replay: true, ref: check.resultRef };
      const ref = `bookings/${randomUUID()}`;
      check.record(ref);
      return { replay: false, ref };
    });

  it("same key + same payload replays; different payload conflicts", async () => {
    const key = `key-${randomUUID()}`;
    const first = await submit(key, { busId: "bus1", participants: 30 });
    const again = await submit(key, { participants: 30, busId: "bus1" });
    expect(again).toEqual({ replay: true, ref: first.ref });
    await expect(
      submit(key, { busId: "bus1", participants: 31 }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
  });

  it("parallel retries with one key produce one effect", async () => {
    const key = `key-${randomUUID()}`;
    const results = await Promise.all(
      Array.from({ length: 5 }, () => submit(key, { busId: "bus1" })),
    );
    expect(new Set(results.map((r) => r.ref)).size).toBe(1);
    expect(results.filter((r) => !r.replay)).toHaveLength(1);
  });

  it("two webhook events for the same provider transaction create one receipt", async () => {
    const receiptId = receiptDocId("sandbox", randomUUID());
    const at = Timestamp.fromDate(now);
    const apply = () =>
      runDomainTransaction(
        db.firestore,
        async (tx) => {
          const ref = db.firestore
            .collection(COLLECTIONS.paymentReceipts)
            .doc(receiptId);
          if ((await tx.get(ref)).exists) return "DUPLICATE";
          tx.create(
            ref,
            paymentReceiptSchema.parse({
              attemptId: "INV-MB-261210-7KQ4XZ-DP-1",
              invoiceId: "bk1_DP",
              bookingId: "bk1",
              customerUid: "uid-test",
              source: "GATEWAY",
              amount: 330_000,
              currency: "IDR",
              paidAt: at,
              paidWibDate: "2026-12-10",
              verifiedAt: at,
              allocation: {
                invoiceId: "bk1_DP",
                amount: 330_000,
                appliedAt: at,
              },
              reversedAmount: 0,
              createdAt: at,
            }),
          );
          return "APPLIED";
        },
        { maxAttempts: 25 },
      );
    const outcomes = await Promise.all([apply(), apply(), apply()]);
    expect(outcomes.filter((o) => o === "APPLIED")).toHaveLength(1);
    expect(outcomes.filter((o) => o === "DUPLICATE")).toHaveLength(2);
  });
});
