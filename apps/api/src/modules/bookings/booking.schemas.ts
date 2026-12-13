import { z } from "zod";
import { idrToApi } from "../../common/money.js";
import { parseInstant } from "../../common/wib-time.js";
import type { BookingDoc } from "../../db/schemas/index.js";
import { normalizePhone } from "../auth/auth.schemas.js";
import { limitSchema } from "../security/pagination.js";

const docId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/);
const instant = z
  .string()
  .max(40)
  .transform((v) => parseInstant(v));
const text = (max: number) => z.string().trim().min(1).max(max);

/** Fields that decide the price; quote and submit share them (D2: quotes are not stored). */
export const quoteInputSchema = z.strictObject({
  packageId: docId,
  busId: docId,
  tripStart: instant,
  tripEnd: instant,
  participants: z.number().int().positive().max(1000),
  selectedFeeIds: z
    .array(z.string().max(40))
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, "feeId duplikat")
    .default([]),
});
export type QuoteInput = z.infer<typeof quoteInputSchema>;

export const submitBookingSchema = quoteInputSchema.extend({
  pickup: text(500),
  destination: text(500),
  notes: z
    .string()
    .trim()
    .max(2000)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .default(null),
  /** Optional overrides; defaults come from the customer's profile. */
  contact: z
    .strictObject({
      name: text(150),
      phone: z
        .string()
        .trim()
        .max(25)
        .transform(normalizePhone)
        .pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/, "Nomor HP tidak valid")),
      institution: z.string().trim().max(200).nullable().default(null),
    })
    .optional(),
  /** Echo of the quote the customer agreed to (BR-BKG-10). */
  expected: z.strictObject({
    total: z.string().regex(/^(0|[1-9][0-9]{0,11})$/),
    tariffVersion: z.number().int().min(1),
    policyVersionId: docId,
  }),
});
export type SubmitBookingInput = z.infer<typeof submitBookingSchema>;

export const idempotencyKeyHeader = z
  .string()
  .regex(
    /^[A-Za-z0-9_-]{8,128}$/,
    "Header Idempotency-Key wajib (8–128 karakter)",
  );

export const commandSchema = z.strictObject({
  expectedVersion: z.number().int().min(1),
});
export const cancelSchema = commandSchema.extend({ reason: text(500) });

export const bookingIdParam = docId;

export const listOwnBookingsQuerySchema = z.strictObject({
  limit: limitSchema,
  cursor: z.string().max(1000).optional(),
});

export const listAdminBookingsQuerySchema = z
  .strictObject({
    status: z
      .enum([
        "AWAITING_DP",
        "CONFIRMED",
        "IN_PROGRESS",
        "COMPLETED",
        "CANCELLED",
        "EXPIRED",
      ])
      .optional(),
    paymentStatus: z.enum(["UNPAID", "DP_PAID", "PAID"]).optional(),
    busId: docId.optional(),
    code: z.string().trim().toUpperCase().max(20).optional(),
    limit: limitSchema,
    cursor: z.string().max(1000).optional(),
  })
  .refine(
    (q) =>
      [q.status, q.paymentStatus, q.busId, q.code].filter(Boolean).length <= 1,
    "Gunakan satu filter: status, paymentStatus, busId atau code",
  );
export type AdminBookingFilter = z.infer<typeof listAdminBookingsQuerySchema>;

const iso = (t: { toDate(): Date } | null) =>
  t ? t.toDate().toISOString() : null;

/**
 * Lifecycle status as the customer should see it now. A lapsed hold is shown as
 * EXPIRED before a writer/job persists it, because GET must not mutate (arch §6).
 */
export function effectiveStatus(
  booking: BookingDoc,
  now: Date,
): BookingDoc["status"] {
  if (
    booking.status === "AWAITING_DP" &&
    booking.holdExpiresAt.toMillis() <= now.getTime()
  )
    return "EXPIRED";
  return booking.status;
}

export type DisplayStatus =
  | "Pending"
  | "DP Dibayar"
  | "Lunas"
  | "Selesai"
  | "Dibatalkan"
  | "Kedaluwarsa";

/**
 * BR-ST-11: combined customer label (Pending → DP Dibayar → Lunas → Selesai). Terminal
 * bookings never read "Lunas" even when money was received (it is reconciled separately).
 */
export function displayStatus(booking: BookingDoc, now: Date): DisplayStatus {
  const status = effectiveStatus(booking, now);
  if (status === "COMPLETED") return "Selesai";
  if (status === "CANCELLED") return "Dibatalkan";
  if (status === "EXPIRED") return "Kedaluwarsa";
  const payment = booking.paymentSummary.status;
  if (payment === "PAID") return "Lunas";
  return payment === "DP_PAID" ? "DP Dibayar" : "Pending";
}

export function toBookingDto(id: string, b: BookingDoc, now: Date) {
  const p = b.pricingSnapshot;
  const s = b.paymentSummary;
  return {
    id,
    code: b.code,
    status: b.status,
    effectiveStatus: effectiveStatus(b, now),
    displayStatus: displayStatus(b, now),
    version: b.version,
    customerUid: b.customerUid,
    submittedAt: iso(b.submittedAt),
    trip: { start: iso(b.trip.start), end: iso(b.trip.end) },
    participants: b.participants,
    pickup: b.pickup,
    destination: b.destination,
    notes: b.notes,
    holdExpiresAt: iso(b.holdExpiresAt),
    balanceDueAt: iso(b.balanceDueAt),
    contact: b.contactSnapshot,
    catalog: b.catalogSnapshot,
    bus: b.busSnapshot,
    pricing: {
      tariffId: p.tariffId,
      tariffVersion: p.tariffVersion,
      dailyRate: idrToApi(p.dailyRate),
      dayCount: p.dayCount,
      dayCountingMode: p.dayCountingMode,
      lines: p.lines.map((l) => ({
        ...l,
        unitAmount: idrToApi(l.unitAmount),
        lineTotal: idrToApi(l.lineTotal),
      })),
      subtotalBus: idrToApi(p.subtotalBus),
      feesTotal: idrToApi(p.feesTotal),
      total: idrToApi(p.total),
      dpAmount: idrToApi(p.dpAmount),
      balanceAmount: idrToApi(p.balanceAmount),
    },
    policyVersionId: b.policySnapshot.policyVersionId,
    paymentSummary: {
      status: s.status,
      obligation: idrToApi(s.obligation),
      appliedNet: idrToApi(s.appliedNet),
      outstanding: idrToApi(s.outstanding),
      hasOpenReconciliation: s.hasOpenReconciliation,
    },
    actualStart: iso(b.actualStart),
    actualEnd: iso(b.actualEnd),
    cancellation: b.cancellation
      ? { ...b.cancellation, at: iso(b.cancellation.at) }
      : null,
    createdAt: iso(b.createdAt),
    updatedAt: iso(b.updatedAt),
  };
}
