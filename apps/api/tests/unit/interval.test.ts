import { describe, expect, it } from "vitest";
import {
  isSlotBlocking,
  occupiedInterval,
  overlaps,
} from "../../src/modules/scheduling/interval.js";

const h = (hour: number) => new Date(Date.UTC(2026, 11, 9, hour));
const interval = (start: number, end: number) => ({
  start: h(start),
  end: h(end),
});

describe("interval rules (BR-SCH-01)", () => {
  it("treats touching boundaries as free and real overlap as conflict", () => {
    expect(overlaps(interval(8, 10), interval(10, 12))).toBe(false);
    expect(overlaps(interval(8, 10), interval(9, 12))).toBe(true);
    expect(overlaps(interval(8, 12), interval(9, 10))).toBe(true);
  });
  it("adds buffer exactly once per side", () => {
    expect(occupiedInterval(interval(8, 10), 60, 30)).toEqual({
      start: h(7),
      end: new Date(h(10).getTime() + 30 * 60_000),
    });
    expect(() => occupiedInterval(interval(8, 10), -1, 0)).toThrow();
  });
  it("ignores expired holds but always blocks allocations and maintenance", () => {
    const now = h(12);
    expect(isSlotBlocking({ state: "HOLD", holdExpiresAt: h(13) }, now)).toBe(
      true,
    );
    expect(isSlotBlocking({ state: "HOLD", holdExpiresAt: h(12) }, now)).toBe(
      false,
    );
    expect(isSlotBlocking({ state: "ALLOCATED" }, now)).toBe(true);
    expect(isSlotBlocking({ state: "BLOCKED" }, now)).toBe(true);
    expect(isSlotBlocking({ state: "RELEASED" }, now)).toBe(false);
    expect(isSlotBlocking({ state: "COMPLETED" }, now)).toBe(false);
  });
});
