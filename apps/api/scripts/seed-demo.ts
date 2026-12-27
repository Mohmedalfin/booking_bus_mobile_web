import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { isMainModule } from "./is-main.js";
import { loadEnv } from "../src/config/env.js";
import { createDatabase } from "../src/db/client.js";
import { COLLECTIONS, SETTINGS_DOCS } from "../src/db/collections.js";
import {
  busSchema,
  packageSchema,
  paymentInstructionsSchema,
  type Kategori,
} from "../src/db/schemas/index.js";

// Data DEMO untuk emulator lokal. Harga di bawah BUKAN tarif PO; jangan pernah
// ditulis ke project nyata (assertEmulatorTarget menolak selain demo-* + emulator).
const at = Timestamp.fromDate(new Date("2026-12-01T00:00:00Z"));
/** Foto dibundel di aplikasi (assets/photos); prefix `asset:` dipetakan klien. */
const asset = (name: string) => `asset:${name}.jpg`;

export function assertEmulatorTarget(projectId: string) {
  if (!projectId.startsWith("demo-") || !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error(
      "Seed hanya boleh ke Firestore emulator dengan project demo-*",
    );
  }
}

/**
 * Emulator: project demo-* + host emulator. Cloud (staging/demo): hanya dengan
 * konfirmasi eksplisit yang menyebut project target (CONFIRM_SEED_CLOUD=<projectId>).
 */
export function assertSeedTarget(projectId: string, cloudConfirm?: string) {
  if (process.env.FIRESTORE_EMULATOR_HOST)
    return assertEmulatorTarget(projectId);
  if (projectId.startsWith("demo-") || cloudConfirm !== projectId) {
    throw new Error(
      `Seed cloud ditolak: set CONFIRM_SEED_CLOUD=${projectId} (project non-demo) untuk melanjutkan`,
    );
  }
}

const FACILITY = {
  executive: ["AC", "Toilet", "Reclining seat", "Audio video", "USB charger"],
  deluxe: ["AC", "Toilet", "Reclining seat", "Karaoke"],
  medium: ["AC", "Reclining seat", "Audio video"],
};

const buses = [
  {
    id: "demo-bus-01",
    nama: "Jetbus Executive 3",
    kelas: "Executive",
    kapasitas: 40,
    fasilitas: FACILITY.executive,
    tarifPerhari: 4_000_000,
  },
  {
    id: "demo-bus-02",
    nama: "Mahendra Deluxe 1",
    kelas: "Deluxe",
    kapasitas: 45,
    fasilitas: FACILITY.deluxe,
    tarifPerhari: 3_500_000,
  },
  {
    id: "demo-bus-03",
    nama: "Mahendra Deluxe 2",
    kelas: "Deluxe",
    kapasitas: 45,
    fasilitas: FACILITY.deluxe,
    tarifPerhari: 3_500_000,
  },
  {
    id: "demo-bus-04",
    nama: "Mahendra Super High Deck 1",
    kelas: "Super High Deck",
    kapasitas: 48,
    fasilitas: FACILITY.executive,
    tarifPerhari: 4_500_000,
  },
  {
    id: "demo-bus-05",
    nama: "Medium Bus Mahendra 1",
    kelas: "Medium Bus",
    kapasitas: 31,
    fasilitas: FACILITY.medium,
    tarifPerhari: 2_800_000,
  },
];

const pkg = (
  id: string,
  kategori: Kategori,
  nama: string,
  rute: string,
  durasiHari: number,
  hargaPaket: number,
  foto: string,
  deskripsi: string,
) => ({ id, kategori, nama, rute, durasiHari, hargaPaket, foto, deskripsi });

const packages = [
  pkg(
    "demo-pkg-01",
    "Study Tour",
    "Study Tour Bandung - Jogja",
    "Bandung, Yogyakarta",
    3,
    1_550_000,
    "pkg-bandung-jogja",
    "Kunjungan edukasi industri, museum, dan wisata budaya.",
  ),
  pkg(
    "demo-pkg-02",
    "Study Tour",
    "Study Tour Malang - Bromo",
    "Malang, Batu, Bromo",
    3,
    1_450_000,
    "pkg-malang-bromo",
    "Wisata edukasi Malang Raya dan sunrise Bromo.",
  ),
  pkg(
    "demo-pkg-03",
    "Study Tour",
    "Study Tour Jakarta Edukasi",
    "Jakarta, Bogor",
    1,
    450_000,
    "pkg-jakarta-edukasi",
    "Museum, Kota Tua, dan kebun raya untuk rombongan pelajar.",
  ),
  pkg(
    "demo-pkg-04",
    "Study Tour",
    "Study Tour Bali",
    "Denpasar, Ubud, Tanah Lot",
    4,
    2_250_000,
    "pkg-bali",
    "Budaya dan pantai Bali untuk rombongan sekolah.",
  ),
  pkg(
    "demo-pkg-05",
    "City Tour",
    "City Tour Jakarta",
    "Monas, Bundaran HI, Kota Tua",
    1,
    300_000,
    "cat-city-tour",
    "Satu hari keliling ikon Jakarta.",
  ),
  pkg(
    "demo-pkg-06",
    "City Tour",
    "City Tour Yogyakarta",
    "Tugu, Malioboro, Keraton",
    1,
    350_000,
    "cat-study-tour",
    "Menyusuri sumbu filosofi Yogyakarta.",
  ),
  pkg(
    "demo-pkg-07",
    "Family Gathering",
    "Family Gathering Dairyland Lembang",
    "Lembang, Bandung",
    1,
    400_000,
    "cat-family-gathering",
    "Taman bermain dan peternakan untuk keluarga besar.",
  ),
  pkg(
    "demo-pkg-08",
    "Family Gathering",
    "Family Gathering Dieng Sunrise",
    "Wonosobo, Dieng",
    2,
    950_000,
    "pkg-dieng",
    "Sunrise Sikunir dan kawah Sikidang.",
  ),
  pkg(
    "demo-pkg-09",
    "Ziarah",
    "Ziarah Wali Songo",
    "Demak, Kudus, Tuban, Gresik",
    3,
    1_200_000,
    "cat-ziarah",
    "Ziarah makam sembilan wali di pesisir utara Jawa.",
  ),
  pkg(
    "demo-pkg-10",
    "Ziarah",
    "Ziarah Menara Kudus dan Demak",
    "Kudus, Demak",
    1,
    350_000,
    "pkg-kudus",
    "Masjid Menara Kudus dan Masjid Agung Demak dalam satu hari.",
  ),
];

export async function seedDemo(
  firestore: Firestore,
  projectId: string,
  options: { cloudConfirm?: string } = {},
) {
  assertSeedTarget(projectId, options.cloudConfirm);
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    // Di cloud, jangan menimpa data yang sudah diedit admin.
    const existing = await firestore
      .collection(COLLECTIONS.buses)
      .limit(1)
      .get();
    if (!existing.empty) {
      throw new Error("Seed cloud ditolak: koleksi buses sudah berisi data");
    }
  }
  const batch = firestore.batch();
  for (const b of buses) {
    batch.set(
      firestore.collection(COLLECTIONS.buses).doc(b.id),
      busSchema.parse({
        nama: b.nama,
        kelas: b.kelas,
        kapasitas: b.kapasitas,
        fasilitas: b.fasilitas,
        tarifPerhari: b.tarifPerhari,
        aktif: true,
        fotoKey: asset("bus-1"),
        dibuatPada: at,
        diubahPada: at,
      }),
    );
  }
  for (const p of packages) {
    batch.set(
      firestore.collection(COLLECTIONS.packages).doc(p.id),
      packageSchema.parse({
        nama: p.nama,
        kategori: p.kategori,
        rute: p.rute,
        deskripsi: p.deskripsi,
        durasiHari: p.durasiHari,
        hargaPaket: p.hargaPaket,
        aktif: true,
        fotoKey: asset(p.foto),
        dibuatPada: at,
        diubahPada: at,
      }),
    );
  }
  // Rekening fiktif khusus demo; PO mengisi data asli lewat menu Pengaturan admin.
  batch.set(
    firestore
      .collection(COLLECTIONS.settings)
      .doc(SETTINGS_DOCS.paymentInstructions),
    paymentInstructionsSchema.parse({
      transfer: [
        {
          bank: "Bank Demo",
          noRekening: "0000111122",
          atasNama: "PO Demo (bukan rekening nyata)",
        },
      ],
      qris: { imageKey: "asset:qris-demo.png", label: "QRIS Demo" },
      cash: { keterangan: "Bayar tunai di kantor PO (demo)." },
      diubahPada: at,
      diubahOleh: "seed-demo",
    }),
  );
  await batch.commit();
  return { buses: buses.length, packages: packages.length };
}

if (isMainModule(import.meta.url)) {
  const env = loadEnv();
  const db = createDatabase(env);
  try {
    const result = await seedDemo(db.firestore, env.FIREBASE_PROJECT_ID, {
      cloudConfirm: process.env.CONFIRM_SEED_CLOUD,
    });
    console.log(
      `Seed demo: ${result.buses} bus, ${result.packages} paket (${env.FIREBASE_PROJECT_ID})`,
    );
  } finally {
    await db.close();
  }
}
