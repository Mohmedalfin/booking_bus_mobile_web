import { describe, expect, it } from "vitest";
import {
  countCalendarWibDays,
  parseInstant,
  toWibDate,
  wibMonthKeys,
} from "../../src/common/wib-time.js";

const at = (iso: string) => parseInstant(iso);
const days = (start: string, end: string) =>
  countCalendarWibDays({ start: at(start), end: at(end) });

describe("CALENDAR_WIB day count (BR-PRC-09, BR §7.2 fixtures)", () => {
  it.each([
    ["2026-12-09T06:00:00+07:00", "2026-12-09T22:00:00+07:00", 1],
    ["2026-12-09T06:00:00+07:00", "2026-12-10T22:00:00+07:00", 2],
    ["2026-12-09T23:00:00+07:00", "2026-12-10T01:00:00+07:00", 2],
    ["2026-12-09T06:00:00+07:00", "2026-12-10T00:00:00+07:00", 1],
    ["2026-12-09T00:00:00+07:00", "2026-12-11T00:00:00+07:00", 2],
  ])("%s → %s = %i hari", (start, end, expected) => {
    expect(days(start, end)).toBe(expected);
  });
  it("treats equivalent offsets identically", () => {
    expect(days("2026-12-08T23:00:00Z", "2026-12-09T15:00:00Z")).toBe(1);
    expect(days("2026-12-09T06:00:00+07:00", "2026-12-09T22:00:00+07:00")).toBe(
      1,
    );
  });
  it("crosses month and year boundaries", () => {
    expect(days("2026-12-31T20:00:00+07:00", "2027-01-01T08:00:00+07:00")).toBe(
      2,
    );
    expect(days("2027-02-28T06:00:00+07:00", "2027-03-01T06:00:00+07:00")).toBe(
      2,
    );
  });
  it("rejects end <= start", () => {
    expect(() =>
      days("2026-12-09T06:00:00+07:00", "2026-12-09T06:00:00+07:00"),
    ).toThrow(expect.objectContaining({ code: "INVALID_INTERVAL" }));
  });
  it("requires an explicit offset", () => {
    expect(() => parseInstant("2026-12-09T06:00:00")).toThrow(
      expect.objectContaining({ code: "INVALID_INTERVAL" }),
    );
    expect(() => parseInstant("bukan tanggal")).toThrow();
  });
});

describe("WIB keys", () => {
  it("uses the Jakarta date, not UTC", () => {
    expect(toWibDate(at("2026-12-09T18:00:00Z"))).toBe("2026-12-10");
  });
  it("lists every month touched, end exclusive", () => {
    expect(
      wibMonthKeys({
        start: at("2026-12-30T06:00:00+07:00"),
        end: at("2027-02-02T06:00:00+07:00"),
      }),
    ).toEqual(["2026-12", "2027-01", "2027-02"]);
    expect(
      wibMonthKeys({
        start: at("2026-12-30T06:00:00+07:00"),
        end: at("2027-01-01T00:00:00+07:00"),
      }),
    ).toEqual(["2026-12"]);
  });
});
