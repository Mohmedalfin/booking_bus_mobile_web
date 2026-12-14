import { AppError } from "../common/errors.js";
import type { RincianHarga } from "../db/schemas/index.js";

export interface PricingInput {
  namaPaket: string;
  hargaPaket: number;
  namaBus: string;
  tarifPerhari: number;
  kapasitas: number;
  jumlahPeserta: number;
  jumlahHari: number;
}

/**
 * hitungHarga — satu-satunya fungsi harga (BR-PRC-01/02, NF-03).
 * total = hargaPaket × jumlahPeserta + tarifPerhari × jumlahHari.
 */
export function hitungHarga(input: PricingInput): RincianHarga {
  if (!Number.isInteger(input.jumlahPeserta) || input.jumlahPeserta < 1) {
    throw new AppError("VALIDATION_ERROR", "Jumlah peserta minimal 1");
  }
  if (input.jumlahPeserta > input.kapasitas) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Jumlah peserta melebihi kapasitas bus",
      {
        kapasitas: input.kapasitas,
      },
    );
  }
  if (!Number.isInteger(input.jumlahHari) || input.jumlahHari < 1) {
    throw new AppError("VALIDATION_ERROR", "Jumlah hari minimal 1");
  }
  const subtotalPaket = input.hargaPaket * input.jumlahPeserta;
  const subtotalBus = input.tarifPerhari * input.jumlahHari;
  const totalHarga = subtotalPaket + subtotalBus;
  if (!Number.isSafeInteger(totalHarga)) {
    throw new AppError("VALIDATION_ERROR", "Total harga di luar batas");
  }
  return {
    namaPaket: input.namaPaket,
    namaBus: input.namaBus,
    hargaPaket: input.hargaPaket,
    jumlahPeserta: input.jumlahPeserta,
    subtotalPaket,
    tarifPerhari: input.tarifPerhari,
    jumlahHari: input.jumlahHari,
    subtotalBus,
    totalHarga,
  };
}
