import { z } from "zod";
import { bookingStatusSchema } from "../../db/schemas/index.js";

const DAY_MS = 86_400_000;
/** One year (plus a leap day) keeps a full-year report possible but bounded. */
export const MAX_RANGE_DAYS = 366;

const wibDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal YYYY-MM-DD (WIB)")
  .refine(
    (v) =>
      !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
      new Date(`${v}T00:00:00Z`).toISOString().startsWith(v),
    "Tanggal tidak valid",
  );

/** Inclusive WIB date period [from, to], at most MAX_RANGE_DAYS long. */
function checkPeriod(p: { from: string; to: string }, ctx: z.RefinementCtx) {
  const days =
    (Date.parse(`${p.to}T00:00:00Z`) - Date.parse(`${p.from}T00:00:00Z`)) /
    DAY_MS;
  if (days < 0)
    ctx.addIssue({ code: "custom", path: ["to"], message: "to harus ≥ from" });
  else if (days + 1 > MAX_RANGE_DAYS)
    ctx.addIssue({
      code: "custom",
      path: ["to"],
      message: `Rentang maksimal ${MAX_RANGE_DAYS} hari`,
    });
}

export const bookingReportQuerySchema = z
  .strictObject({
    from: wibDate,
    to: wibDate,
    status: bookingStatusSchema.optional(),
  })
  .superRefine(checkPeriod);
export const receiptReportQuerySchema = z
  .strictObject({ from: wibDate, to: wibDate })
  .superRefine(checkPeriod);
export const exportFormatSchema = z.enum(["pdf", "xlsx"]);

export type BookingReportFilter = z.infer<typeof bookingReportQuerySchema>;
export type ReceiptReportFilter = z.infer<typeof receiptReportQuerySchema>;
