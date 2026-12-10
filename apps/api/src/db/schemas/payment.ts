import { z } from "zod";
import {
  docIdSchema,
  idrSchema,
  mutableFields,
  optionalText,
  text,
  timestampSchema,
  uidSchema,
  wibDateSchema,
} from "./common.js";

const positiveIdr = idrSchema.refine((v) => v > 0, "Nominal harus > 0");
const environment = z.literal("sandbox"); // production requires separate approval (DEC-09)

export const invoiceSchema = z
  .strictObject({
    bookingId: docIdSchema,
    customerUid: uidSchema,
    code: z.string().regex(/^INV-MB-\d{6}-[0-9A-Z]{6}-(DP|BAL)$/),
    kind: z.enum(["DP", "BALANCE"]),
    amount: positiveIdr,
    status: z.enum(["OPEN", "PAID", "EXPIRED", "VOID"]),
    dueAt: timestampSchema.nullable(),
    attemptCount: z.number().int().min(0),
    activeAttemptId: docIdSchema.nullable(),
    paidAt: timestampSchema.nullable(),
    closedAt: timestampSchema.nullable(),
    ...mutableFields,
  })
  .superRefine((i, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if ((i.status === "OPEN") !== (i.closedAt === null))
      issue("closedAt hanya untuk invoice non-OPEN");
    if (i.status !== "OPEN" && i.activeAttemptId)
      issue("Invoice tertutup tidak boleh punya attempt aktif");
    if ((i.status === "PAID") !== (i.paidAt !== null))
      issue("paidAt hanya dan wajib untuk PAID");
    if (i.kind === "DP" && !i.dueAt) issue("Invoice DP wajib dueAt");
  });

export const paymentAttemptSchema = z.strictObject({
  invoiceId: docIdSchema,
  bookingId: docIdSchema,
  customerUid: uidSchema,
  provider: z.literal("midtrans"),
  environment,
  amount: positiveIdr,
  currency: z.literal("IDR"),
  status: z.enum(["RESERVED", "PENDING", "SUCCEEDED", "FAILED", "EXPIRED"]),
  providerTransactionId: z.string().max(200).nullable(),
  snapToken: z.string().max(500).nullable(),
  redirectUrl: z.url().max(1000).nullable(),
  providerExpiresAt: timestampSchema.nullable(),
  lastProviderStatus: z.string().max(50).nullable(),
  lastVerifiedAt: timestampSchema.nullable(),
  ...mutableFields,
});

export const paymentEventSchema = z.strictObject({
  provider: z.literal("midtrans"),
  environment,
  merchantRef: z.string().max(200).nullable(),
  verified: z.boolean(),
  transactionStatus: z.string().max(50),
  fraudStatus: z.string().max(50).nullable(),
  grossAmount: idrSchema.nullable(),
  paymentType: z.string().max(50).nullable(),
  receivedAt: timestampSchema,
  processedAt: timestampSchema.nullable(),
  outcome: z.string().max(50).nullable(),
});

export const paymentReceiptSchema = z
  .strictObject({
    attemptId: docIdSchema,
    invoiceId: docIdSchema,
    bookingId: docIdSchema,
    customerUid: uidSchema,
    source: z.literal("GATEWAY"), // BR-PAY-17 manual payment OFF
    amount: positiveIdr,
    currency: z.literal("IDR"),
    paidAt: timestampSchema,
    paidWibDate: wibDateSchema,
    verifiedAt: timestampSchema,
    allocation: z
      .strictObject({
        invoiceId: docIdSchema,
        amount: positiveIdr,
        appliedAt: timestampSchema,
      })
      .nullable(),
    reversedAmount: idrSchema,
    createdAt: timestampSchema,
  })
  .superRefine((r, ctx) => {
    if (
      r.allocation &&
      (r.allocation.amount > r.amount || r.allocation.invoiceId !== r.invoiceId)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Alokasi melebihi dana atau ke invoice lain",
      });
    }
    if (r.reversedAmount > r.amount)
      ctx.addIssue({ code: "custom", message: "Reversal melebihi dana" });
  });

export const refundSchema = z.strictObject({
  receiptId: docIdSchema,
  bookingId: docIdSchema,
  amount: positiveIdr,
  appliedReversalAmount: idrSchema,
  status: z.enum(["REQUESTED", "CONFIRMED", "FAILED"]),
  reason: text(500),
  externalRef: z.string().max(200).nullable(),
  requestedBy: z.string().min(1).max(128),
  verifiedBy: z.string().max(128).nullable(),
  refundedAt: timestampSchema.nullable(),
  refundedWibDate: wibDateSchema.nullable(),
  ...mutableFields,
});

export const reconciliationCaseSchema = z
  .strictObject({
    reasonCode: z.enum([
      "LATE_PAYMENT",
      "AMOUNT_MISMATCH",
      "DUPLICATE_CHARGE",
      "UNKNOWN_REFERENCE",
      "PAID_AFTER_CANCEL",
    ]),
    bookingId: docIdSchema.nullable(),
    receiptId: docIdSchema.nullable(),
    attemptId: docIdSchema.nullable(),
    eventKey: z.string().max(200).nullable(),
    status: z.enum(["OPEN", "RESOLVED"]),
    resolution: optionalText(2000),
    resolvedBy: z.string().max(128).nullable(),
    resolvedAt: timestampSchema.nullable(),
    ...mutableFields,
  })
  .superRefine((c, ctx) => {
    if (!c.bookingId && !c.receiptId && !c.attemptId && !c.eventKey) {
      ctx.addIssue({ code: "custom", message: "Minimal satu referensi wajib" });
    }
    const resolved =
      c.resolution !== null && c.resolvedBy !== null && c.resolvedAt !== null;
    if ((c.status === "RESOLVED") !== resolved) {
      ctx.addIssue({
        code: "custom",
        message: "Data penyelesaian hanya dan wajib untuk RESOLVED",
      });
    }
  });
