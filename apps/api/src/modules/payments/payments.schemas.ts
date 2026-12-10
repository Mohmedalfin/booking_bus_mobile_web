import { z } from "zod";
import { idrToApi } from "../../common/money.js";
import type {
  invoiceSchema,
  paymentAttemptSchema,
  paymentReceiptSchema,
  reconciliationCaseSchema,
} from "../../db/schemas/index.js";

export type InvoiceKind = "DP" | "BALANCE";
export type AttemptDoc = z.infer<typeof paymentAttemptSchema>;
export type ReceiptDoc = z.infer<typeof paymentReceiptSchema>;
export type ReconciliationCaseDoc = z.infer<typeof reconciliationCaseSchema>;
type InvoiceDoc = z.infer<typeof invoiceSchema>;

const docId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/);

/** URL segment `dp` / `balance` → invoice kind. */
export const invoiceKindParam = z
  .enum(["dp", "balance"])
  .transform((v): InvoiceKind => (v === "dp" ? "DP" : "BALANCE"));
export const attemptIdParam = docId;
export const caseIdParam = docId;

export const listCasesQuerySchema = z.strictObject({
  status: z.enum(["OPEN", "RESOLVED"]).default("OPEN"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(500).optional(),
});

export const resolveCaseSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  resolution: z.string().trim().min(5).max(2000),
});

export const reconcileJobSchema = z.strictObject({
  limit: z.number().int().min(1).max(100).default(50),
});

/**
 * Webhook body: only the fields used for signature + routing are required. Midtrans
 * sends many more; unknown fields are ignored and never stored or logged.
 */
export const notificationSchema = z.looseObject({
  order_id: z.string().min(1).max(200),
  status_code: z.string().min(1).max(10),
  gross_amount: z.string().min(1).max(30),
  transaction_status: z.string().min(1).max(50),
  signature_key: z.string().max(200),
  transaction_id: z.string().max(200).optional(),
  fraud_status: z.string().max(50).optional(),
  merchant_id: z.string().max(50).optional(),
  payment_type: z.string().max(50).optional(),
});

const iso = (t: { toDate(): Date } | null) => t?.toDate().toISOString() ?? null;

export const toInvoiceDto = (id: string, i: InvoiceDoc) => ({
  id,
  code: i.code,
  kind: i.kind,
  amount: idrToApi(i.amount),
  status: i.status,
  dueAt: iso(i.dueAt),
  paidAt: iso(i.paidAt),
  attemptCount: i.attemptCount,
  activeAttemptId: i.activeAttemptId,
  version: i.version,
});

/** The Snap token is only shown while the attempt can still be paid. */
export const toAttemptDto = (id: string, a: AttemptDoc) => ({
  id,
  orderId: id,
  invoiceId: a.invoiceId,
  amount: idrToApi(a.amount),
  status: a.status,
  snapToken: a.status === "PENDING" ? a.snapToken : null,
  redirectUrl: a.status === "PENDING" ? a.redirectUrl : null,
  expiresAt: iso(a.providerExpiresAt),
  lastProviderStatus: a.lastProviderStatus,
  lastVerifiedAt: iso(a.lastVerifiedAt),
  createdAt: iso(a.createdAt),
});

export const toReceiptDto = (id: string, r: ReceiptDoc) => ({
  id,
  invoiceId: r.invoiceId,
  attemptId: r.attemptId,
  amount: idrToApi(r.amount),
  paidAt: iso(r.paidAt),
  paidWibDate: r.paidWibDate,
  applied: r.allocation !== null,
});

export const toCaseDto = (id: string, c: ReconciliationCaseDoc) => ({
  id,
  reasonCode: c.reasonCode,
  bookingId: c.bookingId,
  receiptId: c.receiptId,
  attemptId: c.attemptId,
  status: c.status,
  resolution: c.resolution,
  resolvedBy: c.resolvedBy,
  resolvedAt: iso(c.resolvedAt),
  createdAt: iso(c.createdAt),
  version: c.version,
});
