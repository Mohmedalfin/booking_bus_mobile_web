import type { RequestHandler, Response } from "express";
import { adminActor, sendData } from "../../common/http.js";
import { getAuthContext } from "../auth/auth.middleware.js";
import {
  bookingIdParam,
  idempotencyKeyHeader,
} from "../bookings/booking.schemas.js";
import {
  attemptIdParam,
  caseIdParam,
  invoiceKindParam,
  listCasesQuerySchema,
  notificationSchema,
  reconcileJobSchema,
  resolveCaseSchema,
  toAttemptDto,
  toCaseDto,
  toInvoiceDto,
  toReceiptDto,
} from "./payments.schemas.js";
import type { createPaymentsService } from "./payments.service.js";

type PaymentsService = ReturnType<typeof createPaymentsService>;
type View = Awaited<ReturnType<PaymentsService["getPayments"]>>;

const actorOf = (res: Response) => {
  const auth = getAuthContext(res);
  return {
    uid: auth.uid,
    role: auth.profile.role,
    correlationId: res.locals.requestId as string,
  };
};

const viewDto = (view: View) => ({
  invoices: view.invoices.map(({ id, data }) => toInvoiceDto(id, data)),
  attempts: view.attempts.map(({ id, data }) => toAttemptDto(id, data)),
  receipts: view.receipts.map(({ id, data }) => toReceiptDto(id, data)),
});

export function createPaymentsController(service: PaymentsService) {
  const checkout: RequestHandler = async (req, res) => {
    const key = idempotencyKeyHeader.parse(req.get("idempotency-key") ?? "");
    const bookingId = bookingIdParam.parse(req.params.bookingId);
    const kind = invoiceKindParam.parse(req.params.kind);
    const result = await service.checkout(bookingId, kind, actorOf(res), key);
    sendData(
      res,
      {
        ...toAttemptDto(result.id, result.attempt),
        // Public Snap config for the client SDK; the Server Key never leaves the API.
        snap: { clientKey: service.clientKey, environment: "sandbox" },
      },
      result.reused ? 200 : 201,
      { reused: result.reused },
    );
  };

  const refreshInvoice: RequestHandler = async (req, res) => {
    const bookingId = bookingIdParam.parse(req.params.bookingId);
    const kind = invoiceKindParam.parse(req.params.kind);
    const result = await service.refreshInvoice(bookingId, kind, actorOf(res));
    sendData(res, viewDto(result.view), 200, { outcome: result.outcome });
  };

  const getPayments: RequestHandler = async (req, res) => {
    const bookingId = bookingIdParam.parse(req.params.bookingId);
    sendData(res, viewDto(await service.getPayments(bookingId, actorOf(res))));
  };

  /** Public, signature-verified. Errors map to non-2xx so Midtrans retries. */
  const webhook: RequestHandler = async (req, res) => {
    const body = notificationSchema.parse(req.body);
    const result = await service.handleNotification(body, res.locals.requestId);
    sendData(res, { outcome: result.outcome });
  };

  // ---------- admin ----------
  const listCases: RequestHandler = async (req, res) => {
    const result = await service.listCases(
      listCasesQuerySchema.parse(req.query),
    );
    sendData(
      res,
      { items: result.items.map(({ id, data }) => toCaseDto(id, data)) },
      200,
      { nextCursor: result.nextCursor },
    );
  };

  const resolveCase: RequestHandler = async (req, res) => {
    const id = caseIdParam.parse(req.params.caseId);
    const result = await service.resolveCase(
      id,
      resolveCaseSchema.parse(req.body),
      adminActor(res),
    );
    sendData(res, toCaseDto(result.id, result.data));
  };

  const refreshAttempt: RequestHandler = async (req, res) => {
    const id = attemptIdParam.parse(req.params.attemptId);
    const result = await service.refreshAttemptById(id, res.locals.requestId);
    sendData(res, toAttemptDto(result.id, result.attempt), 200, {
      outcome: result.outcome,
    });
  };

  const reconcileJob: RequestHandler = async (req, res) => {
    const { limit } = reconcileJobSchema.parse(req.body ?? {});
    sendData(res, await service.reconcilePending(limit, res.locals.requestId));
  };

  return {
    checkout,
    refreshInvoice,
    getPayments,
    webhook,
    listCases,
    resolveCase,
    refreshAttempt,
    reconcileJob,
  };
}
