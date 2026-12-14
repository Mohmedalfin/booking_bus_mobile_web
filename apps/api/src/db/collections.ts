import { randomInt } from "node:crypto";
import { isDateOnly } from "../common/dates.js";

// Satu-satunya sumber path Firestore (dokumen 03 §4).
export const COLLECTIONS = {
  users: "users",
  packages: "packages",
  buses: "buses",
  bookings: "bookings",
  bookingCodes: "bookingCodes",
  payments: "payments",
  maintenance: "maintenance",
  busDays: "busDays",
  auditLogs: "auditLogs",
  settings: "settings",
} as const;

export const SETTINGS_DOCS = {
  paymentInstructions: "paymentInstructions",
} as const;

const segmentPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;

/** Menolak nilai yang membentuk path bersarang atau ID cadangan Firestore. */
export function assertIdSegment(value: string, label = "id"): string {
  if (!segmentPattern.test(value) || /^__.*__$/.test(value)) {
    throw new RangeError(
      `Invalid Firestore ${label}: ${JSON.stringify(value)}`,
    );
  }
  return value;
}

/**
 * busDays/{busId}_{YYYY-MM-DD}: satu dokumen per bus per hari. ID deterministik
 * membuat dua transaksi pada bus/hari yang sama berkontensi pada dokumen yang sama.
 */
export function busDayDocId(busId: string, date: string): string {
  if (!isDateOnly(date)) throw new RangeError(`Invalid date: ${date}`);
  return `${assertIdSegment(busId, "busId")}_${date}`;
}

// Crockford base32 tanpa I, L, O, U agar kode tidak salah dibaca lewat telepon.
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Kode booking `BK-XXXXXX` (6 karakter acak); keunikan dijamin koleksi bookingCodes. */
export function generateBookingCode(): string {
  let suffix = "";
  for (let i = 0; i < 6; i += 1)
    suffix += CROCKFORD[randomInt(CROCKFORD.length)];
  return `BK-${suffix}`;
}
