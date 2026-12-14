import { z } from "zod";
import { dateOnly, rupiah, timestamp } from "./common.js";

export const BOOKING_STATUS = [
  "Pending",
  "DP Dibayar",
  "Lunas",
  "Selesai",
  "Dibatalkan",
] as const;
export const bookingStatusSchema = z.enum(BOOKING_STATUS);
export type BookingStatus = z.infer<typeof bookingStatusSchema>;

/** BR-PRC-05: snapshot harga yang tidak pernah berubah setelah booking dibuat. */
export const rincianHargaSchema = z.strictObject({
  namaPaket: z.string(),
  namaBus: z.string(),
  hargaPaket: rupiah,
  jumlahPeserta: z.number().int().min(1),
  subtotalPaket: rupiah,
  tarifPerhari: rupiah,
  jumlahHari: z.number().int().min(1),
  subtotalBus: rupiah,
  totalHarga: rupiah,
});
export type RincianHarga = z.infer<typeof rincianHargaSchema>;

export const bookingSchema = z.strictObject({
  kodeBooking: z.string().regex(/^BK-[0-9A-Z]{6}$/),
  userId: z.string().min(1),
  packageId: z.string().min(1),
  busId: z.string().min(1),
  tanggalBerangkat: dateOnly,
  tanggalPulang: dateOnly,
  jumlahHari: z.number().int().min(1),
  jumlahPeserta: z.number().int().min(1),
  titikJemput: z.string().max(300).nullable(),
  tujuan: z.string().max(300).nullable(),
  catatan: z.string().max(1000).nullable(),
  rincianHarga: rincianHargaSchema,
  totalHarga: rupiah,
  totalDibayar: rupiah,
  /** Nominal DP hitungan server saat booking dibuat; null = DP tidak ditawarkan (wajib lunas). */
  nominalDp: rupiah.nullable().default(null),
  /** Batas pelunasan (akhir hari H-n WIB); null bila DP tidak ditawarkan. */
  batasPelunasan: timestamp.nullable().default(null),
  /** ID payment berstatus Menunggu (maks. satu, BR-PAY-03); null bila tidak ada. */
  pembayaranMenungguId: z.string().nullable(),
  status: bookingStatusSchema,
  batasBayar: timestamp,
  alasanBatal: z.string().max(500).nullable(),
  dibatalkanOleh: z.enum(["customer", "admin", "system"]).nullable(),
  dibuatPada: timestamp,
  diubahPada: timestamp,
});
export type BookingDoc = z.infer<typeof bookingSchema>;

export const bookingCodeSchema = z.strictObject({
  bookingId: z.string().min(1),
  dibuatPada: timestamp,
});

export const BUS_DAY_TYPES = ["Booking", "Maintenance"] as const;
export const busDaySchema = z.strictObject({
  busId: z.string().min(1),
  tanggal: dateOnly,
  tipe: z.enum(BUS_DAY_TYPES),
  bookingId: z.string().nullable(),
  maintenanceId: z.string().nullable(),
});
export type BusDayDoc = z.infer<typeof busDaySchema>;
