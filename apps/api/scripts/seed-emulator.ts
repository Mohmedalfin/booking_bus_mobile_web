import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { isMainModule } from "./is-main.js";
import { loadEnv } from "../src/config/env.js";
import { createDatabase } from "../src/db/client.js";
import {
  COLLECTIONS,
  SETTINGS_DOCS,
  SUBCOLLECTIONS,
  tariffDocId,
  uniqueKeyDocId,
} from "../src/db/collections.js";
import {
  bookingPolicySettingSchema,
  busSchema,
  categorySchema,
  packageSchema,
  policyVersionSchema,
  tariffSchema,
  tariffVersionSchema,
  uniqueKeySchema,
} from "../src/db/schemas/index.js";
import { newScheduleGuard } from "../src/modules/scheduling/schedule-guard.js";

// Synthetic TEST data for the local emulator only. These numbers are NOT PO policy
// (DEC-03/05/06 are pending) and must never be written to a real project.
const SEED_TIME = new Date("2026-12-01T00:00:00Z");
const at = Timestamp.fromDate(SEED_TIME);
const meta = { createdAt: at, updatedAt: at, version: 1 };
const SEED_ACTOR = "seed-emulator";

export function assertEmulatorTarget(projectId: string) {
  if (!projectId.startsWith("demo-") || !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error(
      "Seed hanya boleh ke Firestore emulator dengan project demo-*",
    );
  }
}

const buses = [
  {
    id: "seed-bus-01",
    code: "BUS-01",
    name: "Mahendra 01",
    type: "Big Bus",
    capacity: 45,
  },
  {
    id: "seed-bus-02",
    code: "BUS-02",
    name: "Mahendra 02",
    type: "Big Bus",
    capacity: 50,
  },
  {
    id: "seed-bus-03",
    code: "BUS-03",
    name: "Mahendra 03",
    type: "Medium Bus",
    capacity: 31,
  },
];
// Same derivation as the tariff service: package label = cheapest active tariff.
const seedDailyRate = (bus: { capacity: number }) =>
  bus.capacity >= 45 ? 500_000 : 400_000;

const categories = [
  {
    id: "seed-cat-study-tour",
    name: "Study Tour",
    slug: "study-tour",
    sortOrder: 1,
  },
  { id: "seed-cat-ziarah", name: "Ziarah", slug: "ziarah", sortOrder: 2 },
];
const packages = [
  {
    id: "seed-pkg-jogja",
    categoryId: "seed-cat-study-tour",
    name: "Study Tour Yogyakarta",
    slug: "study-tour-yogyakarta",
  },
  {
    id: "seed-pkg-walisongo",
    categoryId: "seed-cat-ziarah",
    name: "Ziarah Wali Songo",
    slug: "ziarah-wali-songo",
  },
];

/** Idempotent: fixed IDs and timestamps, so running twice yields identical documents. */
export async function seedEmulatorData(
  firestore: Firestore,
  projectId: string,
) {
  assertEmulatorTarget(projectId);
  const batch = firestore.batch();
  const put = (path: string, data: object) =>
    batch.set(firestore.doc(path), data);
  const uniqueKey = (
    kind: Parameters<typeof uniqueKeyDocId>[0],
    value: string,
    ownerPath: string,
  ) =>
    put(
      `${COLLECTIONS.uniqueKeys}/${uniqueKeyDocId(kind, value)}`,
      uniqueKeySchema.parse({ kind, ownerPath, createdAt: at }),
    );

  put(
    `${COLLECTIONS.policyVersions}/test-policy-v1`,
    policyVersionSchema.parse({
      holdMinutes: 60,
      bufferBeforeMinutes: 60,
      bufferAfterMinutes: 60,
      minLeadTimeHours: 24,
      dpRule: { type: "PERCENT", percent: 30, roundingUnit: 1_000 },
      balanceDueRule: { hoursBeforeDeparture: 72 },
      cancellationRule: { status: "TEST_PLACEHOLDER" },
      dayCountingMode: "CALENDAR_WIB",
      note: "TEST — angka contoh emulator, bukan kebijakan PO",
      createdBy: SEED_ACTOR,
      createdAt: at,
    }),
  );
  put(
    `${COLLECTIONS.settings}/${SETTINGS_DOCS.bookingPolicy}`,
    bookingPolicySettingSchema.parse({
      activePolicyVersionId: "test-policy-v1",
      updatedBy: SEED_ACTOR,
      updatedAt: at,
      version: 1,
    }),
  );

  for (const bus of buses) {
    const path = `${COLLECTIONS.buses}/${bus.id}`;
    put(
      path,
      busSchema.parse({
        code: bus.code,
        name: bus.name,
        type: bus.type,
        plateNumber: null,
        capacity: bus.capacity,
        facilities: ["AC", "Reclining seat"],
        photos: [],
        operationalStatus: "ACTIVE",
        isPublished: true,
        ...meta,
      }),
    );
    put(
      `${COLLECTIONS.scheduleGuards}/${bus.id}`,
      newScheduleGuard(bus.id, SEED_TIME),
    );
    uniqueKey("busCode", bus.code, path);
  }
  for (const category of categories) {
    const path = `${COLLECTIONS.categories}/${category.id}`;
    put(
      path,
      categorySchema.parse({
        name: category.name,
        slug: category.slug,
        description: null,
        isPublished: true,
        sortOrder: category.sortOrder,
        ...meta,
      }),
    );
    uniqueKey("categorySlug", category.slug, path);
  }
  for (const pkg of packages) {
    const path = `${COLLECTIONS.packages}/${pkg.id}`;
    put(
      path,
      packageSchema.parse({
        categoryId: pkg.categoryId,
        name: pkg.name,
        slug: pkg.slug,
        description: `${pkg.name} (data uji emulator)`,
        routeScope: "TEST — cakupan rute contoh",
        inclusions: ["Driver", "BBM", "Kru standar"],
        photo: null,
        startingDailyRate: Math.min(...buses.map(seedDailyRate)),
        isPublished: true,
        ...meta,
      }),
    );
    uniqueKey("packageSlug", pkg.slug, path);
    for (const bus of buses) {
      const tariffId = tariffDocId(pkg.id, bus.id);
      const body = {
        packageId: pkg.id,
        busId: bus.id,
        dailyRate: seedDailyRate(bus),
        fees: [
          {
            feeId: "toll",
            name: "Tol",
            amount: 100_000,
            basis: "PER_TRIP" as const,
            mandatory: true,
          },
          {
            feeId: "crew-meal",
            name: "Konsumsi kru",
            amount: 50_000,
            basis: "PER_RENTAL_DAY" as const,
            mandatory: false,
          },
        ],
        isActive: true,
      };
      put(
        `${COLLECTIONS.tariffs}/${tariffId}`,
        tariffSchema.parse({ ...body, ...meta }),
      );
      put(
        `${COLLECTIONS.tariffs}/${tariffId}/${SUBCOLLECTIONS.tariffVersions}/1`,
        tariffVersionSchema.parse({
          ...body,
          version: 1,
          changedBy: SEED_ACTOR,
          createdAt: at,
        }),
      );
    }
  }
  await batch.commit();
  return {
    buses: buses.length,
    categories: categories.length,
    packages: packages.length,
    tariffs: buses.length * packages.length,
  };
}

if (isMainModule(import.meta.url)) {
  const env = loadEnv();
  if (env.FIREBASE_MODE !== "emulator")
    throw new Error("Seed hanya untuk FIREBASE_MODE=emulator");
  const database = createDatabase(env);
  try {
    await database.checkReady().catch(() => {
      throw new Error(
        `Firestore emulator tidak terjangkau di ${env.FIRESTORE_EMULATOR_HOST}; jalankan "npm run firebase:emulators" dulu`,
      );
    });
    console.log(
      "Seed emulator selesai:",
      await seedEmulatorData(database.firestore, env.FIREBASE_PROJECT_ID),
    );
  } finally {
    await database.close();
  }
}
