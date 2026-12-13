import { createApp } from "../src/app.js";
import { loadEnv } from "../src/config/env.js";
import { createDatabase } from "../src/db/client.js";
import { logger } from "../src/common/logger.js";
import { createMidtransGateway } from "../src/integrations/midtrans/midtrans.client.js";
import {
  createBucketProofStorage,
  createMemoryProofStorage,
} from "../src/integrations/storage/proof-storage.js";
import { registerApiRoutes } from "../src/routes.js";

// HANYA untuk black box lokal: menggeser jam tepercaya server agar mulai/selesai perjalanan dapat diuji tanpa menunggu
// tanggal keberangkatan. Menolak berjalan di luar emulator. Token Firebase tetap diverifikasi dengan jam nyata.
const env = loadEnv();
if (env.FIREBASE_MODE !== "emulator")
  throw new Error("blackbox-server hanya untuk emulator");
const offsetMs = Number(process.env.BB_CLOCK_OFFSET_MINUTES ?? "0") * 60_000;
const now = () => new Date(Date.now() + offsetMs);
const db = createDatabase(env);
// env.ts guarantees the server key, signature key and merchant ID are set together.
const payments = {
  method: env.PAYMENT_METHOD,
  gateway: env.MIDTRANS_SERVER_KEY
    ? createMidtransGateway({ serverKey: env.MIDTRANS_SERVER_KEY })
    : null,
  merchantId: env.MIDTRANS_MERCHANT_ID ?? null,
  signatureKey: env.MIDTRANS_SIGNATURE_SECRET_KEY ?? null,
  clientKey: env.MIDTRANS_CLIENT_KEY ?? null,
  finishUrl: env.PAYMENT_FINISH_REDIRECT_URL ?? null,
};
if (payments.method === "gateway" && !payments.gateway)
  logger.warn("Midtrans belum dikonfigurasi; endpoint pembayaran menjawab 503");
// Emulator lokal tidak punya Storage; byte bukti disimpan di memori proses (hilang saat restart).
// Tidak pernah dipakai di mode cloud.
const useMemoryProofStorage =
  !db.proofBucket && env.FIREBASE_MODE === "emulator";
const proofs = {
  storage: db.proofBucket
    ? createBucketProofStorage(db.proofBucket)
    : useMemoryProofStorage
      ? createMemoryProofStorage()
      : null,
  graceMinutes: env.MANUAL_PROOF_GRACE_MINUTES,
};
if (useMemoryProofStorage)
  logger.warn("Mode emulator: bukti pembayaran disimpan di memori proses");
if (payments.method === "manual" && !proofs.storage)
  logger.warn("PROOF_STORAGE_BUCKET belum diisi; unggah bukti menjawab 503");
const app = createApp({
  origins: env.CORS_ORIGINS,
  checkDatabase: db.checkReady,
  registerRoutes: (server) =>
    registerApiRoutes(server, {
      firestore: db.firestore,
      auth: db.auth,
      now,
      payments,
      proofs,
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
let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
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
