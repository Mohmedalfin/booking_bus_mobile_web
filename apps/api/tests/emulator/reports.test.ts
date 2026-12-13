import { createHash, randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionAdmin } from "../../scripts/provision-admin.js";
import { toWibDate } from "../../src/common/wib-time.js";
import type {
  MidtransTransaction,
  PaymentGateway,
} from "../../src/integrations/midtrans/midtrans.types.js";
import { createReportsService } from "../../src/modules/reports/reports.service.js";
import { auditRows, bearer, createTestApp, signUp } from "./api-helpers.js";
import { openTestDatabase, type TestDatabase } from "./helpers.js";

// Fake keys for tests only.
const SIGNATURE_KEY = "test-signature-key";
const statuses = new Map<string, MidtransTransaction>();
const gateway: PaymentGateway = {
  environment: "sandbox",
  async createSnapTransaction(req) {
    return {
      token: `tok-${req.orderId}`,
      redirectUrl: `https://app.sandbox.midtrans.com/snap/v4/redirection/tok-${req.orderId}`,
    };
  },
  async getStatus(orderId) {
    return statuses.get(orderId) ?? null;
  },
};

const now = () => new Date();
let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: Record<string, string>;
let customer: Record<string, string>;
let otherCustomer: Record<string, string>;
let packageId: string;
const tag = randomUUID().slice(0, 6).toUpperCase();
const today = toWibDate(new Date());
let busSeq = 0;

const HOUR = 3_600_000;
function wibAt(days: number, hour: number) {
  const midnight =
    Math.floor((Date.now() + 7 * HOUR) / (24 * HOUR)) * 24 * HOUR - 7 * HOUR;
  return new Date(midnight + (days * 24 + hour) * HOUR).toISOString();
}

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db, undefined, now, {
    method: "gateway",
    gateway,
    merchantId: "GTEST0001",
    signatureKey: SIGNATURE_KEY,
    clientKey: "SB-Mid-client-FAKE",
    finishUrl: null,
  });
  const adminAccount = await signUp();
  await provisionAdmin(db.firestore, db.auth, {
    email: adminAccount.email,
    now: new Date(),
  });
  admin = bearer(adminAccount.token);
  const tokens: Record<string, string>[] = [];
  // The first name looks like a spreadsheet formula on purpose (BR-RPT-10).
  for (const name of ['=HYPERLINK("http://evil")', "Pelanggan lain"]) {
    const account = await signUp();
    const boot = await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send({ name, phone: "081233334444", institution: "SMA Laporan" });
    expect(boot.status).toBe(201);
    tokens.push(bearer(account.token));
  }
  [customer, otherCustomer] = tokens;
  const current = await request(app)
    .get("/api/v1/admin/booking-policy")
    .set(admin);
  await request(app)
    .post("/api/v1/admin/booking-policy/versions")
    .set(admin)
    .send({
      expectedActivePolicyVersionId: current.body.data.active?.id ?? null,
      note: "Uji emulator PH-06 — bukan policy PO",
      holdMinutes: 60,
      bufferBeforeMinutes: 60,
      bufferAfterMinutes: 60,
      minLeadTimeHours: 24,
      dpRule: { type: "PERCENT", percent: 30, roundingUnit: "1000" },
      balanceDueRule: { hoursBeforeDeparture: 72 },
      cancellationRule: { note: "pending DEC-06" },
    });
  const category = await request(app)
    .post("/api/v1/admin/categories")
    .set(admin)
    .send({
      name: "Kategori laporan",
      slug: `rpt-${tag.toLowerCase()}`,
      isPublished: true,
    });
  const pkg = await request(app)
    .post("/api/v1/admin/packages")
    .set(admin)
    .send({
      categoryId: category.body.data.id,
      name: `Paket laporan ${tag}`,
      slug: `rpt-pkg-${tag.toLowerCase()}`,
      description: "Paket uji laporan",
      routeScope: "Semarang – Yogyakarta PP",
      inclusions: ["Driver"],
      isPublished: true,
    });
  packageId = pkg.body.data.id;
});
afterAll(async () => db.close());

async function newBooking(token = customer) {
  busSeq += 1;
  const bus = await request(app)
    .post("/api/v1/admin/buses")
    .set(admin)
    .send({
      code: `R${tag}-${busSeq}`,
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
      pickup: "SMA Laporan",
      destination: "Yogyakarta",
      expected: quote.body.data.expected,
    });
  expect(submitted.status).toBe(201);
  return {
    id: submitted.body.data.id as string,
    code: submitted.body.data.code as string,
  };
}

/** Checkout + verified webhook for `amount` (the attempt amount may differ on purpose). */
async function pay(bookingId: string, kind: "dp" | "balance", amount: number) {
  const attempt = await request(app)
    .post(`/api/v1/bookings/${bookingId}/invoices/${kind}/checkout`)
    .set(customer)
    .set("Idempotency-Key", randomUUID())
    .send();
  expect(attempt.status).toBe(201);
  const orderId = attempt.body.data.id as string;
  const gross = `${amount}.00`;
  const wibNow = new Date(Date.now() + 7 * HOUR)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
  const tx: MidtransTransaction = {
    order_id: orderId,
    transaction_id: `trx-${orderId}`,
    transaction_status: "settlement",
    status_code: "200",
    gross_amount: gross,
    currency: "IDR",
    merchant_id: "GTEST0001",
    transaction_time: wibNow,
    settlement_time: wibNow,
  };
  tx.signature_key = createHash("sha512")
    .update(`${orderId}200${gross}${SIGNATURE_KEY}`)
    .digest("hex");
  statuses.set(orderId, tx);
  const notified = await request(app)
    .post("/api/v1/webhooks/midtrans")
    .send(tx);
  expect(notified.status).toBe(200);
  return orderId;
}

const dashboard = async () =>
  (await request(app).get("/api/v1/admin/dashboard").set(admin)).body.data;
const money = (v: string) => Number(v);

let fixture: {
  paid: { id: string; code: string };
  dpOnly: { id: string; code: string };
  awaiting: { id: string; code: string };
  cancelled: { id: string; code: string };
  mismatch: { id: string; code: string };
};
let before: Awaited<ReturnType<typeof dashboard>>;

describe("PH-06 fixture", () => {
  it("builds bookings in every relevant state", async () => {
    before = await dashboard();
    const paid = await newBooking();
    await pay(paid.id, "dp", 330000);
    await pay(paid.id, "balance", 770000);
    const dpOnly = await newBooking();
    await pay(dpOnly.id, "dp", 330000);
    const awaiting = await newBooking();
    const cancelled = await newBooking();
    await request(app)
      .post(`/api/v1/bookings/${cancelled.id}/cancel`)
      .set(customer)
      .send({ expectedVersion: 1, reason: "Uji" });
    const mismatch = await newBooking();
    await pay(mismatch.id, "dp", 300000);
    fixture = { paid, dpOnly, awaiting, cancelled, mismatch };
  });
});

describe("AC-M09-01/02 dashboard", () => {
  it("reflects the new bookings and verified money exactly (deltas)", async () => {
    const after = await dashboard();
    const delta = (path: (d: typeof after) => number) =>
      path(after) - path(before);
    expect(delta((d) => d.bookings.total)).toBe(5);
    expect(delta((d) => d.bookings.byStatus.CONFIRMED)).toBe(2);
    expect(delta((d) => d.bookings.byStatus.AWAITING_DP)).toBe(2);
    expect(delta((d) => d.bookings.byStatus.CANCELLED)).toBe(1);
    expect(after.bookings.total).toBe(
      Object.values(after.bookings.byStatus as Record<string, number>).reduce(
        (s, n) => s + n,
        0,
      ),
    );
    expect(delta((d) => d.fleet.total)).toBe(5);
    expect(delta((d) => money(d.payments.receivedVerified))).toBe(
      330000 + 770000 + 330000 + 300000,
    );
    expect(delta((d) => money(d.payments.unallocatedReceipts))).toBe(300000);
    // Outstanding counts CONFIRMED/IN_PROGRESS only: dpOnly still owes 770.000, paid owes 0.
    expect(delta((d) => money(d.payments.outstandingConfirmed))).toBe(770000);
    expect(delta((d) => d.payments.openReconciliationCases)).toBe(1);
    expect(after.customers.total).toBeGreaterThanOrEqual(2);
  });

  it("is admin-only", async () => {
    expect(
      (await request(app).get("/api/v1/admin/dashboard").set(customer)).status,
    ).toBe(403);
    expect((await request(app).get("/api/v1/admin/dashboard")).status).toBe(
      401,
    );
  });
});

describe("AC-M09-03 rekap booking & penerimaan", () => {
  it("booking recap: rows, status groups and totals agree", async () => {
    const response = await request(app)
      .get(`/api/v1/admin/reports/bookings?from=${today}&to=${today}`)
      .set(admin);
    expect(response.status).toBe(200);
    const report = response.body.data;
    const ours = report.rows.filter((r: { code: string }) =>
      Object.values(fixture).some((f) => f.code === r.code),
    );
    expect(ours).toHaveLength(5);
    const summary = Object.fromEntries(
      report.summary.map((s: { label: string; value: unknown }) => [
        s.label,
        s.value,
      ]),
    );
    expect(summary["Jumlah booking"]).toBe(report.rows.length);
    const statusSum = report.summary
      .filter((s: { label: string }) => s.label.startsWith("Status "))
      .reduce((s: number, x: { value: number }) => s + x.value, 0);
    expect(statusSum).toBe(report.rows.length);
    const sum = (key: string) =>
      report.rows.reduce(
        (s: number, r: Record<string, string>) => s + Number(r[key]),
        0,
      );
    expect(Number(summary["Total nilai booking (bukan penerimaan)"])).toBe(
      sum("total"),
    );
    expect(Number(summary["Total terbayar teralokasi"])).toBe(sum("paid"));
    expect(Number(summary["Total sisa kewajiban"])).toBe(sum("outstanding"));
    const paidRow = report.rows.find(
      (r: { code: string }) => r.code === fixture.paid.code,
    );
    expect(paidRow).toMatchObject({
      total: "1100000",
      paid: "1100000",
      outstanding: "0",
      payment: "Lunas",
    });
    // PII minimum: no phone/email columns.
    expect(report.columns.map((c: { key: string }) => c.key)).not.toContain(
      "phone",
    );
    expect(JSON.stringify(report.rows)).not.toContain("@test.local");
  });

  it("status filter returns only that status", async () => {
    const response = await request(app)
      .get(
        `/api/v1/admin/reports/bookings?from=${today}&to=${today}&status=CANCELLED`,
      )
      .set(admin);
    expect(
      response.body.data.rows.every(
        (r: { status: string }) => r.status === "Dibatalkan",
      ),
    ).toBe(true);
    expect(
      response.body.data.rows.some(
        (r: { code: string }) => r.code === fixture.cancelled.code,
      ),
    ).toBe(true);
  });

  it("receipt recap counts verified money once and separates unallocated funds", async () => {
    const response = await request(app)
      .get(`/api/v1/admin/reports/receipts?from=${today}&to=${today}`)
      .set(admin);
    expect(response.status).toBe(200);
    const report = response.body.data;
    const ours = report.rows.filter((r: { booking: string }) =>
      Object.values(fixture).some((f) => f.code === r.booking),
    );
    expect(
      ours.map((r: { amount: string }) => Number(r.amount)).sort(),
    ).toEqual([300000, 330000, 330000, 770000].sort());
    const mismatchRow = ours.find(
      (r: { booking: string }) => r.booking === fixture.mismatch.code,
    );
    expect(mismatchRow).toMatchObject({
      applied: "0",
      unapplied: "300000",
      invoice: "DP",
    });
    const summary = Object.fromEntries(
      report.summary.map((s: { label: string; value: unknown }) => [
        s.label,
        Number(s.value),
      ]),
    );
    const sum = (key: string) =>
      report.rows.reduce(
        (s: number, r: Record<string, string>) => s + Number(r[key]),
        0,
      );
    expect(summary["Total diterima (gateway terverifikasi)"]).toBe(
      sum("amount"),
    );
    expect(summary["Teralokasi ke invoice"]).toBe(sum("applied"));
    expect(summary["Belum teralokasi (rekonsiliasi)"]).toBe(sum("unapplied"));
    expect(summary["Penerimaan bersih"]).toBe(
      summary["Total diterima (gateway terverifikasi)"] -
        summary["Total refund dikonfirmasi"],
    );
  });

  it.each([
    ["to before from", "from=2026-12-10&to=2026-12-01"],
    ["range too long", "from=2025-01-01&to=2026-12-31"],
    ["impossible date", "from=2026-02-30&to=2026-03-01"],
    ["unknown parameter", `from=${today}&to=${today}&limit=5`],
    ["missing period", ""],
  ])("rejects %s", async (_label, query) => {
    const response = await request(app)
      .get(`/api/v1/admin/reports/bookings?${query}`)
      .set(admin);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("refuses explicitly instead of truncating above the row limit", async () => {
    const service = createReportsService(db.firestore, now, { maxRows: 1 });
    await expect(
      service.bookingReport({ from: today, to: today }),
    ).rejects.toMatchObject({ code: "REPORT_TOO_LARGE" });
    await expect(
      service.receiptReport({ from: today, to: today }),
    ).rejects.toMatchObject({ code: "REPORT_TOO_LARGE" });
  });
});

describe("AC-M09-06 ekspor PDF/Excel", () => {
  const download = (path: string, token = admin) =>
    request(app)
      .get(path)
      .set(token)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => done(null, Buffer.concat(chunks)));
      });

  it("xlsx contains every filtered row with the same totals as the JSON recap, formulas neutralized", async () => {
    const json = (
      await request(app)
        .get(`/api/v1/admin/reports/bookings?from=${today}&to=${today}`)
        .set(admin)
    ).body.data;
    const file = await download(
      `/api/v1/admin/reports/bookings/export?format=xlsx&from=${today}&to=${today}`,
    );
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toContain("spreadsheetml");
    expect(file.headers["cache-control"]).toContain("no-store");
    expect(file.headers["content-disposition"]).toBe(
      `attachment; filename="rekap-booking_${today}_${today}.xlsx"`,
    );
    const workbook = new ExcelJS.Workbook();
    // exceljs types predate generic Buffer<T>.
    await workbook.xlsx.load(file.body as unknown as ExcelJS.Buffer);
    const data = workbook.getWorksheet("Data")!;
    expect(data.rowCount - 1).toBe(json.rows.length);
    const header = (data.getRow(1).values as string[]).slice(1);
    const customerCol = header.indexOf("Pemesan") + 1;
    const totalCol = header.indexOf("Nilai booking") + 1;
    const names: string[] = [];
    let total = 0;
    data.eachRow((row, n) => {
      if (n === 1) return;
      names.push(String(row.getCell(customerCol).value));
      total += Number(row.getCell(totalCol).value);
    });
    expect(names).toContain('\'=HYPERLINK("http://evil")');
    expect(names.some((n) => n.startsWith("="))).toBe(false);
    const jsonTotal = json.summary.find((s: { label: string }) =>
      s.label.startsWith("Total nilai booking"),
    ).value;
    expect(total).toBe(Number(jsonTotal));
  });

  it("pdf export downloads for both reports and is audited", async () => {
    for (const kind of ["bookings", "receipts"]) {
      const file = await download(
        `/api/v1/admin/reports/${kind}/export?format=pdf&from=${today}&to=${today}`,
      );
      expect(file.status).toBe(200);
      expect(file.headers["content-type"]).toBe("application/pdf");
      expect((file.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    }
    const audits = await auditRows(db, `rekap-penerimaan_${today}_${today}`);
    expect(
      audits.some(
        (a) =>
          a.action === "report.export" &&
          (a.after as { format: string }).format === "pdf",
      ),
    ).toBe(true);
  });

  it("is admin-only and validates the format", async () => {
    expect(
      (
        await request(app)
          .get(
            `/api/v1/admin/reports/bookings/export?format=pdf&from=${today}&to=${today}`,
          )
          .set(customer)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(
            `/api/v1/admin/reports/bookings/export?format=csv&from=${today}&to=${today}`,
          )
          .set(admin)
      ).status,
    ).toBe(422);
  });
});

describe("AC-M09-07 invoice PDF", () => {
  const pdf = (path: string, token: Record<string, string>) =>
    request(app)
      .get(path)
      .set(token)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => done(null, Buffer.concat(chunks)));
      });

  it("owner and admin can download; others get 404", async () => {
    const own = await pdf(
      `/api/v1/bookings/${fixture.paid.id}/invoices/dp/pdf`,
      customer,
    );
    expect(own.status).toBe(200);
    expect(own.headers["content-type"]).toBe("application/pdf");
    expect(own.headers["content-disposition"]).toBe(
      `attachment; filename="INV-${fixture.paid.code}-DP.pdf"`,
    );
    expect((own.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    expect(
      (
        await pdf(
          `/api/v1/admin/bookings/${fixture.paid.id}/invoices/balance/pdf`,
          admin,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await pdf(
          `/api/v1/bookings/${fixture.paid.id}/invoices/dp/pdf`,
          otherCustomer,
        )
      ).status,
    ).toBe(404);
  });

  it("balance invoice does not exist before DP is confirmed", async () => {
    const response = await request(app)
      .get(`/api/v1/bookings/${fixture.awaiting.id}/invoices/balance/pdf`)
      .set(customer);
    expect(response.status).toBe(404);
    expect(response.body.error.message).toBe("Invoice belum tersedia");
  });
});
