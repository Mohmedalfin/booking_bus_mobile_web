import { z } from "zod";
import { kategoriSchema, rupiah, timestamp } from "./common.js";

export const packageSchema = z.strictObject({
  nama: z.string().min(1).max(150),
  kategori: kategoriSchema,
  rute: z.string().min(1).max(300),
  deskripsi: z.string().max(2000),
  durasiHari: z.number().int().min(1).max(60),
  hargaPaket: rupiah.min(1),
  aktif: z.boolean(),
  fotoKey: z.string().max(200).nullable(),
  dibuatPada: timestamp,
  diubahPada: timestamp,
});
export type PackageDoc = z.infer<typeof packageSchema>;

export const busSchema = z.strictObject({
  nama: z.string().min(1).max(150),
  kelas: z.string().min(1).max(80),
  kapasitas: z.number().int().min(1).max(100),
  fasilitas: z.array(z.string().min(1).max(80)).max(20),
  tarifPerhari: rupiah.min(1),
  aktif: z.boolean(),
  fotoKey: z.string().max(200).nullable(),
  dibuatPada: timestamp,
  diubahPada: timestamp,
});
export type BusDoc = z.infer<typeof busSchema>;
