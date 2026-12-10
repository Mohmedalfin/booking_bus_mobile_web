import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const canonical = (path: string) => {
  let full = resolve(path);
  try {
    full = realpathSync.native(full);
  } catch {
    // Keep the resolved path when the file cannot be resolved (e.g. virtual loaders).
  }
  // Windows paths are case-insensitive and tsx may report "d:\" vs "D:\".
  return process.platform === "win32" ? full.toLowerCase() : full;
};

/** True when this module is the script being run (works with tsx on Windows too). */
export function isMainModule(importMetaUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  return canonical(fileURLToPath(importMetaUrl)) === canonical(entry);
}
