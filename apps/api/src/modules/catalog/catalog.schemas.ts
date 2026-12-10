import { z } from "zod";
import { apiIdrSchema, idrToApi } from "../../common/money.js";
import type {
  CategoryDoc,
  PackageDoc,
  PolicyVersionDoc,
  TariffDoc,
} from "../../db/schemas/index.js";

const text = (max: number) => z.string().trim().min(1).max(max);
const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .string()
      .max(180)
      .regex(
        /^[a-z0-9]+(-[a-z0-9]+)*$/,
        "Slug hanya huruf kecil, angka dan tanda hubung",
      ),
  );

export const docIdParam = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/);

/** PATCH helper: all fields optional, version required, at least one change. */
function updateOf<T extends z.ZodRawShape>(shape: T) {
  return z
    .strictObject(shape)
    .partial()
    .extend({ expectedVersion: z.number().int().min(1) })
    .refine(
      (v) => Object.keys(v).some((k) => k !== "expectedVersion"),
      "Minimal satu field harus diubah",
    );
}

// ---------- categories ----------
const categoryFields = {
  name: text(100),
  slug,
  description: nullableText(2000),
  isPublished: z.boolean(),
  sortOrder: z.number().int().min(0).max(10_000),
};
export const createCategorySchema = z.strictObject({
  ...categoryFields,
  description: categoryFields.description.optional().default(null),
  isPublished: categoryFields.isPublished.default(false),
  sortOrder: categoryFields.sortOrder.default(0),
});
export const updateCategorySchema = updateOf(categoryFields);
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

// ---------- packages ----------
const photoInput = z.strictObject({
  storageKey: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9/._-]{0,499}$/),
  caption: nullableText(200).optional().default(null),
});
const packageFields = {
  categoryId: docIdParam,
  name: text(150),
  slug,
  description: text(5000),
  routeScope: text(1000),
  inclusions: z
    .array(text(100))
    .max(30)
    .refine(
      (items) =>
        new Set(items.map((i) => i.toLowerCase())).size === items.length,
      "Inklusi duplikat",
    ),
  photo: photoInput.nullable(),
  isPublished: z.boolean(),
};
export const createPackageSchema = z.strictObject({
  ...packageFields,
  inclusions: packageFields.inclusions.default([]),
  photo: packageFields.photo.optional().default(null),
  isPublished: packageFields.isPublished.default(false),
});
export const updatePackageSchema = updateOf(packageFields);
export type CreatePackageInput = z.infer<typeof createPackageSchema>;
export type UpdatePackageInput = z.infer<typeof updatePackageSchema>;

export const listPackagesQuerySchema = z.strictObject({
  categoryId: docIdParam.optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

// ---------- tariffs ----------
export const upsertTariffSchema = z.strictObject({
  /** null when creating the tariff for this package–bus pair. */
  expectedVersion: z.number().int().min(1).nullable(),
  dailyRate: apiIdrSchema.refine((v) => v > 0, "Tarif harian harus > 0"),
  fees: z
    .array(
      z.strictObject({
        feeId: z
          .string()
          .regex(
            /^[a-z0-9][a-z0-9-]{0,39}$/,
            "feeId huruf kecil/angka/tanda hubung",
          ),
        name: text(100),
        amount: apiIdrSchema,
        basis: z.enum(["PER_TRIP", "PER_RENTAL_DAY"]),
        mandatory: z.boolean(),
      }),
    )
    .max(20)
    .refine(
      (fees) => new Set(fees.map((f) => f.feeId)).size === fees.length,
      "feeId duplikat",
    ),
  isActive: z.boolean(),
});
export type UpsertTariffInput = z.infer<typeof upsertTariffSchema>;

// ---------- booking policy (values come from the PO: DEC-05/06) ----------
export const createPolicyVersionSchema = z.strictObject({
  /** Pointer the admin last saw; null when no policy is active yet. */
  expectedActivePolicyVersionId: docIdParam.nullable(),
  note: text(500),
  holdMinutes: z
    .number()
    .int()
    .positive()
    .max(60 * 24 * 14),
  bufferBeforeMinutes: z
    .number()
    .int()
    .min(0)
    .max(60 * 24),
  bufferAfterMinutes: z
    .number()
    .int()
    .min(0)
    .max(60 * 24),
  minLeadTimeHours: z
    .number()
    .int()
    .min(0)
    .max(24 * 365),
  dpRule: z.discriminatedUnion("type", [
    z.strictObject({
      type: z.literal("FIXED"),
      amount: apiIdrSchema.refine((v) => v > 0, "DP harus > 0"),
    }),
    z.strictObject({
      type: z.literal("PERCENT"),
      percent: z.number().int().min(1).max(99),
      roundingUnit: apiIdrSchema.refine((v) => v > 0, "Pembulatan harus > 0"),
    }),
  ]),
  balanceDueRule: z.strictObject({
    hoursBeforeDeparture: z
      .number()
      .int()
      .min(0)
      .max(24 * 365),
  }),
  // Structure is pending DEC-06; size is bounded so it cannot be abused as storage.
  cancellationRule: z
    .record(z.string().max(60), z.unknown())
    .refine(
      (v) => JSON.stringify(v).length <= 5000,
      "cancellationRule terlalu besar",
    ),
});
export type CreatePolicyVersionInput = z.infer<
  typeof createPolicyVersionSchema
>;

// ---------- DTOs (money as decimal strings, dates ISO) ----------
const iso = (t: { toDate(): Date }) => t.toDate().toISOString();

export const toCategoryDto = (id: string, c: CategoryDoc, admin: boolean) => ({
  id,
  name: c.name,
  slug: c.slug,
  description: c.description,
  sortOrder: c.sortOrder,
  ...(admin
    ? {
        isPublished: c.isPublished,
        version: c.version,
        createdAt: iso(c.createdAt),
        updatedAt: iso(c.updatedAt),
      }
    : {}),
});

export const toPackageDto = (id: string, p: PackageDoc, admin: boolean) => ({
  id,
  categoryId: p.categoryId,
  name: p.name,
  slug: p.slug,
  description: p.description,
  routeScope: p.routeScope,
  inclusions: p.inclusions,
  photo: p.photo,
  /** "mulai dari …/bus/hari"; extra fees are not included (BR-PRC-12). */
  startingDailyRate:
    p.startingDailyRate === null ? null : idrToApi(p.startingDailyRate),
  ...(admin
    ? {
        isPublished: p.isPublished,
        version: p.version,
        createdAt: iso(p.createdAt),
        updatedAt: iso(p.updatedAt),
      }
    : {}),
});

export const toTariffDto = (
  id: string,
  t: Pick<
    TariffDoc,
    "packageId" | "busId" | "dailyRate" | "fees" | "isActive" | "version"
  >,
) => ({
  id,
  packageId: t.packageId,
  busId: t.busId,
  dailyRate: idrToApi(t.dailyRate),
  fees: t.fees.map((f) => ({ ...f, amount: idrToApi(f.amount) })),
  isActive: t.isActive,
  version: t.version,
});

export const toPolicyDto = (id: string, p: PolicyVersionDoc) => ({
  id,
  note: p.note,
  holdMinutes: p.holdMinutes,
  bufferBeforeMinutes: p.bufferBeforeMinutes,
  bufferAfterMinutes: p.bufferAfterMinutes,
  minLeadTimeHours: p.minLeadTimeHours,
  dpRule:
    p.dpRule.type === "FIXED"
      ? { type: "FIXED" as const, amount: idrToApi(p.dpRule.amount) }
      : {
          type: "PERCENT" as const,
          percent: p.dpRule.percent,
          roundingUnit: idrToApi(p.dpRule.roundingUnit),
        },
  balanceDueRule: p.balanceDueRule,
  cancellationRule: p.cancellationRule,
  dayCountingMode: p.dayCountingMode,
  createdBy: p.createdBy,
  createdAt: iso(p.createdAt),
});
