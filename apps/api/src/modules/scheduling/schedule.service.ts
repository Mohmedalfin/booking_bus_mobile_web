import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { assertInterval, type Interval } from "../../common/wib-time.js";
import { COLLECTIONS } from "../../db/collections.js";
import {
  bookingSchema,
  busDaySchema,
  busSchema,
  maintenanceSchema,
  scheduleGuardSchema,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import {
  checkTiming,
  loadActivePolicy,
} from "../bookings/booking-evaluation.js";
import { prepareExpiry } from "../bookings/lifecycle.js";
import { writeAudit } from "../security/audit.js";
import { isDayBlocking } from "./interval.js";
import {
  bumpScheduleGuard,
  datesFor,
  deleteOwnedDays,
  prepareDayPlacement,
  readBusDays,
  readScheduleGuard,
} from "./schedule-guard.js";

export interface ScheduleActor {
  uid: string;
  correlationId: string;
}

export function createScheduleService(firestore: Firestore, now: () => Date) {
  const busDays = firestore.collection(COLLECTIONS.busDays);
  const maintenanceCol = firestore.collection(COLLECTIONS.maintenance);

  return {
    /**
     * FR-M06-01 / BR-SCH-02: indicative availability with the same per-day rule and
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
      const days = await readBusDays(
        firestore,
        (refs) => firestore.getAll(...refs),
        busId,
        datesFor(occupied),
      );
      const blocking = days.filter((day) =>
        isDayBlocking(
          {
            state: day.data.state,
            holdExpiresAt: day.data.holdExpiresAt?.toDate(),
          },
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

    /** AD-07 / BR-SCH-10: one WIB month of busDays, one entry per bus per date. */
    async calendar(month: string, busId: string | undefined) {
      let query = busDays.where("monthKey", "==", month);
      if (busId) query = query.where("busId", "==", busId);
      const snapshot = await query.get();
      const items = snapshot.docs.map((doc) => ({
        id: doc.id,
        day: busDaySchema.parse(doc.data()),
      }));
      const bookingIds = [
        ...new Set(
          items.flatMap(({ day }) => (day.bookingId ? [day.bookingId] : [])),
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
        .map(({ id, day }) => {
          const booking = day.bookingId
            ? bookingById.get(day.bookingId)
            : undefined;
          let display: string = day.state;
          if (
            day.state === "HOLD" &&
            day.holdExpiresAt &&
            day.holdExpiresAt.toMillis() <= at.getTime()
          ) {
            display = "HOLD_EXPIRED";
          } else if (booking?.status === "IN_PROGRESS") {
            display = "IN_PROGRESS";
          } else if (day.kind === "MAINTENANCE") {
            display = "MAINTENANCE";
          }
          return {
            busDayId: id,
            busId: day.busId,
            date: day.date,
            kind: day.kind,
            state: day.state,
            display,
            maintenanceId: day.maintenanceId,
            holdExpiresAt: day.holdExpiresAt?.toDate().toISOString() ?? null,
            reason: day.reason,
            booking: booking
              ? {
                  id: day.bookingId,
                  code: booking.code,
                  status: booking.status,
                  customerName: booking.contactSnapshot.name,
                }
              : null,
          };
        })
        .sort(
          (a, b) =>
            a.date.localeCompare(b.date) || a.busId.localeCompare(b.busId),
        );
    },

    /** BR-SCH-08: maintenance uses the same guard + per-day check; it never overrides bookings. */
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
          const placement = await prepareDayPlacement(firestore, tx, {
            busId,
            occupied: input.trip,
            now: at,
            correlationId: actor.correlationId,
          });
          const expiries = [];
          for (const staleBookingId of placement.staleBookingIds) {
            const expiry = await prepareExpiry(
              firestore,
              tx,
              staleBookingId,
              at,
            );
            if (expiry) expiries.push(expiry);
          }
          for (const expiry of expiries) expiry.apply(actor.correlationId);
          const maintenanceRef = maintenanceCol.doc();
          const dayIds = placement.commit({
            kind: "MAINTENANCE",
            state: "BLOCKED",
            bookingId: null,
            maintenanceId: maintenanceRef.id,
            holdExpiresAt: null,
            reason: input.reason,
            createdBy: actor.uid,
          });
          const stamp = Timestamp.fromDate(at);
          tx.create(
            maintenanceRef,
            maintenanceSchema.parse({
              busId,
              period: {
                start: Timestamp.fromDate(input.trip.start),
                end: Timestamp.fromDate(input.trip.end),
              },
              dayIds,
              reason: input.reason,
              status: "ACTIVE",
              endedAt: null,
              endedBy: null,
              endReason: null,
              createdBy: actor.uid,
              createdAt: stamp,
              updatedAt: stamp,
              version: 1,
            }),
          );
          writeAudit(
            firestore,
            tx,
            {
              actorUid: actor.uid,
              source: "ADMIN",
              resourceType: "maintenance",
              resourceId: maintenanceRef.id,
              action: "maintenance.create",
              after: {
                busId,
                start: input.trip.start.toISOString(),
                end: input.trip.end.toISOString(),
                days: dayIds.length,
              },
              reason: input.reason,
              correlationId: actor.correlationId,
            },
            at,
          );
          return { maintenanceId: maintenanceRef.id };
        },
        { maxAttempts: 10 },
      );
    },

    /**
     * BR-SCH-09: ending maintenance frees its busDays and keeps the maintenance record
     * (status ENDED) plus the audit row as history.
     */
    async releaseMaintenance(
      busId: string,
      maintenanceId: string,
      reason: string,
      actor: ScheduleActor,
    ) {
      return runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const ref = maintenanceCol.doc(maintenanceId);
        const snapshot = await tx.get(ref);
        const maintenance = snapshot.exists
          ? maintenanceSchema.parse(snapshot.data())
          : null;
        if (!maintenance || maintenance.busId !== busId) {
          throw new AppError("NOT_FOUND", "Maintenance tidak ditemukan");
        }
        if (maintenance.status === "ENDED")
          return { maintenanceId, alreadyReleased: true };
        const guard = await readScheduleGuard(firestore, tx, busId);
        const dayRefs = maintenance.dayIds.map((id) => busDays.doc(id));
        const daySnaps = await tx.getAll(...dayRefs);
        const days = daySnaps.flatMap((snap, index) =>
          snap.exists
            ? [{ ref: dayRefs[index]!, data: busDaySchema.parse(snap.data()) }]
            : [],
        );
        deleteOwnedDays(tx, days, { maintenanceId }, ["BLOCKED"]);
        const stamp = Timestamp.fromDate(at);
        tx.set(
          ref,
          maintenanceSchema.parse({
            ...maintenance,
            status: "ENDED",
            endedAt: stamp,
            endedBy: actor.uid,
            endReason: reason,
            updatedAt: stamp,
            version: maintenance.version + 1,
          }),
        );
        bumpScheduleGuard(tx, guard, at, actor.correlationId);
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "maintenance",
            resourceId: maintenanceId,
            action: "maintenance.release",
            before: { status: "ACTIVE" },
            after: { status: "ENDED" },
            reason,
            correlationId: actor.correlationId,
          },
          at,
        );
        return { maintenanceId, alreadyReleased: false };
      });
    },
  };
}
