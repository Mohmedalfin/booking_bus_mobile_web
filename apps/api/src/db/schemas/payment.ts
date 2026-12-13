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
export const MAX_PROOFS_PER_INVOICE = 3;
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
    /** Manual transfer (BR-PAY-17): the single proof awaiting admin review, if any. */
    activeProofId: docIdSchema.nullable().default(null),
    proofCount: z.number().int().min(0).max(MAX_PROOFS_PER_INVOICE).default(0),
    paidAt: timestampSchema.nullable(),
    closedAt: timestampSchema.nullable(),
    ...mutableFields,
  })
  .superRefine((i, ctx) => {
    if (i.status !== "OPEN" && i.activeProofId)
      ctx.addIssue({
        code: "custom",
        message: "Invoice tertutup tidak boleh punya bukti aktif",
      });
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
    /** GATEWAY receipts reference an attempt; MANUAL_TRANSFER receipts a verified proof. */
    attemptId: docIdSchema.nullable(),
    proofId: docIdSchema.nullable().default(null),
    invoiceId: docIdSchema,
    bookingId: docIdSchema,
    customerUid: uidSchema,
    source: z.enum(["GATEWAY", "MANUAL_TRANSFER"]),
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
      r.source === "GATEWAY"
        ? !r.attemptId || r.proofId
        : !r.proofId || r.attemptId
    )
      ctx.addIssue({
        code: "custom",
        message: "Sumber receipt tidak cocok dengan referensinya",
      });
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

/** BR-PAY-17: customer-uploaded transfer proof reviewed by an admin. */
export const paymentProofSchema = z
  .strictObject({
    bookingId: docIdSchema,
    invoiceId: docIdSchema,
    customerUid: uidSchema,
    kind: z.enum(["DP", "BALANCE"]),
    declaredAmount: positiveIdr,
    senderName: optionalText(120),
    storageKey: z.string().min(1).max(300),
    contentType: z.enum(["image/jpeg", "image/png", "application/pdf"]),
    sizeBytes: z.number().int().min(1),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    status: z.enum(["PENDING_REVIEW", "APPROVED", "REJECTED"]),
    reviewNote: optionalText(1000),
    reviewedBy: z.string().max(128).nullable(),
    reviewedAt: timestampSchema.nullable(),
    verifiedAmount: idrSchema.nullable(),
    receiptId: docIdSchema.nullable(),
    submittedAt: timestampSchema,
    ...mutableFields,
  })
  .superRefine((p, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    const reviewed = p.status !== "PENDING_REVIEW";
    if (reviewed !== (p.reviewedBy !== null && p.reviewedAt !== null))
      issue("Data review hanya dan wajib untuk bukti yang sudah ditinjau");
    if (p.status === "REJECTED" && !p.reviewNote)
      issue("Penolakan wajib punya catatan");
    if ((p.status === "APPROVED") !== (p.receiptId !== null))
      issue("receiptId hanya dan wajib untuk APPROVED");
  });

/** Rekening tujuan transfer manual (BR-PAY-17); satu dokumen, diubah admin, versi untuk kontrol konflik. */
const accountNumberSchema = z
  .string()
  .trim()
  .regex(/^[0-9 -]{5,40}$/);

export const MAX_EXTRA_PAYMENT_ACCOUNTS = 4;
export const paymentAccountSchema = z.strictObject({
  bankName: text(60),
  accountNumber: accountNumberSchema,
  accountHolder: text(100),
});
/** Gambar QRIS statis milik PO (kunci aset/Storage); pembayaran tetap manual + unggah bukti. */
export const paymentQrisSchema = z.strictObject({
  imageKey: z.string().trim().min(1).max(200),
  label: text(100),
});
/** Bayar langsung: hanya informasi untuk customer, tanpa pencatatan tunai di sistem. */
export const paymentCashSchema = z.strictObject({ note: text(300) });

export const paymentInstructionsSchema = z.strictObject({
  /** Rekening utama (kompatibel dengan klien lama); rekening lain di extraAccounts. */
  bankName: text(60),
  accountNumber: accountNumberSchema,
  accountHolder: text(100),
  extraAccounts: z
    .array(paymentAccountSchema)
    .max(MAX_EXTRA_PAYMENT_ACCOUNTS)
    .default([]),
  qris: paymentQrisSchema.nullable().default(null),
  cash: paymentCashSchema.nullable().default(null),
  note: z.string().trim().max(300).nullable(),
  updatedBy: uidSchema,
  updatedAt: timestampSchema,
  version: z.number().int().min(1),
});
export type PaymentInstructionsDoc = z.infer<typeof paymentInstructionsSchema>;
