import { z } from "zod";
import { docIdSchema, idrSchema, text, timestampSchema } from "./common.js";

// Values are pending PO decisions DEC-05/06; the schema only enforces shape and range.
export const dpRuleSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("FIXED"),
    amount: idrSchema.refine((v) => v > 0),
  }),
  z.strictObject({
    type: z.literal("PERCENT"),
    percent: z.number().int().min(1).max(99),
    roundingUnit: idrSchema.refine((v) => v > 0),
  }),
]);

export const policyVersionSchema = z.strictObject({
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
  note: text(500),
  createdBy: z.string().min(1).max(128),
  createdAt: timestampSchema,
});
export type PolicyVersionDoc = z.infer<typeof policyVersionSchema>;

export const bookingPolicySettingSchema = z.strictObject({
  activePolicyVersionId: docIdSchema,
  updatedBy: z.string().min(1).max(128),
  updatedAt: timestampSchema,
  version: z.number().int().min(1),
});
