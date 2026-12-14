import { AppError } from "../common/errors.js";
import type { BookingStatus } from "../db/schemas/index.js";

export type Actor = "customer" | "admin" | "system";
export type TransitionTrigger =
  | "verifikasi-dp"
  | "verifikasi"
  | "batal"
  | "selesai";

interface Rule {
  from: BookingStatus;
  to: BookingStatus;
  trigger: TransitionTrigger;
  actors: readonly Actor[];
}

// BR-STS: tabel transisi tunggal. Transisi di luar tabel ditolak.
const RULES: readonly Rule[] = [
  {
    from: "Pending",
    to: "DP Dibayar",
    trigger: "verifikasi-dp",
    actors: ["admin"],
  },
  { from: "Pending", to: "Lunas", trigger: "verifikasi", actors: ["admin"] },
  { from: "DP Dibayar", to: "Lunas", trigger: "verifikasi", actors: ["admin"] },
  {
    from: "DP Dibayar",
    to: "Dibatalkan",
    trigger: "batal",
    actors: ["admin", "system"],
  },
  {
    from: "Pending",
    to: "Dibatalkan",
    trigger: "batal",
    actors: ["customer", "admin", "system"],
  },
  { from: "Lunas", to: "Selesai", trigger: "selesai", actors: ["admin"] },
  { from: "Lunas", to: "Dibatalkan", trigger: "batal", actors: ["admin"] },
];

/** Menghasilkan status tujuan atau melempar INVALID_TRANSITION (BR-STS-01). */
export function nextStatus(
  from: BookingStatus,
  trigger: TransitionTrigger,
  actor: Actor,
): BookingStatus {
  const rule = RULES.find((r) => r.from === from && r.trigger === trigger);
  if (!rule) {
    throw new AppError(
      "INVALID_TRANSITION",
      `Status ${from} tidak dapat diubah dengan aksi ${trigger}`,
      { from, trigger },
    );
  }
  if (!rule.actors.includes(actor)) {
    throw new AppError(
      "INVALID_TRANSITION",
      "Aksi ini tidak diizinkan untuk peran Anda pada status saat ini",
      { from, trigger, actor },
    );
  }
  return rule.to;
}

/** Hari terkunci selama booking Pending/Lunas/Selesai; hanya Dibatalkan melepas (BR-SCH-04). */
export const releasesSchedule = (to: BookingStatus) => to === "Dibatalkan";

/** BR-STS: Selesai hanya setelah tanggal pulang terlewat (hari ini WIB > tanggalPulang). */
export const hasTripEnded = (tanggalPulang: string, todayWib: string) =>
  todayWib > tanggalPulang;
