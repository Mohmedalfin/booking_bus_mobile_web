import { createHash, timingSafeEqual } from "node:crypto";

export type GatewayOutcome =
  | "SUCCESS"
  | "PENDING"
  | "CHALLENGE"
  | "FAILED"
  | "EXPIRED"
  | "REVERSAL"
  | "UNKNOWN";

/**
 * BR-PAY-07 status mapping. Only settlement, or capture with fraud "accept", counts as
 * money received; a fraud "challenge" capture is NOT success until Midtrans resolves it.
 */
export function mapTransactionStatus(
  status: string,
  fraudStatus: string | undefined,
): GatewayOutcome {
  switch (status) {
    case "settlement":
      return "SUCCESS";
    case "capture":
      return fraudStatus === "accept" ? "SUCCESS" : "CHALLENGE";
    case "pending":
    case "authorize":
      return "PENDING";
    case "deny":
    case "cancel":
    case "failure":
      return "FAILED";
    case "expire":
      return "EXPIRED";
    case "refund":
    case "partial_refund":
    case "chargeback":
    case "partial_chargeback":
      return "REVERSAL";
    default:
      return "UNKNOWN";
  }
}

/** Midtrans signature: SHA-512(order_id + status_code + gross_amount + key), compared in constant time. */
export function verifySignature(
  payload: {
    order_id: string;
    status_code: string;
    gross_amount: string;
    signature_key?: string;
  },
  key: string,
): boolean {
  if (!payload.signature_key || !/^[0-9a-f]{128}$/i.test(payload.signature_key))
    return false;
  const expected = createHash("sha512")
    .update(
      `${payload.order_id}${payload.status_code}${payload.gross_amount}${key}`,
    )
    .digest();
  return timingSafeEqual(expected, Buffer.from(payload.signature_key, "hex"));
}

/** "330000.00" → 330000. Fractional rupiah or garbage → null (treated as mismatch). */
export function parseGrossAmount(value: string): number | null {
  const match = /^(0|[1-9][0-9]{0,11})(\.00?)?$/.exec(value);
  return match ? Number(match[1]) : null;
}

/** Midtrans timestamps are "YYYY-MM-DD HH:mm:ss" in GMT+7 without an offset. */
export function parseMidtransTime(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value))
    return null;
  const date = new Date(`${value.replace(" ", "T")}+07:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Snap expiry.start_time format: "YYYY-MM-DD HH:mm:ss +0700". */
export function formatMidtransTime(instant: Date): string {
  const wib = new Date(instant.getTime() + 7 * 3_600_000).toISOString();
  return `${wib.slice(0, 10)} ${wib.slice(11, 19)} +0700`;
}
