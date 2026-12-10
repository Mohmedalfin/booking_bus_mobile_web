import {
  Timestamp,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import {
  COLLECTIONS,
  invoiceDocId,
  SUBCOLLECTIONS,
} from "../../db/collections.js";
import {
  bookingHistorySchema,
  bookingSchema,
  fleetSlotSchema,
  invoiceSchema,
  type BookingDoc,
  type FleetSlotDoc,
} from "../../db/schemas/index.js";
import type { z } from "zod";

export type InvoiceDoc = z.infer<typeof invoiceSchema>;
type Source = "CUSTOMER" | "ADMIN" | "SYSTEM" | "PROVIDER";

export interface TransitionActor {
  uid: string | null;
  source: Source;
  correlationId: string;
}

/**
 * BR-ST-09: every status change bumps the booking version and writes history with
 * the version as its ID, so a retried transaction can never duplicate history.
 */
export function writeTransition(
  tx: Transaction,
  input: {
    ref: DocumentReference;
    current: BookingDoc;
    to: BookingDoc["status"];
    actor: TransitionActor;
    at: Date;
    reason?: string | null;
    patch?: Partial<BookingDoc>;
  },
): BookingDoc {
  const stamp = Timestamp.fromDate(input.at);
  const next = bookingSchema.parse({
    ...input.current,
    ...input.patch,
    status: input.to,
    version: input.current.version + 1,
    updatedAt: stamp,
  });
  tx.set(input.ref, next);
  tx.create(
    input.ref
      .collection(SUBCOLLECTIONS.bookingHistory)
      .doc(String(next.version)),
    bookingHistorySchema.parse({
      fromStatus: input.current.status,
      toStatus: input.to,
      actorUid: input.actor.uid,
      source: input.actor.source,
      reason: input.reason ?? null,
      correlationId: input.actor.correlationId,
      at: stamp,
    }),
  );
  return next;
}

export function releaseSlot(
  tx: Transaction,
  ref: DocumentReference,
  slot: FleetSlotDoc,
  reason: NonNullable<FleetSlotDoc["releaseReason"]>,
  at: Date,
) {
  const stamp = Timestamp.fromDate(at);
  tx.set(
    ref,
    fleetSlotSchema.parse({
      ...slot,
      state: "RELEASED",
      releasedAt: stamp,
      releaseReason: reason,
      updatedAt: stamp,
      version: slot.version + 1,
    }),
  );
}

export function closeInvoice(
  tx: Transaction,
  ref: DocumentReference,
  invoice: InvoiceDoc,
  status: "EXPIRED" | "VOID",
  at: Date,
) {
  if (invoice.status !== "OPEN") return;
  const stamp = Timestamp.fromDate(at);
  tx.set(
    ref,
    invoiceSchema.parse({
      ...invoice,
      status,
      activeAttemptId: null,
      closedAt: stamp,
      updatedAt: stamp,
      version: invoice.version + 1,
    }),
  );
}

export interface BookingBundle {
  ref: DocumentReference;
  booking: BookingDoc;
  slotRef: DocumentReference;
  slot: FleetSlotDoc;
  invoiceRef: DocumentReference;
  invoice: InvoiceDoc | null;
}

/** Read phase shared by cancel/expiry/start/complete: booking + its slot + DP invoice. */
export async function readBookingBundle(
  firestore: Firestore,
  tx: Transaction,
  ref: DocumentReference,
  booking: BookingDoc,
): Promise<BookingBundle> {
  const slotRef = firestore
    .collection(COLLECTIONS.fleetSlots)
    .doc(booking.slotId);
  const invoiceRef = firestore
    .collection(COLLECTIONS.invoices)
    .doc(invoiceDocId(ref.id, "DP"));
  const [slotSnap, invoiceSnap] = await Promise.all([
    tx.get(slotRef),
    tx.get(invoiceRef),
  ]);
  if (!slotSnap.exists)
    throw new Error(`Slot ${booking.slotId} missing for booking ${ref.id}`);
  return {
    ref,
    booking,
    slotRef,
    slot: fleetSlotSchema.parse(slotSnap.data()),
    invoiceRef,
    invoice: invoiceSnap.exists
      ? invoiceSchema.parse(invoiceSnap.data())
      : null,
  };
}

export const isHoldLapsed = (booking: BookingDoc, now: Date) =>
  booking.status === "AWAITING_DP" &&
  booking.holdExpiresAt.toMillis() <= now.getTime();

/**
 * Read phase of BR-ST-03 for one booking. Returns the write phase, or null when the
 * booking is not (or no longer) an expired hold. The caller bumps the bus guard.
 */
export async function prepareExpiry(
  firestore: Firestore,
  tx: Transaction,
  bookingId: string,
  now: Date,
) {
  const ref = firestore.collection(COLLECTIONS.bookings).doc(bookingId);
  const snapshot = await tx.get(ref);
  if (!snapshot.exists) return null;
  const booking = bookingSchema.parse(snapshot.data());
  if (!isHoldLapsed(booking, now)) return null;
  const bundle = await readBookingBundle(firestore, tx, ref, booking);
  return {
    bundle,
    apply(correlationId: string) {
      writeTransition(tx, {
        ref,
        current: booking,
        to: "EXPIRED",
        actor: { uid: null, source: "SYSTEM", correlationId },
        at: now,
        reason: "Batas pembayaran DP terlewati",
      });
      if (bundle.slot.state === "HOLD")
        releaseSlot(tx, bundle.slotRef, bundle.slot, "EXPIRED", now);
      if (bundle.invoice)
        closeInvoice(tx, bundle.invoiceRef, bundle.invoice, "EXPIRED", now);
    },
  };
}
