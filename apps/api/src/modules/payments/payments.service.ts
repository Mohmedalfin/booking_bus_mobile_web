import {
  FieldPath,
  Timestamp,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import { assertExpectedVersion } from "../../common/concurrency.js";
import { AppError } from "../../common/errors.js";
import { logger } from "../../common/logger.js";
import { toWibDate } from "../../common/wib-time.js";
import {
  COLLECTIONS,
  invoiceDocId,
  merchantRef,
  paymentEventKey,
  receiptDocId,
  reconciliationCaseDocId,
} from "../../db/collections.js";
import {
  bookingSchema,
  busDaySchema,
  invoiceSchema,
  paymentAttemptSchema,
  paymentEventSchema,
  paymentReceiptSchema,
  reconciliationCaseSchema,
  type BookingDoc,
} from "../../db/schemas/index.js";
import {
  checkIdempotency,
  runDomainTransaction,
} from "../../db/transaction.js";
import {
  mapTransactionStatus,
  parseGrossAmount,
  parseMidtransTime,
  verifySignature,
} from "../../integrations/midtrans/midtrans.status.js";
import {
  GatewayRejectedError,
  GatewayUnavailableError,
  type MidtransTransaction,
  type PaymentGateway,
  type SnapRequest,
} from "../../integrations/midtrans/midtrans.types.js";
import {
  closeInvoice,
  readBookingBundle,
  writeTransition,
  type InvoiceDoc,
} from "../bookings/lifecycle.js";
import {
  bumpScheduleGuard,
  deleteOwnedDays,
  readScheduleGuard,
} from "../scheduling/schedule-guard.js";
import { writeAudit } from "../security/audit.js";
import { decodeCursor, encodeCursor } from "../security/pagination.js";
import {
  applyReceipt,
  holdUnapplied,
  withOpenReconciliation,
} from "./ledger.js";
import type {
  AttemptDoc,
  InvoiceKind,
  ReconciliationCaseDoc,
} from "./payments.schemas.js";

/** Server-only Midtrans settings; null gateway = payments not configured (503). */
export interface PaymentsConfig {
  /** BR-PAY-17: which flow is live. Gateway routes answer 409 while "manual". */
  method: "manual" | "gateway";
  gateway: PaymentGateway | null;
  merchantId: string | null;
  signatureKey: string | null;
  clientKey: string | null;
  finishUrl: string | null;
}

export interface PaymentActor {
  uid: string;
  role: "CUSTOMER" | "ADMIN";
  correlationId: string;
}

const MINUTE = 60_000;
/** A RESERVED attempt younger than this is assumed to be mid-checkout (409, not a new order). */
const RESERVATION_GRACE_MS = 2 * MINUTE;
/** A pending Snap token is reused only while it still has this much life left. */
const REUSE_MARGIN_MS = MINUTE;
/** Snap window for BALANCE invoices; DP windows always end at the hold deadline (D7). */
const MAX_SNAP_MINUTES = 24 * 60;
const MAX_ATTEMPTS_PER_INVOICE = 20;
const IDEMPOTENCY_TTL_HOURS = 24;
const ENVIRONMENT = "sandbox" as const;
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;

type ReasonCode = ReconciliationCaseDoc["reasonCode"];

/** What a provider status did to our ledger; stored on the event and returned to callers. */
export type ApplyOutcome =
  | "DUPLICATE"
  | "DP_CONFIRMED"
  | "BALANCE_PAID"
  | "RECONCILIATION"
  | "PENDING"
  | "ATTEMPT_FAILED"
  | "ATTEMPT_EXPIRED"
  | "CHALLENGE"
  | "IGNORED";

export function createPaymentsService(
  firestore: Firestore,
  now: () => Date,
  config: PaymentsConfig,
) {
  const attempts = firestore.collection(COLLECTIONS.paymentAttempts);
  const invoices = firestore.collection(COLLECTIONS.invoices);
  const bookings = firestore.collection(COLLECTIONS.bookings);
  const receipts = firestore.collection(COLLECTIONS.paymentReceipts);
  const cases = firestore.collection(COLLECTIONS.reconciliationCases);
  const events = firestore.collection(COLLECTIONS.paymentEvents);

  function requireGateway() {
    if (config.method !== "gateway")
      throw new AppError(
        "PAYMENT_METHOD_DISABLED",
        "Pembayaran gateway tidak aktif",
      );
    if (!config.gateway) {
      throw new AppError(
        "PROVIDER_UNAVAILABLE",
        "Pembayaran belum dikonfigurasi",
      );
    }
    return config.gateway;
  }

  async function getTx<T>(
    tx: Transaction,
    ref: DocumentReference,
    parse: (data: unknown) => T,
  ): Promise<T | null> {
    const snapshot = await tx.get(ref);
    return snapshot.exists ? parse(snapshot.data()) : null;
  }

  function patchAttempt(
    tx: Transaction,
    ref: DocumentReference,
    attempt: AttemptDoc,
    patch: Partial<AttemptDoc>,
    at: Date,
  ) {
    tx.set(
      ref,
      paymentAttemptSchema.parse({
        ...attempt,
        ...patch,
        updatedAt: Timestamp.fromDate(at),
        version: attempt.version + 1,
      }),
    );
  }

  function patchInvoice(
    tx: Transaction,
    ref: DocumentReference,
    invoice: InvoiceDoc,
    patch: Partial<InvoiceDoc>,
    at: Date,
  ) {
    tx.set(
      ref,
      invoiceSchema.parse({
        ...invoice,
        ...patch,
        updatedAt: Timestamp.fromDate(at),
        version: invoice.version + 1,
      }),
    );
  }

  /** Payment facts are not status changes, so the booking version stays (BR-ST-09). */
  function patchSummary(
    tx: Transaction,
    ref: DocumentReference,
    booking: BookingDoc,
    summary: BookingDoc["paymentSummary"],
    at: Date,
  ) {
    tx.set(
      ref,
      bookingSchema.parse({
        ...booking,
        paymentSummary: summary,
        updatedAt: Timestamp.fromDate(at),
      }),
    );
  }

  /** BR-PAY-02: payable = owner's OPEN invoice, booking in a payable state, DP hold alive. */
  function assertPayable(
    booking: BookingDoc,
    invoice: InvoiceDoc | null,
    kind: InvoiceKind,
    at: Date,
  ): asserts invoice is InvoiceDoc {
    if (!invoice || invoice.status !== "OPEN") {
      throw new AppError("INVOICE_NOT_PAYABLE", "Invoice tidak dapat dibayar", {
        status: invoice?.status ?? null,
      });
    }
    if (kind === "DP") {
      if (booking.status !== "AWAITING_DP")
        throw new AppError("INVOICE_NOT_PAYABLE", "Booking tidak menunggu DP");
      if (booking.holdExpiresAt.toMillis() - at.getTime() < MINUTE)
        throw new AppError("HOLD_EXPIRED", "Batas pembayaran DP sudah lewat");
    } else if (!["CONFIRMED", "IN_PROGRESS"].includes(booking.status)) {
      throw new AppError(
        "INVOICE_NOT_PAYABLE",
        "Booking tidak dalam status pelunasan",
      );
    }
  }

  /** DP Snap expiry ends at the hold deadline; BALANCE gets a bounded window. */
  function snapWindowMinutes(invoice: InvoiceDoc, at: Date) {
    const untilDue = invoice.dueAt
      ? Math.floor((invoice.dueAt.toMillis() - at.getTime()) / MINUTE)
      : 0;
    if (invoice.kind === "DP") return Math.min(untilDue, MAX_SNAP_MINUTES);
    return untilDue >= 1
      ? Math.min(untilDue, MAX_SNAP_MINUTES)
      : MAX_SNAP_MINUTES;
  }

  async function loadVisibleBooking(bookingId: string, actor: PaymentActor) {
    const snapshot = await bookings.doc(bookingId).get();
    const booking = snapshot.exists
      ? bookingSchema.parse(snapshot.data())
      : null;
    // Someone else's booking is indistinguishable from a missing one (IDOR).
    if (
      !booking ||
      (actor.role === "CUSTOMER" && booking.customerUid !== actor.uid)
    )
      throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
    return booking;
  }

  // ------------------------------------------------------------------
  // Provider status → ledger (one transaction; shared by webhook, refresh, job)
  // ------------------------------------------------------------------

  /**
   * BR-PAY-09..15. Applies an authoritative Midtrans status. Idempotent: the receipt ID is
   * derived from the provider transaction, so any replay or out-of-order event finds it.
   * Money that cannot be applied is kept (receipt without allocation) and reconciled;
   * terminal bookings are never revived and the bus is never taken back.
   */
  async function applyProviderStatus(
    status: MidtransTransaction,
    input: { eventRef: DocumentReference | null; correlationId: string },
  ): Promise<ApplyOutcome> {
    return runDomainTransaction(
      firestore,
      async (tx) => {
        const at = now();
        const stamp = Timestamp.fromDate(at);
        const finish = (outcome: ApplyOutcome) => {
          if (input.eventRef)
            tx.update(input.eventRef, { processedAt: stamp, outcome });
          return outcome;
        };
        if (input.eventRef) {
          const event = await tx.get(input.eventRef);
          if (event.get("processedAt")) return "DUPLICATE";
        }

        const outcome = mapTransactionStatus(
          status.transaction_status,
          status.fraud_status,
        );
        const attemptRef = SEGMENT.test(status.order_id)
          ? attempts.doc(status.order_id)
          : null;
        const attempt = attemptRef
          ? await getTx(tx, attemptRef, (d) => paymentAttemptSchema.parse(d))
          : null;
        if (!attemptRef || !attempt) {
          if (outcome !== "SUCCESS") return finish("IGNORED");
          // Real money for a reference we never issued: keep it visible to admin.
          const caseRef = cases.doc(
            reconciliationCaseDocId(
              "UNKNOWN_REFERENCE",
              input.eventRef?.id ?? `order_${status.transaction_id ?? "none"}`,
            ),
          );
          if (!(await tx.get(caseRef)).exists) {
            tx.create(
              caseRef,
              newCase(
                "UNKNOWN_REFERENCE",
                {
                  bookingId: null,
                  receiptId: null,
                  attemptId: null,
                  eventKey: input.eventRef?.id ?? status.order_id.slice(0, 200),
                },
                stamp,
              ),
            );
          }
          return finish("RECONCILIATION");
        }

        const invoiceRef = invoices.doc(attempt.invoiceId);
        const bookingRef = bookings.doc(attempt.bookingId);
        const [invoice, booking] = await Promise.all([
          getTx(tx, invoiceRef, (d) => invoiceSchema.parse(d)),
          getTx(tx, bookingRef, (d) => bookingSchema.parse(d)),
        ]);
        if (!invoice || !booking)
          throw new Error(
            `Attempt ${attemptRef.id} references missing invoice/booking`,
          );
        const verified = {
          lastProviderStatus: status.transaction_status.slice(0, 50),
          lastVerifiedAt: stamp,
          providerTransactionId:
            status.transaction_id?.slice(0, 200) ??
            attempt.providerTransactionId,
        };
        const terminal = ["SUCCEEDED", "FAILED", "EXPIRED"].includes(
          attempt.status,
        );
        const releaseActive = () => {
          if (
            invoice.status === "OPEN" &&
            invoice.activeAttemptId === attemptRef.id
          )
            patchInvoice(
              tx,
              invoiceRef,
              invoice,
              { activeAttemptId: null },
              at,
            );
        };

        // ---------- non-success statuses never move money (BR-PAY-06/11) ----------
        if (outcome !== "SUCCESS") {
          if (outcome === "FAILED" || outcome === "EXPIRED") {
            if (attempt.status === "SUCCEEDED") return finish("IGNORED");
            patchAttempt(
              tx,
              attemptRef,
              attempt,
              {
                ...verified,
                status: outcome === "FAILED" ? "FAILED" : "EXPIRED",
              },
              at,
            );
            releaseActive();
            return finish(
              outcome === "FAILED" ? "ATTEMPT_FAILED" : "ATTEMPT_EXPIRED",
            );
          }
          if (terminal) return finish("IGNORED");
          // Status stays as is: only checkout's own commit turns RESERVED into PENDING,
          // so the customer never receives an attempt without its Snap token.
          patchAttempt(tx, attemptRef, attempt, verified, at);
          // CHALLENGE waits for Midtrans; REVERSAL/refund handling waits for DEC-06.
          return finish(
            outcome === "PENDING"
              ? "PENDING"
              : outcome === "CHALLENGE"
                ? "CHALLENGE"
                : "IGNORED",
          );
        }

        // ---------- SUCCESS ----------
        const transactionId = status.transaction_id;
        if (!transactionId || !SEGMENT.test(transactionId))
          throw new AppError(
            "PROVIDER_UNAVAILABLE",
            "Status provider tanpa transaction_id",
          );
        const receiptRef = receipts.doc(
          receiptDocId(ENVIRONMENT, transactionId),
        );
        if ((await tx.get(receiptRef)).exists) {
          if (attempt.status !== "SUCCEEDED")
            patchAttempt(
              tx,
              attemptRef,
              attempt,
              { ...verified, status: "SUCCEEDED" },
              at,
            );
          return finish("DUPLICATE");
        }
        const amount = parseGrossAmount(status.gross_amount);
        const paidAt =
          parseMidtransTime(status.settlement_time) ??
          parseMidtransTime(status.transaction_time) ??
          at;
        const isDp = invoice.kind === "DP";
        const bundle = isDp
          ? await readBookingBundle(firestore, tx, bookingRef, booking)
          : null;
        const balanceRef = invoices.doc(invoiceDocId(bookingRef.id, "BALANCE"));
        const balanceExists = isDp ? (await tx.get(balanceRef)).exists : false;

        const holdLapsedNow =
          booking.status === "AWAITING_DP" &&
          booking.holdExpiresAt.toMillis() <= at.getTime();
        let reason: ReasonCode | null = null;
        if (
          amount === null ||
          amount !== attempt.amount ||
          amount !== invoice.amount ||
          (status.currency !== undefined && status.currency !== "IDR")
        )
          reason = "AMOUNT_MISMATCH";
        else if (invoice.status === "PAID") reason = "DUPLICATE_CHARGE";
        else if (booking.status === "CANCELLED" || invoice.status === "VOID")
          reason = "PAID_AFTER_CANCEL";
        else if (booking.status === "EXPIRED" || invoice.status === "EXPIRED")
          reason = "LATE_PAYMENT";
        else if (isDp) {
          const days = bundle!.days;
          // D7: valid only when the provider settled before the hold deadline and every
          // held day still belongs to this booking.
          if (
            booking.status !== "AWAITING_DP" ||
            days.length !== booking.busDayIds.length ||
            days.some((day) => day.data.state !== "HOLD") ||
            paidAt.getTime() >= booking.holdExpiresAt.toMillis()
          )
            reason = "LATE_PAYMENT";
        } else if (!["CONFIRMED", "IN_PROGRESS"].includes(booking.status)) {
          reason = "LATE_PAYMENT";
        }
        const mismatchCaseRef = cases.doc(
          reconciliationCaseDocId("AMOUNT_MISMATCH", `tx_${transactionId}`),
        );
        const mismatchCaseExists =
          amount === null || amount <= 0
            ? (await tx.get(mismatchCaseRef)).exists
            : false;
        const needsGuard =
          isDp &&
          (reason === null || (reason === "LATE_PAYMENT" && holdLapsedNow));
        const guard = needsGuard
          ? await readScheduleGuard(firestore, tx, booking.busId)
          : null;

        // ---- write phase ----
        const actor = {
          uid: null,
          source: "PROVIDER" as const,
          correlationId: input.correlationId,
        };
        if (amount === null || amount <= 0) {
          // Not representable as a receipt; the event key keeps it traceable.
          if (mismatchCaseExists) return finish("DUPLICATE");
          tx.create(
            mismatchCaseRef,
            newCase(
              "AMOUNT_MISMATCH",
              {
                bookingId: bookingRef.id,
                receiptId: null,
                attemptId: attemptRef.id,
                eventKey: input.eventRef?.id ?? null,
              },
              stamp,
            ),
          );
          patchAttempt(
            tx,
            attemptRef,
            attempt,
            { ...verified, status: "SUCCEEDED" },
            at,
          );
          releaseActive();
          patchSummary(
            tx,
            bookingRef,
            booking,
            withOpenReconciliation(booking.paymentSummary, true),
            at,
          );
          return finish("RECONCILIATION");
        }
        tx.create(
          receiptRef,
          paymentReceiptSchema.parse({
            attemptId: attemptRef.id,
            invoiceId: invoiceRef.id,
            bookingId: bookingRef.id,
            customerUid: booking.customerUid,
            source: "GATEWAY",
            proofId: null,
            amount,
            currency: "IDR",
            paidAt: Timestamp.fromDate(paidAt),
            paidWibDate: toWibDate(paidAt),
            verifiedAt: stamp,
            allocation: reason
              ? null
              : { invoiceId: invoiceRef.id, amount, appliedAt: stamp },
            reversedAmount: 0,
            createdAt: stamp,
          }),
        );
        patchAttempt(
          tx,
          attemptRef,
          attempt,
          { ...verified, status: "SUCCEEDED" },
          at,
        );

        if (reason) {
          const summary = holdUnapplied(booking.paymentSummary, amount);
          if (reason === "LATE_PAYMENT" && holdLapsedNow && bundle && guard) {
            // Persist the lapse now so the hold is not left blocking the calendar.
            writeTransition(tx, {
              ref: bookingRef,
              current: booking,
              to: "EXPIRED",
              actor: { ...actor, source: "SYSTEM" },
              at,
              reason: "Batas pembayaran DP terlewati",
              patch: { paymentSummary: summary },
            });
            deleteOwnedDays(tx, bundle.days, { bookingId: bookingRef.id }, [
              "HOLD",
            ]);
            closeInvoice(tx, invoiceRef, invoice, "EXPIRED", at);
            bumpScheduleGuard(tx, guard, at, input.correlationId);
          } else {
            patchSummary(tx, bookingRef, booking, summary, at);
            releaseActive();
          }
          tx.create(
            cases.doc(reconciliationCaseDocId(reason, receiptRef.id)),
            newCase(
              reason,
              {
                bookingId: bookingRef.id,
                receiptId: receiptRef.id,
                attemptId: attemptRef.id,
                eventKey: input.eventRef?.id ?? null,
              },
              stamp,
            ),
          );
          writeAudit(
            firestore,
            tx,
            {
              actorUid: null,
              source: "PROVIDER",
              resourceType: "paymentReceipt",
              resourceId: receiptRef.id,
              action: "payment.reconciliation",
              after: { reasonCode: reason, bookingId: bookingRef.id, amount },
              correlationId: input.correlationId,
            },
            at,
          );
          return finish("RECONCILIATION");
        }

        patchInvoice(
          tx,
          invoiceRef,
          invoice,
          {
            status: "PAID",
            paidAt: Timestamp.fromDate(paidAt),
            closedAt: stamp,
            activeAttemptId: null,
            activeProofId: null,
          },
          at,
        );
        const summary = applyReceipt(booking.paymentSummary, amount);
        if (isDp && bundle && guard) {
          // BR-PAY-10: DP confirmation, allocation and balance invoice in one commit.
          writeTransition(tx, {
            ref: bookingRef,
            current: booking,
            to: "CONFIRMED",
            actor,
            at,
            reason: "DP terverifikasi Midtrans",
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
          bumpScheduleGuard(tx, guard, at, input.correlationId);
        } else {
          patchSummary(tx, bookingRef, booking, summary, at);
        }
        writeAudit(
          firestore,
          tx,
          {
            actorUid: null,
            source: "PROVIDER",
            resourceType: "invoice",
            resourceId: invoiceRef.id,
            action: isDp ? "payment.dpConfirmed" : "payment.balancePaid",
            after: {
              bookingId: bookingRef.id,
              amount,
              receiptId: receiptRef.id,
            },
            correlationId: input.correlationId,
          },
          at,
        );
        return finish(isDp ? "DP_CONFIRMED" : "BALANCE_PAID");
      },
      { maxAttempts: 10 },
    );
  }

  /** Asks Midtrans for the truth about one attempt and applies it (BR-PAY-05). */
  async function refreshAttempt(attemptId: string, correlationId: string) {
    const gateway = requireGateway();
    let status: MidtransTransaction | null;
    try {
      status = await gateway.getStatus(attemptId);
    } catch (error) {
      if (error instanceof GatewayUnavailableError)
        throw new AppError(
          "PROVIDER_UNAVAILABLE",
          "Midtrans tidak dapat dihubungi",
        );
      throw error;
    }
    if (!status) return null;
    return applyProviderStatus(status, { eventRef: null, correlationId });
  }

  async function paymentsView(bookingId: string) {
    const [invoiceDocs, attemptDocs, receiptDocs] = await Promise.all([
      firestore.getAll(
        invoices.doc(invoiceDocId(bookingId, "DP")),
        invoices.doc(invoiceDocId(bookingId, "BALANCE")),
      ),
      attempts.where("bookingId", "==", bookingId).get(),
      receipts.where("bookingId", "==", bookingId).get(),
    ]);
    const byCreated = <T extends { data: { createdAt: Timestamp } }>(
      a: T,
      b: T,
    ) => a.data.createdAt.toMillis() - b.data.createdAt.toMillis();
    return {
      invoices: invoiceDocs
        .filter((d) => d.exists)
        .map((d) => ({ id: d.id, data: invoiceSchema.parse(d.data()) })),
      attempts: attemptDocs.docs
        .map((d) => ({ id: d.id, data: paymentAttemptSchema.parse(d.data()) }))
        .sort(byCreated),
      receipts: receiptDocs.docs
        .map((d) => ({ id: d.id, data: paymentReceiptSchema.parse(d.data()) }))
        .sort(byCreated),
    };
  }

  return {
    clientKey: config.clientKey,

    /**
     * BR-PAY-03 / arch §8: (A) reserve attempt + merchantRef in a transaction, (B) call
     * Snap outside any transaction, (C) store the token only after rechecking that the
     * invoice and hold are still payable. Transaction retries never create a second token.
     */
    async checkout(
      bookingId: string,
      kind: InvoiceKind,
      actor: PaymentActor,
      idempotencyKey: string,
    ) {
      const gateway = requireGateway();
      const invoiceRef = invoices.doc(invoiceDocId(bookingId, kind));
      const reserved = await runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const idem = await checkIdempotency(firestore, tx, {
          uid: actor.uid,
          action: "payment.checkout",
          key: idempotencyKey,
          payload: { bookingId, kind },
          now: at,
          ttlHours: IDEMPOTENCY_TTL_HOURS,
        });
        if (idem.status === "replay") {
          const ref = firestore.doc(idem.resultRef);
          const attempt = await getTx(tx, ref, (d) =>
            paymentAttemptSchema.parse(d),
          );
          if (!attempt)
            throw new Error(`Idempotency result ${idem.resultRef} missing`);
          return { mode: "existing" as const, id: ref.id, attempt };
        }
        const bookingRef = bookings.doc(bookingId);
        const booking = await getTx(tx, bookingRef, (d) =>
          bookingSchema.parse(d),
        );
        if (!booking || booking.customerUid !== actor.uid)
          throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
        const invoice = await getTx(tx, invoiceRef, (d) =>
          invoiceSchema.parse(d),
        );
        assertPayable(booking, invoice, kind, at);
        const activeRef = invoice.activeAttemptId
          ? attempts.doc(invoice.activeAttemptId)
          : null;
        const active = activeRef
          ? await getTx(tx, activeRef, (d) => paymentAttemptSchema.parse(d))
          : null;

        if (activeRef && active) {
          const age = at.getTime() - active.createdAt.toMillis();
          const expiresAt = active.providerExpiresAt?.toMillis() ?? 0;
          if (
            active.status === "PENDING" &&
            active.snapToken &&
            expiresAt - at.getTime() > REUSE_MARGIN_MS
          ) {
            idem.record(activeRef.path);
            return {
              mode: "existing" as const,
              id: activeRef.id,
              attempt: active,
            };
          }
          if (active.status === "RESERVED" && age < RESERVATION_GRACE_MS) {
            throw new AppError(
              "PAYMENT_IN_PROGRESS",
              "Checkout sedang diproses, coba lagi sebentar",
            );
          }
          // Stale reservation or nearly expired token: retire it. A late success on it is
          // still applied by invoice state, so no money can be lost.
          if (active.status === "RESERVED" || active.status === "PENDING")
            patchAttempt(tx, activeRef, active, { status: "EXPIRED" }, at);
        }
        if (invoice.attemptCount >= MAX_ATTEMPTS_PER_INVOICE)
          throw new AppError(
            "INVOICE_NOT_PAYABLE",
            "Batas percobaan pembayaran tercapai",
          );

        const minutes = snapWindowMinutes(invoice, at);
        if (minutes < 1)
          throw new AppError("HOLD_EXPIRED", "Batas pembayaran DP sudah lewat");
        const attemptNo = invoice.attemptCount + 1;
        const ref = attempts.doc(merchantRef(invoice.code, attemptNo));
        const stamp = Timestamp.fromDate(at);
        const attempt = paymentAttemptSchema.parse({
          invoiceId: invoiceRef.id,
          bookingId,
          customerUid: actor.uid,
          provider: "midtrans",
          environment: ENVIRONMENT,
          amount: invoice.amount,
          currency: "IDR",
          status: "RESERVED",
          providerTransactionId: null,
          snapToken: null,
          redirectUrl: null,
          providerExpiresAt: Timestamp.fromMillis(
            at.getTime() + minutes * MINUTE,
          ),
          lastProviderStatus: null,
          lastVerifiedAt: null,
          createdAt: stamp,
          updatedAt: stamp,
          version: 1,
        });
        // create(): a reused merchantRef can never silently overwrite an old attempt.
        tx.create(ref, attempt);
        patchInvoice(
          tx,
          invoiceRef,
          invoice,
          { attemptCount: attemptNo, activeAttemptId: ref.id },
          at,
        );
        idem.record(ref.path);
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "CUSTOMER",
            resourceType: "paymentAttempt",
            resourceId: ref.id,
            action: "payment.checkout",
            after: { invoiceId: invoiceRef.id, amount: invoice.amount },
            correlationId: actor.correlationId,
          },
          at,
        );
        const request: SnapRequest = {
          orderId: ref.id,
          grossAmount: invoice.amount,
          itemId: invoice.code,
          itemName: `${kind === "DP" ? "DP" : "Pelunasan"} ${booking.code}`,
          customer: {
            name: booking.contactSnapshot.name,
            email: booking.contactSnapshot.email,
            phone: booking.contactSnapshot.phone,
          },
          expiry: { start: at, durationMinutes: minutes },
          finishUrl: config.finishUrl,
        };
        return { mode: "new" as const, id: ref.id, attempt, request };
      });

      if (reserved.mode === "existing") {
        if (reserved.attempt.status === "RESERVED")
          throw new AppError(
            "PAYMENT_IN_PROGRESS",
            "Checkout sedang diproses, coba lagi sebentar",
          );
        return { id: reserved.id, attempt: reserved.attempt, reused: true };
      }

      const ref = attempts.doc(reserved.id);
      let snap: { token: string; redirectUrl: string };
      try {
        snap = await gateway.createSnapTransaction(reserved.request);
      } catch (error) {
        if (error instanceof GatewayRejectedError) {
          await runDomainTransaction(firestore, async (tx) => {
            const at = now();
            const [attempt, invoice] = await Promise.all([
              getTx(tx, ref, (d) => paymentAttemptSchema.parse(d)),
              getTx(tx, invoiceRef, (d) => invoiceSchema.parse(d)),
            ]);
            if (attempt?.status === "RESERVED")
              patchAttempt(
                tx,
                ref,
                attempt,
                { status: "FAILED", lastProviderStatus: "REJECTED" },
                at,
              );
            if (
              invoice?.status === "OPEN" &&
              invoice.activeAttemptId === ref.id
            )
              patchInvoice(
                tx,
                invoiceRef,
                invoice,
                { activeAttemptId: null },
                at,
              );
          });
          logger.warn(
            { attemptId: ref.id, statusCode: error.statusCode },
            "Midtrans menolak checkout",
          );
          throw new AppError(
            "PROVIDER_UNAVAILABLE",
            "Midtrans menolak transaksi",
            { reason: "REJECTED" },
          );
        }
        if (error instanceof GatewayUnavailableError) {
          // Outcome unknown: the attempt stays RESERVED and is retired after the grace period.
          throw new AppError(
            "PROVIDER_UNAVAILABLE",
            "Midtrans tidak dapat dihubungi",
          );
        }
        throw error;
      }

      const stored = await runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const [attempt, invoice, booking] = await Promise.all([
          getTx(tx, ref, (d) => paymentAttemptSchema.parse(d)),
          getTx(tx, invoiceRef, (d) => invoiceSchema.parse(d)),
          getTx(tx, bookings.doc(bookingId), (d) => bookingSchema.parse(d)),
        ]);
        if (!attempt || !invoice || !booking)
          throw new Error(`Checkout ${ref.id} lost its documents`);
        if (attempt.status !== "RESERVED") return { attempt, payable: true };
        const payable =
          invoice.status === "OPEN" &&
          invoice.activeAttemptId === ref.id &&
          (kind !== "DP" ||
            (booking.status === "AWAITING_DP" &&
              booking.holdExpiresAt.toMillis() > at.getTime()));
        if (!payable) {
          patchAttempt(
            tx,
            ref,
            attempt,
            { status: "FAILED", lastProviderStatus: "ABANDONED" },
            at,
          );
          if (invoice.status === "OPEN" && invoice.activeAttemptId === ref.id)
            patchInvoice(
              tx,
              invoiceRef,
              invoice,
              { activeAttemptId: null },
              at,
            );
          return { attempt, payable: false };
        }
        const next = paymentAttemptSchema.parse({
          ...attempt,
          status: "PENDING",
          snapToken: snap.token,
          redirectUrl: snap.redirectUrl,
          updatedAt: Timestamp.fromDate(at),
          version: attempt.version + 1,
        });
        tx.set(ref, next);
        return { attempt: next, payable: true };
      });
      if (!stored.payable)
        throw new AppError(
          "INVOICE_NOT_PAYABLE",
          "Invoice tidak lagi dapat dibayar",
        );
      return { id: ref.id, attempt: stored.attempt, reused: false };
    },

    /**
     * Midtrans HTTP notification. Signature and merchant are checked first; the event is
     * persisted (inbox + dedup) and the authoritative status is fetched from the Status
     * API before any ledger effect. Non-2xx makes Midtrans retry, so transient failures
     * answer 503 and the same event is processed again later.
     */
    async handleNotification(
      body: {
        order_id: string;
        status_code: string;
        gross_amount: string;
        transaction_status: string;
        signature_key: string;
        transaction_id?: string;
        fraud_status?: string;
        merchant_id?: string;
        payment_type?: string;
      },
      correlationId: string,
    ) {
      const gateway = requireGateway();
      if (!config.signatureKey || !verifySignature(body, config.signatureKey)) {
        logger.warn(
          { correlationId },
          "Notifikasi Midtrans dengan signature tidak valid ditolak",
        );
        throw new AppError("UNAUTHENTICATED", "Signature tidak valid");
      }
      if (body.merchant_id && body.merchant_id !== config.merchantId) {
        logger.warn(
          { correlationId },
          "Notifikasi Midtrans untuk merchant lain ditolak",
        );
        throw new AppError("FORBIDDEN", "Merchant tidak dikenal");
      }
      const eventRef = events.doc(
        paymentEventKey({
          provider: "midtrans",
          environment: ENVIRONMENT,
          orderId: body.order_id,
          transactionId: body.transaction_id ?? "-",
          transactionStatus: body.transaction_status,
          statusCode: body.status_code,
        }),
      );
      try {
        await eventRef.create(
          paymentEventSchema.parse({
            provider: "midtrans",
            environment: ENVIRONMENT,
            merchantRef: body.order_id,
            verified: true,
            transactionStatus: body.transaction_status,
            fraudStatus: body.fraud_status ?? null,
            grossAmount: parseGrossAmount(body.gross_amount),
            paymentType: body.payment_type ?? null,
            receivedAt: Timestamp.fromDate(now()),
            processedAt: null,
            outcome: null,
          }),
        );
      } catch (error) {
        // 6 = ALREADY_EXISTS: a retry of an event we already hold.
        if ((error as { code?: unknown }).code !== 6) throw error;
        const existing = await eventRef.get();
        if (existing.get("processedAt"))
          return { outcome: "DUPLICATE" as ApplyOutcome };
      }
      let status: MidtransTransaction | null;
      try {
        status = await gateway.getStatus(body.order_id);
      } catch (error) {
        if (error instanceof GatewayUnavailableError)
          throw new AppError(
            "PROVIDER_UNAVAILABLE",
            "Status Midtrans belum dapat diverifikasi",
          );
        throw error;
      }
      if (!status) {
        await eventRef.update({
          processedAt: Timestamp.fromDate(now()),
          outcome: "IGNORED",
        });
        return { outcome: "IGNORED" as ApplyOutcome };
      }
      return {
        outcome: await applyProviderStatus(status, { eventRef, correlationId }),
      };
    },

    /** Customer/admin "check status": the redirect is never proof of payment (BR-PAY-05). */
    async refreshInvoice(
      bookingId: string,
      kind: InvoiceKind,
      actor: PaymentActor,
    ) {
      await loadVisibleBooking(bookingId, actor);
      const snapshot = await invoices.doc(invoiceDocId(bookingId, kind)).get();
      if (!snapshot.exists)
        throw new AppError("NOT_FOUND", "Invoice tidak ditemukan");
      const invoice = invoiceSchema.parse(snapshot.data());
      const attemptId =
        invoice.activeAttemptId ??
        (invoice.attemptCount > 0
          ? merchantRef(invoice.code, invoice.attemptCount)
          : null);
      const outcome = attemptId
        ? await refreshAttempt(attemptId, actor.correlationId)
        : null;
      return { outcome, view: await paymentsView(bookingId) };
    },

    /** Admin re-verification: only Midtrans can make an attempt succeed (BR-PAY-16). */
    async refreshAttemptById(attemptId: string, correlationId: string) {
      const snapshot = await attempts.doc(attemptId).get();
      if (!snapshot.exists)
        throw new AppError("NOT_FOUND", "Attempt tidak ditemukan");
      const outcome = await refreshAttempt(attemptId, correlationId);
      const latest = await attempts.doc(attemptId).get();
      return {
        outcome,
        id: attemptId,
        attempt: paymentAttemptSchema.parse(latest.data()),
      };
    },

    /** Reconciliation job: re-verifies pending attempts, oldest expiry first. */
    async reconcilePending(limit: number, correlationId: string) {
      requireGateway();
      const snapshot = await attempts
        .where("status", "==", "PENDING")
        .orderBy("providerExpiresAt", "asc")
        .limit(limit)
        .get();
      const outcomes: Record<string, number> = {};
      let failed = 0;
      for (const doc of snapshot.docs) {
        try {
          const outcome =
            (await refreshAttempt(doc.id, correlationId)) ?? "NOT_FOUND";
          outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
        } catch (error) {
          if (!(error instanceof AppError)) throw error;
          failed += 1;
        }
      }
      return { scanned: snapshot.size, outcomes, failed };
    },

    async getPayments(bookingId: string, actor: PaymentActor) {
      await loadVisibleBooking(bookingId, actor);
      return paymentsView(bookingId);
    },

    async listCases(filter: {
      status: "OPEN" | "RESOLVED";
      limit: number;
      cursor?: string;
    }) {
      const mode = `cases:${filter.status}`;
      let query = cases
        .where("status", "==", filter.status)
        .orderBy("createdAt", "desc")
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
          data: reconciliationCaseSchema.parse(d.data()),
        })),
        nextCursor:
          snapshot.docs.length > filter.limit && last
            ? encodeCursor({
                mode,
                value: String((last.get("createdAt") as Timestamp).toMillis()),
                id: last.id,
              })
            : null,
      };
    },

    /**
     * Records the admin's resolution. It moves no money (refund is DEC-06); it only clears
     * the booking flag once no other case for that booking is open.
     */
    async resolveCase(
      caseId: string,
      input: { expectedVersion: number; resolution: string },
      actor: { uid: string; correlationId: string },
    ) {
      return runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const ref = cases.doc(caseId);
        const current = await getTx(tx, ref, (d) =>
          reconciliationCaseSchema.parse(d),
        );
        if (!current) throw new AppError("NOT_FOUND", "Kasus tidak ditemukan");
        assertExpectedVersion(current.version, input.expectedVersion);
        if (current.status !== "OPEN")
          throw new AppError("INVALID_TRANSITION", "Kasus sudah diselesaikan");
        let bookingUpdate: (() => void) | null = null;
        if (current.bookingId) {
          const bookingRef = bookings.doc(current.bookingId);
          const booking = await getTx(tx, bookingRef, (d) =>
            bookingSchema.parse(d),
          );
          const open = await tx.get(
            cases
              .where("bookingId", "==", current.bookingId)
              .where("status", "==", "OPEN"),
          );
          const othersOpen = open.docs.some((d) => d.id !== caseId);
          if (
            booking &&
            !othersOpen &&
            booking.paymentSummary.hasOpenReconciliation
          ) {
            bookingUpdate = () =>
              patchSummary(
                tx,
                bookingRef,
                booking,
                withOpenReconciliation(booking.paymentSummary, false),
                at,
              );
          }
        }
        const stamp = Timestamp.fromDate(at);
        const next = reconciliationCaseSchema.parse({
          ...current,
          status: "RESOLVED",
          resolution: input.resolution,
          resolvedBy: actor.uid,
          resolvedAt: stamp,
          updatedAt: stamp,
          version: current.version + 1,
        });
        tx.set(ref, next);
        bookingUpdate?.();
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "reconciliationCase",
            resourceId: caseId,
            action: "reconciliation.resolve",
            before: { status: "OPEN" },
            after: { status: "RESOLVED" },
            reason: input.resolution.slice(0, 500),
            correlationId: actor.correlationId,
          },
          at,
        );
        return { id: caseId, data: next };
      });
    },
  };
}

function newCase(
  reasonCode: ReasonCode,
  refs: Pick<
    ReconciliationCaseDoc,
    "bookingId" | "receiptId" | "attemptId" | "eventKey"
  >,
  stamp: Timestamp,
) {
  return reconciliationCaseSchema.parse({
    reasonCode,
    ...refs,
    status: "OPEN",
    resolution: null,
    resolvedBy: null,
    resolvedAt: null,
    createdAt: stamp,
    updatedAt: stamp,
    version: 1,
  });
}
