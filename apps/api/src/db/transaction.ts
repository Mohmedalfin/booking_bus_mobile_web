import {
  Timestamp,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import { AppError } from "../common/errors.js";
import {
  COLLECTIONS,
  idempotencyKeyDocId,
  requestHash,
  uniqueKeyDocId,
  type UniqueKeyKind,
} from "./collections.js";
import { idempotencyKeySchema, uniqueKeySchema } from "./schemas/index.js";

// gRPC codes that mean "try again later", not "your request is invalid".
const TRANSIENT_CODES = new Set([4, 8, 10, 14]); // DEADLINE_EXCEEDED, RESOURCE_EXHAUSTED, ABORTED, UNAVAILABLE
export const DEFAULT_MAX_ATTEMPTS = 5;

const isTransient = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  TRANSIENT_CODES.has(Number((error as { code?: unknown }).code));

/**
 * Runs a Firestore transaction with a bounded retry count. The callback may run
 * several times, so it must not call networks, send email or generate files.
 * Exhausted contention becomes 503, never a fabricated SCHEDULE_CONFLICT.
 */
export async function runDomainTransaction<T>(
  firestore: Firestore,
  callback: (tx: Transaction) => Promise<T>,
  options: { maxAttempts?: number } = {},
): Promise<T> {
  try {
    return await firestore.runTransaction(callback, {
      maxAttempts: options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (isTransient(error)) {
      throw new AppError(
        "DEPENDENCY_UNAVAILABLE",
        "Database sedang sibuk, silakan coba lagi",
      );
    }
    throw error;
  }
}

/**
 * Read phase of a unique-key claim. Throws DUPLICATE_KEY when another owner holds
 * the value; returns the write to perform after all other reads are done.
 */
export async function prepareUniqueKey(
  firestore: Firestore,
  tx: Transaction,
  input: { kind: UniqueKeyKind; value: string; ownerPath: string; now: Date },
): Promise<() => void> {
  const ref = firestore
    .collection(COLLECTIONS.uniqueKeys)
    .doc(uniqueKeyDocId(input.kind, input.value));
  const existing = await tx.get(ref);
  if (existing.exists) {
    if (existing.get("ownerPath") === input.ownerPath) return () => {};
    throw new AppError("DUPLICATE_KEY", "Nilai sudah dipakai", {
      kind: input.kind,
    });
  }
  const data = uniqueKeySchema.parse({
    kind: input.kind,
    ownerPath: input.ownerPath,
    createdAt: Timestamp.fromDate(input.now),
  });
  return () => tx.create(ref, data);
}

export type IdempotencyCheck =
  | { status: "replay"; resultRef: string }
  | { status: "new"; record: (resultRef: string) => void };

/**
 * BR-BKG-07: same key + same payload replays the stored result; same key with a
 * different payload is a conflict. The record is written in the same transaction
 * as the effect, so a rollback never leaves a dangling claim.
 */
export async function checkIdempotency(
  firestore: Firestore,
  tx: Transaction,
  input: {
    uid: string;
    action: string;
    key: string;
    payload: unknown;
    now: Date;
    ttlHours: number;
  },
): Promise<IdempotencyCheck> {
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(input.key)) {
    throw new AppError("VALIDATION_ERROR", "Idempotency-Key tidak valid");
  }
  const ref = firestore
    .collection(COLLECTIONS.idempotencyKeys)
    .doc(idempotencyKeyDocId(input.uid, input.action, input.key));
  const hash = requestHash(input.payload);
  const snapshot = await tx.get(ref);
  if (snapshot.exists) {
    const stored = idempotencyKeySchema.parse(snapshot.data());
    if (stored.action !== input.action || stored.requestHash !== hash) {
      throw new AppError(
        "IDEMPOTENCY_CONFLICT",
        "Idempotency-Key dipakai untuk permintaan berbeda",
      );
    }
    return { status: "replay", resultRef: stored.resultRef };
  }
  return {
    status: "new",
    record: (resultRef) =>
      tx.create(
        ref,
        idempotencyKeySchema.parse({
          action: input.action,
          requestHash: hash,
          state: "COMPLETED",
          resultRef,
          createdAt: Timestamp.fromDate(input.now),
          expiresAt: Timestamp.fromMillis(
            input.now.getTime() + input.ttlHours * 3_600_000,
          ),
        }),
      ),
  };
}
