import { z } from "zod";
import {
  PAYMENT_JENIS,
  PAYMENT_METODE,
  paymentStatusSchema,
  type PaymentDoc,
  type PaymentInstructionsDoc,
} from "../../db/schemas/index.js";

/** Field teks multipart saat upload bukti (AC-06.2). */
export const uploadFieldsSchema = z.strictObject({
  metode: z.enum(PAYMENT_METODE),
  jenis: z.enum(PAYMENT_JENIS).default("Pelunasan"),
  nominal: z.coerce.number().int().min(1).optional(),
});

export const rejectSchema = z.strictObject({
  catatan: z.string().trim().min(3).max(500),
});

export const paymentListQuerySchema = z.strictObject({
  status: paymentStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(500).optional(),
});

export const instructionsInputSchema = z.strictObject({
  transfer: z
    .array(
      z.strictObject({
        bank: z.string().trim().min(1).max(60),
        noRekening: z.string().trim().min(3).max(40),
        atasNama: z.string().trim().min(1).max(120),
      }),
    )
    .max(5)
    .default([]),
  qris: z
    .strictObject({
      imageKey: z.string().trim().min(1).max(200),
      label: z.string().trim().max(120).default(""),
    })
    .nullable()
    .default(null),
  cash: z
    .strictObject({ keterangan: z.string().trim().max(500) })
    .nullable()
    .default(null),
});
export type InstructionsInput = z.infer<typeof instructionsInputSchema>;

export const toPaymentDto = (
  id: string,
  doc: PaymentDoc,
  extra: { kodeBooking?: string; namaCustomer?: string } = {},
) => ({
  id,
  bookingId: doc.bookingId,
  ...extra,
  jenis: doc.jenis,
  nominal: doc.nominal,
  metode: doc.metode,
  status: doc.status,
  catatanAdmin: doc.catatanAdmin,
  diverifikasiOleh: doc.diverifikasiOleh,
  diverifikasiPada: doc.diverifikasiPada?.toDate().toISOString() ?? null,
  buktiContentType: doc.buktiContentType,
  dibuatPada: doc.dibuatPada.toDate().toISOString(),
});

export const toInstructionsDto = (doc: PaymentInstructionsDoc | null) => ({
  transfer: doc?.transfer ?? [],
  qris: doc?.qris ?? null,
  cash: doc?.cash ?? null,
  diubahPada: doc?.diubahPada.toDate().toISOString() ?? null,
});
