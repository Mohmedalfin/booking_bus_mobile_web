import { Router, type Response } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { sendData } from "../../common/http.js";
import { dateOnly } from "../../db/schemas/index.js";
import { getAuthContext } from "../auth/auth.middleware.js";
import { renderInvoicePdf, renderReportPdf } from "./pdf.js";
import { createReportsService } from "./reports.service.js";
import { renderReportXlsx } from "./xlsx.js";

const periodQuery = z.strictObject({ from: dateOnly, to: dateOnly });
const exportQuery = periodQuery.extend({
  jenis: z.enum(["booking", "pendapatan"]).default("booking"),
});

const download = (
  res: Response,
  bytes: Buffer,
  contentType: string,
  filename: string,
) => {
  res
    .status(200)
    .set({
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    })
    .send(bytes);
};

const PDF = "application/pdf";
const XLSX =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function createReportsRouters(deps: {
  firestore: Firestore;
  now: () => Date;
}) {
  const service = createReportsService(deps.firestore, deps.now);
  const principal = (res: Response) => {
    const context = getAuthContext(res);
    return { uid: context.uid, role: context.profile.role };
  };
  const invoice = async (bookingId: string, res: Response) => {
    const model = await service.invoiceModel(bookingId, principal(res));
    download(
      res,
      await renderInvoicePdf(model),
      PDF,
      `invoice-${model.kodeBooking}.pdf`,
    );
  };

  const customerRouter = Router();
  customerRouter.get("/bookings/:id/invoice.pdf", (req, res) =>
    invoice(String(req.params.id), res),
  );

  const adminRouter = Router();
  adminRouter.get("/bookings/:id/invoice.pdf", (req, res) =>
    invoice(String(req.params.id), res),
  );
  adminRouter.get("/dashboard", async (_req, res) => {
    sendData(res, await service.dashboard());
  });
  adminRouter.get("/reports/summary", async (req, res) => {
    const q = periodQuery.parse(req.query);
    sendData(res, await service.summary(q.from, q.to));
  });
  adminRouter.get("/reports/export.pdf", async (req, res) => {
    const q = exportQuery.parse(req.query);
    const report = await service.report(q.jenis, q.from, q.to);
    download(res, await renderReportPdf(report), PDF, `${report.fileStem}.pdf`);
  });
  adminRouter.get("/reports/export.xlsx", async (req, res) => {
    const q = exportQuery.parse(req.query);
    const report = await service.report(q.jenis, q.from, q.to);
    download(
      res,
      await renderReportXlsx(report),
      XLSX,
      `${report.fileStem}.xlsx`,
    );
  });
  return { customerRouter, adminRouter };
}
