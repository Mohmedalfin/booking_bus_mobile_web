import { describe, expect, it } from "vitest";
import { calculateDp } from "../../src/modules/bookings/dp.js";

describe("calculateDp (BR-PRC-07, values from policy DEC-06)", () => {
  it("rounds PERCENT down to the rounding unit", () => {
    expect(
      calculateDp(1_100_000, {
        type: "PERCENT",
        percent: 30,
        roundingUnit: 1000,
      }),
    ).toEqual({
      dpAmount: 330_000,
      balanceAmount: 770_000,
    });
    expect(
      calculateDp(1_234_567, {
        type: "PERCENT",
        percent: 30,
        roundingUnit: 50_000,
      }).dpAmount,
    ).toBe(350_000);
  });

  it("uses FIXED as is", () => {
    expect(calculateDp(1_000_000, { type: "FIXED", amount: 250_000 })).toEqual({
      dpAmount: 250_000,
      balanceAmount: 750_000,
    });
  });

  it.each([
    ["fixed ≥ total", 500_000, { type: "FIXED" as const, amount: 500_000 }],
    [
      "percent rounds to zero",
      10_000,
      { type: "PERCENT" as const, percent: 10, roundingUnit: 5_000 },
    ],
  ])(
    "refuses a policy that cannot give 0 < DP < total: %s",
    (_label, total, rule) => {
      expect(() => calculateDp(total, rule)).toThrow(
        expect.objectContaining({ code: "POLICY_NOT_CONFIGURED" }),
      );
    },
  );
});
