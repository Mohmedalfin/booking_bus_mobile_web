import { addDays } from "../common/dates.js";

/** DP = persentase dari total, dibulatkan ke atas ke rupiah penuh (BR-PAY-09); tidak melebihi total. */
export const hitungDp = (total: number, persen: number): number =>
  Math.min(total, Math.ceil((total * persen) / 100));

/**
 * BR-PAY-10: DP hanya ditawarkan bila tanggal berangkat lebih jauh dari batas pelunasan
 * (H-[leadDays]); selain itu customer wajib membayar lunas.
 */
export const dpDitawarkan = (
  hariIni: string,
  tanggalBerangkat: string,
  leadDays: number,
): boolean => addDays(hariIni, leadDays + 1) <= tanggalBerangkat;

/** Batas pelunasan: akhir hari (WIB) H-[leadDays] sebelum berangkat. */
export const batasPelunasanRencana = (
  tanggalBerangkat: string,
  leadDays: number,
): Date =>
  new Date(`${addDays(tanggalBerangkat, -leadDays)}T23:59:59.999+07:00`);
