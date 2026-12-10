import { Timestamp } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";
import { MAX_IDR } from "../../src/common/money.js";
import {
  pricingSnapshotSchema,
  type TariffDoc,
} from "../../src/db/schemas/index.js";
import { calculateTripPrice } from "../../src/modules/catalog/pricing.js";

// BR §7.2 fixtures. Nominal values are test data, not PO prices.
const at = Timestamp.fromDate(new Date("2026-12-01T00:00:00Z"));
const tariff = (
  fees: TariffDoc["fees"] = [],
  over: Partial<TariffDoc> = {},
): TariffDoc => ({
  packageId: "pkg",
  busId: "bus",
  dailyRate: 500_000,
  fees,
  isActive: true,
  createdAt: at,
  updatedAt: at,
  version: 3,
  ...over,
});
const toll = {
  feeId: "toll",
  name: "Tol",
  amount: 100_000,
  basis: "PER_TRIP" as const,
  mandatory: true,
};
const meals = {
  feeId: "meals",
  name: "Konsumsi kru",
  amount: 50_000,
  basis: "PER_RENTAL_DAY" as const,
  mandatory: true,
};
const wib = (iso: string) => new Date(`${iso}+07:00`);
const price = (
  t: TariffDoc,
  start: string,
  end: string,
  selectedFeeIds?: string[],
) =>
  calculateTripPrice({
    tariffId: "pkg_bus",
    tariff: t,
    busLabel: "Bus BUS-01",
    trip: { start: wib(start), end: wib(end) },
    selectedFeeIds,
  });

describe("calculateTripPrice — BR §7.2 acceptance fixtures", () => {
  it.each([
    [
      "same day 06:00–22:00",
      tariff(),
      "2026-12-09T06:00",
      "2026-12-09T22:00",
      1,
      500_000,
    ],
    [
      "two days + toll PER_TRIP",
      tariff([toll]),
      "2026-12-09T06:00",
      "2026-12-10T22:00",
      2,
      1_100_000,
    ],
    [
      "23:00–01:00 crosses midnight",
      tariff(),
      "2026-12-09T23:00",
      "2026-12-10T01:00",
      2,
      1_000_000,
    ],
    [
      "ends exactly 00:00",
      tariff(),
      "2026-12-09T06:00",
      "2026-12-10T00:00",
      1,
      500_000,
    ],
    [
      "00:00→00:00 two days + meals PER_RENTAL_DAY",
      tariff([meals]),
      "2026-12-09T00:00",
      "2026-12-11T00:00",
      2,
      1_100_000,
    ],
  ])("%s", (_label, t, start, end, days, total) => {
    const result = price(t, start, end);
    expect(result.dayCount).toBe(days);
    expect(result.total).toBe(total);
    expect(result.total).not.toBe(10_000_000);
  });

  it("builds lines that satisfy the booking pricing snapshot invariants", () => {
    const result = price(
      tariff([toll, meals]),
      "2026-12-09T00:00",
      "2026-12-11T00:00",
    );
    expect(result.lines).toEqual([
      {
        kind: "BUS",
        label: "Bus BUS-01",
        unitAmount: 500_000,
        quantity: 2,
        lineTotal: 1_000_000,
      },
      {
        kind: "FEE",
        feeId: "toll",
        label: "Tol",
        basis: "PER_TRIP",
        unitAmount: 100_000,
        quantity: 1,
        lineTotal: 100_000,
      },
      {
        kind: "FEE",
        feeId: "meals",
        label: "Konsumsi kru",
        basis: "PER_RENTAL_DAY",
        unitAmount: 50_000,
        quantity: 2,
        lineTotal: 100_000,
      },
    ]);
    const { dayCountingMode, ...rest } = result;
    // DP comes from policy in PH-04; any valid split proves the rest of the shape.
    expect(() =>
      pricingSnapshotSchema.parse({
        schemaVersion: 1,
        ...rest,
        dayCountingMode,
        dpAmount: 1,
        balanceAmount: result.total - 1,
      }),
    ).not.toThrow();
    expect(result.tariffVersion).toBe(3);
  });

  it("charges optional fees only when selected; explicit zero fee stays visible", () => {
    const parking = {
      feeId: "parking",
      name: "Parkir",
      amount: 25_000,
      basis: "PER_TRIP" as const,
      mandatory: false,
    };
    const included = {
      feeId: "ferry",
      name: "Penyeberangan",
      amount: 0,
      basis: "PER_TRIP" as const,
      mandatory: true,
    };
    const t = tariff([parking, included]);
    expect(price(t, "2026-12-09T06:00", "2026-12-09T22:00").total).toBe(
      500_000,
    );
    expect(
      price(t, "2026-12-09T06:00", "2026-12-09T22:00", ["parking"]).total,
    ).toBe(525_000);
    expect(
      price(t, "2026-12-09T06:00", "2026-12-09T22:00").lines.map(
        (l) => l.lineTotal,
      ),
    ).toEqual([500_000, 0]);
  });

  it("handles month/year boundaries and equivalent offsets", () => {
    expect(
      price(tariff(), "2026-12-31T20:00", "2027-01-01T08:00").dayCount,
    ).toBe(2);
    const utc = calculateTripPrice({
      tariffId: "pkg_bus",
      tariff: tariff(),
      busLabel: "Bus",
      trip: {
        start: new Date("2026-12-08T23:00:00Z"),
        end: new Date("2026-12-09T15:00:00Z"),
      },
    });
    expect(utc.dayCount).toBe(1);
  });

  it("rejects unknown fee ids, inactive tariffs, invalid intervals and overflow", () => {
    expect(() =>
      price(tariff([toll]), "2026-12-09T06:00", "2026-12-09T22:00", ["hack"]),
    ).toThrow(expect.objectContaining({ code: "VALIDATION_ERROR" }));
    expect(() =>
      price(
        tariff([], { isActive: false }),
        "2026-12-09T06:00",
        "2026-12-09T22:00",
      ),
    ).toThrow(expect.objectContaining({ code: "POLICY_NOT_CONFIGURED" }));
    expect(() =>
      price(tariff(), "2026-12-09T06:00", "2026-12-09T06:00"),
    ).toThrow(expect.objectContaining({ code: "INVALID_INTERVAL" }));
    expect(() =>
      price(
        tariff([], { dailyRate: MAX_IDR }),
        "2026-12-09T06:00",
        "2026-12-11T06:00",
      ),
    ).toThrow(expect.objectContaining({ code: "INVALID_AMOUNT" }));
  });
});
