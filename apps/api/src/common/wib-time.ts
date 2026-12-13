import { AppError } from "./errors.js";

// Asia/Jakarta has had a fixed +07:00 offset without DST since 1964, so a constant
// offset is exact for every booking date and avoids a timezone dependency.
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const isoWithOffset =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

export interface Interval {
  start: Date;
  end: Date;
}

/** Parses an API instant; an explicit offset is required so input is never ambiguous. */
export function parseInstant(value: string): Date {
  const instant = new Date(value);
  if (!isoWithOffset.test(value) || Number.isNaN(instant.getTime())) {
    throw new AppError(
      "INVALID_INTERVAL",
      "Waktu harus ISO 8601 dengan offset",
    );
  }
  return instant;
}

export function assertInterval({ start, end }: Interval): void {
  if (!(start.getTime() < end.getTime())) {
    throw new AppError(
      "INVALID_INTERVAL",
      "Waktu mulai harus sebelum waktu selesai",
    );
  }
}

const wibDayIndex = (epochMs: number) =>
  Math.floor((epochMs + WIB_OFFSET_MS) / DAY_MS);
const wibIso = (instant: Date) =>
  new Date(instant.getTime() + WIB_OFFSET_MS).toISOString();

export const toWibDate = (instant: Date): string =>
  wibIso(instant).slice(0, 10);
export const toWibMonth = (instant: Date): string =>
  wibIso(instant).slice(0, 7);
/** "YYYY-MM-DD HH:mm" in WIB, for documents and exports (always labelled WIB). */
export const formatWibDateTime = (instant: Date): string =>
  wibIso(instant).slice(0, 16).replace("T", " ");

/**
 * BR-PRC-02/09 CALENDAR_WIB: WIB dates touched by [start, end). The end is
 * exclusive, so a trip ending exactly at 00:00 does not touch the next date.
 */
export function countCalendarWibDays(interval: Interval): number {
  assertInterval(interval);
  const first = wibDayIndex(interval.start.getTime());
  const last = wibDayIndex(interval.end.getTime() - 1);
  return last - first + 1;
}

/** WIB calendar dates ("YYYY-MM-DD") touched by [start, end), in order (busDays keys). */
export function wibDatesTouched(interval: Interval): string[] {
  assertInterval(interval);
  const first = wibDayIndex(interval.start.getTime());
  const last = wibDayIndex(interval.end.getTime() - 1);
  const dates: string[] = [];
  for (let index = first; index <= last; index += 1) {
    dates.push(new Date(index * DAY_MS).toISOString().slice(0, 10));
  }
  return dates;
}

/** WIB months touched by [start, end), used by the monthly calendar query. */
export function wibMonthKeys(interval: Interval): string[] {
  assertInterval(interval);
  const [startYear, startMonth] = toWibMonth(interval.start)
    .split("-")
    .map(Number);
  const [endYear, endMonth] = toWibMonth(new Date(interval.end.getTime() - 1))
    .split("-")
    .map(Number);
  const keys: string[] = [];
  for (
    let year = startYear, month = startMonth;
    year < endYear || (year === endYear && month <= endMonth);

  ) {
    keys.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return keys;
}
