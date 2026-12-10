import {
  FieldPath,
  Timestamp,
  type Firestore,
  type Query,
} from "firebase-admin/firestore";
import { assertExpectedVersion } from "../../common/concurrency.js";
import { AppError } from "../../common/errors.js";
import { toWibDate } from "../../common/wib-time.js";
import {
  COLLECTIONS,
  generateBookingCode,
  invoiceDocId,
  SUBCOLLECTIONS,
} from "../../db/collections.js";
import {
  bookingHistorySchema,
  bookingSchema,
  invoiceSchema,
  userSchema,
  type BookingDoc,
} from "../../db/schemas/index.js";
import {
  checkIdempotency,
  prepareUniqueKey,
  runDomainTransaction,
} from "../../db/transaction.js";
import {
  bumpScheduleGuard,
  prepareSlotPlacement,
  readScheduleGuard,
} from "../scheduling/schedule-guard.js";
import { writeAudit } from "../security/audit.js";
import { decodeCursor, encodeCursor } from "../security/pagination.js";
import { evaluateBooking, toQuoteDto } from "./booking-evaluation.js";
import type {
  AdminBookingFilter,
  QuoteInput,
  SubmitBookingInput,
} from "./booking.schemas.js";
import {
  closeInvoice,
  isHoldLapsed,
  prepareExpiry,
  readBookingBundle,
  releaseSlot,
  writeTransition,
} from "./lifecycle.js";

// Housekeeping window for idempotency records (TTL is not a business state).
const IDEMPOTENCY_TTL_HOURS = 24;
const BOOKING_CODE_ATTEMPTS = 3;

export interface BookingActor {
  uid: string;
  role: "CUSTOMER" | "ADMIN";
  correlationId: string;
}

const sourceOf = (actor: BookingActor) =>
  (actor.role === "ADMIN" ? "ADMIN" : "CUSTOMER") as "ADMIN" | "CUSTOMER";

export function createBookingService(firestore: Firestore, now: () => Date) {
  const bookings = firestore.collection(COLLECTIONS.bookings);

  async function loadBooking(id: string) {
    const snapshot = await bookings.doc(id).get();
    if (!snapshot.exists)
      throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
    return bookingSchema.parse(snapshot.data());
  }

  /** Writes the expiry and commits it; used by the sweep and when a writer meets a lapsed hold. */
  async function expireBooking(bookingId: string, correlationId: string) {
    return runDomainTransaction(firestore, async (tx) => {
      const at = now();
      const expiry = await prepareExpiry(firestore, tx, bookingId, at);
      if (!expiry) return false;
      const guard = await readScheduleGuard(
        firestore,
        tx,
        expiry.bundle.booking.busId,
      );
      expiry.apply(correlationId);
      bumpScheduleGuard(tx, guard, at, correlationId);
      return true;
    });
  }

  return {
    /** Indicative price; reserves nothing (BR-BKG quote rule). */
    async quote(input: QuoteInput) {
      const evaluation = await evaluateBooking(
        firestore,
        (ref) => ref.get(),
        input,
        now(),
      );
      return toQuoteDto(evaluation);
    },

    /**
     * BR-ST-01 / BR-BKG-06: booking AWAITING_DP + snapshots + HOLD slot + DP invoice +
     * history + audit + idempotency record in ONE transaction that also bumps the
     * bus guard, so two parallel submits for overlapping periods always contend.
     */
    async submit(
      customerUid: string,
      input: SubmitBookingInput,
      rawBody: unknown,
      idempotencyKey: string,
      correlationId: string,
    ) {
      return runDomainTransaction(
        firestore,
        async (tx) => {
          const at = now();
          const idem = await checkIdempotency(firestore, tx, {
            uid: customerUid,
            action: "booking.submit",
            key: idempotencyKey,
            payload: rawBody,
            now: at,
            ttlHours: IDEMPOTENCY_TTL_HOURS,
          });
          if (idem.status === "replay") {
            const stored = await tx.get(firestore.doc(idem.resultRef));
            return {
              id: stored.id,
              booking: bookingSchema.parse(stored.data()),
              replayed: true,
            };
          }

          const userSnap = await tx.get(
            firestore.collection(COLLECTIONS.users).doc(customerUid),
          );
          const user = userSchema.parse(userSnap.data());
          const evaluation = await evaluateBooking(
            firestore,
            (ref) => tx.get(ref),
            input,
            at,
          );
          const quote = toQuoteDto(evaluation);
          if (
            evaluation.policyVersionId !== input.expected.policyVersionId ||
            evaluation.pricing.tariffVersion !== input.expected.tariffVersion
          ) {
            throw new AppError(
              "RESOURCE_CHANGED",
              "Tarif atau kebijakan berubah, setujui ringkasan baru",
              { quote },
            );
          }
          if (quote.total !== input.expected.total) {
            throw new AppError(
              "PRICE_CHANGED",
              "Harga berubah, setujui ringkasan baru",
              { quote },
            );
          }

          const bookingRef = bookings.doc();
          const placement = await prepareSlotPlacement(firestore, tx, {
            busId: input.busId,
            occupied: evaluation.occupied,
            now: at,
            correlationId,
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
          // D4: random code, uniqueness claimed in this transaction.
          let code = "";
          let claimCode: () => void = () => {};
          for (let attempt = 1; ; attempt += 1) {
            code = generateBookingCode(at);
            try {
              claimCode = await prepareUniqueKey(firestore, tx, {
                kind: "bookingCode",
                value: code,
                ownerPath: bookingRef.path,
                now: at,
              });
              break;
            } catch (error) {
              if (
                !(
                  error instanceof AppError && error.code === "DUPLICATE_KEY"
                ) ||
                attempt >= BOOKING_CODE_ATTEMPTS
              )
                throw error;
            }
          }

          // ---- write phase ----
          for (const expiry of expiries) expiry.apply(correlationId);
          const holdExpiresAt = Timestamp.fromDate(evaluation.holdExpiresAt);
          const slotRef = placement.commit({
            kind: "BOOKING",
            state: "HOLD",
            bookingId: bookingRef.id,
            holdExpiresAt,
            reason: null,
            createdBy: customerUid,
            trip: evaluation.trip,
          });
          const stamp = Timestamp.fromDate(at);
          const p = evaluation.pricing;
          const { policy } = evaluation;
          const booking = bookingSchema.parse({
            code,
            customerUid,
            status: "AWAITING_DP",
            version: 1,
            submittedAt: stamp,
            submittedWibDate: toWibDate(at),
            trip: {
              start: Timestamp.fromDate(evaluation.trip.start),
              end: Timestamp.fromDate(evaluation.trip.end),
            },
            participants: input.participants,
            pickup: input.pickup,
            destination: input.destination,
            notes: input.notes,
            busId: input.busId,
            slotId: slotRef.id,
            holdExpiresAt,
            balanceDueAt: Timestamp.fromDate(evaluation.balanceDueAt),
            contactSnapshot: {
              schemaVersion: 1,
              name: input.contact?.name ?? user.name,
              phone: input.contact?.phone ?? user.phone,
              email: user.email,
              institution: input.contact
                ? input.contact.institution
                : user.institution,
            },
            catalogSnapshot: {
              schemaVersion: 1,
              categoryId: evaluation.category.id,
              categoryName: evaluation.category.name,
              packageId: input.packageId,
              packageName: evaluation.pkg.name,
              routeScope: evaluation.pkg.routeScope,
              inclusions: evaluation.pkg.inclusions,
            },
            busSnapshot: {
              schemaVersion: 1,
              busId: input.busId,
              code: evaluation.bus.code,
              name: evaluation.bus.name,
              type: evaluation.bus.type,
              capacity: evaluation.bus.capacity,
              facilities: evaluation.bus.facilities,
              photoKey: evaluation.bus.photos[0]?.storageKey ?? null,
            },
            pricingSnapshot: {
              schemaVersion: 1,
              tariffId: p.tariffId,
              tariffVersion: p.tariffVersion,
              dailyRate: p.dailyRate,
              dayCount: p.dayCount,
              dayCountingMode: p.dayCountingMode,
              lines: p.lines,
              subtotalBus: p.subtotalBus,
              feesTotal: p.feesTotal,
              total: p.total,
              dpAmount: p.dpAmount,
              balanceAmount: p.balanceAmount,
            },
            policySnapshot: {
              schemaVersion: 1,
              policyVersionId: evaluation.policyVersionId,
              holdMinutes: policy.holdMinutes,
              bufferBeforeMinutes: policy.bufferBeforeMinutes,
              bufferAfterMinutes: policy.bufferAfterMinutes,
              minLeadTimeHours: policy.minLeadTimeHours,
              dpRule: policy.dpRule,
              balanceDueRule: policy.balanceDueRule,
              cancellationRule: policy.cancellationRule,
              dayCountingMode: policy.dayCountingMode,
            },
            paymentSummary: {
              status: "UNPAID",
              obligation: p.total,
              receivedVerified: 0,
              refundVerified: 0,
              appliedNet: 0,
              outstanding: p.total,
              unapplied: 0,
              hasOpenReconciliation: false,
            },
            actualStart: null,
            actualEnd: null,
            cancellation: null,
            tracking: null,
            createdAt: stamp,
            updatedAt: stamp,
          });
          tx.create(bookingRef, booking);
          tx.create(
            bookingRef.collection(SUBCOLLECTIONS.bookingHistory).doc("1"),
            bookingHistorySchema.parse({
              fromStatus: null,
              toStatus: "AWAITING_DP",
              actorUid: customerUid,
              source: "CUSTOMER",
              reason: null,
              correlationId,
              at: stamp,
            }),
          );
          tx.create(
            firestore
              .collection(COLLECTIONS.invoices)
              .doc(invoiceDocId(bookingRef.id, "DP")),
            invoiceSchema.parse({
              bookingId: bookingRef.id,
              customerUid,
              code: `INV-${code}-DP`,
              kind: "DP",
              amount: p.dpAmount,
              status: "OPEN",
              dueAt: holdExpiresAt,
              attemptCount: 0,
              activeAttemptId: null,
              paidAt: null,
              closedAt: null,
              createdAt: stamp,
              updatedAt: stamp,
              version: 1,
            }),
          );
          claimCode();
          idem.record(bookingRef.path);
          writeAudit(
            firestore,
            tx,
            {
              actorUid: customerUid,
              source: "CUSTOMER",
              resourceType: "booking",
              resourceId: bookingRef.id,
              action: "booking.submit",
              after: {
                code,
                busId: input.busId,
                total: p.total,
                dpAmount: p.dpAmount,
                slotId: slotRef.id,
              },
              correlationId,
            },
            at,
          );
          return { id: bookingRef.id, booking, replayed: false };
        },
        // Contended submits on one bus retry; exhaustion becomes 503, never a fake conflict.
        { maxAttempts: 10 },
      );
    },

    /**
     * BR-ST-04: AWAITING_DP → CANCELLED (release hold, void DP invoice). After DP the
     * rules are DEC-06, so it is refused rather than guessed. A lapsed hold expires instead.
     */
    async cancel(
      bookingId: string,
      input: { expectedVersion: number; reason: string },
      actor: BookingActor,
    ) {
      const result = await runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const ref = bookings.doc(bookingId);
        const snapshot = await tx.get(ref);
        const booking = snapshot.exists
          ? bookingSchema.parse(snapshot.data())
          : null;
        if (
          !booking ||
          (actor.role === "CUSTOMER" && booking.customerUid !== actor.uid)
        ) {
          throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
        }
        if (booking.status === "CANCELLED") return { booking, expired: false };
        assertExpectedVersion(booking.version, input.expectedVersion);
        if (booking.status === "CONFIRMED") {
          throw new AppError(
            "POLICY_NOT_CONFIGURED",
            "Pembatalan setelah DP menunggu kebijakan PO (DEC-06)",
          );
        }
        if (booking.status !== "AWAITING_DP") {
          throw new AppError(
            "INVALID_TRANSITION",
            "Booking dengan status ini tidak dapat dibatalkan",
            { status: booking.status },
          );
        }
        const bundle = await readBookingBundle(firestore, tx, ref, booking);
        const guard = await readScheduleGuard(firestore, tx, booking.busId);
        if (isHoldLapsed(booking, at)) {
          const expiry = await prepareExpiry(firestore, tx, bookingId, at);
          expiry?.apply(actor.correlationId);
          bumpScheduleGuard(tx, guard, at, actor.correlationId);
          return { booking, expired: true };
        }
        const next = writeTransition(tx, {
          ref,
          current: booking,
          to: "CANCELLED",
          actor: {
            uid: actor.uid,
            source: sourceOf(actor),
            correlationId: actor.correlationId,
          },
          at,
          reason: input.reason,
          patch: {
            cancellation: {
              byUid: actor.uid,
              source: sourceOf(actor),
              reason: input.reason,
              at: Timestamp.fromDate(at),
            },
          },
        });
        if (bundle.slot.state === "HOLD")
          releaseSlot(tx, bundle.slotRef, bundle.slot, "CANCELLED", at);
        if (bundle.invoice)
          closeInvoice(tx, bundle.invoiceRef, bundle.invoice, "VOID", at);
        bumpScheduleGuard(tx, guard, at, actor.correlationId);
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: sourceOf(actor),
            resourceType: "booking",
            resourceId: bookingId,
            action: "booking.cancel",
            before: { status: booking.status },
            after: { status: "CANCELLED" },
            reason: input.reason,
            correlationId: actor.correlationId,
          },
          at,
        );
        return { booking: next, expired: false };
      });
      // The expiry is committed first, then the caller learns the hold had lapsed.
      if (result.expired)
        throw new AppError(
          "HOLD_EXPIRED",
          "Batas pembayaran DP sudah lewat; booking kedaluwarsa",
        );
      return result.booking;
    },

    expireBooking,

    /** BR-SCH-05 job: persists lapsed holds; safe to run concurrently with any writer. */
    async sweepExpiredHolds(limit: number, correlationId: string) {
      const snapshot = await firestore
        .collection(COLLECTIONS.fleetSlots)
        .where("state", "==", "HOLD")
        .where("holdExpiresAt", "<=", Timestamp.fromDate(now()))
        .limit(limit)
        .get();
      let expired = 0;
      for (const doc of snapshot.docs) {
        const bookingId = doc.get("bookingId") as string | null;
        if (bookingId && (await expireBooking(bookingId, correlationId)))
          expired += 1;
      }
      return { scanned: snapshot.size, expired };
    },

    /** BR-ST-06: admin starts a CONFIRMED trip. Balance must be fully paid (strict until DEC-06). */
    async startTrip(
      bookingId: string,
      expectedVersion: number,
      actor: BookingActor,
    ) {
      return runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const ref = bookings.doc(bookingId);
        const snapshot = await tx.get(ref);
        if (!snapshot.exists)
          throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
        const booking = bookingSchema.parse(snapshot.data());
        assertExpectedVersion(booking.version, expectedVersion);
        const refuse = (reason: string, message: string) =>
          new AppError("INVALID_TRANSITION", message, { reason });
        if (booking.status !== "CONFIRMED")
          throw refuse("STATUS", "Hanya booking CONFIRMED yang dapat dimulai");
        if (booking.paymentSummary.status !== "PAID")
          throw refuse("BALANCE_UNPAID", "Pelunasan belum diterima");
        const bundle = await readBookingBundle(firestore, tx, ref, booking);
        const guard = await readScheduleGuard(firestore, tx, booking.busId);
        if (bundle.slot.state !== "ALLOCATED")
          throw refuse("SLOT_NOT_ALLOCATED", "Alokasi bus tidak sah");
        if (at.getTime() < bundle.slot.occupiedStart.toMillis())
          throw refuse("TOO_EARLY", "Belum waktunya berangkat");
        if (guard.data.activeTrip)
          throw refuse("BUS_ON_TRIP", "Bus masih dalam perjalanan lain");
        const next = writeTransition(tx, {
          ref,
          current: booking,
          to: "IN_PROGRESS",
          actor: {
            uid: actor.uid,
            source: "ADMIN",
            correlationId: actor.correlationId,
          },
          at,
          patch: { actualStart: Timestamp.fromDate(at) },
        });
        bumpScheduleGuard(tx, guard, at, actor.correlationId, {
          activeTrip: {
            bookingId,
            slotId: booking.slotId,
            startedAt: Timestamp.fromDate(at),
            plannedOccupiedEnd: bundle.slot.occupiedEnd,
          },
        });
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "booking",
            resourceId: bookingId,
            action: "booking.start",
            before: { status: booking.status },
            after: { status: "IN_PROGRESS" },
            correlationId: actor.correlationId,
          },
          at,
        );
        return next;
      });
    },

    /** BR-ST-07: IN_PROGRESS → COMPLETED; frees the bus (guard.activeTrip) and closes the slot. */
    async completeTrip(
      bookingId: string,
      expectedVersion: number,
      actor: BookingActor,
    ) {
      return runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const ref = bookings.doc(bookingId);
        const snapshot = await tx.get(ref);
        if (!snapshot.exists)
          throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
        const booking = bookingSchema.parse(snapshot.data());
        assertExpectedVersion(booking.version, expectedVersion);
        if (booking.status !== "IN_PROGRESS") {
          throw new AppError(
            "INVALID_TRANSITION",
            "Hanya perjalanan IN_PROGRESS yang dapat diselesaikan",
            { reason: "STATUS" },
          );
        }
        const bundle = await readBookingBundle(firestore, tx, ref, booking);
        const guard = await readScheduleGuard(firestore, tx, booking.busId);
        const next = writeTransition(tx, {
          ref,
          current: booking,
          to: "COMPLETED",
          actor: {
            uid: actor.uid,
            source: "ADMIN",
            correlationId: actor.correlationId,
          },
          at,
          patch: { actualEnd: Timestamp.fromDate(at) },
        });
        const stamp = Timestamp.fromDate(at);
        tx.update(bundle.slotRef, {
          state: "COMPLETED",
          updatedAt: stamp,
          version: bundle.slot.version + 1,
        });
        bumpScheduleGuard(tx, guard, at, actor.correlationId, {
          activeTrip:
            guard.data.activeTrip?.bookingId === bookingId
              ? null
              : guard.data.activeTrip,
        });
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "booking",
            resourceId: bookingId,
            action: "booking.complete",
            before: { status: booking.status },
            after: { status: "COMPLETED" },
            correlationId: actor.correlationId,
          },
          at,
        );
        return next;
      });
    },

    // ---------------- queries (no mutation, arch §6) ----------------
    async getOwned(bookingId: string, uid: string) {
      const booking = await loadBooking(bookingId).catch(() => null);
      // 404 for someone else's booking too, so IDs cannot be probed (IDOR).
      if (!booking || booking.customerUid !== uid)
        throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
      return booking;
    },

    getAny: loadBooking,

    async history(bookingId: string) {
      const snapshot = await bookings
        .doc(bookingId)
        .collection(SUBCOLLECTIONS.bookingHistory)
        .get();
      return snapshot.docs
        .map((doc) => bookingHistorySchema.parse(doc.data()))
        .sort((a, b) => a.at.toMillis() - b.at.toMillis());
    },

    async invoices(bookingId: string) {
      const refs = (["DP", "BALANCE"] as const).map((kind) =>
        firestore
          .collection(COLLECTIONS.invoices)
          .doc(invoiceDocId(bookingId, kind)),
      );
      const docs = await firestore.getAll(...refs);
      return docs
        .filter((d) => d.exists)
        .map((d) => ({ id: d.id, invoice: invoiceSchema.parse(d.data()) }));
    },

    async listOwn(uid: string, page: { limit: number; cursor?: string }) {
      return paginate(
        bookings.where("customerUid", "==", uid),
        "submittedAt",
        `own:${uid}`,
        page,
      );
    },

    async listAdmin(filter: AdminBookingFilter) {
      if (filter.code) {
        const snapshot = await bookings
          .where("code", "==", filter.code)
          .limit(1)
          .get();
        return {
          items: snapshot.docs.map((d) => ({
            id: d.id,
            booking: bookingSchema.parse(d.data()),
          })),
          nextCursor: null,
        };
      }
      if (filter.busId) {
        return paginate(
          bookings.where("busId", "==", filter.busId),
          "trip.start",
          `bus:${filter.busId}`,
          filter,
        );
      }
      if (filter.status) {
        return paginate(
          bookings.where("status", "==", filter.status),
          "submittedAt",
          `status:${filter.status}`,
          filter,
        );
      }
      if (filter.paymentStatus) {
        return paginate(
          bookings.where("paymentSummary.status", "==", filter.paymentStatus),
          "submittedAt",
          `pay:${filter.paymentStatus}`,
          filter,
        );
      }
      return paginate(bookings, "submittedAt", "all", filter);
    },
  };
}

/** Newest first with a (timestamp, id) cursor so equal timestamps page stably. */
async function paginate(
  base: Query,
  field: "submittedAt" | "trip.start",
  mode: string,
  page: { limit: number; cursor?: string },
) {
  let query = base
    .orderBy(field, "desc")
    .orderBy(FieldPath.documentId(), "desc");
  if (page.cursor) {
    const cursor = decodeCursor(page.cursor, mode);
    query = query.startAfter(
      Timestamp.fromMillis(Number(cursor.value)),
      cursor.id,
    );
  }
  const snapshot = await query.limit(page.limit + 1).get();
  const docs = snapshot.docs.slice(0, page.limit);
  const items = docs.map((d) => ({
    id: d.id,
    booking: bookingSchema.parse(d.data()) as BookingDoc,
  }));
  const last = docs.at(-1);
  const nextCursor =
    snapshot.docs.length > page.limit && last
      ? encodeCursor({
          mode,
          value: String((last.get(field) as Timestamp).toMillis()),
          id: last.id,
        })
      : null;
  return { items, nextCursor };
}
