import { Timestamp } from "firebase-admin/firestore";
import { describe, expect, it } from "vitest";
import {
  busSchema,
  busDaySchema,
  maintenanceSchema,
  paymentReceiptSchema,
  paymentSummarySchema,
  pricingSnapshotSchema,
} from "../../src/db/schemas/index.js";

const ts = (iso: string) => Timestamp.fromDate(new Date(iso));
const now = ts("2026-12-10T00:00:00Z");
const meta = { createdAt: now, updatedAt: now, version: 1 };

// BR §7.2 fixture: Rp500.000 × 2 + tol PER_TRIP Rp100.000 = Rp1.100.000 (TEST values).
const pricing = {
  schemaVersion: 1,
  tariffId: "pkg1_bus1",
  tariffVersion: 1,
  dailyRate: 500_000,
  dayCount: 2,
  dayCountingMode: "CALENDAR_WIB",
  lines: [
    {
      kind: "BUS",
      label: "Sewa bus",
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
  ],
  subtotalBus: 1_000_000,
  feesTotal: 100_000,
  total: 1_100_000,
  dpAmount: 330_000,
  balanceAmount: 770_000,
};

describe("schema invariants (DB-AC-04)", () => {
  it("accepts a consistent pricing snapshot", () => {
    expect(pricingSnapshotSchema.parse(pricing).total).toBe(1_100_000);
  });
  it.each([
    ["total tampered", { total: 10_000_000 }],
    ["day count tampered", { dayCount: 3 }],
    ["DP >= total", { dpAmount: 1_100_000, balanceAmount: 0 }],
    ["float money", { dailyRate: 500_000.5 }],
    ["negative fee", { feesTotal: -1 }],
  ])("rejects %s", (_label, patch) => {
    expect(
      pricingSnapshotSchema.safeParse({ ...pricing, ...patch }).success,
    ).toBe(false);
  });
  it("rejects unknown fields and enum values", () => {
    const bus = {
      code: "BUS-01",
      name: "Bus 01",
      type: "Big Bus",
      plateNumber: null,
      capacity: 45,
      facilities: ["AC"],
      photos: [],
      operationalStatus: "ACTIVE",
      isPublished: true,
      ...meta,
    };
    expect(busSchema.safeParse(bus).success).toBe(true);
    expect(busSchema.safeParse({ ...bus, isAvailable: true }).success).toBe(
      false,
    );
    expect(
      busSchema.safeParse({ ...bus, operationalStatus: "MAINTENANCE" }).success,
    ).toBe(false);
    expect(
      busSchema.safeParse({ ...bus, facilities: ["AC", "ac"] }).success,
    ).toBe(false);
  });
  it("enforces busDays shape", () => {
    const day = {
      busId: "bus1",
      date: "2026-12-12",
      monthKey: "2026-12",
      kind: "BOOKING",
      state: "HOLD",
      bookingId: "bk1",
      maintenanceId: null,
      holdExpiresAt: ts("2026-12-10T02:00:00Z"),
      reason: null,
      createdBy: "uid1",
      ...meta,
    };
    expect(busDaySchema.safeParse(day).success).toBe(true);
    expect(
      busDaySchema.safeParse({ ...day, holdExpiresAt: null }).success,
    ).toBe(false);
    expect(busDaySchema.safeParse({ ...day, bookingId: null }).success).toBe(
      false,
    );
    expect(
      busDaySchema.safeParse({ ...day, monthKey: "2027-01" }).success,
    ).toBe(false);
    expect(
      busDaySchema.safeParse({
        ...day,
        kind: "MAINTENANCE",
        bookingId: null,
        maintenanceId: null,
        state: "BLOCKED",
        holdExpiresAt: null,
      }).success,
    ).toBe(false);
    expect(
      busDaySchema.safeParse({
        ...day,
        kind: "MAINTENANCE",
        bookingId: null,
        maintenanceId: "m1",
        state: "BLOCKED",
        holdExpiresAt: null,
        reason: "Servis",
      }).success,
    ).toBe(true);
  });
  it("enforces maintenance record shape", () => {
    const record = {
      busId: "bus1",
      period: {
        start: ts("2026-12-12T01:00:00Z"),
        end: ts("2026-12-14T10:00:00Z"),
      },
      dayIds: ["bus1_2026-12-12"],
      reason: "Servis",
      status: "ACTIVE",
      endedAt: null,
      endedBy: null,
      endReason: null,
      createdBy: "uid1",
      ...meta,
    };
    expect(maintenanceSchema.safeParse(record).success).toBe(true);
    expect(
      maintenanceSchema.safeParse({ ...record, status: "ENDED" }).success,
    ).toBe(false);
  });
  it("keeps the payment ledger identities (BR-PAY-18)", () => {
    const summary = {
      status: "DP_PAID",
      obligation: 1_100_000,
      receivedVerified: 330_000,
      refundVerified: 0,
      appliedNet: 330_000,
      outstanding: 770_000,
      unapplied: 0,
      hasOpenReconciliation: false,
    };
    expect(paymentSummarySchema.safeParse(summary).success).toBe(true);
    expect(
      paymentSummarySchema.safeParse({ ...summary, outstanding: 0 }).success,
    ).toBe(false);
  });
  it("rejects receipts allocating more than the funds", () => {
    const receipt = {
      attemptId: "INV-MB-261210-7KQ4XZ-DP-1",
      invoiceId: "bk1_DP",
      bookingId: "bk1",
      customerUid: "uid1",
      source: "GATEWAY",
      amount: 330_000,
      currency: "IDR",
      paidAt: now,
      paidWibDate: "2026-12-10",
      verifiedAt: now,
      allocation: { invoiceId: "bk1_DP", amount: 330_000, appliedAt: now },
      reversedAmount: 0,
      createdAt: now,
    };
    expect(paymentReceiptSchema.safeParse(receipt).success).toBe(true);
    expect(
      paymentReceiptSchema.safeParse({
        ...receipt,
        allocation: { ...receipt.allocation, amount: 400_000 },
      }).success,
    ).toBe(false);
    expect(
      paymentReceiptSchema.safeParse({ ...receipt, source: "MANUAL" }).success,
    ).toBe(false);
  });
});
