import { AppError } from "../../common/errors.js";
import { multiplyIdr, sumIdr } from "../../common/money.js";
import { countCalendarWibDays, type Interval } from "../../common/wib-time.js";
import type { TariffDoc } from "../../db/schemas/index.js";

export type PriceLine =
  | {
      kind: "BUS";
      label: string;
      unitAmount: number;
      quantity: number;
      lineTotal: number;
    }
  | {
      kind: "FEE";
      feeId: string;
      label: string;
      basis: "PER_TRIP" | "PER_RENTAL_DAY";
      unitAmount: number;
      quantity: number;
      lineTotal: number;
    };

export interface PriceBreakdown {
  tariffId: string;
  tariffVersion: number;
  dailyRate: number;
  dayCount: number;
  dayCountingMode: "CALENDAR_WIB";
  lines: PriceLine[];
  subtotalBus: number;
  feesTotal: number;
  total: number;
}

/**
 * BR-PRC-01/09/11 authoritative formula, shared by quote and submit (PH-04):
 *   subtotalBus = dailyRate × dayCount
 *   fee line    = amount × (PER_TRIP ? 1 : dayCount)
 *   total       = subtotalBus + Σ applicable fees
 * Mandatory fees always apply; optional fees only when selected. Integer rupiah only.
 */
export function calculateTripPrice(input: {
  tariffId: string;
  tariff: TariffDoc;
  busLabel: string;
  trip: Interval;
  selectedFeeIds?: readonly string[];
}): PriceBreakdown {
  const { tariff } = input;
  if (!tariff.isActive) {
    throw new AppError(
      "POLICY_NOT_CONFIGURED",
      "Tarif paket untuk bus ini tidak aktif",
    );
  }
  const selected = new Set(input.selectedFeeIds ?? []);
  const known = new Set(tariff.fees.map((fee) => fee.feeId));
  const unknown = [...selected].filter((id) => !known.has(id));
  if (unknown.length > 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Biaya tambahan tidak tersedia untuk tarif ini",
      {
        feeIds: unknown,
      },
    );
  }

  const dayCount = countCalendarWibDays(input.trip);
  const subtotalBus = multiplyIdr(tariff.dailyRate, dayCount);
  const lines: PriceLine[] = [
    {
      kind: "BUS",
      label: input.busLabel,
      unitAmount: tariff.dailyRate,
      quantity: dayCount,
      lineTotal: subtotalBus,
    },
  ];
  for (const fee of tariff.fees) {
    if (!fee.mandatory && !selected.has(fee.feeId)) continue;
    const quantity = fee.basis === "PER_TRIP" ? 1 : dayCount;
    lines.push({
      kind: "FEE",
      feeId: fee.feeId,
      label: fee.name,
      basis: fee.basis,
      unitAmount: fee.amount,
      quantity,
      lineTotal: multiplyIdr(fee.amount, quantity),
    });
  }
  const feesTotal = sumIdr(
    lines.filter((l) => l.kind === "FEE").map((l) => l.lineTotal),
  );
  return {
    tariffId: input.tariffId,
    tariffVersion: tariff.version,
    dailyRate: tariff.dailyRate,
    dayCount,
    dayCountingMode: "CALENDAR_WIB",
    lines,
    subtotalBus,
    feesTotal,
    total: sumIdr([subtotalBus, feesTotal]),
  };
}
