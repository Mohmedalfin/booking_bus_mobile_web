import { Router, type RequestHandler } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { createPaymentsController } from "./payments.controller.js";
import {
  createPaymentsService,
  type PaymentsConfig,
} from "./payments.service.js";
import { adminActor, sendData } from "../../common/http.js";
import {
  createInstructionsService,
  putInstructionsSchema,
  toInstructionsDto,
} from "./instructions.service.js";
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

  const instructions = createInstructionsService(deps.firestore, deps.now);
  /** Rekening tujuan; `null` bila admin belum mengisi. Dipasang dengan rantai auth CUSTOMER di routes.ts. */
  const instructionsForCustomer: RequestHandler = async (_req, res) => {
    const doc = await instructions.get();
    sendData(res, doc ? toInstructionsDto(doc, false) : null);
  };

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
  adminRouter.get("/payment-instructions", async (_req, res) => {
    const doc = await instructions.get();
    sendData(res, doc ? toInstructionsDto(doc, true) : null);
  });
  adminRouter.put("/payment-instructions", async (req, res) => {
    const input = putInstructionsSchema.parse(req.body);
    const saved = await instructions.put(input, adminActor(res));
    sendData(res, toInstructionsDto(saved, true));
  });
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

  return {
    webhookRouter,
    customerRouter,
    adminRouter,
    instructionsForCustomer,
  };
}
