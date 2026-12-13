import {
  Timestamp,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import {
  assertInterval,
  toWibDate,
  wibDatesTouched,
  type Interval,
} from "../../common/wib-time.js";
import { busDayDocId, COLLECTIONS } from "../../db/collections.js";
import {
  busDaySchema,
  MAX_BUS_DAYS,
  scheduleGuardSchema,
  type BusDayDoc,
  type ScheduleGuardDoc,
} from "../../db/schemas/index.js";
import { isDayBlocking } from "./interval.js";

export interface BusDayRecord {
  ref: DocumentReference;
  data: BusDayDoc;
}

export type NewBusDays = Pick<
  BusDayDoc,
  | "kind"
  | "state"
  | "bookingId"
  | "maintenanceId"
  | "holdExpiresAt"
  | "reason"
  | "createdBy"
>;

export interface DayPlacement {
  guard: ScheduleGuardDoc;
  /** Dates the placement occupies, in order (also the busDays key suffixes). */
  dates: string[];
  /** Bookings whose lapsed HOLD days are inside the interval; the caller expires them. */
  staleBookingIds: string[];
  /** Write phase: writes every day and bumps the shared guard. Returns the day IDs. */
  commit: (days: NewBusDays) => string[];
}

export const scheduleGuardRef = (firestore: Firestore, busId: string) =>
  firestore.collection(COLLECTIONS.scheduleGuards).doc(busId);

export const busDayRef = (firestore: Firestore, busId: string, date: string) =>
  firestore.collection(COLLECTIONS.busDays).doc(busDayDocId(busId, date));

/** WIB dates an occupied interval needs; refuses absurdly long periods up front. */
export function datesFor(occupied: Interval): string[] {
  assertInterval(occupied);
  const dates = wibDatesTouched(occupied);
  if (dates.length > MAX_BUS_DAYS) {
    throw new AppError(
      "INVALID_INTERVAL",
      `Periode melebihi batas ${MAX_BUS_DAYS} hari`,
    );
  }
  return dates;
}

/** Initial guard, written in the same transaction that creates the bus (PH-03). */
export function newScheduleGuard(busId: string, now: Date): ScheduleGuardDoc {
  const at = Timestamp.fromDate(now);
  return scheduleGuardSchema.parse({
    busId,
    version: 1,
    activeTrip: null,
    lastCorrelationId: null,
    createdAt: at,
    updatedAt: at,
  });
}

export async function readScheduleGuard(
  firestore: Firestore,
  tx: Transaction,
  busId: string,
) {
  const ref = scheduleGuardRef(firestore, busId);
  const snapshot = await tx.get(ref);
  if (!snapshot.exists) {
    throw new AppError("NOT_FOUND", "Jadwal bus tidak ditemukan");
  }
  return { ref, data: scheduleGuardSchema.parse(snapshot.data()) };
}

/** Every schedule writer calls this so concurrent writers on one bus always contend. */
export function bumpScheduleGuard(
  tx: Transaction,
  guard: { ref: DocumentReference; data: ScheduleGuardDoc },
  now: Date,
  correlationId: string,
  changes: Partial<Pick<ScheduleGuardDoc, "activeTrip">> = {},
) {
  tx.update(guard.ref, {
    ...changes,
    version: guard.data.version + 1,
    updatedAt: Timestamp.fromDate(now),
    lastCorrelationId: correlationId,
  });
}

/** Reads the busDays documents for `dates` (missing ones are simply absent). */
export async function readBusDays(
  firestore: Firestore,
  read: (
    refs: DocumentReference[],
  ) => Promise<{ exists: boolean; data(): unknown }[]>,
  busId: string,
  dates: string[],
): Promise<BusDayRecord[]> {
  const refs = dates.map((date) => busDayRef(firestore, busId, date));
  const snaps = await read(refs);
  return snaps.flatMap((snap, index) =>
    snap.exists
      ? [{ ref: refs[index]!, data: busDaySchema.parse(snap.data()) }]
      : [],
  );
}

/**
 * Read phase for any writer that occupies bus days (booking HOLD or maintenance).
 * Reads the guard and every busDays document the interval needs (absent documents are
 * locked by the transaction too), rejects real conflicts, and returns the write phase.
 */
export async function prepareDayPlacement(
  firestore: Firestore,
  tx: Transaction,
  input: {
    busId: string;
    occupied: Interval;
    now: Date;
    correlationId: string;
  },
): Promise<DayPlacement> {
  const dates = datesFor(input.occupied);
  const guard = await readScheduleGuard(firestore, tx, input.busId);
  const existing = await readBusDays(
    firestore,
    (refs) => tx.getAll(...refs),
    input.busId,
    dates,
  );
  const blocking = existing.filter((day) =>
    isDayBlocking(
      {
        state: day.data.state,
        holdExpiresAt: day.data.holdExpiresAt?.toDate(),
      },
      input.now,
    ),
  );
  if (blocking.length > 0) {
    throw new AppError(
      "SCHEDULE_CONFLICT",
      "Bus sudah terpakai pada tanggal tersebut",
    );
  }
  const trip = guard.data.activeTrip;
  if (trip && trip.plannedOccupiedEnd.toMillis() <= input.now.getTime()) {
    // BR-SCH-11: an overrunning trip keeps the bus until it is completed.
    throw new AppError(
      "SCHEDULE_CONFLICT",
      "Bus masih dalam perjalanan melewati jadwal",
    );
  }
  const staleBookingIds = [
    ...new Set(
      existing.flatMap((day) =>
        day.data.state === "HOLD" && day.data.bookingId
          ? [day.data.bookingId]
          : [],
      ),
    ),
  ];
  const byDate = new Map(existing.map((day) => [day.data.date, day.data]));

  return {
    guard: guard.data,
    dates,
    staleBookingIds,
    commit(days) {
      const at = Timestamp.fromDate(input.now);
      const ids = dates.map((date) => {
        const ref = busDayRef(firestore, input.busId, date);
        const previous = byDate.get(date);
        tx.set(
          ref,
          busDaySchema.parse({
            busId: input.busId,
            date,
            monthKey: date.slice(0, 7),
            kind: days.kind,
            state: days.state,
            bookingId: days.bookingId,
            maintenanceId: days.maintenanceId,
            holdExpiresAt: days.holdExpiresAt,
            reason: days.reason,
            createdBy: days.createdBy,
            createdAt: at,
            updatedAt: at,
            version: previous ? previous.version + 1 : 1,
          }),
        );
        return ref.id;
      });
      bumpScheduleGuard(tx, guard, input.now, input.correlationId);
      return ids;
    },
  };
}

/** Releasing a lapsed/cancelled hold or ended maintenance deletes only the owner's days. */
export function deleteOwnedDays(
  tx: Transaction,
  days: BusDayRecord[],
  owner: { bookingId?: string; maintenanceId?: string },
  states: BusDayDoc["state"][],
) {
  for (const day of days) {
    const owned =
      (owner.bookingId !== undefined &&
        day.data.bookingId === owner.bookingId) ||
      (owner.maintenanceId !== undefined &&
        day.data.maintenanceId === owner.maintenanceId);
    if (owned && states.includes(day.data.state)) tx.delete(day.ref);
  }
}

/** Closing a trip keeps today's and past days as history and frees the rest. */
export function settleDaysAfterTrip(
  tx: Transaction,
  days: BusDayRecord[],
  bookingId: string,
  at: Date,
) {
  const today = toWibDate(at);
  const stamp = Timestamp.fromDate(at);
  for (const day of days) {
    if (day.data.bookingId !== bookingId) continue;
    if (day.data.date > today) {
      tx.delete(day.ref);
    } else {
      tx.update(day.ref, {
        state: "COMPLETED",
        updatedAt: stamp,
        version: day.data.version + 1,
      });
    }
  }
}
