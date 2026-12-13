import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { createReportsController } from "./reports.controller.js";
import { createReportsService } from "./reports.service.js";

/**
 * M09 routers. Reports/exports are admin-only (behind the admin chain); the customer
 * router only serves the owner's invoice PDF (behind the CUSTOMER `/bookings` chain).
 */
export function createReportsRouters(deps: {
  firestore: Firestore;
  now: () => Date;
}) {
  const reports = createReportsController(
    createReportsService(deps.firestore, deps.now),
  );

  const customerRouter = Router();
  customerRouter.get(
    "/bookings/:bookingId/invoices/:kind/pdf",
    reports.invoicePdf,
  );

  const adminRouter = Router();
  adminRouter.get("/dashboard", reports.dashboard);
  adminRouter.get(
    "/bookings/:bookingId/invoices/:kind/pdf",
    reports.invoicePdf,
  );
  adminRouter.get("/reports/bookings", reports.bookingReport);
  adminRouter.get("/reports/bookings/export", reports.exportBookings);
  adminRouter.get("/reports/receipts", reports.receiptReport);
  adminRouter.get("/reports/receipts/export", reports.exportReceipts);

  return { customerRouter, adminRouter };
}
