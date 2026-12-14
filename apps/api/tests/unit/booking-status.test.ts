import { describe, expect, it } from "vitest";
import {
  hasTripEnded,
  nextStatus,
  releasesSchedule,
} from "../../src/domain/booking-status.js";

describe("nextStatus (BR-STS)", () => {
  it("menerima transisi pada tabel", () => {
    expect(nextStatus("Pending", "verifikasi", "admin")).toBe("Lunas");
    expect(nextStatus("Pending", "batal", "customer")).toBe("Dibatalkan");
    expect(nextStatus("Pending", "batal", "system")).toBe("Dibatalkan");
    expect(nextStatus("Lunas", "selesai", "admin")).toBe("Selesai");
    expect(nextStatus("Lunas", "batal", "admin")).toBe("Dibatalkan");
  });

  it("menolak transisi di luar tabel", () => {
    expect(() => nextStatus("Pending", "selesai", "admin")).toThrow(
      /INVALID|tidak dapat/,
    );
    expect(() => nextStatus("Selesai", "batal", "admin")).toThrow();
    expect(() => nextStatus("Dibatalkan", "verifikasi", "admin")).toThrow();
    expect(() => nextStatus("Lunas", "verifikasi", "admin")).toThrow();
  });

  it("menolak aktor yang tidak berhak (BR-STS-03)", () => {
    expect(() => nextStatus("Lunas", "batal", "customer")).toThrow();
    expect(() => nextStatus("Lunas", "batal", "system")).toThrow();
    expect(() => nextStatus("Pending", "verifikasi", "customer")).toThrow();
  });

  it("hanya Dibatalkan yang melepas jadwal", () => {
    expect(releasesSchedule("Dibatalkan")).toBe(true);
    expect(releasesSchedule("Selesai")).toBe(false);
    expect(releasesSchedule("Lunas")).toBe(false);
  });

  it("Selesai hanya setelah tanggal pulang terlewat", () => {
    expect(hasTripEnded("2026-12-20", "2026-12-20")).toBe(false);
    expect(hasTripEnded("2026-12-20", "2026-12-21")).toBe(true);
  });
});
