import { AppError } from "./errors.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Memeriksa "YYYY-MM-DD" yang benar-benar ada di kalender (bukan 2026-02-30). */
export function isDateOnly(value: string): boolean {
  const match = dateOnly.exec(value);
  if (!match) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export function assertDateOnly(value: string, label = "tanggal"): string {
  if (!isDateOnly(value)) {
    throw new AppError(
      "INVALID_DATE_RANGE",
      `${label} harus berformat YYYY-MM-DD`,
    );
  }
  return value;
}

const dayIndex = (value: string) =>
  Math.floor(new Date(`${value}T00:00:00Z`).getTime() / DAY_MS);

/** BR-TIME-02: jumlah hari inklusif; pulang < berangkat menghasilkan <= 0. */
export function inclusiveDayCount(from: string, to: string): number {
  return dayIndex(to) - dayIndex(from) + 1;
}

/** Seluruh tanggal inklusif dari `from` sampai `to` (kunci busDays). */
export function datesInRange(from: string, to: string): string[] {
  const count = inclusiveDayCount(from, to);
  if (count < 1) return [];
  const start = dayIndex(from);
  return Array.from({ length: count }, (_unused, offset) =>
    new Date((start + offset) * DAY_MS).toISOString().slice(0, 10),
  );
}

export function addDays(value: string, days: number): string {
  return new Date((dayIndex(value) + days) * DAY_MS).toISOString().slice(0, 10);
}

/**
 * BR-TIME-04: validasi rentang sewa. `today` = tanggal WIB server.
 * Mengembalikan jumlahHari; melempar INVALID_DATE_RANGE bila salah.
 */
export function validateRentalRange(
  input: { tanggalBerangkat: string; tanggalPulang: string },
  today: string,
  maxDays: number,
): number {
  assertDateOnly(input.tanggalBerangkat, "tanggalBerangkat");
  assertDateOnly(input.tanggalPulang, "tanggalPulang");
  if (input.tanggalBerangkat < today) {
    throw new AppError(
      "INVALID_DATE_RANGE",
      "Tanggal berangkat tidak boleh lampau",
    );
  }
  const days = inclusiveDayCount(input.tanggalBerangkat, input.tanggalPulang);
  if (days < 1) {
    throw new AppError(
      "INVALID_DATE_RANGE",
      "Tanggal pulang tidak boleh sebelum tanggal berangkat",
    );
  }
  if (days > maxDays) {
    throw new AppError("INVALID_DATE_RANGE", `Maksimal ${maxDays} hari`, {
      maxDays,
    });
  }
  return days;
}
