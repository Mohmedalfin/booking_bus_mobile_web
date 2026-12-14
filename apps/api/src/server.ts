import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createDatabase } from "./db/client.js";
import { logger } from "./common/logger.js";
import { registerApiRoutes } from "./routes.js";

const env = loadEnv();
const db = createDatabase(env);
const app = createApp({
  origins: env.CORS_ORIGINS,
  checkDatabase: db.checkReady,
  registerRoutes: (server) =>
    registerApiRoutes(server, {
      firestore: db.firestore,
      auth: db.auth,
      booking: {
        maxRentalDays: env.MAX_RENTAL_DAYS,
        paymentDeadlineHours: env.PAYMENT_DEADLINE_HOURS,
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
