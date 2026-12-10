import {
  Timestamp,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import { canonicalJson, COLLECTIONS } from "../../db/collections.js";
import { auditLogSchema } from "../../db/schemas/index.js";

export interface AuditEntry {
  actorUid: string | null;
  source: "CUSTOMER" | "ADMIN" | "SYSTEM" | "PROVIDER";
  resourceType: string;
  resourceId: string;
  action: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string | null;
  correlationId: string;
}

/** BR-SEC-03: append-only audit written in the same transaction as the action. */
export function writeAudit(
  firestore: Firestore,
  tx: Transaction,
  entry: AuditEntry,
  now: Date,
) {
  const ref = firestore.collection(COLLECTIONS.auditLogs).doc();
  tx.create(
    ref,
    auditLogSchema.parse({
      actorUid: entry.actorUid,
      source: entry.source,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      action: entry.action,
      before: entry.before ?? null,
      after: entry.after ?? null,
      reason: entry.reason ?? null,
      correlationId: entry.correlationId,
      at: Timestamp.fromDate(now),
    }),
  );
  return ref;
}

/** Only the fields that changed (deep compare), so audit rows never copy whole documents. */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) {
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  for (const key of Object.keys(after)) {
    if (canonicalJson(before[key]) !== canonicalJson(after[key])) {
      changedBefore[key] = before[key] ?? null;
      changedAfter[key] = after[key] ?? null;
    }
  }
  return { before: changedBefore, after: changedAfter };
}
