import { z } from "zod";
import type { UserDoc } from "../../db/schemas/index.js";

/** Normalises Indonesian numbers to E.164 so exact-phone search is consistent. */
export function normalizePhone(raw: string): string {
  const compact = raw.replace(/[\s().-]/g, "");
  if (compact.startsWith("+")) return compact;
  if (compact.startsWith("62")) return `+${compact}`;
  if (compact.startsWith("0")) return `+62${compact.slice(1)}`;
  return compact;
}

const phone = z
  .string()
  .trim()
  .min(1)
  .max(25)
  .transform(normalizePhone)
  .pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/, "Nomor HP tidak valid"));
const name = z.string().trim().min(1).max(150);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const bootstrapSchema = z.strictObject({
  name,
  phone,
  institution: optional(200),
  address: optional(500),
});
export type BootstrapInput = z.infer<typeof bootstrapSchema>;

export const updateProfileSchema = z
  .strictObject({
    expectedVersion: z.number().int().min(1),
    name: name.optional(),
    phone: phone.optional(),
    institution: optional(200),
    address: optional(500),
  })
  .refine(
    (v) => ["name", "phone", "institution", "address"].some((k) => k in v),
    "Minimal satu field profil harus diubah",
  );
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export interface ProfileDto {
  uid: string;
  role: UserDoc["role"];
  isActive: boolean;
  name: string;
  email: string;
  phone: string | null;
  institution: string | null;
  address: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export const toProfileDto = (uid: string, user: UserDoc): ProfileDto => ({
  uid,
  role: user.role,
  isActive: user.isActive,
  name: user.name,
  email: user.email,
  phone: user.phone,
  institution: user.institution,
  address: user.address,
  version: user.version,
  createdAt: user.createdAt.toDate().toISOString(),
  updatedAt: user.updatedAt.toDate().toISOString(),
});
