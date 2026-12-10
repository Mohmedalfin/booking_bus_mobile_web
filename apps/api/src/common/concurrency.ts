import { AppError } from "./errors.js";

/** Optimistic concurrency for admin edits: the client echoes the version it read. */
export function assertExpectedVersion(current: number, expected: number) {
  if (current !== expected) {
    throw new AppError(
      "VERSION_CONFLICT",
      "Data sudah berubah, muat ulang lalu coba lagi",
      { currentVersion: current },
    );
  }
}

/** Catalog lists are small for a single PO; one bounded read keeps the API simple. */
export const CATALOG_LIST_LIMIT = 500;

/** Copy without one key (e.g. drop `expectedVersion` before persisting changes). */
export function omitKey<T extends object, K extends keyof T>(
  value: T,
  key: K,
): Omit<T, K> {
  const copy = { ...value };
  delete copy[key];
  return copy;
}
