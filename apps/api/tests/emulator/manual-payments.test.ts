import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionAdmin } from "../../scripts/provision-admin.js";
import { COLLECTIONS, invoiceDocId } from "../../src/db/collections.js";
import { createMemoryProofStorage } from "../../src/integrations/storage/proof-storage.js";
import type { PaymentsConfig } from "../../src/modules/payments/payments.service.js";
import { bearer, createTestApp, signUp } from "./api-helpers.js";
import { openTestDatabase, type TestDatabase } from "./helpers.js";

// BR-PAY-17 manual transfer. Firestore + Auth are real emulators; only the byte store is
// in memory (the Storage emulator is not part of the CI emulator set).
let clock = new Date();
const now = () => clock;
const storage = createMemoryProofStorage();
const GRACE_MINUTES = 30;
const config: PaymentsConfig = {
  method: "manual",
  gateway: null,
  merchantId: null,
  signatureKey: null,
  clientKey: null,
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

const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from("fake-jpeg-body"),
]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  Buffer.from("fake-png-body"),
]);
const PDF = Buffer.from("%PDF-1.4 fake");

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db, undefined, now, config, {
    storage,
    graceMinutes: GRACE_MINUTES,
  });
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
      note: "Uji emulator PH-06B — bukan policy PO",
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

const upload = (
  bookingId: string,
  opts: {
    kind?: "dp" | "balance";
    token?: Record<string, string>;
    amount?: string;
    file?: Buffer;
    type?: string;
    name?: string;
  } = {},
) => {
  const req = request(app)
    .post(`/api/v1/bookings/${bookingId}/invoices/${opts.kind ?? "dp"}/proofs`)
    .set(opts.token ?? customer)
    .field("amount", opts.amount ?? "330000")
    .field("senderName", "Budi Pengirim");
  return req.attach("file", opts.file ?? JPEG, {
    filename: opts.name ?? "bukti.jpg",
    contentType: opts.type ?? "image/jpeg",
  });
};

const approve = (id: string, version: number, amount = "330000") =>
  request(app)
    .post(`/api/v1/admin/payment-proofs/${id}/approve`)
    .set(admin)
    .send({ expectedVersion: version, verifiedAmount: amount });
const reject = (id: string, version: number, note = "Nominal tidak sesuai") =>
  request(app)
    .post(`/api/v1/admin/payment-proofs/${id}/reject`)
    .set(admin)
    .send({ expectedVersion: version, note });

const booking = async (id: string) =>
  (await db.firestore.collection(COLLECTIONS.bookings).doc(id).get()).data();
const invoice = async (id: string, kind: "DP" | "BALANCE") =>
  (
    await db.firestore
      .collection(COLLECTIONS.invoices)
      .doc(invoiceDocId(id, kind))
      .get()
  ).data();
const receiptsOf = async (id: string) =>
  (
    await db.firestore
      .collection(COLLECTIONS.paymentReceipts)
      .where("bookingId", "==", id)
      .get()
  ).docs.map((d) => d.data());
const casesOf = async (id: string) =>
  (
    await db.firestore
      .collection(COLLECTIONS.reconciliationCases)
      .where("bookingId", "==", id)
      .get()
  ).docs.map((d) => d.data());
const daysOf = async (id: string) =>
  (
    await db.firestore
      .collection(COLLECTIONS.busDays)
      .where("bookingId", "==", id)
      .get()
  ).docs.map((d) => d.data());

describe("manual transfer proof (BR-PAY-17)", () => {
  it("rejects gateway endpoints while the method is manual", async () => {
    const b = await newBooking();
    const res = await request(app)
      .post(`/api/v1/bookings/${b.id}/invoices/dp/checkout`)
      .set(customer)
      .set("Idempotency-Key", randomUUID())
      .send();
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PAYMENT_METHOD_DISABLED");
    const hook = await request(app).post("/api/v1/webhooks/midtrans").send({
      order_id: "x",
      status_code: "200",
      gross_amount: "1.00",
      transaction_status: "settlement",
      signature_key: "x",
    });
    expect(hook.status).toBe(409);
  });

  it("uploads a valid proof, keeps the file private and lists it for the owner", async () => {
    const b = await newBooking();
    const res = await upload(b.id);
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("PENDING_REVIEW");
    expect(res.body.data).not.toHaveProperty("storageKey");
    expect(
      storage.keys().some((k) => k.startsWith(`payment-proofs/${b.id}/`)),
    ).toBe(true);
    const inv = await invoice(b.id, "DP");
    expect(inv!.activeProofId).toBe(res.body.data.id);

    const own = await request(app)
      .get(`/api/v1/bookings/${b.id}/proofs`)
      .set(customer);
    expect(own.status).toBe(200);
    expect(own.body.data.items).toHaveLength(1);
    // IDOR: someone else's booking looks missing.
    const other = await request(app)
      .get(`/api/v1/bookings/${b.id}/proofs`)
      .set(otherCustomer);
    expect(other.status).toBe(404);
    expect((await upload(b.id, { token: otherCustomer })).status).toBe(404);

    // File streaming is admin-only and never cacheable.
    const file = await request(app)
      .get(`/api/v1/admin/payment-proofs/${res.body.data.id}/file`)
      .set(admin);
    expect(file.status).toBe(200);
    expect(file.headers["cache-control"]).toContain("no-store");
    expect(file.headers["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.from(file.body).equals(JPEG)).toBe(true);
    const forbidden = await request(app)
      .get(`/api/v1/admin/payment-proofs/${res.body.data.id}/file`)
      .set(customer);
    expect(forbidden.status).toBe(403);
  });

  it("accepts PNG and PDF, rejects other types, spoofed types and oversize files", async () => {
    const png = await newBooking();
    expect(
      (await upload(png.id, { file: PNG, type: "image/png", name: "a.png" }))
        .status,
    ).toBe(201);
    const pdf = await newBooking();
    expect(
      (
        await upload(pdf.id, {
          file: PDF,
          type: "application/pdf",
          name: "a.pdf",
        })
      ).status,
    ).toBe(201);

    const b = await newBooking();
    const gif = await upload(b.id, {
      file: Buffer.from("GIF89a....."),
      type: "image/gif",
      name: "a.gif",
    });
    expect(gif.status).toBe(422);
    expect(gif.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
    // A PNG body declared as JPEG, and an executable renamed .jpg, are both refused.
    const spoof = await upload(b.id, { file: PNG, type: "image/jpeg" });
    expect(spoof.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
    const exe = await upload(b.id, { file: Buffer.from("MZ\u0090\u0000exe") });
    expect(exe.body.error.code).toBe("UNSUPPORTED_FILE_TYPE");
    const big = await upload(b.id, {
      file: Buffer.concat([JPEG, Buffer.alloc(5 * 1024 * 1024)]),
    });
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe("FILE_TOO_LARGE");
    expect((await invoice(b.id, "DP"))!.activeProofId).toBeNull();
  });

  it("requires the exact invoice amount and allows one pending proof at a time", async () => {
    const b = await newBooking();
    const wrong = await upload(b.id, { amount: "300000" });
    expect(wrong.status).toBe(422);
    expect(wrong.body.error.code).toBe("PROOF_AMOUNT_MISMATCH");
    expect((await upload(b.id)).status).toBe(201);
    const again = await upload(b.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("PROOF_ALREADY_PENDING");
  });

  it("approve confirms DP, allocates days, issues the balance invoice and is single-shot", async () => {
    const b = await newBooking();
    const proof = await upload(b.id);
    const ok = await approve(proof.body.data.id, 1);
    expect(ok.status).toBe(200);
    expect(ok.body.meta.outcome).toBe("DP_CONFIRMED");
    const after = await booking(b.id);
    expect(after!.status).toBe("CONFIRMED");
    expect(after!.paymentSummary.status).toBe("DP_PAID");
    expect((await invoice(b.id, "DP"))!.status).toBe("PAID");
    expect((await invoice(b.id, "BALANCE"))!.amount).toBe(770000);
    expect((await daysOf(b.id)).every((d) => d.state === "ALLOCATED")).toBe(
      true,
    );
    const receipts = await receiptsOf(b.id);
    expect(receipts).toHaveLength(1);
    expect(receipts[0]!.source).toBe("MANUAL_TRANSFER");
    expect(receipts[0]!.allocation).not.toBeNull();
    // A second approve (stale or fresh version) never creates a second receipt.
    expect((await approve(proof.body.data.id, 1)).status).toBe(409);
    expect((await approve(proof.body.data.id, 2)).body.error.code).toBe(
      "PROOF_NOT_PENDING",
    );
    expect(await receiptsOf(b.id)).toHaveLength(1);
    const audit = await db.firestore
      .collection(COLLECTIONS.auditLogs)
      .where("resourceId", "==", proof.body.data.id)
      .get();
    expect(audit.docs.map((d) => d.get("action")).sort()).toEqual([
      "payment.proofSubmitted",
    ]);
  });

  it("two admins approving at once produce exactly one receipt", async () => {
    const b = await newBooking();
    const proof = await upload(b.id);
    const [a, c] = await Promise.all([
      approve(proof.body.data.id, 1),
      approve(proof.body.data.id, 1),
    ]);
    expect([a.status, c.status].sort()).toEqual([200, 409]);
    expect(await receiptsOf(b.id)).toHaveLength(1);
    expect((await booking(b.id))!.paymentSummary.appliedNet).toBe(330000);
  });

  it("refuses a verified amount different from the invoice; reject lets the customer re-upload", async () => {
    const b = await newBooking();
    const proof = await upload(b.id);
    const mismatch = await approve(proof.body.data.id, 1, "300000");
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.code).toBe("PROOF_AMOUNT_MISMATCH");
    expect(await receiptsOf(b.id)).toHaveLength(0);

    const noNote = await request(app)
      .post(`/api/v1/admin/payment-proofs/${proof.body.data.id}/reject`)
      .set(admin)
      .send({ expectedVersion: 1, note: "" });
    expect(noNote.status).toBe(422);
    const rejected = await reject(proof.body.data.id, 1);
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe("REJECTED");
    expect((await invoice(b.id, "DP"))!.activeProofId).toBeNull();

    const own = await request(app)
      .get(`/api/v1/bookings/${b.id}/proofs`)
      .set(customer);
    expect(own.body.data.items[0].reviewNote).toBe("Nominal tidak sesuai");
    const second = await upload(b.id);
    expect(second.status).toBe(201);
    expect((await approve(second.body.data.id, 1)).status).toBe(200);
    expect((await booking(b.id))!.status).toBe("CONFIRMED");
  });

  it("caps the number of uploads per invoice", async () => {
    const b = await newBooking();
    for (let i = 0; i < 3; i += 1) {
      const up = await upload(b.id);
      expect(up.status).toBe(201);
      expect((await reject(up.body.data.id, 1)).status).toBe(200);
    }
    const fourth = await upload(b.id);
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.code).toBe("PROOF_LIMIT_REACHED");
  });

  it("extends the hold only up to the grace window and releases it afterwards", async () => {
    const b = await newBooking();
    const originalHold = (await booking(b.id))!.holdExpiresAt.toMillis();
    // 50 minutes into a 60-minute hold: the upload grants now + 30 minutes.
    clock = new Date(clock.getTime() + 50 * MINUTE);
    const proof = await upload(b.id);
    expect(proof.status).toBe(201);
    const extended = (await booking(b.id))!.holdExpiresAt.toMillis();
    expect(extended).toBe(clock.getTime() + GRACE_MINUTES * MINUTE);
    expect(extended).toBeGreaterThan(originalHold);
    expect(
      (await daysOf(b.id)).every(
        (d) => d.holdExpiresAt?.toMillis() === extended,
      ),
    ).toBe(true);

    // After the original deadline the hold still stands (sweep must not free the bus).
    clock = new Date(clock.getTime() + 15 * MINUTE);
    await request(app)
      .post("/api/v1/admin/jobs/expire-holds")
      .set(admin)
      .send({});
    expect((await booking(b.id))!.status).toBe("AWAITING_DP");
    expect(await daysOf(b.id)).not.toHaveLength(0);

    // Past the grace the sweep releases it; the later approval is reconciled, not applied.
    clock = new Date(clock.getTime() + 20 * MINUTE);
    await request(app)
      .post("/api/v1/admin/jobs/expire-holds")
      .set(admin)
      .send({});
    expect((await booking(b.id))!.status).toBe("EXPIRED");
    expect(await daysOf(b.id)).toHaveLength(0);
    const late = await approve(proof.body.data.id, 1);
    expect(late.status).toBe(200);
    expect(late.body.meta.outcome).toBe("RECONCILIATION");
    expect((await booking(b.id))!.status).toBe("EXPIRED");
    expect((await casesOf(b.id)).map((c) => c.reasonCode)).toEqual([
      "LATE_PAYMENT",
    ]);
    expect((await receiptsOf(b.id))[0]!.allocation).toBeNull();
    expect((await booking(b.id))!.paymentSummary.unapplied).toBe(330000);
  });

  it("files PAID_AFTER_CANCEL when the booking was cancelled while the proof was pending", async () => {
    const b = await newBooking();
    const proof = await upload(b.id);
    const cancelled = await request(app)
      .post(`/api/v1/bookings/${b.id}/cancel`)
      .set(customer)
      .send({ expectedVersion: 1, reason: "Batal uji" });
    expect(cancelled.status).toBe(200);
    const res = await approve(proof.body.data.id, 1);
    expect(res.status).toBe(200);
    expect(res.body.meta.outcome).toBe("RECONCILIATION");
    expect((await booking(b.id))!.status).toBe("CANCELLED");
    expect((await casesOf(b.id)).map((c) => c.reasonCode)).toEqual([
      "PAID_AFTER_CANCEL",
    ]);
  });

  it("pays the balance invoice by proof without touching booking status", async () => {
    const b = await newBooking();
    const dp = await upload(b.id);
    await approve(dp.body.data.id, 1);
    const bal = await upload(b.id, { kind: "balance", amount: "770000" });
    expect(bal.status).toBe(201);
    const ok = await approve(bal.body.data.id, 1, "770000");
    expect(ok.body.meta.outcome).toBe("BALANCE_PAID");
    const final = await booking(b.id);
    expect(final!.status).toBe("CONFIRMED");
    expect(final!.paymentSummary.status).toBe("PAID");
    expect(final!.paymentSummary.outstanding).toBe(0);
  });

  it("lists proofs for admin by status and denies customers", async () => {
    const b = await newBooking();
    const proof = await upload(b.id);
    const list = await request(app)
      .get("/api/v1/admin/payment-proofs?status=PENDING_REVIEW")
      .set(admin);
    expect(list.status).toBe(200);
    expect(
      list.body.data.items.some(
        (p: { id: string }) => p.id === proof.body.data.id,
      ),
    ).toBe(true);
    expect(
      (await request(app).get("/api/v1/admin/payment-proofs").set(customer))
        .status,
    ).toBe(403);
  });
});
