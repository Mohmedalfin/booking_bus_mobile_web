import {
  AggregateField,
  type Firestore,
  type Query,
  type Transaction,
} from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { formatWibDateTime } from "../../common/wib-time.js";
import { COLLECTIONS, invoiceDocId } from "../../db/collections.js";
import {
  bookingSchema,
  bookingStatusSchema,
  invoiceSchema,
  paymentReceiptSchema,
  refundSchema,
  type BookingDoc,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import { effectiveStatus } from "../bookings/booking.schemas.js";
import type { InvoiceKind } from "../payments/payments.schemas.js";
import { writeAudit } from "../security/audit.js";
import { buildInvoiceDocument } from "./invoice-document.js";
import type { TabularReport } from "./report-model.js";
import type {
  BookingReportFilter,
  ReceiptReportFilter,
} from "./reports.schemas.js";

/**
 * Hard ceiling for one report. Above it the API refuses explicitly instead of cutting
 * rows silently (BR-RPT-06); the admin narrows the period instead.
 */
export const REPORT_MAX_ROWS = 5000;

const STATUS_LABEL: Record<BookingDoc["status"], string> = {
  AWAITING_DP: "Menunggu DP",
  CONFIRMED: "Terkonfirmasi",
  IN_PROGRESS: "Berjalan",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
  EXPIRED: "Kedaluwarsa",
};
const PAYMENT_LABEL = {
  UNPAID: "Belum bayar",
  DP_PAID: "DP",
  PAID: "Lunas",
} as const;

const wib = (t: { toDate(): Date }) => formatWibDateTime(t.toDate());

export function createReportsService(
  firestore: Firestore,
  now: () => Date,
  options: { maxRows?: number } = {},
) {
  const maxRows = options.maxRows ?? REPORT_MAX_ROWS;
  const tooLarge = () =>
    new AppError(
      "REPORT_TOO_LARGE",
      `Hasil melebihi ${maxRows} baris; persempit periode`,
      { limit: maxRows },
    );
  const col = (name: keyof typeof COLLECTIONS) =>
    firestore.collection(COLLECTIONS[name]);

  /**
   * BR-RPT-10: every read of one report/dashboard happens in a single read-only
   * transaction, i.e. at one consistent snapshot, so counts and rows cannot drift
   * while the report is being built.
   */
  const atSnapshot = <T>(fn: (tx: Transaction) => Promise<T>) =>
    firestore.runTransaction(fn, { readOnly: true });

  async function boundedRows(tx: Transaction, query: Query) {
    const snapshot = await tx.get(query.limit(maxRows + 1));
    if (snapshot.size > maxRows) throw tooLarge();
    return snapshot.docs;
  }

  return {
    /** FR-M09-01/02. Stored state at one snapshot; not a historical reconstruction. */
    async dashboard() {
      const at = now();
      return atSnapshot(async (tx) => {
        const count = async (query: Query) =>
          (await tx.get(query.count())).data().count;
        const sum = async (query: Query, field: string) =>
          Number(
            (
              await tx.get(
                query.aggregate({ total: AggregateField.sum(field) }),
              )
            ).data().total ?? 0,
          );
        const bookings = col("bookings");
        const statuses = bookingStatusSchema.options;
        const byStatus = Object.fromEntries(
          await Promise.all(
            statuses.map(
              async (s) =>
                [s, await count(bookings.where("status", "==", s))] as const,
            ),
          ),
        ) as Record<BookingDoc["status"], number>;
        const awaiting = bookings.where("status", "==", "AWAITING_DP");
        const receipts = col("paymentReceipts");
        const [
          awaitingDpLapsed,
          customers,
          activeCustomers,
          buses,
          operationalBuses,
          packages,
          publishedPackages,
          received,
          unallocated,
          refunded,
          outstanding,
          openCases,
        ] = await Promise.all([
          count(awaiting.where("holdExpiresAt", "<=", at)),
          count(col("users").where("role", "==", "CUSTOMER")),
          count(
            col("users")
              .where("role", "==", "CUSTOMER")
              .where("isActive", "==", true),
          ),
          count(col("buses")),
          count(col("buses").where("operationalStatus", "==", "ACTIVE")),
          count(col("packages")),
          count(col("packages").where("isPublished", "==", true)),
          sum(receipts, "amount"),
          sum(receipts.where("allocation", "==", null), "amount"),
          sum(col("refunds").where("status", "==", "CONFIRMED"), "amount"),
          sum(
            bookings.where("status", "in", ["CONFIRMED", "IN_PROGRESS"]),
            "paymentSummary.outstanding",
          ),
          count(col("reconciliationCases").where("status", "==", "OPEN")),
        ]);
        return {
          asOf: at,
          bookings: {
            total: statuses.reduce((s, k) => s + byStatus[k], 0),
            byStatus,
            // Stored AWAITING_DP whose hold already lapsed (expiry not yet persisted).
            awaitingDpLapsed,
          },
          customers: { total: customers, active: activeCustomers },
          fleet: { total: buses, operational: operationalBuses },
          packages: { total: packages, published: publishedPackages },
          payments: {
            receivedVerified: received,
            refundConfirmed: refunded,
            netReceived: received - refunded,
            unallocatedReceipts: unallocated,
            outstandingConfirmed: outstanding,
            openReconciliationCases: openCases,
          },
        };
      });
    },

    /** FR-M09-03/06, BR-RPT-01/02/05: bookings by WIB submit date. */
    async bookingReport(filter: BookingReportFilter): Promise<TabularReport> {
      const at = now();
      const docs = await atSnapshot(async (tx) => {
        let query: Query = col("bookings")
          .where("submittedWibDate", ">=", filter.from)
          .where("submittedWibDate", "<=", filter.to);
        if (filter.status) query = query.where("status", "==", filter.status);
        return boundedRows(tx, query.orderBy("submittedWibDate"));
      });
      const bookings = docs
        .map((d) => bookingSchema.parse(d.data()))
        .sort(
          (a, b) =>
            a.submittedAt.toMillis() - b.submittedAt.toMillis() ||
            a.code.localeCompare(b.code),
        );
      const byStatus = new Map<BookingDoc["status"], number>();
      for (const b of bookings)
        byStatus.set(b.status, (byStatus.get(b.status) ?? 0) + 1);
      const total = (pick: (b: BookingDoc) => number) =>
        bookings.reduce((s, b) => s + pick(b), 0);
      return {
        title: "Rekap Booking",
        fileStem: `rekap-booking_${filter.from}_${filter.to}`,
        basis: "Tanggal submit booking (WIB)",
        generatedAt: at,
        filters: [
          { label: "Periode", value: `${filter.from} s.d. ${filter.to}` },
          {
            label: "Status",
            value: filter.status ? STATUS_LABEL[filter.status] : "Semua",
          },
        ],
        columns: [
          { key: "code", header: "Kode", type: "text", width: 9 },
          {
            key: "submittedAt",
            header: "Submit (WIB)",
            type: "text",
            width: 8,
          },
          { key: "status", header: "Status", type: "text", width: 7 },
          {
            key: "effective",
            header: "Status efektif",
            type: "text",
            width: 7,
          },
          { key: "customer", header: "Pemesan", type: "text", width: 10 },
          { key: "institution", header: "Instansi", type: "text", width: 9 },
          { key: "package", header: "Paket", type: "text", width: 10 },
          { key: "bus", header: "Bus", type: "text", width: 5 },
          {
            key: "tripStart",
            header: "Berangkat (WIB)",
            type: "text",
            width: 8,
          },
          { key: "tripEnd", header: "Selesai (WIB)", type: "text", width: 8 },
          { key: "total", header: "Nilai booking", type: "money", width: 8 },
          { key: "paid", header: "Terbayar", type: "money", width: 8 },
          { key: "outstanding", header: "Sisa", type: "money", width: 8 },
          { key: "payment", header: "Pembayaran", type: "text", width: 6 },
          {
            key: "reconciliation",
            header: "Rekonsiliasi",
            type: "text",
            width: 6,
          },
        ],
        // PII minimum (BR-RPT-10): name and institution only, no phone/email.
        rows: bookings.map((b) => ({
          code: b.code,
          submittedAt: wib(b.submittedAt),
          status: STATUS_LABEL[b.status],
          effective: STATUS_LABEL[effectiveStatus(b, at)],
          customer: b.contactSnapshot.name,
          institution: b.contactSnapshot.institution,
          package: b.catalogSnapshot.packageName,
          bus: b.busSnapshot.code,
          tripStart: wib(b.trip.start),
          tripEnd: wib(b.trip.end),
          total: b.pricingSnapshot.total,
          paid: b.paymentSummary.appliedNet,
          outstanding: b.paymentSummary.outstanding,
          payment: PAYMENT_LABEL[b.paymentSummary.status],
          reconciliation: b.paymentSummary.hasOpenReconciliation
            ? "Terbuka"
            : "-",
        })),
        summary: [
          { label: "Jumlah booking", value: bookings.length, type: "int" },
          ...bookingStatusSchema.options.map((s) => ({
            label: `Status ${STATUS_LABEL[s]}`,
            value: byStatus.get(s) ?? 0,
            type: "int" as const,
          })),
          {
            label: "Total nilai booking (bukan penerimaan)",
            value: total((b) => b.pricingSnapshot.total),
            type: "money",
          },
          {
            label: "Total terbayar teralokasi",
            value: total((b) => b.paymentSummary.appliedNet),
            type: "money",
          },
          {
            label: "Total sisa kewajiban",
            value: total((b) => b.paymentSummary.outstanding),
            type: "money",
          },
        ],
        notes: [
          "Status = status tersimpan pada waktu snapshot (tidak merekonstruksi status historis).",
          "Status efektif menampilkan hold DP yang sudah lewat sebagai Kedaluwarsa.",
          "Nilai booking bukan pendapatan diterima; gunakan Rekap Penerimaan untuk dana masuk.",
        ],
      };
    },

    /** FR-M09-03/06, BR-RPT-04/05: verified gateway receipts by WIB payment date − confirmed refunds. */
    async receiptReport(filter: ReceiptReportFilter): Promise<TabularReport> {
      const at = now();
      const { receipts, refunds, codes } = await atSnapshot(async (tx) => {
        const receiptDocs = await boundedRows(
          tx,
          col("paymentReceipts")
            .where("paidWibDate", ">=", filter.from)
            .where("paidWibDate", "<=", filter.to)
            .orderBy("paidWibDate"),
        );
        const refundDocs = await boundedRows(
          tx,
          col("refunds")
            .where("status", "==", "CONFIRMED")
            .where("refundedWibDate", ">=", filter.from)
            .where("refundedWibDate", "<=", filter.to)
            .orderBy("refundedWibDate"),
        );
        const receipts = receiptDocs.map((d) => ({
          id: d.id,
          data: paymentReceiptSchema.parse(d.data()),
        }));
        const refunds = refundDocs.map((d) => ({
          id: d.id,
          data: refundSchema.parse(d.data()),
        }));
        const bookingIds = [
          ...new Set([...receipts, ...refunds].map((r) => r.data.bookingId)),
        ];
        const bookingSnaps = bookingIds.length
          ? await tx.getAll(...bookingIds.map((id) => col("bookings").doc(id)))
          : [];
        const codes = new Map(
          bookingSnaps.map((s) => [
            s.id,
            (s.get("code") as string | undefined) ?? "-",
          ]),
        );
        return { receipts, refunds, codes };
      });
      if (receipts.length + refunds.length > maxRows) throw tooLarge();
      const kindOf = (invoiceId: string) =>
        invoiceId.endsWith("_DP") ? "DP" : "Pelunasan";
      const rows = [
        ...receipts.map(({ data: r }) => ({
          sortKey: r.paidAt.toMillis(),
          row: {
            date: wib(r.paidAt),
            type: "Penerimaan",
            booking: codes.get(r.bookingId) ?? "-",
            invoice: kindOf(r.invoiceId),
            reference: r.attemptId ?? r.proofId ?? "",
            amount: r.amount,
            applied: r.allocation?.amount ?? 0,
            unapplied: r.amount - (r.allocation?.amount ?? 0),
          },
        })),
        // Refunds are negative so the amount column sums to net receipts.
        ...refunds.map(({ data: f }) => ({
          sortKey: f.refundedAt?.toMillis() ?? 0,
          row: {
            date: f.refundedAt ? wib(f.refundedAt) : "-",
            type: "Refund",
            booking: codes.get(f.bookingId) ?? "-",
            invoice: "-",
            reference: f.externalRef ?? f.receiptId,
            amount: -f.amount,
            applied: 0,
            unapplied: 0,
          },
        })),
      ]
        .sort((a, b) => a.sortKey - b.sortKey)
        .map((r) => r.row);
      const received = receipts.reduce((s, r) => s + r.data.amount, 0);
      const applied = receipts.reduce(
        (s, r) => s + (r.data.allocation?.amount ?? 0),
        0,
      );
      const refunded = refunds.reduce((s, r) => s + r.data.amount, 0);
      return {
        title: "Rekap Penerimaan",
        fileStem: `rekap-penerimaan_${filter.from}_${filter.to}`,
        basis:
          "Tanggal bayar terverifikasi gateway / tanggal refund dikonfirmasi (WIB)",
        generatedAt: at,
        filters: [
          { label: "Periode", value: `${filter.from} s.d. ${filter.to}` },
        ],
        columns: [
          { key: "date", header: "Tanggal (WIB)", type: "text", width: 9 },
          { key: "type", header: "Jenis", type: "text", width: 7 },
          { key: "booking", header: "Kode booking", type: "text", width: 9 },
          { key: "invoice", header: "Invoice", type: "text", width: 6 },
          {
            key: "reference",
            header: "Referensi gateway",
            type: "text",
            width: 14,
          },
          { key: "amount", header: "Jumlah", type: "money", width: 8 },
          { key: "applied", header: "Teralokasi", type: "money", width: 8 },
          {
            key: "unapplied",
            header: "Belum teralokasi",
            type: "money",
            width: 8,
          },
        ],
        rows,
        summary: [
          {
            label: "Jumlah transaksi penerimaan",
            value: receipts.length,
            type: "int",
          },
          {
            label: "Total diterima (gateway terverifikasi)",
            value: received,
            type: "money",
          },
          {
            label: "Total refund dikonfirmasi",
            value: refunded,
            type: "money",
          },
          {
            label: "Penerimaan bersih",
            value: received - refunded,
            type: "money",
          },
          { label: "Teralokasi ke invoice", value: applied, type: "money" },
          {
            label: "Belum teralokasi (rekonsiliasi)",
            value: received - applied,
            type: "money",
          },
        ],
        notes: [
          "Hanya receipt Midtrans terverifikasi; nilai booking yang belum dibayar tidak dihitung.",
          "Dana belum teralokasi (terlambat/nominal beda/setelah batal) terpisah dari pelunasan.",
        ],
      };
    },

    /** FR-M09-07: owner (customer) or admin; someone else's booking is a 404. */
    async invoiceDocument(
      bookingId: string,
      kind: InvoiceKind,
      actor: { uid: string; role: "CUSTOMER" | "ADMIN" },
    ) {
      const at = now();
      return atSnapshot(async (tx) => {
        const bookingSnap = await tx.get(col("bookings").doc(bookingId));
        const booking = bookingSnap.exists
          ? bookingSchema.parse(bookingSnap.data())
          : null;
        if (
          !booking ||
          (actor.role === "CUSTOMER" && booking.customerUid !== actor.uid)
        )
          throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
        const invoiceId = invoiceDocId(bookingId, kind);
        const invoiceSnap = await tx.get(col("invoices").doc(invoiceId));
        if (!invoiceSnap.exists)
          throw new AppError("NOT_FOUND", "Invoice belum tersedia");
        const receipts = await tx.get(
          col("paymentReceipts").where("bookingId", "==", bookingId),
        );
        return buildInvoiceDocument({
          booking,
          invoiceId,
          invoice: invoiceSchema.parse(invoiceSnap.data()),
          receipts: receipts.docs.map((d) =>
            paymentReceiptSchema.parse(d.data()),
          ),
          now: at,
        });
      });
    },

    /** BR-SEC-03: who exported what (filters + row count), never the file content. */
    async recordExport(
      actor: { uid: string; correlationId: string },
      report: TabularReport,
      format: "pdf" | "xlsx",
    ) {
      await runDomainTransaction(firestore, async (tx) => {
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "report",
            resourceId: report.fileStem,
            action: "report.export",
            after: {
              format,
              rows: report.rows.length,
              filters: Object.fromEntries(
                report.filters.map((f) => [f.label, f.value]),
              ),
            },
            correlationId: actor.correlationId,
          },
          now(),
        );
      });
    },
  };
}
