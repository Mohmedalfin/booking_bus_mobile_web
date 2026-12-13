import { z } from "zod";
import { apiIdrSchema, idrToApi } from "../../common/money.js";
import type { paymentProofSchema } from "../../db/schemas/index.js";

export type ProofDoc = z.infer<typeof paymentProofSchema>;

const docId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/);
export const proofIdParam = docId;

/** Multipart text fields; the amount is a decimal string like every API amount. */
export const proofFieldsSchema = z.strictObject({
  amount: apiIdrSchema,
  senderName: z.string().trim().max(120).optional(),
});

export const listProofsQuerySchema = z.strictObject({
  status: z
    .enum(["PENDING_REVIEW", "APPROVED", "REJECTED"])
    .default("PENDING_REVIEW"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(500).optional(),
});

export const approveProofSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  verifiedAmount: apiIdrSchema,
});

export const rejectProofSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
  note: z.string().trim().min(3).max(1000),
});

const iso = (t: { toDate(): Date } | null) => t?.toDate().toISOString() ?? null;

/** storageKey never leaves the server; files are streamed through an authorized route. */
export const toProofDto = (id: string, p: ProofDoc) => ({
  id,
  bookingId: p.bookingId,
  invoiceId: p.invoiceId,
  kind: p.kind,
  declaredAmount: idrToApi(p.declaredAmount),
  senderName: p.senderName,
  contentType: p.contentType,
  sizeBytes: p.sizeBytes,
  status: p.status,
  reviewNote: p.reviewNote,
  reviewedAt: iso(p.reviewedAt),
  verifiedAmount: p.verifiedAmount === null ? null : idrToApi(p.verifiedAmount),
  submittedAt: iso(p.submittedAt),
  version: p.version,
});
