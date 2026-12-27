import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startPeriodicJob } from "../../src/modules/jobs/scheduler.js";

describe("startPeriodicJob", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("menjalankan job tiap interval dan berhenti setelah stop", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const job = startPeriodicJob({ run, intervalMinutes: 5 });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(run).toHaveBeenCalledTimes(3);
    job.stop();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("runOnStart menjalankan sekali segera", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const job = startPeriodicJob({ run, intervalMinutes: 5, runOnStart: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
    job.stop();
  });

  it("tidak tumpang tindih dan tetap berjalan setelah kegagalan", async () => {
    let release: () => void = () => undefined;
    const run = vi
      .fn()
      .mockImplementationOnce(
        () => new Promise<void>((resolve) => (release = resolve)),
      )
      .mockRejectedValueOnce(new Error("gagal"))
      .mockResolvedValue(undefined);
    const job = startPeriodicJob({ run, intervalMinutes: 1 });
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.advanceTimersByTimeAsync(60_000); // putaran pertama belum selesai
    expect(run).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(60_000); // gagal, tidak menghentikan jadwal
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run).toHaveBeenCalledTimes(3);
    job.stop();
  });
});
