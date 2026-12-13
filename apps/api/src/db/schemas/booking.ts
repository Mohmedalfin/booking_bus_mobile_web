import { z } from "zod";
import {
  docIdSchema,
  idrSchema,
  intervalSchema,
  optionalText,
  sourceSchema,
  text,
  timestampSchema,
  uidSchema,
  wibDateSchema,
} from "./common.js";
import { dpRuleSchema } from "./policy.js";
import { feeBasisSchema } from "./catalog.js";
import { MAX_BUS_DAYS } from "./scheduling.js";

export const bookingStatusSchema = z.enum([
  "AWAITING_DP",
  "CONFIRMED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
]);

const priceLineSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("BUS"),
    label: text(150),
    unitAmount: idrSchema,
    quantity: z.number().int().positive(),
    lineTotal: idrSchema,
  }),
  z.strictObject({
    kind: z.literal("FEE"),
    feeId: z.string().min(1).max(40),
    label: text(100),
    basis: feeBasisSchema,
    unitAmount: idrSchema,
    quantity: z.number().int().positive(),
    lineTotal: idrSchema,
  }),
]);

/** BR-PRC-03 snapshot; arithmetic invariants are rechecked before every commit. */
export const pricingSnapshotSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    tariffId: z.string().min(1).max(410),
    tariffVersion: z.number().int().min(1),
    dailyRate: idrSchema,
    dayCount: z.number().int().positive(),
    dayCountingMode: z.literal("CALENDAR_WIB"),
    lines: z.array(priceLineSchema).min(1).max(21),
    subtotalBus: idrSchema,
    feesTotal: idrSchema,
    total: idrSchema,
    dpAmount: idrSchema,
    balanceAmount: idrSchema,
  })
  .superRefine((p, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    if (p.lines.some((l) => l.lineTotal !== l.unitAmount * l.quantity))
      fail("lineTotal ≠ unitAmount × quantity");
    const bus = p.lines.filter((l) => l.kind === "BUS");
    if (
      bus.length !== 1 ||
      bus[0].unitAmount !== p.dailyRate ||
      bus[0].quantity !== p.dayCount
    ) {
      fail("Harus ada tepat satu baris BUS = dailyRate × dayCount");
    }
    if (p.subtotalBus !== p.dailyRate * p.dayCount)
      fail("subtotalBus ≠ dailyRate × dayCount");
    const fees = p.lines
      .filter((l) => l.kind === "FEE")
      .reduce((s, l) => s + l.lineTotal, 0);
    if (p.feesTotal !== fees) fail("feesTotal ≠ jumlah baris FEE");
    if (p.total !== p.subtotalBus + p.feesTotal)
      fail("total ≠ subtotalBus + feesTotal");
    if (!(p.dpAmount > 0 && p.dpAmount < p.total))
      fail("DP harus > 0 dan < total");
    if (p.balanceAmount !== p.total - p.dpAmount)
      fail("balanceAmount ≠ total − DP");
  });

export const policySnapshotSchema = z.strictObject({
  schemaVersion: z.literal(1),
  policyVersionId: docIdSchema,
  holdMinutes: z.number().int().positive(),
  bufferBeforeMinutes: z.number().int().min(0),
  bufferAfterMinutes: z.number().int().min(0),
  minLeadTimeHours: z.number().int().min(0),
  dpRule: dpRuleSchema,
  balanceDueRule: z.strictObject({
    hoursBeforeDeparture: z.number().int().min(0),
  }),
  cancellationRule: z.record(z.string(), z.unknown()),
  dayCountingMode: z.literal("CALENDAR_WIB"),
});

export const paymentSummarySchema = z
  .strictObject({
    status: z.enum(["UNPAID", "DP_PAID", "PAID"]),
    obligation: idrSchema,
    receivedVerified: idrSchema,
    refundVerified: idrSchema,
    appliedNet: idrSchema,
    outstanding: idrSchema,
    unapplied: idrSchema,
    hasOpenReconciliation: z.boolean(),
  })
  .superRefine((s, ctx) => {
    // BR-PAY-18 ledger identities.
    const net = s.receivedVerified - s.refundVerified;
    if (
      s.outstanding !== Math.max(0, s.obligation - s.appliedNet) ||
      s.unapplied !== net - s.appliedNet
    ) {
      ctx.addIssue({
        code: "custom",
        message: "paymentSummary tidak konsisten (BR-PAY-18)",
      });
    }
  });

export const bookingSchema = z
  .strictObject({
    code: z.string().regex(/^MB-\d{6}-[0-9A-HJKMNP-TV-Z]{6}$/),
    customerUid: uidSchema,
    status: bookingStatusSchema,
    version: z.number().int().min(1),
    submittedAt: timestampSchema,
    submittedWibDate: wibDateSchema,
    trip: intervalSchema,
    participants: z.number().int().positive(),
    pickup: text(500),
    destination: text(500),
    notes: optionalText(2000),
    busId: docIdSchema,
    /** Occupied interval (trip + policy buffers); busDays keys are derived from it. */
    occupied: intervalSchema,
    busDayIds: z.array(z.string().min(1).max(220)).min(1).max(MAX_BUS_DAYS),
    holdExpiresAt: timestampSchema,
    balanceDueAt: timestampSchema.nullable(),
    contactSnapshot: z.strictObject({
      schemaVersion: z.literal(1),
      name: text(150),
      phone: z.string().regex(/^\+?[0-9]{8,15}$/),
      email: z.email(),
      institution: optionalText(200),
    }),
    catalogSnapshot: z.strictObject({
      schemaVersion: z.literal(1),
      categoryId: docIdSchema,
      categoryName: text(100),
      packageId: docIdSchema,
      packageName: text(150),
      routeScope: text(1000),
      inclusions: z.array(text(100)).max(30),
    }),
    busSnapshot: z.strictObject({
      schemaVersion: z.literal(1),
      busId: docIdSchema,
      code: text(30),
      name: text(150),
      type: text(100),
      capacity: z.number().int().positive(),
      facilities: z.array(text(60)).max(30),
      photoKey: z.string().max(500).nullable(),
    }),
    pricingSnapshot: pricingSnapshotSchema,
    policySnapshot: policySnapshotSchema,
    paymentSummary: paymentSummarySchema,
    actualStart: timestampSchema.nullable(),
    actualEnd: timestampSchema.nullable(),
    cancellation: z
      .strictObject({
        byUid: uidSchema.nullable(),
        source: sourceSchema,
        reason: text(500),
        at: timestampSchema,
      })
      .nullable(),
    tracking: z
      .strictObject({ activeSessionId: docIdSchema.nullable() })
      .nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .superRefine((b, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (b.participants > b.busSnapshot.capacity)
      issue("participants", "Peserta melebihi kapasitas bus");
    if (b.busSnapshot.busId !== b.busId)
      issue("busSnapshot", "busSnapshot tidak cocok dengan busId");
    if (b.paymentSummary.obligation !== b.pricingSnapshot.total)
      issue("paymentSummary", "Kewajiban ≠ total snapshot");
    if (["IN_PROGRESS", "COMPLETED"].includes(b.status) && !b.actualStart)
      issue("actualStart", "actualStart wajib");
    if (b.status === "COMPLETED" && !b.actualEnd)
      issue("actualEnd", "actualEnd wajib");
    if (b.status === "CANCELLED" && !b.cancellation)
      issue("cancellation", "Data pembatalan wajib");
  });
export type BookingDoc = z.infer<typeof bookingSchema>;

export const bookingHistorySchema = z
  .strictObject({
    fromStatus: bookingStatusSchema.nullable(),
    toStatus: bookingStatusSchema,
    actorUid: uidSchema.nullable(),
    source: sourceSchema,
    reason: optionalText(500),
    correlationId: z.string().min(1).max(200),
    at: timestampSchema,
  })
  .refine(
    (h) => h.fromStatus !== h.toStatus,
    "fromStatus dan toStatus harus berbeda",
  );
