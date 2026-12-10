import { z } from "zod";
import {
  docIdSchema,
  idrSchema,
  mutableFields,
  optionalText,
  text,
  timestampSchema,
} from "./common.js";

const storageKey = z.string().min(1).max(500);

export const busSchema = z.strictObject({
  code: z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,29}$/),
  name: text(150),
  type: text(100),
  plateNumber: z
    .string()
    .regex(/^[A-Z0-9]{1,20}$/)
    .nullable(),
  capacity: z.number().int().positive().max(1000),
  facilities: z
    .array(text(60))
    .max(30)
    .refine(
      (items) =>
        new Set(items.map((i) => i.toLowerCase())).size === items.length,
      "Fasilitas duplikat",
    ),
  photos: z
    .array(
      z.strictObject({
        storageKey,
        caption: optionalText(200),
        order: z.number().int().min(0),
      }),
    )
    .max(10),
  operationalStatus: z.enum(["ACTIVE", "INACTIVE"]),
  isPublished: z.boolean(),
  ...mutableFields,
});
export type BusDoc = z.infer<typeof busSchema>;

const slug = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  .max(180);

export const categorySchema = z.strictObject({
  name: text(100),
  slug,
  description: optionalText(2000),
  isPublished: z.boolean(),
  sortOrder: z.number().int().min(0),
  ...mutableFields,
});
export type CategoryDoc = z.infer<typeof categorySchema>;

export const packageSchema = z.strictObject({
  categoryId: docIdSchema,
  name: text(150),
  slug,
  description: text(5000),
  routeScope: text(1000),
  inclusions: z.array(text(100)).max(30),
  photo: z.strictObject({ storageKey, caption: optionalText(200) }).nullable(),
  startingDailyRate: idrSchema.nullable(),
  isPublished: z.boolean(),
  ...mutableFields,
});
export type PackageDoc = z.infer<typeof packageSchema>;

export const feeBasisSchema = z.enum(["PER_TRIP", "PER_RENTAL_DAY"]);

export const feeSchema = z.strictObject({
  feeId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  name: text(100),
  amount: idrSchema,
  basis: feeBasisSchema,
  mandatory: z.boolean(),
});

const tariffBody = {
  packageId: docIdSchema,
  busId: docIdSchema,
  dailyRate: idrSchema.refine((v) => v > 0, "Tarif harian harus > 0"),
  fees: z
    .array(feeSchema)
    .max(20)
    .refine(
      (fees) => new Set(fees.map((f) => f.feeId)).size === fees.length,
      "feeId duplikat",
    ),
  isActive: z.boolean(),
};

export const tariffSchema = z.strictObject({ ...tariffBody, ...mutableFields });
export type TariffDoc = z.infer<typeof tariffSchema>;

/** Immutable copy written to tariffs/{id}/versions/{version} on every change. */
export const tariffVersionSchema = z.strictObject({
  ...tariffBody,
  version: z.number().int().min(1),
  changedBy: z.string().min(1).max(128),
  createdAt: timestampSchema,
});
