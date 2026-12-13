import { FieldPath, Timestamp, type Firestore } from "firebase-admin/firestore";
import { assertExpectedVersion } from "../../common/concurrency.js";
import { AppError } from "../../common/errors.js";
import { logger } from "../../common/logger.js";
import { toWibDate } from "../../common/wib-time.js";
import {
  COLLECTIONS,
  invoiceDocId,
  manualReceiptDocId,
  reconciliationCaseDocId,
} from "../../db/collections.js";
import {
  MAX_PROOFS_PER_INVOICE,
  bookingSchema,
  busDaySchema,
  invoiceSchema,
  paymentProofSchema,
  paymentReceiptSchema,
  reconciliationCaseSchema,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import type { ProofStorage } from "../../integrations/storage/proof-storage.js";
import {
  closeInvoice,
  readBookingBundle,
  writeTransition,
} from "../bookings/lifecycle.js";
import {
  bumpScheduleGuard,
  deleteOwnedDays,
  readScheduleGuard,
} from "../scheduling/schedule-guard.js";
import { writeAudit } from "../security/audit.js";
import { decodeCursor, encodeCursor } from "../security/pagination.js";
import { applyReceipt, holdUnapplied } from "./ledger.js";
import { inspectProofFile } from "./proof-file.js";
import type { InvoiceKind, ReconciliationCaseDoc } from "./payments.schemas.js";
import type { PaymentActor, PaymentsConfig } from "./payments.service.js";

const MINUTE = 60_000;
type ReasonCode = ReconciliationCaseDoc["reasonCode"];

export interface ProofsConfig {
  storage: ProofStorage | null;
  /** Extra hold minutes granted once per DP upload; 0 = hold is never extended. */
  graceMinutes: number;
}

/**
 * BR-PAY-17 manual transfer: the customer uploads a proof, an admin verifies it against
 * the bank mutation and only then does money enter the ledger (same rules as a gateway
 * receipt). Files sit in a private bucket and are streamed through authorized routes.
 */
export function createProofsService(
  firestore: Firestore,
  now: () => Date,
  payments: PaymentsConfig,
  config: ProofsConfig,
) {
  const proofs = firestore.collection(COLLECTIONS.paymentProofs);
  const invoices = firestore.collection(COLLECTIONS.invoices);
  const bookings = firestore.collection(COLLECTIONS.bookings);
  const receipts = firestore.collection(COLLECTIONS.paymentReceipts);
  const cases = firestore.collection(COLLECTIONS.reconciliationCases);

  function requireManual() {
    if (payments.method !== "manual")
      throw new AppError(
        "PAYMENT_METHOD_DISABLED",
        "Pembayaran manual tidak aktif",
      );
    if (!config.storage)
      throw new AppError(
        "PROVIDER_UNAVAILABLE",
        "Penyimpanan bukti belum dikonfigurasi",
      );
    return config.storage;
  }

  async function loadOwnBooking(bookingId: string, actor: PaymentActor) {
    const snapshot = await bookings.doc(bookingId).get();
    const booking = snapshot.exists
      ? bookingSchema.parse(snapshot.data())
      : null;
    if (
      !booking ||
      (actor.role === "CUSTOMER" && booking.customerUid !== actor.uid)
    )
      throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
    return booking;
  }

  const sortNewest = <T extends { data: { submittedAt: Timestamp } }>(
    items: T[],
  ) =>
    items.sort(
      (a, b) => b.data.submittedAt.toMillis() - a.data.submittedAt.toMillis(),
    );

  return {
    get storageReady() {
      return config.storage !== null;
    },

    async upload(
      bookingId: string,
      kind: InvoiceKind,
      input: {
        bytes: Buffer;
        declaredType: string;
        declaredAmount: number;
        senderName: string | null;
      },
      actor: PaymentActor,
    ) {
      const storage = requireManual();
      const file = inspectProofFile(input.bytes, input.declaredType);
      const bookingRef = bookings.doc(bookingId);
      const invoiceRef = invoices.doc(invoiceDocId(bookingId, kind));
      // Cheap pre-check so a doomed upload never writes bytes.
      const early = await loadOwnBooking(bookingId, actor);
      if (early.customerUid !== actor.uid)
        throw new AppError("NOT_FOUND", "Booking tidak ditemukan");

      const proofRef = proofs.doc();
      const storageKey = `payment-proofs/${bookingId}/${proofRef.id}.${file.extension}`;
      await storage.put(storageKey, input.bytes, file.contentType);
      try {
        return await runDomainTransaction(firestore, async (tx) => {
          const at = now();
          const stamp = Timestamp.fromDate(at);
          const [bookingSnap, invoiceSnap] = await Promise.all([
            tx.get(bookingRef),
            tx.get(invoiceRef),
          ]);
          if (!bookingSnap.exists || !invoiceSnap.exists)
            throw new AppError(
              "INVOICE_NOT_PAYABLE",
              "Invoice tidak ditemukan",
            );
          const booking = bookingSchema.parse(bookingSnap.data());
          const invoice = invoiceSchema.parse(invoiceSnap.data());
          if (booking.customerUid !== actor.uid)
            throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
          if (invoice.status !== "OPEN")
            throw new AppError(
              "INVOICE_NOT_PAYABLE",
              "Invoice tidak dapat dibayar",
              { status: invoice.status },
            );
          if (kind === "DP") {
            if (booking.status !== "AWAITING_DP")
              throw new AppError(
                "INVOICE_NOT_PAYABLE",
                "Booking tidak menunggu DP",
              );
            if (booking.holdExpiresAt.toMillis() - at.getTime() < MINUTE)
              throw new AppError(
                "HOLD_EXPIRED",
                "Batas pembayaran DP sudah lewat",
              );
          } else if (!["CONFIRMED", "IN_PROGRESS"].includes(booking.status)) {
            throw new AppError(
              "INVOICE_NOT_PAYABLE",
              "Booking tidak dalam status pelunasan",
            );
          }
          if (input.declaredAmount !== invoice.amount)
            throw new AppError(
              "PROOF_AMOUNT_MISMATCH",
              "Nominal harus sama persis dengan invoice",
              { expected: invoice.amount },
            );
          if (invoice.activeProofId)
            throw new AppError(
              "PROOF_ALREADY_PENDING",
              "Masih ada bukti yang menunggu verifikasi",
            );
          if (invoice.proofCount >= MAX_PROOFS_PER_INVOICE)
            throw new AppError(
              "PROOF_LIMIT_REACHED",
              "Batas jumlah unggahan bukti tercapai",
            );

          // DP only: keep the bus while the proof is reviewed, but never beyond the grace.
          const extendTo =
            kind === "DP" && config.graceMinutes > 0
              ? Math.max(
                  booking.holdExpiresAt.toMillis(),
                  at.getTime() + config.graceMinutes * MINUTE,
                )
              : null;
          const extend =
            extendTo !== null && extendTo > booking.holdExpiresAt.toMillis();
          const bundle = extend
            ? await readBookingBundle(firestore, tx, bookingRef, booking)
            : null;
          const guard = extend
            ? await readScheduleGuard(firestore, tx, booking.busId)
            : null;

          tx.create(
            proofRef,
            paymentProofSchema.parse({
              bookingId,
              invoiceId: invoiceRef.id,
              customerUid: actor.uid,
              kind,
              declaredAmount: input.declaredAmount,
              senderName: input.senderName,
              storageKey,
              contentType: file.contentType,
              sizeBytes: input.bytes.length,
              sha256: file.sha256,
              status: "PENDING_REVIEW",
              reviewNote: null,
              reviewedBy: null,
              reviewedAt: null,
              verifiedAmount: null,
              receiptId: null,
              submittedAt: stamp,
              createdAt: stamp,
              updatedAt: stamp,
              version: 1,
            }),
          );
          const holdUntil = extend ? Timestamp.fromMillis(extendTo!) : null;
          tx.set(
            invoiceRef,
            invoiceSchema.parse({
              ...invoice,
              activeProofId: proofRef.id,
              proofCount: invoice.proofCount + 1,
              ...(holdUntil ? { dueAt: holdUntil } : {}),
              updatedAt: stamp,
              version: invoice.version + 1,
            }),
          );
          if (holdUntil && bundle && guard) {
            tx.set(
              bookingRef,
              bookingSchema.parse({
                ...booking,
                holdExpiresAt: holdUntil,
                updatedAt: stamp,
                version: booking.version + 1,
              }),
            );
            for (const day of bundle.days) {
              if (day.data.state !== "HOLD") continue;
              tx.set(
                day.ref,
                busDaySchema.parse({
                  ...day.data,
                  holdExpiresAt: holdUntil,
                  updatedAt: stamp,
                  version: day.data.version + 1,
                }),
              );
            }
            bumpScheduleGuard(tx, guard, at, actor.correlationId);
          }
          writeAudit(
            firestore,
            tx,
            {
              actorUid: actor.uid,
              source: "CUSTOMER",
              resourceType: "paymentProof",
              resourceId: proofRef.id,
              action: "payment.proofSubmitted",
              after: { bookingId, kind, amount: input.declaredAmount },
              correlationId: actor.correlationId,
            },
            at,
          );
          return {
            id: proofRef.id,
            proof: paymentProofSchema.parse({
              bookingId,
              invoiceId: invoiceRef.id,
              customerUid: actor.uid,
              kind,
              declaredAmount: input.declaredAmount,
              senderName: input.senderName,
              storageKey,
              contentType: file.contentType,
              sizeBytes: input.bytes.length,
              sha256: file.sha256,
              status: "PENDING_REVIEW",
              reviewNote: null,
              reviewedBy: null,
              reviewedAt: null,
              verifiedAmount: null,
              receiptId: null,
              submittedAt: stamp,
              createdAt: stamp,
              updatedAt: stamp,
              version: 1,
            }),
          };
        });
      } catch (error) {
        await storage.remove(storageKey).catch((cleanupError: unknown) => {
          logger.warn({ err: cleanupError }, "Gagal membersihkan file bukti");
        });
        throw error;
      }
    },

    async listForBooking(bookingId: string, actor: PaymentActor) {
      await loadOwnBooking(bookingId, actor);
      const snapshot = await proofs.where("bookingId", "==", bookingId).get();
      return sortNewest(
        snapshot.docs.map((d) => ({
          id: d.id,
          data: paymentProofSchema.parse(d.data()),
        })),
      );
    },

    async list(filter: {
      status: "PENDING_REVIEW" | "APPROVED" | "REJECTED";
      limit: number;
      cursor?: string;
    }) {
      const mode = `proofs:${filter.status}`;
      let query = proofs
        .where("status", "==", filter.status)
        .orderBy("submittedAt", "desc")
        .orderBy(FieldPath.documentId(), "desc");
      if (filter.cursor) {
        const cursor = decodeCursor(filter.cursor, mode);
        query = query.startAfter(
          Timestamp.fromMillis(Number(cursor.value)),
          cursor.id,
        );
      }
      const snapshot = await query.limit(filter.limit + 1).get();
      const docs = snapshot.docs.slice(0, filter.limit);
      const last = docs.at(-1);
      return {
        items: docs.map((d) => ({
          id: d.id,
          data: paymentProofSchema.parse(d.data()),
        })),
        nextCursor:
          snapshot.docs.length > filter.limit && last
            ? encodeCursor({
                mode,
                value: String(
                  (last.get("submittedAt") as Timestamp).toMillis(),
                ),
                id: last.id,
              })
            : null,
      };
    },

    /** Admin streams the file; customers only through their own booking's proof list. */
    async readFile(proofId: string) {
      const storage = requireManual();
      const snapshot = await proofs.doc(proofId).get();
      if (!snapshot.exists)
        throw new AppError("NOT_FOUND", "Bukti tidak ditemukan");
      const proof = paymentProofSchema.parse(snapshot.data());
      const object = await storage.read(proof.storageKey);
      if (!object)
        throw new AppError("NOT_FOUND", "File bukti tidak ditemukan");
      return { bytes: object.bytes, contentType: proof.contentType };
    },

    async reject(
      proofId: string,
      input: { expectedVersion: number; note: string },
      actor: { uid: string; correlationId: string },
    ) {
      return runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const stamp = Timestamp.fromDate(at);
        const proofRef = proofs.doc(proofId);
        const proofSnap = await tx.get(proofRef);
        if (!proofSnap.exists)
          throw new AppError("NOT_FOUND", "Bukti tidak ditemukan");
        const proof = paymentProofSchema.parse(proofSnap.data());
        assertExpectedVersion(proof.version, input.expectedVersion);
        if (proof.status !== "PENDING_REVIEW")
          throw new AppError("PROOF_NOT_PENDING", "Bukti sudah ditinjau");
        const invoiceRef = invoices.doc(proof.invoiceId);
        const invoice = invoiceSchema.parse((await tx.get(invoiceRef)).data());
        const next = paymentProofSchema.parse({
          ...proof,
          status: "REJECTED",
          reviewNote: input.note,
          reviewedBy: actor.uid,
          reviewedAt: stamp,
          updatedAt: stamp,
          version: proof.version + 1,
        });
        tx.set(proofRef, next);
        if (invoice.activeProofId === proofId)
          tx.set(
            invoiceRef,
            invoiceSchema.parse({
              ...invoice,
              activeProofId: null,
              updatedAt: stamp,
              version: invoice.version + 1,
            }),
          );
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "paymentProof",
            resourceId: proofId,
            action: "payment.proofRejected",
            reason: input.note,
            after: { bookingId: proof.bookingId },
            correlationId: actor.correlationId,
          },
          at,
        );
        return { id: proofId, proof: next };
      });
    },

    /**
     * Admin confirms the transfer. Same decision table as a gateway receipt (BR-PAY-09..15):
     * valid money is applied; anything else is kept unapplied and reconciled, never taking
     * back the bus or reviving a terminal booking.
     */
    async approve(
      proofId: string,
      input: { expectedVersion: number; verifiedAmount: number },
      actor: { uid: string; correlationId: string },
    ) {
      return runDomainTransaction(
        firestore,
        async (tx) => {
          const at = now();
          const stamp = Timestamp.fromDate(at);
          const proofRef = proofs.doc(proofId);
          const proofSnap = await tx.get(proofRef);
          if (!proofSnap.exists)
            throw new AppError("NOT_FOUND", "Bukti tidak ditemukan");
          const proof = paymentProofSchema.parse(proofSnap.data());
          assertExpectedVersion(proof.version, input.expectedVersion);
          if (proof.status !== "PENDING_REVIEW")
            throw new AppError("PROOF_NOT_PENDING", "Bukti sudah ditinjau");

          const invoiceRef = invoices.doc(proof.invoiceId);
          const bookingRef = bookings.doc(proof.bookingId);
          const [invoiceSnap, bookingSnap] = await Promise.all([
            tx.get(invoiceRef),
            tx.get(bookingRef),
          ]);
          const invoice = invoiceSchema.parse(invoiceSnap.data());
          const booking = bookingSchema.parse(bookingSnap.data());
          // BR-PAY-17: the amount must equal the invoice exactly; otherwise the admin rejects.
          if (input.verifiedAmount !== invoice.amount)
            throw new AppError(
              "PROOF_AMOUNT_MISMATCH",
              "Nominal terverifikasi harus sama dengan invoice; tolak bukti dengan catatan",
              { expected: invoice.amount },
            );
          const amount = invoice.amount;
          const isDp = invoice.kind === "DP";
          const bundle = isDp
            ? await readBookingBundle(firestore, tx, bookingRef, booking)
            : null;
          const balanceRef = invoices.doc(
            invoiceDocId(bookingRef.id, "BALANCE"),
          );
          const balanceExists = isDp
            ? (await tx.get(balanceRef)).exists
            : false;

          const holdLapsedNow =
            booking.status === "AWAITING_DP" &&
            booking.holdExpiresAt.toMillis() <= at.getTime();
          let reason: ReasonCode | null = null;
          if (invoice.status === "PAID") reason = "DUPLICATE_CHARGE";
          else if (booking.status === "CANCELLED" || invoice.status === "VOID")
            reason = "PAID_AFTER_CANCEL";
          else if (booking.status === "EXPIRED" || invoice.status === "EXPIRED")
            reason = "LATE_PAYMENT";
          else if (isDp) {
            if (
              booking.status !== "AWAITING_DP" ||
              bundle!.days.length !== booking.busDayIds.length ||
              bundle!.days.some((day) => day.data.state !== "HOLD") ||
              proof.submittedAt.toMillis() >= booking.holdExpiresAt.toMillis()
            )
              reason = "LATE_PAYMENT";
          } else if (!["CONFIRMED", "IN_PROGRESS"].includes(booking.status)) {
            reason = "LATE_PAYMENT";
          }
          const guard =
            isDp &&
            (reason === null || (reason === "LATE_PAYMENT" && holdLapsedNow))
              ? await readScheduleGuard(firestore, tx, booking.busId)
              : null;

          // ---- write phase ----
          const receiptRef = receipts.doc(manualReceiptDocId(proofId));
          tx.create(
            receiptRef,
            paymentReceiptSchema.parse({
              attemptId: null,
              proofId,
              invoiceId: invoiceRef.id,
              bookingId: bookingRef.id,
              customerUid: booking.customerUid,
              source: "MANUAL_TRANSFER",
              amount,
              currency: "IDR",
              paidAt: proof.submittedAt,
              paidWibDate: toWibDate(proof.submittedAt.toDate()),
              verifiedAt: stamp,
              allocation: reason
                ? null
                : { invoiceId: invoiceRef.id, amount, appliedAt: stamp },
              reversedAmount: 0,
              createdAt: stamp,
            }),
          );
          const nextProof = paymentProofSchema.parse({
            ...proof,
            status: "APPROVED",
            verifiedAmount: amount,
            receiptId: receiptRef.id,
            reviewedBy: actor.uid,
            reviewedAt: stamp,
            updatedAt: stamp,
            version: proof.version + 1,
          });
          tx.set(proofRef, nextProof);
          const releaseProof = (current: typeof invoice) =>
            current.activeProofId === proofId ? { activeProofId: null } : {};
          const patchBooking = (summary: typeof booking.paymentSummary) =>
            tx.set(
              bookingRef,
              bookingSchema.parse({
                ...booking,
                paymentSummary: summary,
                updatedAt: stamp,
              }),
            );
          const transitionActor = {
            uid: actor.uid,
            source: "ADMIN" as const,
            correlationId: actor.correlationId,
          };

          if (reason) {
            const summary = holdUnapplied(booking.paymentSummary, amount);
            if (reason === "LATE_PAYMENT" && holdLapsedNow && bundle && guard) {
              writeTransition(tx, {
                ref: bookingRef,
                current: booking,
                to: "EXPIRED",
                actor: { ...transitionActor, uid: null, source: "SYSTEM" },
                at,
                reason: "Batas pembayaran DP terlewati",
                patch: { paymentSummary: summary },
              });
              deleteOwnedDays(tx, bundle.days, { bookingId: bookingRef.id }, [
                "HOLD",
              ]);
              closeInvoice(tx, invoiceRef, invoice, "EXPIRED", at);
              bumpScheduleGuard(tx, guard, at, actor.correlationId);
            } else {
              patchBooking(summary);
              if (invoice.activeProofId === proofId)
                tx.set(
                  invoiceRef,
                  invoiceSchema.parse({
                    ...invoice,
                    ...releaseProof(invoice),
                    updatedAt: stamp,
                    version: invoice.version + 1,
                  }),
                );
            }
            tx.create(
              cases.doc(reconciliationCaseDocId(reason, receiptRef.id)),
              reconciliationCaseSchema.parse({
                reasonCode: reason,
                bookingId: bookingRef.id,
                receiptId: receiptRef.id,
                attemptId: null,
                eventKey: null,
                status: "OPEN",
                resolution: null,
                resolvedBy: null,
                resolvedAt: null,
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
                resourceType: "paymentReceipt",
                resourceId: receiptRef.id,
                action: "payment.reconciliation",
                after: { reasonCode: reason, bookingId: bookingRef.id, amount },
                correlationId: actor.correlationId,
              },
              at,
            );
            return {
              id: proofId,
              proof: nextProof,
              outcome: "RECONCILIATION" as const,
              reasonCode: reason,
            };
          }

          tx.set(
            invoiceRef,
            invoiceSchema.parse({
              ...invoice,
              status: "PAID",
              paidAt: stamp,
              closedAt: stamp,
              activeAttemptId: null,
              activeProofId: null,
              updatedAt: stamp,
              version: invoice.version + 1,
            }),
          );
          const summary = applyReceipt(booking.paymentSummary, amount);
          if (isDp && bundle && guard) {
            writeTransition(tx, {
              ref: bookingRef,
              current: booking,
              to: "CONFIRMED",
              actor: transitionActor,
              at,
              reason: "DP transfer terverifikasi admin",
              patch: { paymentSummary: summary },
            });
            for (const day of bundle.days) {
              tx.set(
                day.ref,
                busDaySchema.parse({
                  ...day.data,
                  state: "ALLOCATED",
                  holdExpiresAt: null,
                  updatedAt: stamp,
                  version: day.data.version + 1,
                }),
              );
            }
            const balance = booking.pricingSnapshot.balanceAmount;
            if (!balanceExists && balance > 0) {
              tx.create(
                balanceRef,
                invoiceSchema.parse({
                  bookingId: bookingRef.id,
                  customerUid: booking.customerUid,
                  code: `INV-${booking.code}-BAL`,
                  kind: "BALANCE",
                  amount: balance,
                  status: "OPEN",
                  dueAt: booking.balanceDueAt,
                  attemptCount: 0,
                  activeAttemptId: null,
                  paidAt: null,
                  closedAt: null,
                  createdAt: stamp,
                  updatedAt: stamp,
                  version: 1,
                }),
              );
            }
            bumpScheduleGuard(tx, guard, at, actor.correlationId);
          } else {
            patchBooking(summary);
          }
          writeAudit(
            firestore,
            tx,
            {
              actorUid: actor.uid,
              source: "ADMIN",
              resourceType: "invoice",
              resourceId: invoiceRef.id,
              action: isDp ? "payment.dpConfirmed" : "payment.balancePaid",
              after: {
                bookingId: bookingRef.id,
                amount,
                receiptId: receiptRef.id,
                proofId,
              },
              correlationId: actor.correlationId,
            },
            at,
          );
          return {
            id: proofId,
            proof: nextProof,
            outcome: (isDp ? "DP_CONFIRMED" : "BALANCE_PAID") as
              | "DP_CONFIRMED"
              | "BALANCE_PAID",
            reasonCode: null,
          };
        },
        { maxAttempts: 10 },
      );
    },
  };
}
