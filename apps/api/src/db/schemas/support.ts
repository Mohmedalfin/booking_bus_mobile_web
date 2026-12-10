import { z } from "zod";
import {
  idrSchema,
  optionalText,
  sourceSchema,
  timestampSchema,
} from "./common.js";
import { UNIQUE_KEY_KINDS } from "../collections.js";

export const idempotencyKeySchema = z.strictObject({
  action: z.string().regex(/^[a-z]+(\.[a-zA-Z]+)+$/),
  requestHash: z.string().regex(/^[0-9a-f]{64}$/),
  state: z.literal("COMPLETED"),
  resultRef: z.string().min(1).max(500),
  createdAt: timestampSchema,
  expiresAt: timestampSchema,
});
export type IdempotencyKeyDoc = z.infer<typeof idempotencyKeySchema>;

export const auditLogSchema = z.strictObject({
  actorUid: z.string().max(128).nullable(),
  source: sourceSchema,
  resourceType: z.string().min(1).max(80),
  resourceId: z.string().min(1).max(500),
  action: z.string().min(1).max(100),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  reason: optionalText(500),
  correlationId: z.string().min(1).max(200),
  at: timestampSchema,
});

export const uniqueKeySchema = z.strictObject({
  kind: z.enum(UNIQUE_KEY_KINDS),
  ownerPath: z.string().min(3).max(500),
  createdAt: timestampSchema,
});

export const exportSchema = z.strictObject({
  type: z.enum(["BOOKINGS", "RECEIPTS"]),
  format: z.enum(["PDF", "XLSX"]),
  filters: z.record(z.string(), z.unknown()),
  asOf: timestampSchema,
  timezone: z.literal("Asia/Jakarta"),
  status: z.enum(["PENDING", "READY", "FAILED"]),
  recordCount: z.number().int().min(0).nullable(),
  totalAmount: idrSchema.nullable(),
  storageKey: z.string().max(500).nullable(),
  requestedBy: z.string().min(1).max(128),
  createdAt: timestampSchema,
  expiresAt: timestampSchema,
});
