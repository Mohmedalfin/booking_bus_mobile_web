import { timingSafeEqual } from "node:crypto";
import { Router, type RequestHandler } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { sendData } from "../../common/http.js";
import { logger } from "../../common/logger.js";
import { COLLECTIONS } from "../../db/collections.js";
import { expireBooking } from "../bookings/booking.service.js";

const MAX_PER_RUN = 200;

/** AC-07.4/BR-PAY-11: membatalkan Pending (batas bayar) dan DP Dibayar (batas pelunasan) tanpa bukti menunggu. */
export async function expirePending(
  firestore: Firestore,
  now: () => Date,
  correlationId: string,
) {
  const bookings = firestore.collection(COLLECTIONS.bookings);
  const [pending, dpDibayar] = await Promise.all([
    bookings
      .where("status", "==", "Pending")
      .where("batasBayar", "<=", now())
      .limit(MAX_PER_RUN)
      .get(),
    // BR-PAY-11: DP yang tidak dilunasi sampai batas pelunasan dibatalkan (DP hangus).
    bookings
      .where("status", "==", "DP Dibayar")
      .where("batasPelunasan", "<=", now())
      .limit(MAX_PER_RUN)
      .get(),
  ]);
  const docs = [...pending.docs, ...dpDibayar.docs];
  let dibatalkan = 0;
  let dilewati = 0;
  let gagal = 0;
  for (const doc of docs) {
    try {
      const result = await expireBooking(firestore, now, doc.id, correlationId);
      if (result) dibatalkan += 1;
      else dilewati += 1;
    } catch (error) {
      gagal += 1;
      logger.error({ err: error, bookingId: doc.id }, "expirePending gagal");
    }
  }
  return { diperiksa: docs.length, dibatalkan, dilewati, gagal };
}

function secretMatches(provided: string, expected: string) {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Dipanggil Cloud Scheduler; bukan untuk klien. Tanpa JOB_SECRET endpoint tidak tersedia. */
export function createJobsRouter(deps: {
  firestore: Firestore;
  now: () => Date;
  secret: string | undefined;
}) {
  const router = Router();
  const guard: RequestHandler = (req, _res, next) => {
    const provided = req.get("x-job-secret") ?? "";
    if (!deps.secret)
      throw new AppError("NOT_FOUND", "Endpoint tidak ditemukan");
    if (!secretMatches(provided, deps.secret)) {
      throw new AppError("FORBIDDEN", "Akses tidak diizinkan");
    }
    next();
  };
  router.post("/internal/jobs/expire-pending", guard, async (_req, res) => {
    sendData(
      res,
      await expirePending(
        deps.firestore,
        deps.now,
        String(res.locals.requestId),
      ),
    );
  });
  return router;
}
