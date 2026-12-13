import { createHash, randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionAdmin } from "../../scripts/provision-admin.js";
import { COLLECTIONS, invoiceDocId } from "../../src/db/collections.js";
import {
  GatewayRejectedError,
  GatewayUnavailableError,
  type MidtransTransaction,
  type PaymentGateway,
  type SnapRequest,
} from "../../src/integrations/midtrans/midtrans.types.js";
import type { PaymentsConfig } from "../../src/modules/payments/payments.service.js";
import { bearer, createTestApp, signUp } from "./api-helpers.js";
import {
  guardVersion,
  openTestDatabase,
  type TestDatabase,
} from "./helpers.js";

// Fake keys for tests only; the real sandbox keys live in the local, gitignored .env.
const SIGNATURE_KEY = "test-signature-key";
const MERCHANT_ID = "GTEST0001";

/** In-memory Midtrans: Snap tokens on demand, status answers set by each test. */
class FakeGateway implements PaymentGateway {
  readonly environment = "sandbox" as const;
  snapRequests: SnapRequest[] = [];
  statuses = new Map<string, MidtransTransaction>();
  snapMode: "ok" | "unavailable" | "rejected" = "ok";
  statusMode: "ok" | "unavailable" = "ok";

  async createSnapTransaction(req: SnapRequest) {
    if (this.snapMode === "unavailable")
      throw new GatewayUnavailableError("down");
    if (this.snapMode === "rejected")
      throw new GatewayRejectedError("dup", 400);
    this.snapRequests.push(req);
    return {
      token: `tok-${req.orderId}`,
      redirectUrl: `https://app.sandbox.midtrans.com/snap/v4/redirection/tok-${req.orderId}`,
    };
  }

  async getStatus(orderId: string) {
    if (this.statusMode === "unavailable")
      throw new GatewayUnavailableError("down");
    return this.statuses.get(orderId) ?? null;
  }
}

let clock = new Date();
const now = () => clock;
const gateway = new FakeGateway();
const config: PaymentsConfig = {
  method: "gateway",
  gateway,
  merchantId: MERCHANT_ID,
  signatureKey: SIGNATURE_KEY,
  clientKey: "SB-Mid-client-FAKE",
  finishUrl: null,
};
let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: Record<string, string>;
let customer: Record<string, string>;
let otherCustomer: Record<string, string>;
let packageId: string;
const tag = randomUUID().slice(0, 6).toUpperCase();
let busSeq = 0;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WIB = 7 * HOUR;
function wibAt(days: number, hour: number) {
  const midnight =
    Math.floor((clock.getTime() + WIB) / (24 * HOUR)) * 24 * HOUR - WIB;
  return new Date(midnight + (days * 24 + hour) * HOUR).toISOString();
}
/** Midtrans "YYYY-MM-DD HH:mm:ss" in WIB. */
const midtransTime = (instant: Date) =>
  new Date(instant.getTime() + WIB)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");

const sign = (order: string, code: string, gross: string) =>
  createHash("sha512")
    .update(`${order}${code}${gross}${SIGNATURE_KEY}`)
    .digest("hex");

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db, undefined, now, config);
  const adminAccount = await signUp();
  await provisionAdmin(db.firestore, db.auth, {
    email: adminAccount.email,
    now: new Date(),
  });
  admin = bearer(adminAccount.token);
  const tokens: Record<string, string>[] = [];
  for (const name of ["Pelanggan bayar", "Pelanggan lain"]) {
    const account = await signUp();
    await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send({ name, phone: "081233334444", institution: "SMA Uji" });
    tokens.push(bearer(account.token));
  }
  [customer, otherCustomer] = tokens;
  // Policy values are TEST data, not PO policy (DEC-05/06 pending).
  const current = await request(app)
    .get("/api/v1/admin/booking-policy")
    .set(admin);
  const policy = await request(app)
    .post("/api/v1/admin/booking-policy/versions")
    .set(admin)
    .send({
      expectedActivePolicyVersionId: current.body.data.active?.id ?? null,
      note: "Uji emulator PH-05 — bukan policy PO",
      holdMinutes: 60,
      bufferBeforeMinutes: 60,
      bufferAfterMinutes: 60,
      minLeadTimeHours: 24,
      dpRule: { type: "PERCENT", percent: 30, roundingUnit: "1000" },
      balanceDueRule: { hoursBeforeDeparture: 72 },
      cancellationRule: { note: "pending DEC-06" },
    });
  expect(policy.status).toBe(201);
  const category = await request(app)
    .post("/api/v1/admin/categories")
    .set(admin)
    .send({
      name: "Kategori bayar",
      slug: `pay-${tag.toLowerCase()}`,
      isPublished: true,
    });
  const pkg = await request(app)
    .post("/api/v1/admin/packages")
    .set(admin)
    .send({
      categoryId: category.body.data.id,
      name: `Paket bayar ${tag}`,
      slug: `pay-pkg-${tag.toLowerCase()}`,
      description: "Paket uji pembayaran",
      routeScope: "Semarang – Yogyakarta PP",
      inclusions: ["Driver"],
      isPublished: true,
    });
  packageId = pkg.body.data.id;
});
afterAll(async () => db.close());
beforeEach(() => {
  clock = new Date();
  gateway.snapMode = "ok";
  gateway.statusMode = "ok";
});

/** Fresh bus + booking (total 1.100.000, DP 330.000, balance 770.000). */
async function newBooking(token = customer) {
  busSeq += 1;
  const bus = await request(app)
    .post("/api/v1/admin/buses")
    .set(admin)
    .send({
      code: `P${tag}-${busSeq}`,
      name: `Bus ${busSeq}`,
      type: "Big Bus",
      capacity: 45,
      isPublished: true,
    });
  const busId = bus.body.data.id as string;
  await request(app)
    .put(`/api/v1/admin/packages/${packageId}/tariffs/${busId}`)
    .set(admin)
    .send({
      expectedVersion: null,
      dailyRate: "500000",
      isActive: true,
      fees: [
        {
          feeId: "toll",
          name: "Tol",
          amount: "100000",
          basis: "PER_TRIP",
          mandatory: true,
        },
      ],
    });
  const input = {
    packageId,
    busId,
    tripStart: wibAt(10, 6),
    tripEnd: wibAt(11, 22),
    participants: 40,
    selectedFeeIds: [] as string[],
  };
  const quote = await request(app)
    .post("/api/v1/bookings/quote")
    .set(token)
    .send(input);
  const submitted = await request(app)
    .post("/api/v1/bookings")
    .set(token)
    .set("Idempotency-Key", randomUUID())
    .send({
      ...input,
      pickup: "SMA Uji",
      destination: "Yogyakarta",
      expected: quote.body.data.expected,
    });
  expect(submitted.status).toBe(201);
  return {
    id: submitted.body.data.id as string,
    busId,
    data: submitted.body.data,
  };
}

const checkout = (
  bookingId: string,
  kind: "dp" | "balance",
  key = randomUUID(),
  token = customer,
) =>
  request(app)
    .post(`/api/v1/bookings/${bookingId}/invoices/${kind}/checkout`)
    .set(token)
    .set("Idempotency-Key", key)
    .send();

/** Sets the provider truth for an order and returns the matching notification body. */
function providerStatus(
  orderId: string,
  amount: number,
  status = "settlement",
  extra: Partial<MidtransTransaction> = {},
): MidtransTransaction {
  const gross = `${amount}.00`;
  const code =
    status === "settlement" || status === "capture"
      ? "200"
      : status === "pending"
        ? "201"
        : "202";
  const tx: MidtransTransaction = {
    order_id: orderId,
    transaction_id: `trx-${orderId}`,
    transaction_status: status,
    status_code: code,
    gross_amount: gross,
    currency: "IDR",
    payment_type: "bank_transfer",
    merchant_id: MERCHANT_ID,
    transaction_time: midtransTime(clock),
    ...(status === "settlement"
      ? { settlement_time: midtransTime(clock) }
      : {}),
    ...extra,
  };
  tx.signature_key = sign(tx.order_id, tx.status_code, tx.gross_amount);
  gateway.statuses.set(orderId, tx);
  return tx;
}

const notify = (body: Record<string, unknown>) =>
  request(app).post("/api/v1/webhooks/midtrans").send(body);

const doc = async (collection: string, id: string) =>
  (await db.firestore.collection(collection).doc(id).get()).data();
const booking = (id: string) => doc(COLLECTIONS.bookings, id);
const receiptsOf = async (bookingId: string) =>
  (
    await db.firestore
      .collection(COLLECTIONS.paymentReceipts)
      .where("bookingId", "==", bookingId)
      .get()
  ).docs.map((d) => d.data());
const casesOf = async (bookingId: string) =>
  (
    await db.firestore
      .collection(COLLECTIONS.reconciliationCases)
      .where("bookingId", "==", bookingId)
      .get()
  ).docs.map((d) => ({
    id: d.id,
    reasonCode: d.get("reasonCode") as string,
  }));

async function payDp(bookingId: string) {
  const attempt = await checkout(bookingId, "dp");
  expect(attempt.status).toBe(201);
  const response = await notify({
    ...providerStatus(attempt.body.data.id, 330000),
  });
  expect(response.status).toBe(200);
  return {
    attemptId: attempt.body.data.id as string,
    outcome: response.body.data.outcome,
  };
}

describe("AC-M07 checkout (BR-PAY-02/03)", () => {
  it("reserves a stable merchantRef, returns a Snap token bounded by the hold, and reuses it", async () => {
    const b = await newBooking();
    const key = randomUUID();
    const first = await checkout(b.id, "dp", key);
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      orderId: `INV-${b.data.code}-DP-1`,
      amount: "330000",
      status: "PENDING",
      snapToken: `tok-INV-${b.data.code}-DP-1`,
      snap: { clientKey: "SB-Mid-client-FAKE", environment: "sandbox" },
    });
    const sent = gateway.snapRequests.at(-1)!;
    expect(sent.grossAmount).toBe(330000);
    const holdEnds = new Date(b.data.holdExpiresAt).getTime();
    expect(
      sent.expiry!.start.getTime() + sent.expiry!.durationMinutes * MINUTE,
    ).toBeLessThanOrEqual(holdEnds);

    const replay = await checkout(b.id, "dp", key);
    expect(replay.status).toBe(200);
    expect(replay.body.data.id).toBe(first.body.data.id);
    const again = await checkout(b.id, "dp");
    expect(again.status).toBe(200);
    expect(again.body.meta.reused).toBe(true);
    expect(
      gateway.snapRequests.filter((r) => r.orderId === first.body.data.id),
    ).toHaveLength(1);
  });

  it("serialises parallel checkouts on one invoice into a single Snap order", async () => {
    const b = await newBooking();
    const results = await Promise.all([
      checkout(b.id, "dp"),
      checkout(b.id, "dp"),
      checkout(b.id, "dp"),
    ]);
    const ids = new Set(
      results.filter((r) => r.status < 300).map((r) => r.body.data.id),
    );
    expect(ids.size).toBe(1);
    for (const r of results) expect([200, 201, 409]).toContain(r.status);
    expect(
      (await doc(COLLECTIONS.invoices, invoiceDocId(b.id, "DP")))!.attemptCount,
    ).toBe(1);
  });

  it("hides other customers' bookings, keeps admins off the customer route and refuses balance before DP", async () => {
    const b = await newBooking();
    expect(
      (await checkout(b.id, "dp", randomUUID(), otherCustomer)).status,
    ).toBe(404);
    expect((await checkout(b.id, "dp", randomUUID(), admin)).status).toBe(403);
    const early = await checkout(b.id, "balance");
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("INVOICE_NOT_PAYABLE");
    expect(
      (
        await request(app)
          .post(`/api/v1/bookings/${b.id}/invoices/dp/checkout`)
          .send()
      ).status,
    ).toBe(401);
  });

  it("refuses checkout once the hold has lapsed", async () => {
    const b = await newBooking();
    clock = new Date(clock.getTime() + 61 * MINUTE);
    const response = await checkout(b.id, "dp");
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("HOLD_EXPIRED");
  });

  it("keeps an unknown Snap outcome reserved, then retires it after the grace period", async () => {
    const b = await newBooking();
    gateway.snapMode = "unavailable";
    const down = await checkout(b.id, "dp");
    expect(down.status).toBe(503);
    expect(down.body.error.code).toBe("PROVIDER_UNAVAILABLE");
    gateway.snapMode = "ok";
    const busy = await checkout(b.id, "dp");
    expect(busy.status).toBe(409);
    expect(busy.body.error.code).toBe("PAYMENT_IN_PROGRESS");
    clock = new Date(clock.getTime() + 3 * MINUTE);
    const next = await checkout(b.id, "dp");
    expect(next.status).toBe(201);
    expect(next.body.data.orderId).toBe(`INV-${b.data.code}-DP-2`);
    expect(
      (await doc(COLLECTIONS.paymentAttempts, `INV-${b.data.code}-DP-1`))!
        .status,
    ).toBe("EXPIRED");
  });

  it("fails a rejected Snap request so the next checkout gets a new order", async () => {
    const b = await newBooking();
    gateway.snapMode = "rejected";
    const rejected = await checkout(b.id, "dp");
    expect(rejected.status).toBe(503);
    expect(rejected.body.error.details).toEqual({ reason: "REJECTED" });
    expect(
      (await doc(COLLECTIONS.paymentAttempts, `INV-${b.data.code}-DP-1`))!
        .status,
    ).toBe("FAILED");
    gateway.snapMode = "ok";
    expect((await checkout(b.id, "dp")).body.data.orderId).toBe(
      `INV-${b.data.code}-DP-2`,
    );
  });

  it("answers 503 when Midtrans is not configured", async () => {
    const bare = createTestApp(db, undefined, now, {
      ...config,
      gateway: null,
    });
    const b = await newBooking();
    const response = await request(bare)
      .post(`/api/v1/bookings/${b.id}/invoices/dp/checkout`)
      .set(customer)
      .set("Idempotency-Key", randomUUID())
      .send();
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("PROVIDER_UNAVAILABLE");
  });
});

describe("AC-M07 webhook → DP confirmation and balance (BR-PAY-07..13)", () => {
  it("confirms DP atomically, creates the balance invoice, then settles the balance to PAID", async () => {
    const b = await newBooking();
    const guardBefore = await guardVersion(db, b.busId);
    const { attemptId, outcome } = await payDp(b.id);
    expect(outcome).toBe("DP_CONFIRMED");
    const confirmed = await booking(b.id);
    expect(confirmed).toMatchObject({
      status: "CONFIRMED",
      version: 2,
      paymentSummary: {
        status: "DP_PAID",
        appliedNet: 330000,
        outstanding: 770000,
        unapplied: 0,
      },
    });
    expect(confirmed!.busDayIds.length).toBeGreaterThan(0);
    for (const dayId of confirmed!.busDayIds as string[]) {
      expect(await doc(COLLECTIONS.busDays, dayId)).toMatchObject({
        state: "ALLOCATED",
        holdExpiresAt: null,
      });
    }
    expect(await guardVersion(db, b.busId)).toBe(guardBefore + 1);
    expect(
      await doc(COLLECTIONS.invoices, invoiceDocId(b.id, "DP")),
    ).toMatchObject({ status: "PAID", activeAttemptId: null });
    expect(
      await doc(COLLECTIONS.invoices, invoiceDocId(b.id, "BALANCE")),
    ).toMatchObject({
      status: "OPEN",
      amount: 770000,
      code: `INV-${b.data.code}-BAL`,
    });
    expect(await doc(COLLECTIONS.paymentAttempts, attemptId)).toMatchObject({
      status: "SUCCEEDED",
    });

    const balance = await checkout(b.id, "balance");
    expect(balance.status).toBe(201);
    expect(balance.body.data.amount).toBe("770000");
    const paid = await notify({
      ...providerStatus(balance.body.data.id, 770000),
    });
    expect(paid.body.data.outcome).toBe("BALANCE_PAID");
    expect(await booking(b.id)).toMatchObject({
      status: "CONFIRMED",
      version: 2,
      paymentSummary: { status: "PAID", appliedNet: 1100000, outstanding: 0 },
    });
    const view = await request(app)
      .get(`/api/v1/bookings/${b.id}/payments`)
      .set(customer);
    expect(view.status).toBe(200);
    expect(view.body.data.receipts).toHaveLength(2);
    expect(
      view.body.data.attempts.every(
        (a: { snapToken: unknown }) => a.snapToken === null,
      ),
    ).toBe(true);
    expect(
      (
        await request(app)
          .get(`/api/v1/bookings/${b.id}/payments`)
          .set(otherCustomer)
      ).status,
    ).toBe(404);
  });

  it("dedups duplicate and out-of-order notifications without moving money twice", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    const id = attempt.body.data.id;
    const settled = providerStatus(id, 330000);
    expect((await notify({ ...settled })).body.data.outcome).toBe(
      "DP_CONFIRMED",
    );
    expect((await notify({ ...settled })).body.data.outcome).toBe("DUPLICATE");
    // A stale "pending" arrives late; the provider truth is still settlement.
    const pending = { ...providerStatus(id, 330000, "pending") };
    gateway.statuses.set(id, settled);
    expect((await notify(pending)).body.data.outcome).toBe("DUPLICATE");
    // Even if the provider now says expire, success is never downgraded.
    const expired = providerStatus(id, 330000, "expire");
    expect((await notify({ ...expired })).body.data.outcome).toBe("IGNORED");
    expect(await receiptsOf(b.id)).toHaveLength(1);
    expect(await booking(b.id)).toMatchObject({
      status: "CONFIRMED",
      paymentSummary: { receivedVerified: 330000 },
    });
    expect(await doc(COLLECTIONS.paymentAttempts, id)).toMatchObject({
      status: "SUCCEEDED",
    });
  });

  it("rejects forged or foreign notifications without any ledger effect", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    const real = providerStatus(attempt.body.data.id, 330000);
    const forged = await notify({ ...real, signature_key: "0".repeat(128) });
    expect(forged.status).toBe(401);
    const tampered = await notify({ ...real, gross_amount: "1.00" });
    expect(tampered.status).toBe(401);
    const foreign = await notify({ ...real, merchant_id: "GOTHER001" });
    expect(foreign.status).toBe(403);
    expect((await notify({ order_id: "x" })).status).toBe(422);
    expect(await receiptsOf(b.id)).toHaveLength(0);
    expect((await booking(b.id))!.status).toBe("AWAITING_DP");
  });

  it("uses the Status API as the truth, not the notification body", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    const id = attempt.body.data.id;
    const claimed = providerStatus(id, 330000); // body says settlement…
    providerStatus(id, 330000, "pending"); // …but Midtrans says pending
    expect((await notify({ ...claimed })).body.data.outcome).toBe("PENDING");
    expect((await booking(b.id))!.status).toBe("AWAITING_DP");
  });

  it("answers 503 while the Status API is down and processes the retried event later", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    const body = providerStatus(attempt.body.data.id, 330000);
    gateway.statusMode = "unavailable";
    expect((await notify({ ...body })).status).toBe(503);
    expect((await booking(b.id))!.status).toBe("AWAITING_DP");
    gateway.statusMode = "ok";
    expect((await notify({ ...body })).body.data.outcome).toBe("DP_CONFIRMED");
  });

  it("frees the active attempt on expire so the customer can retry within the hold", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    const outcome = await notify({
      ...providerStatus(attempt.body.data.id, 330000, "expire"),
    });
    expect(outcome.body.data.outcome).toBe("ATTEMPT_EXPIRED");
    expect(
      await doc(COLLECTIONS.invoices, invoiceDocId(b.id, "DP")),
    ).toMatchObject({ status: "OPEN", activeAttemptId: null });
    expect((await booking(b.id))!.status).toBe("AWAITING_DP");
    expect((await checkout(b.id, "dp")).body.data.orderId).toBe(
      `INV-${b.data.code}-DP-2`,
    );
  });

  it("does not count a fraud-challenged capture as paid", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    const challenged = providerStatus(attempt.body.data.id, 330000, "capture", {
      fraud_status: "challenge",
    });
    expect((await notify({ ...challenged })).body.data.outcome).toBe(
      "CHALLENGE",
    );
    expect((await booking(b.id))!.status).toBe("AWAITING_DP");
  });
});

describe("AC-M07 reconciliation (BR-PAY-12/15, D7)", () => {
  it("keeps a wrong amount as unapplied money and opens AMOUNT_MISMATCH", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    const outcome = await notify({
      ...providerStatus(attempt.body.data.id, 300000),
    });
    expect(outcome.body.data.outcome).toBe("RECONCILIATION");
    expect(await booking(b.id)).toMatchObject({
      status: "AWAITING_DP",
      paymentSummary: {
        receivedVerified: 300000,
        appliedNet: 0,
        unapplied: 300000,
        hasOpenReconciliation: true,
      },
    });
    expect((await casesOf(b.id)).map((c) => c.reasonCode)).toEqual([
      "AMOUNT_MISMATCH",
    ]);
    expect((await receiptsOf(b.id))[0].allocation).toBeNull();
  });

  it("accepts a DP settled before the deadline even if the webhook arrives after it (D7)", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    const settled = providerStatus(attempt.body.data.id, 330000); // settled now, inside the hold
    clock = new Date(clock.getTime() + 65 * MINUTE);
    expect((await notify({ ...settled })).body.data.outcome).toBe(
      "DP_CONFIRMED",
    );
    expect((await booking(b.id))!.status).toBe("CONFIRMED");
  });

  it("treats money settled after the deadline as LATE_PAYMENT and persists the expiry", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    clock = new Date(clock.getTime() + 65 * MINUTE);
    const late = await notify({
      ...providerStatus(attempt.body.data.id, 330000),
    });
    expect(late.body.data.outcome).toBe("RECONCILIATION");
    const after = await booking(b.id);
    expect(after).toMatchObject({
      status: "EXPIRED",
      paymentSummary: { unapplied: 330000, hasOpenReconciliation: true },
    });
    for (const dayId of after!.busDayIds as string[]) {
      expect(await doc(COLLECTIONS.busDays, dayId)).toBeUndefined();
    }
    expect((await casesOf(b.id)).map((c) => c.reasonCode)).toEqual([
      "LATE_PAYMENT",
    ]);
  });

  it("never revives a swept booking; the bus stays free", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    clock = new Date(clock.getTime() + 65 * MINUTE);
    await request(app)
      .post("/api/v1/admin/jobs/expire-holds")
      .set(admin)
      .send({});
    expect((await booking(b.id))!.status).toBe("EXPIRED");
    const late = await notify({
      ...providerStatus(attempt.body.data.id, 330000),
    });
    expect(late.body.data.outcome).toBe("RECONCILIATION");
    expect((await booking(b.id))!.status).toBe("EXPIRED");
    expect((await casesOf(b.id)).map((c) => c.reasonCode)).toEqual([
      "LATE_PAYMENT",
    ]);
  });

  it("files PAID_AFTER_CANCEL when the customer paid a cancelled booking", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    const cancelled = await request(app)
      .post(`/api/v1/bookings/${b.id}/cancel`)
      .set(customer)
      .send({ expectedVersion: 1, reason: "Batal uji" });
    expect(cancelled.status).toBe(200);
    const paid = await notify({
      ...providerStatus(attempt.body.data.id, 330000),
    });
    expect(paid.body.data.outcome).toBe("RECONCILIATION");
    expect((await booking(b.id))!.status).toBe("CANCELLED");
    expect((await casesOf(b.id)).map((c) => c.reasonCode)).toEqual([
      "PAID_AFTER_CANCEL",
    ]);
  });

  it("race cancel vs DP success: exactly one outcome wins and money is never lost", async () => {
    for (let round = 0; round < 3; round += 1) {
      const b = await newBooking();
      const attempt = await checkout(b.id, "dp");
      const body = providerStatus(attempt.body.data.id, 330000);
      const [cancel, paid] = await Promise.all([
        request(app)
          .post(`/api/v1/bookings/${b.id}/cancel`)
          .set(customer)
          .send({ expectedVersion: 1, reason: "Race" }),
        notify({ ...body }),
      ]);
      expect(paid.status).toBe(200);
      const final = await booking(b.id);
      const receipts = await receiptsOf(b.id);
      expect(receipts).toHaveLength(1);
      if (final!.status === "CONFIRMED") {
        expect(paid.body.data.outcome).toBe("DP_CONFIRMED");
        expect(cancel.status).toBe(409);
        expect(receipts[0].allocation).not.toBeNull();
      } else {
        expect(final!.status).toBe("CANCELLED");
        expect(paid.body.data.outcome).toBe("RECONCILIATION");
        expect(receipts[0].allocation).toBeNull();
        expect((await casesOf(b.id)).map((c) => c.reasonCode)).toEqual([
          "PAID_AFTER_CANCEL",
        ]);
      }
    }
  });

  it("opens UNKNOWN_REFERENCE for money on an order we never issued", async () => {
    const orderId = `INV-MB-000000-${tag}-DP-9`;
    const outcome = await notify({ ...providerStatus(orderId, 50000) });
    expect(outcome.body.data.outcome).toBe("RECONCILIATION");
    const open = await request(app)
      .get("/api/v1/admin/reconciliation-cases?status=OPEN&limit=100")
      .set(admin);
    expect(
      open.body.data.items.some(
        (c: { reasonCode: string; bookingId: unknown }) =>
          c.reasonCode === "UNKNOWN_REFERENCE" && c.bookingId === null,
      ),
    ).toBe(true);
  });

  it("lets admin resolve a case with optimistic locking; the flag clears only when none stay open", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    await notify({ ...providerStatus(attempt.body.data.id, 300000) });
    const [opened] = await casesOf(b.id);
    const stale = await request(app)
      .post(`/api/v1/admin/reconciliation-cases/${opened.id}/resolve`)
      .set(admin)
      .send({ expectedVersion: 99, resolution: "Dicek manual" });
    expect(stale.status).toBe(409);
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/reconciliation-cases/${opened.id}/resolve`)
          .set(customer)
          .send({})
      ).status,
    ).toBe(403);
    const resolved = await request(app)
      .post(`/api/v1/admin/reconciliation-cases/${opened.id}/resolve`)
      .set(admin)
      .send({
        expectedVersion: 1,
        resolution: "Selisih dikonfirmasi; refund menunggu DEC-06",
      });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe("RESOLVED");
    expect((await booking(b.id))!.paymentSummary).toMatchObject({
      hasOpenReconciliation: false,
      unapplied: 300000,
    });
  });
});

describe("AC-M07 refresh and jobs (BR-PAY-05/16)", () => {
  it("customer refresh applies the provider truth without a webhook", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    providerStatus(attempt.body.data.id, 330000);
    const refreshed = await request(app)
      .post(`/api/v1/bookings/${b.id}/invoices/dp/refresh-status`)
      .set(customer)
      .send();
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.meta.outcome).toBe("DP_CONFIRMED");
    expect((await booking(b.id))!.status).toBe("CONFIRMED");
  });

  it("admin refresh only mirrors Midtrans: a pending attempt stays pending", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    providerStatus(attempt.body.data.id, 330000, "pending");
    const refreshed = await request(app)
      .post(`/api/v1/admin/payments/attempts/${attempt.body.data.id}/refresh`)
      .set(admin)
      .send();
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.status).toBe("PENDING");
    expect((await booking(b.id))!.status).toBe("AWAITING_DP");
    expect(
      (
        await request(app)
          .post(
            `/api/v1/admin/payments/attempts/${attempt.body.data.id}/refresh`,
          )
          .set(customer)
          .send()
      ).status,
    ).toBe(403);
  });

  it("reconcile job applies settled pending attempts", async () => {
    const b = await newBooking();
    const attempt = await checkout(b.id, "dp");
    providerStatus(attempt.body.data.id, 330000);
    const job = await request(app)
      .post("/api/v1/admin/jobs/reconcile-payments")
      .set(admin)
      .send({ limit: 100 });
    expect(job.status).toBe(200);
    expect(job.body.data.outcomes.DP_CONFIRMED).toBeGreaterThanOrEqual(1);
    expect((await booking(b.id))!.status).toBe("CONFIRMED");
  });
});
