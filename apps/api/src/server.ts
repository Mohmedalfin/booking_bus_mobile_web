import { randomUUID } from "node:crypto";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createDatabase } from "./db/client.js";
import { logger } from "./common/logger.js";
import {
  createBucketProofStorage,
  createFileProofStorage,
  createMemoryProofStorage,
} from "./integrations/storage/proof-storage.js";
import { expirePending } from "./modules/jobs/jobs.routes.js";
import { startPeriodicJob } from "./modules/jobs/scheduler.js";
import { registerApiRoutes } from "./routes.js";

const env = loadEnv();
const db = createDatabase(env);
// Emulator lokal tidak punya Storage; byte bukti disimpan di memori proses (hilang saat restart).
// Tidak pernah dipakai di mode cloud.
const useMemoryStorage =
  !db.proofBucket && !env.PROOF_LOCAL_DIR && env.FIREBASE_MODE === "emulator";
const storage = db.proofBucket
  ? createBucketProofStorage(db.proofBucket)
  : env.PROOF_LOCAL_DIR
    ? createFileProofStorage(env.PROOF_LOCAL_DIR)
    : useMemoryStorage
      ? createMemoryProofStorage()
      : null;
if (!db.proofBucket && env.PROOF_LOCAL_DIR)
  logger.warn("Bukti pembayaran disimpan di disk server (PROOF_LOCAL_DIR)");
if (useMemoryStorage && !env.PROOF_LOCAL_DIR)
  logger.warn("Mode emulator: bukti pembayaran disimpan di memori proses");
if (!storage)
  logger.warn("PROOF_STORAGE_BUCKET belum diisi; unggah bukti menjawab 503");
const app = createApp({
  origins: env.CORS_ORIGINS,
  checkDatabase: db.checkReady,
  registerRoutes: (server) =>
    registerApiRoutes(server, {
      firestore: db.firestore,
      auth: db.auth,
      payments: { storage, enableDp: env.ENABLE_DP },
      jobSecret: env.JOB_SECRET,
      appCheck: {
        mode: env.APP_CHECK_MODE,
        verify: (token) => db.appCheck.verifyToken(token),
      },
      booking: {
        maxRentalDays: env.MAX_RENTAL_DAYS,
        paymentDeadlineHours: env.PAYMENT_DEADLINE_HOURS,
        enableDp: env.ENABLE_DP,
        dpPercent: env.DP_PERCENT,
        pelunasanLeadDays: env.FULL_PAYMENT_LEAD_DAYS,
      },
    }),
});
const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, "API listening");
  db.checkReady().catch(() =>
    logger.warn(
      { firebaseMode: env.FIREBASE_MODE },
      "Firebase belum siap; periksa ADC/GOOGLE_APPLICATION_CREDENTIALS atau emulator",
    ),
  );
});
const expireScheduler =
  env.EXPIRE_JOB_INTERVAL_MINUTES > 0
    ? startPeriodicJob({
        intervalMinutes: env.EXPIRE_JOB_INTERVAL_MINUTES,
        runOnStart: true,
        run: async () => {
          const result = await expirePending(
            db.firestore,
            () => new Date(),
            `scheduler-${randomUUID()}`,
          );
          if (result.dibatalkan > 0 || result.gagal > 0)
            logger.info(result, "Job kedaluwarsa selesai");
        },
      })
    : null;
if (expireScheduler)
  logger.info(
    { menit: env.EXPIRE_JOB_INTERVAL_MINUTES },
    "Job kedaluwarsa otomatis aktif",
  );
let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  expireScheduler?.stop();
  const timer = setTimeout(() => process.exit(1), 10000);
  timer.unref();
  server.close(() => {
    void db.close().finally(() => {
      clearTimeout(timer);
    });
  });
}
process.on("unhandledRejection", (reason) => {
  logger.fatal({ err: reason }, "Unhandled rejection; shutting down");
  process.exitCode = 1;
  shutdown();
});
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
