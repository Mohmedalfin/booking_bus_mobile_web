import { formatWibDateTime } from "../../common/wib-time.js";
import type { BookingDoc } from "../../db/schemas/index.js";
import type { InvoiceDoc } from "../bookings/lifecycle.js";
import type { ReceiptDoc } from "../payments/payments.schemas.js";

/** Display name of the issuing system; legal entity details come from the PO later. */
export const DOCUMENT_ISSUER = "Mahendra Booking";

export type InvoiceStanding = "UNPAID" | "PAID" | "EXPIRED" | "VOID";

export interface InvoiceDocument {
  issuer: string;
  invoiceCode: string;
  bookingCode: string;
  kind: "DP" | "BALANCE";
  kindLabel: string;
  standing: InvoiceStanding;
  standingLabel: string;
  /** Unpaid invoices are bills, never receipts (BR-RPT-09). */
  isReceipt: boolean;
  issuedAt: string;
  dueAt: string | null;
  printedAt: string;
  customer: {
    name: string;
    institution: string | null;
    phone: string;
    email: string;
  };
  trip: {
    start: string;
    end: string;
    pickup: string;
    destination: string;
    participants: number;
  };
  packageName: string;
  bus: { code: string; name: string; type: string; capacity: number };
  lines: {
    label: string;
    quantity: number;
    unitAmount: number;
    lineTotal: number;
  }[];
  subtotalBus: number;
  feesTotal: number;
  total: number;
  dpAmount: number;
  balanceAmount: number;
  invoiceAmount: number;
  paidTotal: number;
  outstanding: number;
  payments: { paidAt: string; orderId: string; amount: number }[];
  notes: string[];
}

const KIND_LABEL = { DP: "Uang Muka (DP)", BALANCE: "Pelunasan" } as const;
const STANDING_LABEL: Record<InvoiceStanding, string> = {
  UNPAID: "BELUM DIBAYAR",
  PAID: "LUNAS",
  EXPIRED: "KEDALUWARSA",
  VOID: "DIBATALKAN",
};

/**
 * BR-RPT-09: everything comes from the booking/invoice snapshots and verified receipts,
 * never from live master data, so a later tariff change cannot alter an issued invoice.
 */
export function buildInvoiceDocument(input: {
  booking: BookingDoc;
  invoiceId: string;
  invoice: InvoiceDoc;
  /** Receipts of the booking; only those allocated to this invoice are shown. */
  receipts: ReceiptDoc[];
  now: Date;
}): InvoiceDocument {
  const { booking, invoice, now } = input;
  const p = booking.pricingSnapshot;
  // A DP invoice whose hold lapsed is shown as expired even before the sweep persists it.
  const lapsed =
    invoice.status === "OPEN" &&
    invoice.kind === "DP" &&
    booking.holdExpiresAt.toMillis() <= now.getTime();
  const standing: InvoiceStanding =
    invoice.status === "PAID"
      ? "PAID"
      : invoice.status === "VOID"
        ? "VOID"
        : invoice.status === "EXPIRED" || lapsed
          ? "EXPIRED"
          : "UNPAID";
  const applied = input.receipts.filter(
    (r) => r.allocation?.invoiceId === input.invoiceId,
  );
  const notes =
    standing === "PAID"
      ? ["Pembayaran diverifikasi langsung dari Midtrans (sandbox)."]
      : [
          "Dokumen ini adalah tagihan, bukan kuitansi atau bukti pembayaran.",
          ...(standing === "UNPAID"
            ? [
                "Pembayaran hanya melalui checkout aplikasi; status lunas ditentukan sistem setelah verifikasi gateway.",
              ]
            : []),
        ];
  return {
    issuer: DOCUMENT_ISSUER,
    invoiceCode: invoice.code,
    bookingCode: booking.code,
    kind: invoice.kind,
    kindLabel: KIND_LABEL[invoice.kind],
    standing,
    standingLabel: STANDING_LABEL[standing],
    isReceipt: standing === "PAID",
    issuedAt: formatWibDateTime(invoice.createdAt.toDate()),
    dueAt: invoice.dueAt ? formatWibDateTime(invoice.dueAt.toDate()) : null,
    printedAt: formatWibDateTime(now),
    customer: {
      name: booking.contactSnapshot.name,
      institution: booking.contactSnapshot.institution,
      phone: booking.contactSnapshot.phone,
      email: booking.contactSnapshot.email,
    },
    trip: {
      start: formatWibDateTime(booking.trip.start.toDate()),
      end: formatWibDateTime(booking.trip.end.toDate()),
      pickup: booking.pickup,
      destination: booking.destination,
      participants: booking.participants,
    },
    packageName: booking.catalogSnapshot.packageName,
    bus: {
      code: booking.busSnapshot.code,
      name: booking.busSnapshot.name,
      type: booking.busSnapshot.type,
      capacity: booking.busSnapshot.capacity,
    },
    lines: p.lines.map((l) => ({
      label: l.kind === "BUS" ? `${l.label} (tarif harian × hari)` : l.label,
      quantity: l.quantity,
      unitAmount: l.unitAmount,
      lineTotal: l.lineTotal,
    })),
    subtotalBus: p.subtotalBus,
    feesTotal: p.feesTotal,
    total: p.total,
    dpAmount: p.dpAmount,
    balanceAmount: p.balanceAmount,
    invoiceAmount: invoice.amount,
    paidTotal: booking.paymentSummary.appliedNet,
    outstanding: booking.paymentSummary.outstanding,
    payments: applied
      .sort((a, b) => a.paidAt.toMillis() - b.paidAt.toMillis())
      .map((r) => ({
        paidAt: formatWibDateTime(r.paidAt.toDate()),
        orderId: r.attemptId ?? r.proofId ?? r.invoiceId,
        amount: r.allocation!.amount,
      })),
    notes,
  };
}
