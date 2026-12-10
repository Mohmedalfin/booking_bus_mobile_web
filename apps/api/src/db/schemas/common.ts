import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { idrSchema } from "../../common/money.js";

export { idrSchema };

export const timestampSchema = z.instanceof(Timestamp);
export const docIdSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/, "ID dokumen tidak valid");
export const uidSchema = z.string().min(1).max(128);
export const text = (max: number) => z.string().trim().min(1).max(max);
export const optionalText = (max: number) =>
  z.string().trim().max(max).nullable();
export const wibDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const wibMonthSchema = z.string().regex(/^\d{4}-\d{2}$/);
export const versionSchema = z.number().int().min(1);
export const intervalSchema = z
  .strictObject({ start: timestampSchema, end: timestampSchema })
  .refine(
    (i) => i.start.toMillis() < i.end.toMillis(),
    "start harus sebelum end",
  );
export const sourceSchema = z.enum(["CUSTOMER", "ADMIN", "SYSTEM", "PROVIDER"]);

/** Fields every mutable document carries (database-design.md §2). */
export const mutableFields = {
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  version: versionSchema,
};
