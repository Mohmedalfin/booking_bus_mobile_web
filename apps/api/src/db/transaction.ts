import type { Firestore, Transaction } from "firebase-admin/firestore";
import { AppError } from "../common/errors.js";

// Kode gRPC yang berarti "coba lagi nanti", bukan "request Anda salah".
const TRANSIENT_CODES = new Set([4, 8, 10, 14]); // DEADLINE_EXCEEDED, RESOURCE_EXHAUSTED, ABORTED, UNAVAILABLE
export const DEFAULT_MAX_ATTEMPTS = 5;

const isTransient = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  TRANSIENT_CODES.has(Number((error as { code?: unknown }).code));

/**
 * Menjalankan transaksi Firestore dengan batas retry. Callback bisa berjalan
 * berkali-kali: tidak boleh memanggil jaringan, mengirim email, atau membuat file.
 * Kontensi yang habis menjadi 503, bukan SCHEDULE_CONFLICT palsu.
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
