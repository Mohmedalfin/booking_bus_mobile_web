import { z } from "zod";
import {
  bookingStatusSchema,
  dateOnly,
  type BookingDoc,
} from "../../db/schemas/index.js";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

const tripFields = {
  packageId: z.string().trim().min(1).max(200),
  tanggalBerangkat: dateOnly,
  tanggalPulang: dateOnly,
  jumlahPeserta: z.number().int().min(1).max(100),
};

/** GET /availability — query string, angka dikonversi. */
export const availabilityQuerySchema = z.strictObject({
  packageId: tripFields.packageId,
  tanggalBerangkat: dateOnly,
  tanggalPulang: dateOnly,
  /** Opsional: tanpa peserta, kapasitas tidak difilter dan harga tidak dihitung (diisi di Form Booking). */
  jumlahPeserta: z.coerce.number().int().min(1).max(100).optional(),
});

export const quoteSchema = z.strictObject({
  ...tripFields,
  busId: z.string().trim().min(1).max(200),
});

export const createBookingSchema = z.strictObject({
  ...tripFields,
  busId: z.string().trim().min(1).max(200),
  titikJemput: optionalText(300),
  tujuan: optionalText(300),
  catatan: optionalText(1000),
  /** Total dari pratinjau Ringkasan; berbeda dengan server → PRICE_CHANGED (BR-PRC-06). */
  expectedTotal: z.number().int().min(0).optional(),
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const cancelSchema = z.strictObject({
  alasan: z.string().trim().min(3).max(500).optional(),
});

export const bookingListQuerySchema = z.strictObject({
  status: bookingStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(500).optional(),
});

export const toBookingDto = (id: string, doc: BookingDoc) => ({
  id,
  kodeBooking: doc.kodeBooking,
  userId: doc.userId,
  packageId: doc.packageId,
  busId: doc.busId,
  tanggalBerangkat: doc.tanggalBerangkat,
  tanggalPulang: doc.tanggalPulang,
  jumlahHari: doc.jumlahHari,
  jumlahPeserta: doc.jumlahPeserta,
  titikJemput: doc.titikJemput,
  tujuan: doc.tujuan,
  catatan: doc.catatan,
  rincianHarga: doc.rincianHarga,
  totalHarga: doc.totalHarga,
  totalDibayar: doc.totalDibayar,
  sisaTagihan: Math.max(0, doc.totalHarga - doc.totalDibayar),
  status: doc.status,
  nominalDp: doc.nominalDp,
  batasPelunasan: doc.batasPelunasan?.toDate().toISOString() ?? null,
  /** Nasib dana saat dibatalkan: admin/PO membatalkan → dikembalikan manual; selain itu hangus (DEC-R06). */
  danaPembatalan:
    doc.status === "Dibatalkan" && doc.totalDibayar > 0
      ? doc.dibatalkanOleh === "admin"
        ? "DIKEMBALIKAN_MANUAL"
        : "HANGUS"
      : null,
  batasBayar: doc.batasBayar.toDate().toISOString(),
  alasanBatal: doc.alasanBatal,
  dibatalkanOleh: doc.dibatalkanOleh,
  dibuatPada: doc.dibuatPada.toDate().toISOString(),
  diubahPada: doc.diubahPada.toDate().toISOString(),
});
