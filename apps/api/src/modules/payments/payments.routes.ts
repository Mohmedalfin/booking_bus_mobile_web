import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { createPaymentsController } from "./payments.controller.js";
import {
  createPaymentsService,
  type PaymentsConfig,
} from "./payments.service.js";
import { createProofsController } from "./proofs.controller.js";
import { createProofsService, type ProofsConfig } from "./proofs.service.js";

/**
 * M07 routers. The customer router relies on the `/bookings` auth chain mounted by the
 * booking module (CUSTOMER only); the admin router sits behind the shared admin chain.
 */
export function createPaymentsRouters(deps: {
  firestore: Firestore;
  now: () => Date;
  payments: PaymentsConfig;
  proofs: ProofsConfig;
}) {
  const payments = createPaymentsController(
    createPaymentsService(deps.firestore, deps.now, deps.payments),
  );

  const proofs = createProofsController(
    createProofsService(deps.firestore, deps.now, deps.payments, deps.proofs),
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

  customerRouter.post(
    "/bookings/:bookingId/invoices/:kind/proofs",
    proofs.upload,
  );
  customerRouter.get("/bookings/:bookingId/proofs", proofs.listOwn);

  const adminRouter = Router();
  adminRouter.get("/payment-proofs", proofs.list);
  adminRouter.get("/payment-proofs/:proofId/file", proofs.file);
  adminRouter.post("/payment-proofs/:proofId/approve", proofs.approve);
  adminRouter.post("/payment-proofs/:proofId/reject", proofs.reject);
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
