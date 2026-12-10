import ExcelJS from "exceljs";
import { Timestamp } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";
import { formatWibDateTime } from "../../src/common/wib-time.js";
import type { BookingDoc } from "../../src/db/schemas/index.js";
import { buildInvoiceDocument } from "../../src/modules/reports/invoice-document.js";
import {
  renderInvoicePdf,
  renderReportPdf,
} from "../../src/modules/reports/pdf.js";
import {
  formatRupiah,
  neutralizeFormula,
  type TabularReport,
} from "../../src/modules/reports/report-model.js";
import { renderReportXlsx } from "../../src/modules/reports/xlsx.js";

const ts = (iso: string) => Timestamp.fromDate(new Date(iso));
const NOW = new Date("2026-12-10T03:00:00Z");

const booking = (overrides: Partial<BookingDoc> = {}) =>
  ({
    code: "MB-261210-ABCDEF",
    status: "AWAITING_DP",
    holdExpiresAt: ts("2026-12-10T04:00:00Z"),
    trip: {
      start: ts("2027-01-19T23:00:00Z"),
      end: ts("2027-01-21T15:00:00Z"),
    },
    participants: 40,
    pickup: "SMA 1 Semarang",
    destination: "Yogyakarta",
    contactSnapshot: {
      schemaVersion: 1,
      name: "Budi",
      phone: "081234567890",
      email: "budi@test.local",
      institution: "SMA 1",
    },
    catalogSnapshot: { schemaVersion: 1, packageName: "Study Tour Jogja" },
    busSnapshot: {
      schemaVersion: 1,
      code: "BUS-01",
      name: "Big Bus 1",
      type: "Big Bus",
      capacity: 45,
    },
    pricingSnapshot: {
      lines: [
        {
          kind: "BUS",
          label: "Sewa Big Bus 1",
          unitAmount: 500000,
          quantity: 2,
          lineTotal: 1000000,
        },
        {
          kind: "FEE",
          feeId: "toll",
          label: "Tol",
          basis: "PER_TRIP",
          unitAmount: 100000,
          quantity: 1,
          lineTotal: 100000,
        },
      ],
      subtotalBus: 1000000,
      feesTotal: 100000,
      total: 1100000,
      dpAmount: 330000,
      balanceAmount: 770000,
    },
    paymentSummary: {
      status: "UNPAID",
      obligation: 1100000,
      receivedVerified: 0,
      refundVerified: 0,
      appliedNet: 0,
      outstanding: 1100000,
      unapplied: 0,
      hasOpenReconciliation: false,
    },
    ...overrides,
  }) as unknown as BookingDoc;

const invoice = (
  status: "OPEN" | "PAID" | "EXPIRED" | "VOID",
  kind: "DP" | "BALANCE" = "DP",
) =>
  ({
    code: `INV-MB-261210-ABCDEF-${kind === "DP" ? "DP" : "BAL"}`,
    kind,
    amount: kind === "DP" ? 330000 : 770000,
    status,
    dueAt: ts("2026-12-10T04:00:00Z"),
    createdAt: ts("2026-12-10T03:00:00Z"),
  }) as never;

describe("report formatting (BR-RPT-10)", () => {
  it("formats rupiah without decimals", () => {
    expect(formatRupiah(1100000)).toBe("Rp 1.100.000");
    expect(formatWibDateTime(new Date("2026-12-10T17:30:00Z"))).toBe(
      "2026-12-11 00:30",
    );
  });

  it.each(['=HYPERLINK("x")', "+1", "-1+2", "@SUM(A1)", "\tx", "\rx"])(
    "neutralizes formula-looking text %j",
    (value) => expect(neutralizeFormula(value)).toBe(`'${value}`),
  );

  it("leaves ordinary text untouched", () => {
    expect(neutralizeFormula("MB-261210-ABCDEF")).toBe("MB-261210-ABCDEF");
  });
});

describe("buildInvoiceDocument (BR-RPT-09)", () => {
  it("marks an open invoice as a bill, not a receipt, with snapshot pricing", () => {
    const doc = buildInvoiceDocument({
      booking: booking(),
      invoiceId: "b1_DP",
      invoice: invoice("OPEN"),
      receipts: [],
      now: NOW,
    });
    expect(doc).toMatchObject({
      standing: "UNPAID",
      standingLabel: "BELUM DIBAYAR",
      isReceipt: false,
      total: 1100000,
      dpAmount: 330000,
      balanceAmount: 770000,
      invoiceAmount: 330000,
      dueAt: "2026-12-10 11:00",
      trip: { start: "2027-01-20 06:00", end: "2027-01-21 22:00" },
    });
    expect(doc.lines[0]).toMatchObject({
      quantity: 2,
      unitAmount: 500000,
      lineTotal: 1000000,
    });
    expect(doc.notes[0]).toContain("bukan kuitansi");
    expect(doc.payments).toEqual([]);
  });

  it("shows a lapsed DP hold as expired even before the sweep", () => {
    const later = new Date("2026-12-10T05:00:00Z");
    expect(
      buildInvoiceDocument({
        booking: booking(),
        invoiceId: "b1_DP",
        invoice: invoice("OPEN"),
        receipts: [],
        now: later,
      }).standing,
    ).toBe("EXPIRED");
  });

  it("lists only receipts applied to this invoice when paid", () => {
    const receipt = (invoiceId: string, applied: boolean, amount: number) =>
      ({
        attemptId: `${invoiceId}-order`,
        invoiceId,
        paidAt: ts("2026-12-10T03:10:00Z"),
        amount,
        allocation: applied ? { invoiceId, amount } : null,
      }) as never;
    const doc = buildInvoiceDocument({
      booking: booking({ status: "CONFIRMED" }),
      invoiceId: "b1_DP",
      invoice: invoice("PAID"),
      receipts: [
        receipt("b1_DP", true, 330000),
        receipt("b1_DP", false, 300000),
        receipt("b1_BALANCE", true, 770000),
      ],
      now: NOW,
    });
    expect(doc).toMatchObject({
      standing: "PAID",
      standingLabel: "LUNAS",
      isReceipt: true,
    });
    expect(doc.payments).toEqual([
      { paidAt: "2026-12-10 10:10", orderId: "b1_DP-order", amount: 330000 },
    ]);
  });

  it.each([
    ["VOID", "DIBATALKAN"],
    ["EXPIRED", "KEDALUWARSA"],
  ] as const)("labels %s", (status, label) => {
    expect(
      buildInvoiceDocument({
        booking: booking(),
        invoiceId: "x",
        invoice: invoice(status),
        receipts: [],
        now: NOW,
      }).standingLabel,
    ).toBe(label);
  });
});

const sampleReport = (rows: number): TabularReport => ({
  title: "Rekap Uji",
  fileStem: "rekap-uji",
  basis: "Tanggal uji (WIB)",
  generatedAt: NOW,
  filters: [{ label: "Periode", value: "2026-12-01 s.d. 2026-12-31" }],
  columns: [
    { key: "code", header: "Kode", type: "text", width: 10 },
    { key: "name", header: "Nama", type: "text", width: 10 },
    { key: "amount", header: "Jumlah", type: "money", width: 8 },
  ],
  rows: Array.from({ length: rows }, (_, i) => ({
    code: `MB-${i}`,
    name: i === 0 ? '=HYPERLINK("http://x")' : `Nama ${i}`,
    amount: 1000 * (i + 1),
  })),
  summary: [
    { label: "Total", value: (1000 * rows * (rows + 1)) / 2, type: "money" },
  ],
  notes: ["Catatan uji"],
});

describe("renderers", () => {
  it("renders a valid invoice PDF", async () => {
    const pdf = await renderInvoicePdf(
      buildInvoiceDocument({
        booking: booking(),
        invoiceId: "b1_DP",
        invoice: invoice("OPEN"),
        receipts: [],
        now: NOW,
      }),
    );
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.subarray(-6).toString()).toContain("%%EOF");
  });

  it("paginates long report PDFs instead of truncating", async () => {
    const small = await renderReportPdf(sampleReport(3));
    const large = await renderReportPdf(sampleReport(400));
    const pages = (b: Buffer) =>
      (b.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages(small)).toBe(1);
    expect(pages(large)).toBeGreaterThan(5);
  });

  it("writes every row, numeric money, totals and neutralized formulas to xlsx", async () => {
    const report = sampleReport(50);
    const workbook = new ExcelJS.Workbook();
    // exceljs types predate generic Buffer<T>.
    await workbook.xlsx.load(
      (await renderReportXlsx(report)) as unknown as ExcelJS.Buffer,
    );
    const data = workbook.getWorksheet("Data")!;
    expect(data.rowCount).toBe(51);
    expect(data.getRow(1).values).toEqual([
      undefined,
      "Kode",
      "Nama",
      "Jumlah",
    ]);
    expect(data.getCell("B2").value).toBe('\'=HYPERLINK("http://x")');
    expect(data.getCell("C51").value).toBe(50000);
    const summary = workbook.getWorksheet("Ringkasan")!;
    const values = summary.getColumn(2).values;
    expect(values).toContain("Asia/Jakarta (WIB)");
    expect(values).toContain("50");
    expect(values).toContain(1275000);
  });
});
