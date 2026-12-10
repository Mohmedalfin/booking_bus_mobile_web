import type {
  DocumentReference,
  DocumentSnapshot,
  Firestore,
} from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { idrToApi } from "../../common/money.js";
import { assertInterval, type Interval } from "../../common/wib-time.js";
import {
  COLLECTIONS,
  SETTINGS_DOCS,
  tariffDocId,
} from "../../db/collections.js";
import {
  bookingPolicySettingSchema,
  busSchema,
  categorySchema,
  packageSchema,
  policyVersionSchema,
  tariffSchema,
  type BusDoc,
  type CategoryDoc,
  type PackageDoc,
  type PolicyVersionDoc,
} from "../../db/schemas/index.js";
import { calculateTripPrice, type PriceBreakdown } from "../catalog/pricing.js";
import { occupiedInterval } from "../scheduling/interval.js";
import { calculateDp } from "./dp.js";
import type { QuoteInput } from "./booking.schemas.js";

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

/** `tx.get` inside a transaction, `ref.get` outside: the same checks serve quote and submit. */
export type DocReader = (ref: DocumentReference) => Promise<DocumentSnapshot>;

export interface Evaluation {
  trip: Interval;
  occupied: Interval;
  holdExpiresAt: Date;
  balanceDueAt: Date;
  policyVersionId: string;
  policy: PolicyVersionDoc;
  pkg: PackageDoc;
  category: CategoryDoc & { id: string };
  bus: BusDoc;
  pricing: PriceBreakdown & { dpAmount: number; balanceAmount: number };
}

const unavailable = (reason: string, message: string) =>
  new AppError("RESOURCE_CHANGED", message, { reason });

export async function loadActivePolicy(firestore: Firestore, read: DocReader) {
  const pointer = await read(
    firestore.collection(COLLECTIONS.settings).doc(SETTINGS_DOCS.bookingPolicy),
  );
  if (!pointer.exists)
    throw new AppError(
      "POLICY_NOT_CONFIGURED",
      "Kebijakan booking belum diatur admin",
    );
  const { activePolicyVersionId } = bookingPolicySettingSchema.parse(
    pointer.data(),
  );
  const snapshot = await read(
    firestore.collection(COLLECTIONS.policyVersions).doc(activePolicyVersionId),
  );
  if (!snapshot.exists)
    throw new AppError(
      "POLICY_NOT_CONFIGURED",
      "Kebijakan booking aktif tidak ditemukan",
    );
  return {
    id: activePolicyVersionId,
    policy: policyVersionSchema.parse(snapshot.data()),
  };
}

/** BR-BKG-03 / DEC-05: departure must respect lead time and lie after the hold deadline. */
export function checkTiming(
  trip: Interval,
  policy: PolicyVersionDoc,
  now: Date,
) {
  assertInterval(trip);
  if (trip.start.getTime() <= now.getTime()) {
    throw new AppError("INVALID_INTERVAL", "Waktu berangkat sudah lewat");
  }
  if (
    trip.start.getTime() - now.getTime() <
    policy.minLeadTimeHours * HOUR_MS
  ) {
    throw new AppError(
      "INVALID_INTERVAL",
      "Waktu berangkat kurang dari batas minimal pemesanan",
      {
        minLeadTimeHours: policy.minLeadTimeHours,
      },
    );
  }
  const holdExpiresAt = new Date(
    now.getTime() + policy.holdMinutes * MINUTE_MS,
  );
  if (holdExpiresAt.getTime() > trip.start.getTime()) {
    throw new AppError(
      "INVALID_INTERVAL",
      "Batas pembayaran DP melewati waktu berangkat",
    );
  }
  return {
    holdExpiresAt,
    balanceDueAt: new Date(
      trip.start.getTime() -
        policy.balanceDueRule.hoursBeforeDeparture * HOUR_MS,
    ),
    occupied: occupiedInterval(
      trip,
      policy.bufferBeforeMinutes,
      policy.bufferAfterMinutes,
    ),
  };
}

/**
 * Re-checks everything the client may have seen (BR-MST-02/03, BR-PRC-12) and prices
 * the trip with the authoritative formula. Reads only; never reserves the bus.
 */
export async function evaluateBooking(
  firestore: Firestore,
  read: DocReader,
  input: QuoteInput,
  now: Date,
): Promise<Evaluation> {
  const trip = { start: input.tripStart, end: input.tripEnd };
  const active = await loadActivePolicy(firestore, read);
  const timing = checkTiming(trip, active.policy, now);

  const tariffId = tariffDocId(input.packageId, input.busId);
  const [pkgSnap, busSnap, tariffSnap] = await Promise.all([
    read(firestore.collection(COLLECTIONS.packages).doc(input.packageId)),
    read(firestore.collection(COLLECTIONS.buses).doc(input.busId)),
    read(firestore.collection(COLLECTIONS.tariffs).doc(tariffId)),
  ]);
  const pkg = pkgSnap.exists ? packageSchema.parse(pkgSnap.data()) : null;
  if (!pkg || !pkg.isPublished)
    throw unavailable("PACKAGE_UNAVAILABLE", "Paket tidak tersedia");
  const categorySnap = await read(
    firestore.collection(COLLECTIONS.categories).doc(pkg.categoryId),
  );
  const category = categorySnap.exists
    ? categorySchema.parse(categorySnap.data())
    : null;
  if (!category || !category.isPublished)
    throw unavailable("PACKAGE_UNAVAILABLE", "Paket tidak tersedia");
  const bus = busSnap.exists ? busSchema.parse(busSnap.data()) : null;
  if (!bus || !bus.isPublished || bus.operationalStatus !== "ACTIVE") {
    throw unavailable("BUS_UNAVAILABLE", "Bus tidak tersedia untuk pemesanan");
  }
  const tariff = tariffSnap.exists
    ? tariffSchema.parse(tariffSnap.data())
    : null;
  if (!tariff || !tariff.isActive)
    throw unavailable(
      "TARIFF_UNAVAILABLE",
      "Bus ini tidak memiliki tarif aktif untuk paket tersebut",
    );
  if (input.participants > bus.capacity) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Jumlah peserta melebihi kapasitas bus",
      { capacity: bus.capacity },
    );
  }

  const price = calculateTripPrice({
    tariffId,
    tariff,
    busLabel: `${bus.name} (${bus.code})`,
    trip,
    selectedFeeIds: input.selectedFeeIds,
  });
  const dp = calculateDp(price.total, active.policy.dpRule);
  return {
    trip,
    ...timing,
    policyVersionId: active.id,
    policy: active.policy,
    pkg,
    category: { id: categorySnap.id, ...category },
    bus,
    pricing: { ...price, ...dp },
  };
}

export function toQuoteDto(evaluation: Evaluation) {
  const p = evaluation.pricing;
  return {
    trip: {
      start: evaluation.trip.start.toISOString(),
      end: evaluation.trip.end.toISOString(),
    },
    tariffId: p.tariffId,
    tariffVersion: p.tariffVersion,
    policyVersionId: evaluation.policyVersionId,
    dayCount: p.dayCount,
    dayCountingMode: p.dayCountingMode,
    lines: p.lines.map((l) => ({
      ...l,
      unitAmount: idrToApi(l.unitAmount),
      lineTotal: idrToApi(l.lineTotal),
    })),
    subtotalBus: idrToApi(p.subtotalBus),
    feesTotal: idrToApi(p.feesTotal),
    total: idrToApi(p.total),
    dpAmount: idrToApi(p.dpAmount),
    balanceAmount: idrToApi(p.balanceAmount),
    /** Indicative only: the real deadline starts at submit (BR-SCH-04). */
    holdMinutes: evaluation.policy.holdMinutes,
    balanceDueAt: evaluation.balanceDueAt.toISOString(),
    // Echo back in submit `expected` (BR-BKG-10).
    expected: {
      total: idrToApi(p.total),
      tariffVersion: p.tariffVersion,
      policyVersionId: evaluation.policyVersionId,
    },
  };
}
