import type { BookingDoc } from "../../db/schemas/index.js";

type Summary = BookingDoc["paymentSummary"];

/** Recomputes the derived fields so the BR-PAY-18 identities always hold. */
function derive(
  base: Pick<
    Summary,
    | "obligation"
    | "receivedVerified"
    | "refundVerified"
    | "appliedNet"
    | "hasOpenReconciliation"
  >,
): Summary {
  const outstanding = Math.max(0, base.obligation - base.appliedNet);
  return {
    ...base,
    status:
      outstanding === 0 ? "PAID" : base.appliedNet > 0 ? "DP_PAID" : "UNPAID",
    outstanding,
    unapplied: base.receivedVerified - base.refundVerified - base.appliedNet,
  };
}

/** Verified money applied to an invoice of this booking (BR-PAY-10/13). */
export const applyReceipt = (summary: Summary, amount: number): Summary =>
  derive({
    ...summary,
    receivedVerified: summary.receivedVerified + amount,
    appliedNet: summary.appliedNet + amount,
  });

/** Verified money that cannot be applied: kept as unapplied + open reconciliation (BR-PAY-12/15). */
export const holdUnapplied = (summary: Summary, amount: number): Summary =>
  derive({
    ...summary,
    receivedVerified: summary.receivedVerified + amount,
    hasOpenReconciliation: true,
  });

export const withOpenReconciliation = (
  summary: Summary,
  open: boolean,
): Summary => derive({ ...summary, hasOpenReconciliation: open });
