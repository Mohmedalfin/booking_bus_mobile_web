import {
  Timestamp,
  type DocumentReference,
  type Firestore,
  type QueryDocumentSnapshot,
  type Transaction,
} from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import {
  assertInterval,
  wibMonthKeys,
  type Interval,
} from "../../common/wib-time.js";
import { COLLECTIONS } from "../../db/collections.js";
import {
  fleetSlotSchema,
  scheduleGuardSchema,
  type FleetSlotDoc,
  type ScheduleGuardDoc,
} from "../../db/schemas/index.js";
import { BLOCKING_SLOT_STATES, isSlotBlocking, overlaps } from "./interval.js";

export interface SlotRecord {
  ref: DocumentReference;
  data: FleetSlotDoc;
}

export interface SlotPlacement {
  guard: ScheduleGuardDoc;
  /** Expired HOLDs inside the interval; the caller resolves their booking lifecycle. */
  staleHolds: SlotRecord[];
  /** Write phase: creates the slot and bumps the shared guard. */
  commit: (slot: NewSlot) => DocumentReference;
}

export type NewSlot = Pick<
  FleetSlotDoc,
  "kind" | "state" | "bookingId" | "holdExpiresAt" | "reason" | "createdBy"
> & { trip: Interval };

const toInterval = (slot: FleetSlotDoc): Interval => ({
  start: slot.occupiedStart.toDate(),
  end: slot.occupiedEnd.toDate(),
});

export const scheduleGuardRef = (firestore: Firestore, busId: string) =>
  firestore.collection(COLLECTIONS.scheduleGuards).doc(busId);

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

/** Slots on the bus whose occupied interval overlaps `occupied` and are in a blocking state. */
export async function findOverlappingSlots(
  firestore: Firestore,
  tx: Transaction,
  busId: string,
  occupied: Interval,
): Promise<SlotRecord[]> {
  const query = firestore
    .collection(COLLECTIONS.fleetSlots)
    .where("busId", "==", busId)
    .where("state", "in", [...BLOCKING_SLOT_STATES])
    .where("occupiedStart", "<", Timestamp.fromDate(occupied.end))
    .where("occupiedEnd", ">", Timestamp.fromDate(occupied.start));
  const result = await tx.get(query);
  return result.docs
    .map((doc: QueryDocumentSnapshot) => ({
      ref: doc.ref,
      data: fleetSlotSchema.parse(doc.data()),
    }))
    .filter((slot) => overlaps(toInterval(slot.data), occupied));
}

/**
 * Read phase for any writer that occupies bus time (booking HOLD or maintenance).
 * Reads the guard and overlapping slots, rejects real conflicts, and returns the
 * write phase. Callers must finish their own reads before calling `commit`.
 */
export async function prepareSlotPlacement(
  firestore: Firestore,
  tx: Transaction,
  input: {
    busId: string;
    occupied: Interval;
    now: Date;
    correlationId: string;
  },
): Promise<SlotPlacement> {
  assertInterval(input.occupied);
  const guard = await readScheduleGuard(firestore, tx, input.busId);
  const overlapping = await findOverlappingSlots(
    firestore,
    tx,
    input.busId,
    input.occupied,
  );
  const blocking = overlapping.filter((slot) =>
    isSlotBlocking(
      {
        state: slot.data.state,
        holdExpiresAt: slot.data.holdExpiresAt?.toDate(),
      },
      input.now,
    ),
  );
  if (blocking.length > 0) {
    throw new AppError(
      "SCHEDULE_CONFLICT",
      "Bus sudah terpakai pada periode tersebut",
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
  const staleHolds = overlapping.filter((slot) => slot.data.state === "HOLD");

  return {
    guard: guard.data,
    staleHolds,
    commit(slot) {
      const ref = firestore.collection(COLLECTIONS.fleetSlots).doc();
      const at = Timestamp.fromDate(input.now);
      const data = fleetSlotSchema.parse({
        busId: input.busId,
        kind: slot.kind,
        state: slot.state,
        bookingId: slot.bookingId,
        trip: {
          start: Timestamp.fromDate(slot.trip.start),
          end: Timestamp.fromDate(slot.trip.end),
        },
        occupiedStart: Timestamp.fromDate(input.occupied.start),
        occupiedEnd: Timestamp.fromDate(input.occupied.end),
        holdExpiresAt: slot.holdExpiresAt,
        monthKeys: wibMonthKeys(input.occupied),
        reason: slot.reason,
        releasedAt: null,
        releaseReason: null,
        createdBy: slot.createdBy,
        createdAt: at,
        updatedAt: at,
        version: 1,
      });
      tx.create(ref, data);
      bumpScheduleGuard(tx, guard, input.now, input.correlationId);
      return ref;
    },
  };
}
