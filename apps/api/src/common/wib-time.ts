// Asia/Jakarta memakai offset tetap +07:00 tanpa DST, sehingga konstanta ini tepat
// untuk setiap tanggal booking dan tidak butuh dependency zona waktu.
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

const wibIso = (instant: Date) =>
  new Date(instant.getTime() + WIB_OFFSET_MS).toISOString();

/** "YYYY-MM-DD" hari kalender WIB untuk sebuah instant (BR-TIME-01). */
export const toWibDate = (instant: Date): string =>
  wibIso(instant).slice(0, 10);

/** "YYYY-MM" bulan kalender WIB. */
export const toWibMonth = (instant: Date): string =>
  wibIso(instant).slice(0, 7);

/** "YYYY-MM-DD HH:mm" WIB untuk dokumen dan ekspor. */
export const formatWibDateTime = (instant: Date): string =>
  wibIso(instant).slice(0, 16).replace("T", " ");

/** Awal hari WIB (00:00+07:00) untuk "YYYY-MM-DD"; batas bawah periode laporan. */
export const wibDayStart = (date: string): Date =>
  new Date(`${date}T00:00:00+07:00`);
