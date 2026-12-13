import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionAdmin } from "../../scripts/provision-admin.js";
import { COLLECTIONS, SETTINGS_DOCS } from "../../src/db/collections.js";
import { bearer, createTestApp, signUp } from "./api-helpers.js";
import { openTestDatabase, type TestDatabase } from "./helpers.js";

// Rekening tujuan transfer manual: admin menulis, customer membaca, tanpa nilai bawaan.
let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: Record<string, string>;
let customer: Record<string, string>;
const url = "/api/v1/admin/payment-instructions";
const valid = {
  bankName: "Bank Uji",
  accountNumber: "1234 567 890",
  accountHolder: "PO Mahendra Uji",
  note: "Cantumkan kode pesanan pada berita transfer",
};

beforeAll(async () => {
  db = openTestDatabase();
  await db.firestore
    .collection(COLLECTIONS.settings)
    .doc(SETTINGS_DOCS.paymentInstructions)
    .delete();
  app = createTestApp(db);
  const adminAccount = await signUp();
  await provisionAdmin(db.firestore, db.auth, {
    email: adminAccount.email,
    now: new Date(),
  });
  admin = bearer(adminAccount.token);
  const account = await signUp();
  customer = bearer(account.token);
  await request(app)
    .post("/api/v1/auth/bootstrap")
    .set(customer)
    .send({ name: "Pelanggan rekening", phone: "081233334444" });
});
afterAll(async () => db.close());

describe("payment instructions", () => {
  it("belum diisi: customer dan admin menerima null (tanpa nilai bawaan)", async () => {
    const asCustomer = await request(app)
      .get("/api/v1/payment-instructions")
      .set(customer);
    expect(asCustomer.status).toBe(200);
    expect(asCustomer.body.data).toBeNull();
    const asAdmin = await request(app).get(url).set(admin);
    expect(asAdmin.body.data).toBeNull();
  });

  it("hanya ADMIN yang menulis; customer ditolak, tanpa token 401", async () => {
    const forbidden = await request(app)
      .put(url)
      .set(customer)
      .send({ expectedVersion: null, ...valid });
    expect(forbidden.status).toBe(403);
    const anonymous = await request(app).get("/api/v1/payment-instructions");
    expect(anonymous.status).toBe(401);
  });

  it("validasi: nomor rekening non-angka, field kosong, field asing", async () => {
    for (const bad of [
      { ...valid, accountNumber: "abc-xyz" },
      { ...valid, bankName: "  " },
      { ...valid, unknown: 1 },
    ]) {
      const res = await request(app)
        .put(url)
        .set(admin)
        .send({ expectedVersion: null, ...bad });
      expect(res.status).toBe(422);
    }
  });

  it("buat → versi 1, customer membaca tanpa field admin, audit tertulis", async () => {
    const created = await request(app)
      .put(url)
      .set(admin)
      .send({ expectedVersion: null, ...valid });
    expect(created.status).toBe(200);
    expect(created.body.data).toMatchObject({ ...valid, version: 1 });
    const read = await request(app)
      .get("/api/v1/payment-instructions")
      .set(customer);
    expect(read.body.data).toEqual({
      ...valid,
      accounts: [
        {
          bankName: valid.bankName,
          accountNumber: valid.accountNumber,
          accountHolder: valid.accountHolder,
        },
      ],
      qris: null,
      cash: null,
      version: 1,
    });
    const audit = await db.firestore
      .collection(COLLECTIONS.auditLogs)
      .where("action", "==", "paymentInstructions.update")
      .get();
    expect(audit.size).toBeGreaterThanOrEqual(1);
  });

  it("konflik versi: expectedVersion usang ditolak, versi benar menaikkan versi", async () => {
    const stale = await request(app)
      .put(url)
      .set(admin)
      .send({ expectedVersion: null, ...valid });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("VERSION_CONFLICT");
    const updated = await request(app)
      .put(url)
      .set(admin)
      .send({
        expectedVersion: 1,
        ...valid,
        bankName: "Bank Uji Dua",
        note: "",
      });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      bankName: "Bank Uji Dua",
      note: null,
      version: 2,
    });
  });

  it("metode ganda: rekening tambahan, QRIS dan Cash tampil sebagai daftar; batas dan validasi", async () => {
    const full = {
      ...valid,
      extraAccounts: [
        {
          bankName: "Bank Dua",
          accountNumber: "9876 5432 10",
          accountHolder: "PO Mahendra Uji",
        },
      ],
      qris: { imageKey: "asset:qris-demo.png", label: "QRIS PO Mahendra" },
      cash: { note: "Bayar langsung di kantor, konfirmasi lewat admin" },
    };
    const saved = await request(app)
      .put(url)
      .set(admin)
      .send({ expectedVersion: 2, ...full });
    expect(saved.status).toBe(200);
    const read = await request(app)
      .get("/api/v1/payment-instructions")
      .set(customer);
    expect(
      read.body.data.accounts.map((a: { bankName: string }) => a.bankName),
    ).toEqual(["Bank Uji", "Bank Dua"]);
    expect(read.body.data.qris).toEqual(full.qris);
    expect(read.body.data.cash).toEqual(full.cash);
    const tooMany = await request(app)
      .put(url)
      .set(admin)
      .send({
        expectedVersion: 3,
        ...valid,
        extraAccounts: Array.from({ length: 5 }, () => full.extraAccounts[0]),
      });
    expect(tooMany.status).toBe(422);
    const badQris = await request(app)
      .put(url)
      .set(admin)
      .send({
        expectedVersion: 3,
        ...valid,
        qris: { imageKey: "", label: "x" },
      });
    expect(badQris.status).toBe(422);
    // PUT menggantikan penuh: tanpa field tambahan, daftar kembali satu rekening.
    const reset = await request(app)
      .put(url)
      .set(admin)
      .send({ expectedVersion: 3, ...valid });
    expect(reset.body.data.accounts).toHaveLength(1);
    expect(reset.body.data.qris).toBeNull();
  });
});
