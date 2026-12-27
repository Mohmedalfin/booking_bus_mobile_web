import type { RequestHandler } from "express";
import { AppError } from "./errors.js";
import { logger } from "./logger.js";

export type AppCheckMode = "off" | "monitor" | "enforce";

/** Melempar bila token tidak sah (tanda tangan, project, kedaluwarsa). */
export type AppCheckVerifier = (token: string) => Promise<unknown>;

const HEADER = "x-firebase-appcheck";

/**
 * Memastikan permintaan datang dari aplikasi resmi (F-01/NF-01). App Check melengkapi,
 * bukan menggantikan, autentikasi: ia tidak membawa identitas pengguna.
 * Token tidak pernah dicatat; log hanya memuat alasan, metode, dan path.
 */
export function appCheckGuard(options: {
  mode: AppCheckMode;
  verify?: AppCheckVerifier;
}): RequestHandler {
  const { mode, verify } = options;
  if (mode === "off") return (_req, _res, next) => next();
  if (!verify)
    throw new Error("APP_CHECK_MODE aktif tetapi verifier tidak ada");
  return async (req, _res, next) => {
    const token = req.get(HEADER);
    let reason: "missing" | "invalid" | null = null;
    if (!token) reason = "missing";
    else {
      try {
        await verify(token);
      } catch {
        reason = "invalid";
      }
    }
    if (!reason) return next();
    if (mode === "monitor") {
      logger.warn(
        { reason, method: req.method, path: req.path },
        "App Check: permintaan tanpa token sah (mode monitor, tetap diizinkan)",
      );
      return next();
    }
    throw new AppError(
      "APP_CHECK_FAILED",
      "Aplikasi tidak dapat diverifikasi. Perbarui atau pasang ulang aplikasi resmi.",
      { reason },
    );
  };
}
