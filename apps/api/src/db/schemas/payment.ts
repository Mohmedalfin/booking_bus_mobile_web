import { z } from "zod";
import { rupiah, timestamp } from "./common.js";

export const PAYMENT_JENIS = ["Pelunasan", "DP"] as const;
export const PAYMENT_METODE = ["Transfer", "QRIS"] as const;
export const PAYMENT_STATUS = ["Menunggu", "Diterima", "Ditolak"] as const;
export const paymentStatusSchema = z.enum(PAYMENT_STATUS);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const paymentSchema = z.strictObject({
  bookingId: z.string().min(1),
  userId: z.string().min(1),
  jenis: z.enum(PAYMENT_JENIS),
  nominal: rupiah.min(1),
  metode: z.enum(PAYMENT_METODE),
  buktiPath: z.string().min(1),
  buktiContentType: z.string().min(1),
  buktiSha256: z.string().length(64),
  status: paymentStatusSchema,
  catatanAdmin: z.string().max(500).nullable(),
  diverifikasiOleh: z.string().nullable(),
  diverifikasiPada: timestamp.nullable(),
  dibuatPada: timestamp,
  diubahPada: timestamp,
});
export type PaymentDoc = z.infer<typeof paymentSchema>;

/** BR-PAY-08: info tujuan bayar yang ditampilkan ke customer. */
export const paymentInstructionsSchema = z.strictObject({
  transfer: z
    .array(
      z.strictObject({
        bank: z.string().min(1).max(60),
        noRekening: z.string().min(3).max(40),
        atasNama: z.string().min(1).max(120),
      }),
    )
    .max(5),
  qris: z
    .strictObject({
      imageKey: z.string().min(1).max(200),
      label: z.string().max(120),
    })
    .nullable(),
  cash: z.strictObject({ keterangan: z.string().max(500) }).nullable(),
  diubahPada: timestamp,
  diubahOleh: z.string(),
});
export type PaymentInstructionsDoc = z.infer<typeof paymentInstructionsSchema>;
