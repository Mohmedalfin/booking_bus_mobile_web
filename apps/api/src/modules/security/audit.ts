import {
  Timestamp,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import { COLLECTIONS } from "../../db/collections.js";
import { auditLogSchema } from "../../db/schemas/index.js";

export interface AuditEntry {
  aksi: string;
  entitas: string;
  entitasId: string;
  aktorUid: string | null;
  aktorRole: "customer" | "admin" | "system";
  sebelum?: Record<string, unknown> | null;
  sesudah?: Record<string, unknown> | null;
  catatan?: string | null;
  correlationId: string;
}

/** BR-AUD-01: audit append-only ditulis dalam transaksi yang sama dengan aksinya. */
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
      aksi: entry.aksi,
      entitas: entry.entitas,
      entitasId: entry.entitasId,
      aktorUid: entry.aktorUid,
      aktorRole: entry.aktorRole,
      sebelum: entry.sebelum ?? null,
      sesudah: entry.sesudah ?? null,
      catatan: entry.catatan ?? null,
      correlationId: entry.correlationId,
      waktu: Timestamp.fromDate(now),
    }),
  );
  return ref;
}

/** Hanya field yang berubah (perbandingan dalam), agar audit tidak menyalin seluruh dokumen. */
export function diffFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) {
  const sebelum: Record<string, unknown> = {};
  const sesudah: Record<string, unknown> = {};
  for (const key of Object.keys(after)) {
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      sebelum[key] = before[key] ?? null;
      sesudah[key] = after[key] ?? null;
    }
  }
  return { sebelum, sesudah };
}
