import ExcelJS from "exceljs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMemoryProofStorage } from "../../src/integrations/storage/proof-storage.js";
import {
  bearer,
  createTestApp,
  makeAdmin,
  registerCustomer,
  signUp,
} from "./api-helpers.js";
import {
  insertBus,
  insertPackage,
  openTestDatabase,
  type TestDatabase,
} from "./helpers.js";

// Hari unik (belum dipakai test lain) agar ringkasan periode bisa dihitung persis.
const clock = new Date("2026-11-02T03:00:00Z");
const DAY = "2026-11-02";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);

let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: { token: string };
let alice: { token: string };
let bob: { token: string };
let paid: { bookingId: string; total: number; kode: string };

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db, undefined, () => clock, undefined, {
    payments: { storage: createMemoryProofStorage(), enableDp: false },
  });
  const a = await signUp();
  await makeAdmin(db, a.uid, a.email);
  admin = a;
  alice = await registerCustomer(app, "Alice =Laporan");
  bob = await registerCustomer(app, "Bob Laporan");
  const packageId = await insertPackage(db, {
    nama: "Paket Laporan",
    hargaPaket: 1_000_000,
  });
  const mk = async (token: string, from: string) => {
    const busId = await insertBus(db, { tarifPerhari: 2_000_000 });
    return request(app).post("/api/v1/bookings").set(bearer(token)).send({
      packageId,
      busId,
      tanggalBerangkat: from,
      tanggalPulang: from,
      jumlahPeserta: 10,
    });
  };
  const one = await mk(alice.token, "2026-12-20");
  await mk(bob.token, "2026-12-21");
  const upload = await request(app)
    .post(`/api/v1/bookings/${one.body.data.id}/payments`)
    .set(bearer(alice.token))
    .field("metode", "Transfer")
    .attach("file", PNG, { filename: "b.png", contentType: "image/png" });
  await request(app)
    .post(`/api/v1/admin/payments/${upload.body.data.id}/approve`)
    .set(bearer(admin.token));
  paid = {
    bookingId: one.body.data.id,
    total: one.body.data.totalHarga,
    kode: one.body.data.kodeBooking,
  };
});
afterAll(async () => db.close());

describe("AC-10 invoice dan laporan", () => {
  it("dashboard: kartu total dan status", async () => {
    const res = await request(app)
      .get("/api/v1/admin/dashboard")
      .set(bearer(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.data.totalBooking).toBeGreaterThanOrEqual(2);
    expect(res.body.data.totalCustomer).toBeGreaterThanOrEqual(2);
    expect(res.body.data.totalArmada).toBeGreaterThanOrEqual(2);
    expect(res.body.data.totalPaket).toBeGreaterThanOrEqual(1);
    expect(res.body.data.bookingPerStatus).toMatchObject({
      Pending: expect.any(Number),
      Lunas: expect.any(Number),
      Selesai: expect.any(Number),
      Dibatalkan: expect.any(Number),
    });
    expect(
      (
        await request(app)
          .get("/api/v1/admin/dashboard")
          .set(bearer(alice.token))
      ).status,
    ).toBe(403);
  });

  it("AC-10.2 ringkasan periode: jumlah per status dan pendapatan terverifikasi", async () => {
    const res = await request(app)
      .get("/api/v1/admin/reports/summary")
      .query({ from: DAY, to: DAY })
      .set(bearer(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      jumlahBooking: 2,
      bookingPerStatus: { Pending: 1, Lunas: 1, Selesai: 0, Dibatalkan: 0 },
      jumlahPembayaranDiterima: 1,
      pendapatanTerverifikasi: paid.total,
    });
    const empty = await request(app)
      .get("/api/v1/admin/reports/summary")
      .query({ from: "2026-11-03", to: "2026-11-03" })
      .set(bearer(admin.token));
    expect(empty.body.data).toMatchObject({
      jumlahBooking: 0,
      pendapatanTerverifikasi: 0,
    });
  });

  it("validasi periode: terbalik, terlalu panjang, format salah → 422", async () => {
    const get = (q: Record<string, string>) =>
      request(app)
        .get("/api/v1/admin/reports/summary")
        .query(q)
        .set(bearer(admin.token));
    expect((await get({ from: "2026-11-05", to: "2026-11-01" })).status).toBe(
      422,
    );
    expect((await get({ from: "2025-01-01", to: "2026-12-31" })).status).toBe(
      422,
    );
    expect((await get({ from: "kemarin", to: DAY })).status).toBe(422);
  });

  it("AC-10.2 ekspor Excel: baris sama dengan data, sel berawalan '=' dinetralkan", async () => {
    const res = await request(app)
      .get("/api/v1/admin/reports/export.xlsx")
      .query({ from: DAY, to: DAY, jenis: "booking" })
      .set(bearer(admin.token))
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("spreadsheetml");
    expect(res.headers["content-disposition"]).toContain(
      "laporan-booking-2026-11-02_2026-11-02.xlsx",
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Uint8Array.from(res.body as Buffer).buffer);
    const data = wb.getWorksheet("Data")!;
    expect(data.rowCount).toBe(3);
    const customers = [
      data.getRow(2).getCell(2).value,
      data.getRow(3).getCell(2).value,
    ];
    expect(customers).toContain("Alice =Laporan");
  });

  it("ekspor pendapatan XLSX dan PDF booking/pendapatan valid (%PDF)", async () => {
    const parse = (
      r: request.Response,
      cb: (e: Error | null, b: Buffer) => void,
    ) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    };
    for (const jenis of ["booking", "pendapatan"]) {
      const pdf = await request(app)
        .get("/api/v1/admin/reports/export.pdf")
        .query({ from: DAY, to: DAY, jenis })
        .set(bearer(admin.token))
        .buffer(true)
        .parse(parse);
      expect(pdf.status).toBe(200);
      expect(pdf.headers["content-type"]).toContain("application/pdf");
      expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    }
    const xlsx = await request(app)
      .get("/api/v1/admin/reports/export.xlsx")
      .query({ from: DAY, to: DAY, jenis: "pendapatan" })
      .set(bearer(admin.token))
      .buffer(true)
      .parse(parse);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Uint8Array.from(xlsx.body as Buffer).buffer);
    expect(wb.getWorksheet("Data")!.rowCount).toBe(2);
    expect(wb.getWorksheet("Data")!.getRow(2).getCell(1).value).toBe(paid.kode);
    expect(
      (
        await request(app)
          .get("/api/v1/admin/reports/export.pdf")
          .query({ from: DAY, to: DAY })
          .set(bearer(alice.token))
      ).status,
    ).toBe(403);
  });

  it("AC-10.1 invoice PDF: pemilik dan admin dapat; customer lain 404", async () => {
    const parse = (
      r: request.Response,
      cb: (e: Error | null, b: Buffer) => void,
    ) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    };
    const mine = await request(app)
      .get(`/api/v1/bookings/${paid.bookingId}/invoice.pdf`)
      .set(bearer(alice.token))
      .buffer(true)
      .parse(parse);
    expect(mine.status).toBe(200);
    expect(mine.headers["content-type"]).toContain("application/pdf");
    expect(mine.headers["content-disposition"]).toContain(
      `invoice-${paid.kode}.pdf`,
    );
    expect((mine.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    const adminPdf = await request(app)
      .get(`/api/v1/admin/bookings/${paid.bookingId}/invoice.pdf`)
      .set(bearer(admin.token));
    expect(adminPdf.status).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/v1/bookings/${paid.bookingId}/invoice.pdf`)
          .set(bearer(bob.token))
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get("/api/v1/bookings/tidak-ada/invoice.pdf")
          .set(bearer(alice.token))
      ).status,
    ).toBe(404);
  });
});
