import { z } from "zod";
import {
  kategoriSchema,
  type BusDoc,
  type PackageDoc,
} from "../../db/schemas/index.js";

const text = (max: number) => z.string().trim().min(1).max(max);
const fotoKey = z.string().trim().min(1).max(200).nullable();

export const packageInputSchema = z.strictObject({
  nama: text(150),
  kategori: kategoriSchema,
  rute: text(300),
  deskripsi: z.string().trim().max(2000).default(""),
  durasiHari: z.number().int().min(1).max(60),
  hargaPaket: z.number().int().min(1).max(10_000_000_000),
  aktif: z.boolean().default(true),
  fotoKey: fotoKey.default(null),
});
export type PackageInput = z.infer<typeof packageInputSchema>;
export const packagePatchSchema = packageInputSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Minimal satu field harus diubah");

export const busInputSchema = z.strictObject({
  nama: text(150),
  kelas: text(80),
  kapasitas: z.number().int().min(1).max(100),
  fasilitas: z.array(text(80)).max(20).default([]),
  tarifPerhari: z.number().int().min(1).max(10_000_000_000),
  aktif: z.boolean().default(true),
  fotoKey: fotoKey.default(null),
});
export type BusInput = z.infer<typeof busInputSchema>;
export const busPatchSchema = busInputSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Minimal satu field harus diubah");

export const packageListQuerySchema = z.strictObject({
  kategori: kategoriSchema.optional(),
});
export const adminListQuerySchema = z.strictObject({
  aktif: z.enum(["true", "false"]).optional(),
  kategori: kategoriSchema.optional(),
});

export const toPackageDto = (id: string, doc: PackageDoc) => ({
  id,
  nama: doc.nama,
  kategori: doc.kategori,
  rute: doc.rute,
  deskripsi: doc.deskripsi,
  durasiHari: doc.durasiHari,
  hargaPaket: doc.hargaPaket,
  aktif: doc.aktif,
  fotoKey: doc.fotoKey,
  dibuatPada: doc.dibuatPada.toDate().toISOString(),
  diubahPada: doc.diubahPada.toDate().toISOString(),
});

export const toBusDto = (id: string, doc: BusDoc) => ({
  id,
  nama: doc.nama,
  kelas: doc.kelas,
  kapasitas: doc.kapasitas,
  fasilitas: doc.fasilitas,
  tarifPerhari: doc.tarifPerhari,
  aktif: doc.aktif,
  fotoKey: doc.fotoKey,
  dibuatPada: doc.dibuatPada.toDate().toISOString(),
  diubahPada: doc.diubahPada.toDate().toISOString(),
});
