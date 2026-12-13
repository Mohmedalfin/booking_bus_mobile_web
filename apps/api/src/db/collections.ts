import { createHash, randomInt } from "node:crypto";
import { toWibDate } from "../common/wib-time.js";

// Single source of Firestore paths (database-design.md §3). GPS P1 collections are
// intentionally absent until DEC-11 is approved.
export const COLLECTIONS = {
  users: "users",
  buses: "buses",
  categories: "categories",
  packages: "packages",
  tariffs: "tariffs",
  policyVersions: "policyVersions",
  settings: "settings",
  bookings: "bookings",
  scheduleGuards: "scheduleGuards",
  busDays: "busDays",
  maintenance: "maintenance",
  invoices: "invoices",
  paymentAttempts: "paymentAttempts",
  paymentEvents: "paymentEvents",
  paymentReceipts: "paymentReceipts",
  paymentProofs: "paymentProofs",
  refunds: "refunds",
  reconciliationCases: "reconciliationCases",
  idempotencyKeys: "idempotencyKeys",
  auditLogs: "auditLogs",
  uniqueKeys: "uniqueKeys",
  exports: "exports",
} as const;

export const SUBCOLLECTIONS = {
  bookingHistory: "history",
  tariffVersions: "versions",
} as const;

export const SETTINGS_DOCS = {
  bookingPolicy: "bookingPolicy",
  paymentInstructions: "paymentInstructions",
} as const;

export const UNIQUE_KEY_KINDS = [
  "busCode",
  "busPlate",
  "categorySlug",
  "packageSlug",
  "bookingCode",
] as const;
export type UniqueKeyKind = (typeof UNIQUE_KEY_KINDS)[number];

const segmentPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;

/** Rejects values that would create nested paths or reserved Firestore IDs. */
export function assertIdSegment(value: string, label = "id"): string {
  if (!segmentPattern.test(value) || /^__.*__$/.test(value)) {
    throw new RangeError(
      `Invalid Firestore ${label}: ${JSON.stringify(value)}`,
    );
  }
  return value;
}

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export const tariffDocId = (packageId: string, busId: string) =>
  `${assertIdSegment(packageId, "packageId")}_${assertIdSegment(busId, "busId")}`;

/** busDays/{busId}_{YYYY-MM-DD}: one document per bus per WIB date (laporan jurnal). */
export const busDayDocId = (busId: string, date: string) =>
  `${assertIdSegment(busId, "busId")}_${date}`;

export const invoiceDocId = (bookingId: string, kind: "DP" | "BALANCE") =>
  `${assertIdSegment(bookingId, "bookingId")}_${kind}`;

export const merchantRef = (invoiceCode: string, attemptNo: number) => {
  if (!Number.isSafeInteger(attemptNo) || attemptNo < 1) {
    throw new RangeError("attemptNo must be a positive integer");
  }
  return assertIdSegment(`${invoiceCode}-${attemptNo}`, "merchantRef");
};

export const receiptDocId = (
  environment: string,
  providerTransactionId: string,
) =>
  `midtrans_${assertIdSegment(environment, "environment")}_${assertIdSegment(
    providerTransactionId,
    "providerTransactionId",
  )}`;

export const manualReceiptDocId = (proofId: string) =>
  `manual_${assertIdSegment(proofId, "proofId")}`;

export const uniqueKeyDocId = (kind: UniqueKeyKind, value: string) =>
  `${kind}_${assertIdSegment(value, kind)}`;

export const reconciliationCaseDocId = (
  reasonCode: string,
  referenceKey: string,
) =>
  `${assertIdSegment(reasonCode, "reasonCode")}_${assertIdSegment(referenceKey, "referenceKey")}`;

/** SHA-256 keeps raw idempotency keys out of document IDs and console listings. */
export const idempotencyKeyDocId = (uid: string, action: string, key: string) =>
  sha256([uid, action, key].join("|"));

export const paymentEventKey = (parts: {
  provider: string;
  environment: string;
  orderId: string;
  transactionId: string;
  transactionStatus: string;
  statusCode: string;
}) =>
  sha256(
    [
      parts.provider,
      parts.environment,
      parts.orderId,
      parts.transactionId,
      parts.transactionStatus,
      parts.statusCode,
    ].join("|"),
  );

/** Canonical JSON (sorted keys) so equal payloads always hash equally. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export const requestHash = (payload: unknown) => sha256(canonicalJson(payload));

// Crockford base32 without I, L, O, U to avoid misreading codes over the phone.
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** D4: MB-YYMMDD-XXXXXX (WIB submit date + 6 random chars); uniqueness via uniqueKeys. */
export function generateBookingCode(now: Date): string {
  const date = toWibDate(now).replaceAll("-", "").slice(2);
  let suffix = "";
  for (let i = 0; i < 6; i += 1)
    suffix += CROCKFORD[randomInt(CROCKFORD.length)];
  return `MB-${date}-${suffix}`;
}
