import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { createPaymentsController } from "./payments.controller.js";
import {
  createPaymentsService,
  type PaymentsConfig,
} from "./payments.service.js";

/**
 * M07 routers. The customer router relies on the `/bookings` auth chain mounted by the
 * booking module (CUSTOMER only); the admin router sits behind the shared admin chain.
 */
export function createPaymentsRouters(deps: {
  firestore: Firestore;
  now: () => Date;
  payments: PaymentsConfig;
}) {
  const payments = createPaymentsController(
    createPaymentsService(deps.firestore, deps.now, deps.payments),
  );

  const webhookRouter = Router();
  webhookRouter.post("/webhooks/midtrans", payments.webhook);

  const customerRouter = Router();
  customerRouter.get("/bookings/:bookingId/payments", payments.getPayments);
  customerRouter.post(
    "/bookings/:bookingId/invoices/:kind/checkout",
    payments.checkout,
  );
  customerRouter.post(
    "/bookings/:bookingId/invoices/:kind/refresh-status",
    payments.refreshInvoice,
  );

  const adminRouter = Router();
  adminRouter.get("/bookings/:bookingId/payments", payments.getPayments);
  adminRouter.post(
    "/bookings/:bookingId/invoices/:kind/refresh-status",
    payments.refreshInvoice,
  );
  adminRouter.post(
    "/payments/attempts/:attemptId/refresh",
    payments.refreshAttempt,
  );
  adminRouter.get("/reconciliation-cases", payments.listCases);
  adminRouter.post(
    "/reconciliation-cases/:caseId/resolve",
    payments.resolveCase,
  );
  adminRouter.post("/jobs/reconcile-payments", payments.reconcileJob);

  return { webhookRouter, customerRouter, adminRouter };
}
