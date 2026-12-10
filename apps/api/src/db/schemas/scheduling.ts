import { z } from "zod";
import {
  docIdSchema,
  intervalSchema,
  mutableFields,
  optionalText,
  timestampSchema,
  wibMonthSchema,
} from "./common.js";

export const fleetSlotStateSchema = z.enum([
  "HOLD",
  "ALLOCATED",
  "BLOCKED",
  "COMPLETED",
  "RELEASED",
]);

export const scheduleGuardSchema = z.strictObject({
  busId: docIdSchema,
  version: z.number().int().min(1),
  activeTrip: z
    .strictObject({
      bookingId: docIdSchema,
      slotId: docIdSchema,
      startedAt: timestampSchema,
      plannedOccupiedEnd: timestampSchema,
    })
    .nullable(),
  lastCorrelationId: z.string().max(200).nullable(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
export type ScheduleGuardDoc = z.infer<typeof scheduleGuardSchema>;

export const fleetSlotSchema = z
  .strictObject({
    busId: docIdSchema,
    kind: z.enum(["BOOKING", "MAINTENANCE"]),
    state: fleetSlotStateSchema,
    bookingId: docIdSchema.nullable(),
    trip: intervalSchema,
    occupiedStart: timestampSchema,
    occupiedEnd: timestampSchema,
    holdExpiresAt: timestampSchema.nullable(),
    monthKeys: z.array(wibMonthSchema).min(1),
    reason: optionalText(500),
    releasedAt: timestampSchema.nullable(),
    releaseReason: z
      .enum(["EXPIRED", "CANCELLED", "MAINTENANCE_ENDED"])
      .nullable(),
    createdBy: z.string().min(1).max(128),
    ...mutableFields,
  })
  .superRefine((s, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if (
      s.occupiedStart.toMillis() > s.trip.start.toMillis() ||
      s.occupiedEnd.toMillis() < s.trip.end.toMillis()
    ) {
      issue("Interval occupied harus mencakup trip");
    }
    if (s.kind === "BOOKING") {
      if (!s.bookingId) issue("Slot BOOKING wajib bookingId");
      if (s.state === "BLOCKED") issue("Slot BOOKING tidak boleh BLOCKED");
    } else {
      if (s.bookingId) issue("Slot MAINTENANCE tidak memiliki bookingId");
      if (!s.reason) issue("Slot MAINTENANCE wajib alasan");
      if (!["BLOCKED", "RELEASED"].includes(s.state))
        issue("Slot MAINTENANCE hanya BLOCKED/RELEASED");
    }
    if (s.state === "HOLD" && !s.holdExpiresAt)
      issue("Slot HOLD wajib holdExpiresAt");
    if (
      (s.state === "RELEASED") !==
      (s.releasedAt !== null && s.releaseReason !== null)
    ) {
      issue("releasedAt/releaseReason hanya dan wajib untuk RELEASED");
    }
  });
export type FleetSlotDoc = z.infer<typeof fleetSlotSchema>;
