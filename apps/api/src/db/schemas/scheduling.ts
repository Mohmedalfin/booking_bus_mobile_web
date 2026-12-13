import { z } from "zod";
import {
  docIdSchema,
  intervalSchema,
  mutableFields,
  optionalText,
  text,
  timestampSchema,
  wibDateSchema,
  wibMonthSchema,
} from "./common.js";

/** Technical ceiling so one transaction stays far below Firestore's write limit. */
export const MAX_BUS_DAYS = 60;

export const busDayStateSchema = z.enum([
  "HOLD",
  "ALLOCATED",
  "BLOCKED",
  "COMPLETED",
]);

export const scheduleGuardSchema = z.strictObject({
  busId: docIdSchema,
  version: z.number().int().min(1),
  activeTrip: z
    .strictObject({
      bookingId: docIdSchema,
      startedAt: timestampSchema,
      plannedOccupiedEnd: timestampSchema,
    })
    .nullable(),
  lastCorrelationId: z.string().max(200).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ScheduleGuardDoc = z.infer<typeof scheduleGuardSchema>;

/**
 * busDays/{busId}_{date}: one bus on one WIB date. The deterministic ID is the
 * anti-double-booking lock: two transactions that need the same day read and write
 * the same document, so Firestore makes one of them retry (BR-SCH-03).
 */
export const busDaySchema = z
  .strictObject({
    busId: docIdSchema,
    date: wibDateSchema,
    monthKey: wibMonthSchema,
    kind: z.enum(["BOOKING", "MAINTENANCE"]),
    state: busDayStateSchema,
    bookingId: docIdSchema.nullable(),
    maintenanceId: docIdSchema.nullable(),
    holdExpiresAt: timestampSchema.nullable(),
    reason: optionalText(500),
    createdBy: z.string().min(1).max(128),
    ...mutableFields,
  })
  .superRefine((d, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if (!d.date.startsWith(d.monthKey)) issue("monthKey harus sesuai date");
    if (d.kind === "BOOKING") {
      if (!d.bookingId) issue("Hari BOOKING wajib bookingId");
      if (d.maintenanceId) issue("Hari BOOKING tidak memiliki maintenanceId");
      if (d.state === "BLOCKED") issue("Hari BOOKING tidak boleh BLOCKED");
    } else {
      if (d.bookingId) issue("Hari MAINTENANCE tidak memiliki bookingId");
      if (!d.maintenanceId) issue("Hari MAINTENANCE wajib maintenanceId");
      if (d.state !== "BLOCKED") issue("Hari MAINTENANCE hanya BLOCKED");
    }
    if ((d.state === "HOLD") !== (d.holdExpiresAt !== null)) {
      issue("holdExpiresAt hanya dan wajib untuk HOLD");
    }
  });
export type BusDayDoc = z.infer<typeof busDaySchema>;

/** Maintenance period record; its blocked dates live in busDays (histori tetap ada). */
export const maintenanceSchema = z
  .strictObject({
    busId: docIdSchema,
    period: intervalSchema,
    dayIds: z.array(z.string().min(1).max(220)).min(1).max(MAX_BUS_DAYS),
    reason: text(500),
    status: z.enum(["ACTIVE", "ENDED"]),
    endedAt: timestampSchema.nullable(),
    endedBy: z.string().min(1).max(128).nullable(),
    endReason: optionalText(500),
    createdBy: z.string().min(1).max(128),
    ...mutableFields,
  })
  .superRefine((m, ctx) => {
    const ended = m.status === "ENDED";
    if (ended !== (m.endedAt !== null && m.endedBy !== null)) {
      ctx.addIssue({
        code: "custom",
        message: "endedAt/endedBy hanya dan wajib untuk ENDED",
      });
    }
  });
export type MaintenanceDoc = z.infer<typeof maintenanceSchema>;
