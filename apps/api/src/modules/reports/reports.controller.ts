import type { RequestHandler, Response } from "express";
import { adminActor, sendData } from "../../common/http.js";
import { idrToApi } from "../../common/money.js";
import { getAuthContext } from "../auth/auth.middleware.js";
import { bookingIdParam } from "../bookings/booking.schemas.js";
import { invoiceKindParam } from "../payments/payments.schemas.js";
import { renderInvoicePdf, renderReportPdf } from "./pdf.js";
import type { TabularReport } from "./report-model.js";
import {
  bookingReportQuerySchema,
  exportFormatSchema,
  receiptReportQuerySchema,
} from "./reports.schemas.js";
import type { createReportsService } from "./reports.service.js";
import { renderReportXlsx } from "./xlsx.js";

type ReportsService = ReturnType<typeof createReportsService>;

const CONTENT_TYPE = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

/** Private download: never cached by browsers or proxies (BR-RPT-10). */
function sendFile(
  res: Response,
  body: Buffer,
  fileName: string,
  format: "pdf" | "xlsx",
) {
  res
    .status(200)
    .set({
      "Content-Type": CONTENT_TYPE[format],
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store, private",
      "Content-Length": String(body.length),
    })
    .end(body);
}

/** JSON view of a report: money as decimal strings like every other endpoint. */
const reportDto = (report: TabularReport) => {
  const money = new Set(
    report.columns.filter((c) => c.type === "money").map((c) => c.key),
  );
  return {
    title: report.title,
    basis: report.basis,
    generatedAt: report.generatedAt.toISOString(),
    timezone: "Asia/Jakarta",
    filters: report.filters,
    columns: report.columns.map(({ key, header, type }) => ({
      key,
      header,
      type,
    })),
    rows: report.rows.map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([k, v]) => [
          k,
          money.has(k) && typeof v === "number"
            ? v < 0
              ? `-${idrToApi(-v)}`
              : idrToApi(v)
            : v,
        ]),
      ),
    ),
    summary: report.summary.map((s) => ({
      label: s.label,
      type: s.type,
      value: s.type === "money" ? idrToApi(s.value) : s.value,
    })),
    notes: report.notes,
  };
};

export function createReportsController(service: ReportsService) {
  const exportReport =
    (build: (query: unknown) => Promise<TabularReport>): RequestHandler =>
    async (req, res) => {
      const { format: rawFormat, ...query } = req.query;
      const format = exportFormatSchema.parse(rawFormat);
      const report = await build(query);
      const body =
        format === "pdf"
          ? await renderReportPdf(report)
          : await renderReportXlsx(report);
      await service.recordExport(adminActor(res), report, format);
      sendFile(res, body, `${report.fileStem}.${format}`, format);
    };

  const buildBookings = (query: unknown) =>
    service.bookingReport(bookingReportQuerySchema.parse(query));
  const buildReceipts = (query: unknown) =>
    service.receiptReport(receiptReportQuerySchema.parse(query));

  const dashboard: RequestHandler = async (_req, res) => {
    const d = await service.dashboard();
    const p = d.payments;
    sendData(res, {
      ...d,
      asOf: d.asOf.toISOString(),
      payments: {
        receivedVerified: idrToApi(p.receivedVerified),
        refundConfirmed: idrToApi(p.refundConfirmed),
        netReceived: idrToApi(p.netReceived),
        unallocatedReceipts: idrToApi(p.unallocatedReceipts),
        outstandingConfirmed: idrToApi(p.outstandingConfirmed),
        openReconciliationCases: p.openReconciliationCases,
      },
    });
  };

  const invoicePdf: RequestHandler = async (req, res) => {
    const bookingId = bookingIdParam.parse(req.params.bookingId);
    const kind = invoiceKindParam.parse(req.params.kind);
    const auth = getAuthContext(res);
    const model = await service.invoiceDocument(bookingId, kind, {
      uid: auth.uid,
      role: auth.profile.role,
    });
    sendFile(
      res,
      await renderInvoicePdf(model),
      `${model.invoiceCode}.pdf`,
      "pdf",
    );
  };

  return {
    dashboard,
    invoicePdf,
    bookingReport: (async (req, res) =>
      sendData(
        res,
        reportDto(await buildBookings(req.query)),
      )) as RequestHandler,
    receiptReport: (async (req, res) =>
      sendData(
        res,
        reportDto(await buildReceipts(req.query)),
      )) as RequestHandler,
    exportBookings: exportReport(buildBookings),
    exportReceipts: exportReport(buildReceipts),
  };
}
