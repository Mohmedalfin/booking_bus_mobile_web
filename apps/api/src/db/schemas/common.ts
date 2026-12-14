import { Timestamp } from "firebase-admin/firestore";
import { z } from "zod";
import { isDateOnly } from "../../common/dates.js";

export const timestamp = z.instanceof(Timestamp);
/** Nominal rupiah bilangan bulat aman (BR-PRC-03). */
export const rupiah = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
/** "YYYY-MM-DD" hari kalender WIB. */
export const dateOnly = z.string().refine(isDateOnly, "Tanggal tidak valid");

export const KATEGORI = [
  "Study Tour",
  "City Tour",
  "Family Gathering",
  "Ziarah",
] as const;
export const kategoriSchema = z.enum(KATEGORI);
export type Kategori = z.infer<typeof kategoriSchema>;

export const ROLES = ["customer", "admin"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;
