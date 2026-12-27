import { logger } from "../../common/logger.js";

type SchedulerOptions = {
  run: () => Promise<unknown>;
  intervalMinutes: number;
  /** Jalankan sekali saat start untuk menyapu backlog sebelum API dimatikan. */
  runOnStart?: boolean;
};

/**
 * Pemicu berkala dalam proses (pengganti Cloud Scheduler saat API berjalan sendiri,
 * mis. paket Spark). Satu putaran tidak pernah tumpang tindih; kegagalan hanya dilog.
 * Job yang dijalankan harus idempoten (expirePending memeriksa ulang dalam transaksi).
 */
export function startPeriodicJob(options: SchedulerOptions) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await options.run();
    } catch (error) {
      logger.error({ err: error }, "Job terjadwal gagal");
    } finally {
      running = false;
    }
  };
  const timer = setInterval(
    () => void tick(),
    options.intervalMinutes * 60_000,
  );
  timer.unref();
  if (options.runOnStart) void tick();
  return { stop: () => clearInterval(timer) };
}
