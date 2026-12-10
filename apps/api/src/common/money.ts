import { z } from "zod";
import { AppError } from "./errors.js";

// Rupiah is stored as an exact Firestore integer. The ceiling keeps every product
// of tariff × days far below Number.MAX_SAFE_INTEGER, so plain JS numbers stay exact.
export const MAX_IDR = 999_999_999_999;

export const idrSchema = z.number().int().min(0).max(MAX_IDR);

const apiAmountPattern = /^(0|[1-9][0-9]{0,11})$/;

export function assertIdr(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_IDR) {
    throw new AppError("INVALID_AMOUNT", "Nominal rupiah tidak valid");
  }
  return value;
}

export function multiplyIdr(amount: number, quantity: number): number {
  assertIdr(amount);
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new AppError("INVALID_AMOUNT", "Kuantitas tidak valid");
  }
  return assertIdr(amount * quantity);
}

export function sumIdr(amounts: readonly number[]): number {
  return assertIdr(
    amounts.reduce((total, amount) => total + assertIdr(amount), 0),
  );
}

export const idrToApi = (amount: number): string => String(assertIdr(amount));

export function idrFromApi(value: string): number {
  if (!apiAmountPattern.test(value)) {
    throw new AppError(
      "INVALID_AMOUNT",
      "Nominal harus string angka bulat rupiah",
    );
  }
  return assertIdr(Number(value));
}

/** API request amount: decimal string → exact integer rupiah (422 via Zod on failure). */
export const apiIdrSchema = z
  .string()
  .regex(apiAmountPattern, "Nominal harus string angka bulat rupiah")
  .transform(Number)
  .pipe(idrSchema);
