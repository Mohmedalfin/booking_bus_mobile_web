import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { assertInterval, type Interval } from "../../common/wib-time.js";
import { COLLECTIONS } from "../../db/collections.js";
import {
  bookingSchema,
  busSchema,
  fleetSlotSchema,
  scheduleGuardSchema,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import {
  checkTiming,
  loadActivePolicy,
} from "../bookings/booking-evaluation.js";
import { prepareExpiry, releaseSlot } from "../bookings/lifecycle.js";
import { writeAudit } from "../security/audit.js";
import { BLOCKING_SLOT_STATES, isSlotBlocking, overlaps } from "./interval.js";
import {
  bumpScheduleGuard,
  prepareSlotPlacement,
  readScheduleGuard,
} from "./schedule-guard.js";

export interface ScheduleActor {
  uid: string;
  correlationId: string;
}

export function createScheduleService(firestore: Firestore, now: () => Date) {
  const slots = firestore.collection(COLLECTIONS.fleetSlots);

  return {
    /**
     * FR-M06-01 / BR-SCH-02: indicative availability with the same overlap rule and
     * buffers as submit. Reveals reasons only, never who holds the bus (BR-SCH-11).
     */
    async availability(
      busId: string,
      trip: Interval,
      participants: number | undefined,
    ) {
      assertInterval(trip);
      const at = now();
      const active = await loadActivePolicy(firestore, (ref) => ref.get());
      const reasons: string[] = [];
      let occupied: Interval;
      try {
        occupied = checkTiming(trip, active.policy, at).occupied;
      } catch (error) {
        if (!(error instanceof AppError && error.code === "INVALID_INTERVAL"))
          throw error;
        reasons.push("TOO_SOON");
        occupied = { start: trip.start, end: trip.end };
      }
      const [busSnap, guardSnap] = await Promise.all([
        firestore.collection(COLLECTIONS.buses).doc(busId).get(),
        firestore.collection(COLLECTIONS.scheduleGuards).doc(busId).get(),
      ]);
      const bus = busSnap.exists ? busSchema.parse(busSnap.data()) : null;
      if (!bus || !bus.isPublished || bus.operationalStatus !== "ACTIVE") {
        throw new AppError("NOT_FOUND", "Bus tidak ditemukan");
      }
      if (participants !== undefined && participants > bus.capacity)
        reasons.push("CAPACITY_INSUFFICIENT");
      const overlapping = await slots
        .where("busId", "==", busId)
        .where("state", "in", [...BLOCKING_SLOT_STATES])
        .where("occupiedStart", "<", Timestamp.fromDate(occupied.end))
        .where("occupiedEnd", ">", Timestamp.fromDate(occupied.start))
        .get();
      const blocking = overlapping.docs
        .map((doc) => fleetSlotSchema.parse(doc.data()))
        .filter((slot) =>
          overlaps(
            {
              start: slot.occupiedStart.toDate(),
              end: slot.occupiedEnd.toDate(),
            },
            occupied,
          ),
        )
        .filter((slot) =>
          isSlotBlocking(
            { state: slot.state, holdExpiresAt: slot.holdExpiresAt?.toDate() },
            at,
          ),
        );
      if (blocking.length > 0) reasons.push("SCHEDULE_CONFLICT");
      const guard = guardSnap.exists
        ? scheduleGuardSchema.parse(guardSnap.data())
        : null;
      if (
        guard?.activeTrip &&
        guard.activeTrip.plannedOccupiedEnd.toMillis() <= at.getTime()
      ) {
        reasons.push("BUS_ON_OVERRUNNING_TRIP");
      }
      return {
        busId,
        available: reasons.length === 0,
        reasons,
        occupied: {
          start: occupied.start.toISOString(),
          end: occupied.end.toISOString(),
        },
        policyVersionId: active.id,
      };
    },

    /** AD-07 / BR-SCH-10: one month of slots (multi-month slots appear in each month). */
    async calendar(month: string, busId: string | undefined) {
      let query = slots.where("monthKeys", "array-contains", month);
      if (busId) query = query.where("busId", "==", busId);
      const snapshot = await query.get();
      const items = snapshot.docs
        .map((doc) => ({ id: doc.id, slot: fleetSlotSchema.parse(doc.data()) }))
        .filter(({ slot }) => slot.state !== "RELEASED");
      const bookingIds = [
        ...new Set(
          items.flatMap(({ slot }) => (slot.bookingId ? [slot.bookingId] : [])),
        ),
      ];
      const bookingDocs = bookingIds.length
        ? await firestore.getAll(
            ...bookingIds.map((id) =>
              firestore.collection(COLLECTIONS.bookings).doc(id),
            ),
          )
        : [];
      const bookingById = new Map(
        bookingDocs
          .filter((d) => d.exists)
          .map((d) => [d.id, bookingSchema.parse(d.data())]),
      );
      const at = now();
      return items
        .map(({ id, slot }) => {
          const booking = slot.bookingId
            ? bookingById.get(slot.bookingId)
            : undefined;
          let display: string = slot.state;
          if (
            slot.state === "HOLD" &&
            slot.holdExpiresAt &&
            slot.holdExpiresAt.toMillis() <= at.getTime()
          ) {
            display = "HOLD_EXPIRED";
          } else if (booking?.status === "IN_PROGRESS") {
            display = "IN_PROGRESS";
          } else if (slot.kind === "MAINTENANCE") {
            display = "MAINTENANCE";
          }
          return {
            slotId: id,
            busId: slot.busId,
            kind: slot.kind,
            state: slot.state,
            display,
            trip: {
              start: slot.trip.start.toDate().toISOString(),
              end: slot.trip.end.toDate().toISOString(),
            },
            occupied: {
              start: slot.occupiedStart.toDate().toISOString(),
              end: slot.occupiedEnd.toDate().toISOString(),
            },
            holdExpiresAt: slot.holdExpiresAt?.toDate().toISOString() ?? null,
            reason: slot.reason,
            booking: booking
              ? {
                  id: slot.bookingId,
                  code: booking.code,
                  status: booking.status,
                  customerName: booking.contactSnapshot.name,
                }
              : null,
          };
        })
        .sort(
          (a, b) =>
            a.occupied.start.localeCompare(b.occupied.start) ||
            a.busId.localeCompare(b.busId),
        );
    },

    /** BR-SCH-08: maintenance uses the same guard + overlap check; it never overrides bookings. */
    async createMaintenance(
      busId: string,
      input: { trip: Interval; reason: string },
      actor: ScheduleActor,
    ) {
      return runDomainTransaction(
        firestore,
        async (tx) => {
          const at = now();
          const busSnap = await tx.get(
            firestore.collection(COLLECTIONS.buses).doc(busId),
          );
          if (!busSnap.exists)
            throw new AppError("NOT_FOUND", "Bus tidak ditemukan");
          if (input.trip.end.getTime() <= at.getTime()) {
            throw new AppError(
              "INVALID_INTERVAL",
              "Periode maintenance sudah lewat",
            );
          }
          const placement = await prepareSlotPlacement(firestore, tx, {
            busId,
            occupied: input.trip,
            now: at,
            correlationId: actor.correlationId,
          });
          const expiries = [];
          for (const stale of placement.staleHolds) {
            if (!stale.data.bookingId) continue;
            const expiry = await prepareExpiry(
              firestore,
              tx,
              stale.data.bookingId,
              at,
            );
            if (expiry) expiries.push(expiry);
          }
          for (const expiry of expiries) expiry.apply(actor.correlationId);
          const ref = placement.commit({
            kind: "MAINTENANCE",
            state: "BLOCKED",
            bookingId: null,
            holdExpiresAt: null,
            reason: input.reason,
            createdBy: actor.uid,
            trip: input.trip,
          });
          writeAudit(
            firestore,
            tx,
            {
              actorUid: actor.uid,
              source: "ADMIN",
              resourceType: "fleetSlot",
              resourceId: ref.id,
              action: "maintenance.create",
              after: {
                busId,
                start: input.trip.start.toISOString(),
                end: input.trip.end.toISOString(),
              },
              reason: input.reason,
              correlationId: actor.correlationId,
            },
            at,
          );
          return { slotId: ref.id };
        },
        { maxAttempts: 10 },
      );
    },

    /** BR-SCH-09: ending maintenance releases (never deletes) the block, with audit. */
    async releaseMaintenance(
      busId: string,
      slotId: string,
      reason: string,
      actor: ScheduleActor,
    ) {
      return runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const ref = slots.doc(slotId);
        const snapshot = await tx.get(ref);
        const slot = snapshot.exists
          ? fleetSlotSchema.parse(snapshot.data())
          : null;
        if (!slot || slot.kind !== "MAINTENANCE" || slot.busId !== busId) {
          throw new AppError("NOT_FOUND", "Maintenance tidak ditemukan");
        }
        if (slot.state === "RELEASED") return { slotId, alreadyReleased: true };
        const guard = await readScheduleGuard(firestore, tx, busId);
        releaseSlot(tx, ref, slot, "MAINTENANCE_ENDED", at);
        bumpScheduleGuard(tx, guard, at, actor.correlationId);
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "fleetSlot",
            resourceId: slotId,
            action: "maintenance.release",
            before: { state: "BLOCKED" },
            after: { state: "RELEASED" },
            reason,
            correlationId: actor.correlationId,
          },
          at,
        );
        return { slotId, alreadyReleased: false };
      });
    },
  };
}
