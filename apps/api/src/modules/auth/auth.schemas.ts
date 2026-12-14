import { z } from "zod";
import type { UserDoc } from "../../db/schemas/index.js";

/** Menormalkan nomor Indonesia ke E.164 agar pencarian/penyimpanan konsisten. */
export function normalizePhone(raw: string): string {
  const compact = raw.replace(/[\s().-]/g, "");
  if (compact.startsWith("+")) return compact;
  if (compact.startsWith("62")) return `+${compact}`;
  if (compact.startsWith("0")) return `+62${compact.slice(1)}`;
  return compact;
}

const noHp = z
  .string()
  .trim()
  .min(1)
  .max(25)
  .transform(normalizePhone)
  .pipe(z.string().regex(/^\+[1-9][0-9]{7,14}$/, "Nomor HP tidak valid"));
const nama = z.string().trim().min(1).max(150);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

/** AC-01.1: profil customer setelah akun Firebase dibuat klien. */
export const bootstrapSchema = z.strictObject({
  nama,
  noHp,
  instansi: optional(200),
  alamat: optional(500),
});
export type BootstrapInput = z.infer<typeof bootstrapSchema>;

export const updateProfileSchema = z
  .strictObject({
    expectedVersion: z.number().int().min(1),
    nama: nama.optional(),
    noHp: noHp.optional(),
    instansi: optional(200),
    alamat: optional(500),
  })
  .refine(
    (v) => ["nama", "noHp", "instansi", "alamat"].some((k) => k in v),
    "Minimal satu field profil harus diubah",
  );
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export interface ProfileDto {
  uid: string;
  nama: string;
  email: string;
  noHp: string | null;
  instansi: string | null;
  alamat: string | null;
  role: UserDoc["role"];
  aktif: boolean;
  version: number;
  dibuatPada: string;
  diubahPada: string;
}

export const toProfileDto = (user: UserDoc): ProfileDto => ({
  uid: user.uid,
  nama: user.nama,
  email: user.email,
  noHp: user.noHp,
  instansi: user.instansi,
  alamat: user.alamat,
  role: user.role,
  aktif: user.aktif,
  version: user.version,
  dibuatPada: user.dibuatPada.toDate().toISOString(),
  diubahPada: user.diubahPada.toDate().toISOString(),
});
