import { describe, expect, it } from "vitest";
import {
  addDays,
  datesInRange,
  inclusiveDayCount,
  isDateOnly,
  validateRentalRange,
} from "../../src/common/dates.js";
import { toWibDate } from "../../src/common/wib-time.js";
import { busDayDocId } from "../../src/db/collections.js";

describe("tanggal bisnis WIB", () => {
  it("memvalidasi tanggal kalender nyata", () => {
    expect(isDateOnly("2026-12-31")).toBe(true);
    expect(isDateOnly("2026-02-30")).toBe(false);
    expect(isDateOnly("2026-2-3")).toBe(false);
  });

  it("jumlah hari inklusif dan daftar tanggal (BR-TIME-02)", () => {
    expect(inclusiveDayCount("2026-12-30", "2027-01-02")).toBe(4);
    expect(datesInRange("2026-12-30", "2027-01-02")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
    expect(datesInRange("2026-12-05", "2026-12-04")).toEqual([]);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("toWibDate memakai hari WIB, bukan UTC", () => {
    expect(toWibDate(new Date("2026-12-14T18:00:00Z"))).toBe("2026-12-15");
    expect(toWibDate(new Date("2026-12-14T16:59:00Z"))).toBe("2026-12-14");
  });

  it("validateRentalRange menegakkan BR-TIME-04", () => {
    const today = "2026-12-14";
    expect(
      validateRentalRange(
        { tanggalBerangkat: "2026-12-14", tanggalPulang: "2026-12-16" },
        today,
        14,
      ),
    ).toBe(3);
    expect(() =>
      validateRentalRange(
        { tanggalBerangkat: "2026-12-13", tanggalPulang: "2026-12-16" },
        today,
        14,
      ),
    ).toThrow(/lampau/);
    expect(() =>
      validateRentalRange(
        { tanggalBerangkat: "2026-12-16", tanggalPulang: "2026-12-15" },
        today,
        14,
      ),
    ).toThrow(/sebelum/);
    expect(() =>
      validateRentalRange(
        { tanggalBerangkat: "2026-12-14", tanggalPulang: "2026-12-27" },
        today,
        14,
      ),
    ).not.toThrow();
    expect(() =>
      validateRentalRange(
        { tanggalBerangkat: "2026-12-14", tanggalPulang: "2026-12-28" },
        today,
        14,
      ),
    ).toThrow(/Maksimal/);
  });

  it("ID busDays deterministik per bus per hari", () => {
    expect(busDayDocId("bus-1", "2026-12-20")).toBe("bus-1_2026-12-20");
    expect(() => busDayDocId("bus/1", "2026-12-20")).toThrow();
    expect(() => busDayDocId("bus-1", "2026-13-20")).toThrow();
  });
});
