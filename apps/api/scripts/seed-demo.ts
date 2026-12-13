import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { isMainModule } from "./is-main.js";
import { assertEmulatorTarget } from "./seed-emulator.js";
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
  paymentInstructionsSchema,
  policyVersionSchema,
  tariffSchema,
  tariffVersionSchema,
  uniqueKeySchema,
} from "../src/db/schemas/index.js";
import { newScheduleGuard } from "../src/modules/scheduling/schedule-guard.js";

// Data DEMO untuk emulator lokal: katalog yang terlihat nyata untuk uji UI customer.
// Tarif, kebijakan dan rekening di bawah ini BUKAN nilai PO; jangan pernah ditulis ke project nyata.
const SEED_TIME = new Date("2026-12-01T00:00:00Z");
const at = Timestamp.fromDate(SEED_TIME);
const meta = { createdAt: at, updatedAt: at, version: 1 };
const ACTOR = "seed-demo";
/** Foto dibundel di aplikasi (assets/photos); prefix `asset:` dipetakan klien. */
const asset = (name: string) => `asset:${name}.jpg`;

const FACILITY = {
  executive: ["AC", "Toilet", "Reclining seat", "Audio video", "USB charger"],
  deluxe: ["AC", "Toilet", "Reclining seat", "Karaoke"],
  medium: ["AC", "Reclining seat", "Audio video"],
};
const buses = [
  {
    id: "demo-bus-01",
    code: "MJG-01",
    name: "Jetbus Executive 3",
    type: "Executive",
    capacity: 40,
    plate: "H7001MJ",
    facilities: FACILITY.executive,
    rate: 3_800_000,
  },
  {
    id: "demo-bus-02",
    code: "MJG-02",
    name: "Mahendra Deluxe 1",
    type: "Deluxe",
    capacity: 45,
    plate: "H7002MJ",
    facilities: FACILITY.deluxe,
    rate: 3_200_000,
  },
  {
    id: "demo-bus-03",
    code: "MJG-03",
    name: "Mahendra Deluxe 2",
    type: "Deluxe",
    capacity: 45,
    plate: "H7003MJ",
    facilities: FACILITY.deluxe,
    rate: 3_200_000,
  },
  {
    id: "demo-bus-04",
    code: "MJG-04",
    name: "Mahendra Super High Deck 1",
    type: "Super High Deck",
    capacity: 48,
    plate: "H7004MJ",
    facilities: [...FACILITY.executive, "Smoking area tertutup"].slice(0, 5),
    rate: 4_200_000,
  },
  {
    id: "demo-bus-05",
    code: "MJG-05",
    name: "Medium Bus Mahendra 1",
    type: "Medium Bus",
    capacity: 31,
    plate: "H7005MJ",
    facilities: FACILITY.medium,
    rate: 2_500_000,
  },
  {
    id: "demo-bus-06",
    code: "MJG-06",
    name: "Medium Bus Mahendra 2",
    type: "Medium Bus",
    capacity: 31,
    plate: "H7006MJ",
    facilities: FACILITY.medium,
    rate: 2_500_000,
  },
];
const BUS_PHOTO = asset("bus-1");

const categories = [
  {
    id: "demo-cat-study-tour",
    name: "Study Tour",
    slug: "study-tour",
    sortOrder: 1,
    description: "Perjalanan edukasi untuk sekolah dan kampus.",
  },
  {
    id: "demo-cat-city-tour",
    name: "City Tour",
    slug: "city-tour",
    sortOrder: 2,
    description: "Keliling kota dan wisata sejarah dalam sehari.",
  },
  {
    id: "demo-cat-family-gathering",
    name: "Family Gathering",
    slug: "family-gathering",
    sortOrder: 3,
    description: "Liburan keluarga dan kantor.",
  },
  {
    id: "demo-cat-ziarah",
    name: "Ziarah",
    slug: "ziarah",
    sortOrder: 4,
    description: "Wisata religi ke makam wali dan masjid bersejarah.",
  },
];

type Fee = {
  feeId: string;
  name: string;
  amount: number;
  basis: "PER_TRIP" | "PER_RENTAL_DAY";
  mandatory: boolean;
};
const fees = (toll: number): Fee[] => [
  {
    feeId: "toll-parking",
    name: "Tol dan parkir",
    amount: toll,
    basis: "PER_TRIP",
    mandatory: true,
  },
  {
    feeId: "crew-meal",
    name: "Uang makan kru",
    amount: 250_000,
    basis: "PER_RENTAL_DAY",
    mandatory: true,
  },
  {
    feeId: "crew-lodging",
    name: "Penginapan kru",
    amount: 300_000,
    basis: "PER_RENTAL_DAY",
    mandatory: false,
  },
];
const INCLUDES = [
  "Driver dan kru",
  "BBM",
  "AC dan audio",
  "Asuransi perjalanan",
];

const packages = [
  {
    id: "demo-pkg-bandung-jogja",
    cat: "demo-cat-study-tour",
    name: "Study Tour Bandung - Jogja",
    slug: "study-tour-bandung-jogja",
    route: "Bandung, Yogyakarta",
    photo: "pkg-bandung-jogja",
    toll: 850_000,
    buses: ["01", "02", "03", "04", "05"],
    description:
      "Kunjungan edukasi dua kota: museum dan industri kreatif di Bandung, lalu Malioboro, Keraton, dan Candi di Yogyakarta.",
  },
  {
    id: "demo-pkg-malang-bromo",
    cat: "demo-cat-study-tour",
    name: "Study Tour Malang - Bromo",
    slug: "study-tour-malang-bromo",
    route: "Malang, Batu, Bromo",
    photo: "pkg-malang-bromo",
    toll: 900_000,
    buses: ["01", "02", "03", "04"],
    description:
      "Wisata edukasi Malang dan Batu dengan sunrise di kawasan Bromo.",
  },
  {
    id: "demo-pkg-jakarta-edukasi",
    cat: "demo-cat-study-tour",
    name: "Study Tour Jakarta Edukasi",
    slug: "study-tour-jakarta-edukasi",
    route: "Jakarta, Bogor",
    photo: "pkg-jakarta-edukasi",
    toll: 750_000,
    buses: ["02", "03", "04", "05", "06"],
    description: "Museum, Kota Tua, dan kebun raya untuk rombongan pelajar.",
  },
  {
    id: "demo-pkg-bali",
    cat: "demo-cat-study-tour",
    name: "Study Tour Bali",
    slug: "study-tour-bali",
    route: "Denpasar, Ubud, Tanah Lot",
    photo: "pkg-bali",
    toll: 1_200_000,
    buses: ["01", "04"],
    description:
      "Budaya dan seni Bali dengan penyeberangan Ketapang-Gilimanuk.",
  },
  {
    id: "demo-pkg-city-jakarta",
    cat: "demo-cat-city-tour",
    name: "City Tour Jakarta",
    slug: "city-tour-jakarta",
    route: "Monas, Bundaran HI, Kota Tua",
    photo: "cat-city-tour",
    toll: 450_000,
    buses: ["02", "03", "05", "06"],
    description: "Satu hari keliling ikon Jakarta.",
  },
  {
    id: "demo-pkg-city-jogja",
    cat: "demo-cat-city-tour",
    name: "City Tour Yogyakarta",
    slug: "city-tour-yogyakarta",
    route: "Tugu, Malioboro, Keraton",
    photo: "cat-study-tour",
    toll: 400_000,
    buses: ["02", "03", "05"],
    description: "Menyusuri sumbu filosofi Yogyakarta.",
  },
  {
    id: "demo-pkg-city-semarang",
    cat: "demo-cat-city-tour",
    name: "City Tour Semarang Kota Lama",
    slug: "city-tour-semarang-kota-lama",
    route: "Kota Lama, Lawang Sewu, Sam Poo Kong",
    photo: "pkg-jakarta-edukasi",
    toll: 350_000,
    buses: ["02", "05", "06"],
    description: "Wisata bangunan kolonial dan kelenteng di Semarang.",
  },
  {
    id: "demo-pkg-dairyland",
    cat: "demo-cat-family-gathering",
    name: "Family Gathering Dairyland Lembang",
    slug: "family-gathering-dairyland-lembang",
    route: "Lembang, Bandung",
    photo: "cat-family-gathering",
    toll: 700_000,
    buses: ["01", "02", "04", "05"],
    description: "Taman bermain dan peternakan untuk keluarga besar.",
  },
  {
    id: "demo-pkg-dieng",
    cat: "demo-cat-family-gathering",
    name: "Family Gathering Dieng Sunrise",
    slug: "family-gathering-dieng-sunrise",
    route: "Wonosobo, Dieng",
    photo: "pkg-dieng",
    toll: 600_000,
    buses: ["02", "03", "05", "06"],
    description: "Sunrise Sikunir dan kawah Sikidang.",
  },
  {
    id: "demo-pkg-bromo-adventure",
    cat: "demo-cat-family-gathering",
    name: "Family Gathering Bromo Jeep",
    slug: "family-gathering-bromo-jeep",
    route: "Probolinggo, Bromo",
    photo: "pkg-malang-bromo",
    toll: 950_000,
    buses: ["01", "04"],
    description: "Paket gathering dengan jeep di lautan pasir Bromo.",
  },
  {
    id: "demo-pkg-walisongo",
    cat: "demo-cat-ziarah",
    name: "Ziarah Wali Songo",
    slug: "ziarah-wali-songo",
    route: "Demak, Kudus, Tuban, Gresik",
    photo: "cat-ziarah",
    toll: 800_000,
    buses: ["01", "02", "03", "04", "05", "06"],
    description: "Ziarah makam sembilan wali di pesisir utara Jawa.",
  },
  {
    id: "demo-pkg-menara-kudus",
    cat: "demo-cat-ziarah",
    name: "Ziarah Menara Kudus dan Demak",
    slug: "ziarah-menara-kudus-demak",
    route: "Kudus, Demak",
    photo: "pkg-kudus",
    toll: 350_000,
    buses: ["02", "03", "05", "06"],
    description: "Masjid Menara Kudus dan Masjid Agung Demak dalam satu hari.",
  },
];

export async function seedDemoData(firestore: Firestore, projectId: string) {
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
    `${COLLECTIONS.policyVersions}/demo-policy-v1`,
    policyVersionSchema.parse({
      holdMinutes: 60,
      bufferBeforeMinutes: 60,
      bufferAfterMinutes: 60,
      minLeadTimeHours: 24,
      dpRule: { type: "PERCENT", percent: 30, roundingUnit: 1_000 },
      balanceDueRule: { hoursBeforeDeparture: 72 },
      cancellationRule: { status: "DEMO_PLACEHOLDER" },
      dayCountingMode: "CALENDAR_WIB",
      note: "DEMO — angka contoh, bukan kebijakan PO",
      createdBy: ACTOR,
      createdAt: at,
    }),
  );
  put(
    `${COLLECTIONS.settings}/${SETTINGS_DOCS.bookingPolicy}`,
    bookingPolicySettingSchema.parse({
      activePolicyVersionId: "demo-policy-v1",
      updatedBy: ACTOR,
      updatedAt: at,
      version: 1,
    }),
  );
  put(
    `${COLLECTIONS.settings}/${SETTINGS_DOCS.paymentInstructions}`,
    paymentInstructionsSchema.parse({
      bankName: "Bank Contoh",
      accountNumber: "0123 4567 890",
      accountHolder: "PO Mahendra Jaya Gemilang",
      extraAccounts: [
        {
          bankName: "Bank Contoh Dua",
          accountNumber: "0987 6543 210",
          accountHolder: "PO Mahendra Jaya Gemilang",
        },
        {
          bankName: "Bank Contoh Tiga",
          accountNumber: "5566 7788 99",
          accountHolder: "PO Mahendra Jaya Gemilang",
        },
      ],
      qris: {
        imageKey: "asset:qris-demo.png",
        label: "QRIS PO Mahendra (DEMO)",
      },
      cash: {
        note: "Bayar langsung di kantor PO; konfirmasi diproses admin (DEMO)",
      },
      note: "DEMO — bukan rekening PO",
      updatedBy: ACTOR,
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
        plateNumber: bus.plate,
        capacity: bus.capacity,
        facilities: bus.facilities,
        photos: [{ storageKey: BUS_PHOTO, caption: bus.name, order: 0 }],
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
  for (const c of categories) {
    const path = `${COLLECTIONS.categories}/${c.id}`;
    put(
      path,
      categorySchema.parse({
        name: c.name,
        slug: c.slug,
        description: c.description,
        isPublished: true,
        sortOrder: c.sortOrder,
        ...meta,
      }),
    );
    uniqueKey("categorySlug", c.slug, path);
  }
  let tariffCount = 0;
  for (const p of packages) {
    const path = `${COLLECTIONS.packages}/${p.id}`;
    const rates = p.buses.map(
      (n) => buses.find((b) => b.id === `demo-bus-${n}`)!.rate,
    );
    put(
      path,
      packageSchema.parse({
        categoryId: p.cat,
        name: p.name,
        slug: p.slug,
        description: p.description,
        routeScope: p.route,
        inclusions: INCLUDES,
        photo: { storageKey: asset(p.photo), caption: p.name },
        startingDailyRate: Math.min(...rates),
        isPublished: true,
        ...meta,
      }),
    );
    uniqueKey("packageSlug", p.slug, path);
    for (const n of p.buses) {
      const bus = buses.find((b) => b.id === `demo-bus-${n}`)!;
      const body = {
        packageId: p.id,
        busId: bus.id,
        dailyRate: bus.rate,
        fees: fees(p.toll),
        isActive: true,
      };
      const tariffId = tariffDocId(p.id, bus.id);
      put(
        `${COLLECTIONS.tariffs}/${tariffId}`,
        tariffSchema.parse({ ...body, ...meta }),
      );
      put(
        `${COLLECTIONS.tariffs}/${tariffId}/${SUBCOLLECTIONS.tariffVersions}/1`,
        tariffVersionSchema.parse({
          ...body,
          version: 1,
          changedBy: ACTOR,
          createdAt: at,
        }),
      );
      tariffCount++;
    }
  }
  await batch.commit();
  return {
    buses: buses.length,
    categories: categories.length,
    packages: packages.length,
    tariffs: tariffCount,
  };
}

if (isMainModule(import.meta.url)) {
  const env = loadEnv();
  if (env.FIREBASE_MODE !== "emulator")
    throw new Error("Seed demo hanya untuk FIREBASE_MODE=emulator");
  const database = createDatabase(env);
  try {
    await database.checkReady().catch(() => {
      throw new Error(
        `Firestore emulator tidak terjangkau di ${env.FIRESTORE_EMULATOR_HOST}`,
      );
    });
    console.log(
      "Seed demo selesai:",
      await seedDemoData(database.firestore, env.FIREBASE_PROJECT_ID),
    );
  } finally {
    await database.close();
  }
}
