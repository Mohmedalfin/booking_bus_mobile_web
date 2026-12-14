import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { parseEnv } from "../../src/config/env.js";
import { createDatabase } from "../../src/db/client.js";
import { COLLECTIONS } from "../../src/db/collections.js";
import { busSchema, packageSchema } from "../../src/db/schemas/index.js";

export const PROJECT_ID = "demo-mahendra-booking";

export function openTestDatabase() {
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8085") {
    throw new Error(
      "Emulator test wajib dijalankan lewat firebase emulators:exec (127.0.0.1:8085)",
    );
  }
  return createDatabase(
    parseEnv({
      NODE_ENV: "test",
      FIREBASE_MODE: "emulator",
      FIREBASE_PROJECT_ID: PROJECT_ID,
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8085",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
      CORS_ORIGINS: "http://localhost:5173",
    }),
  );
}

export type TestDatabase = ReturnType<typeof openTestDatabase>;

const stamp = () => Timestamp.fromDate(new Date("2026-12-01T00:00:00Z"));

/** Bus uji dengan ID unik agar tiap test independen tanpa menghapus data. */
export async function insertBus(
  db: TestDatabase,
  overrides: Partial<{
    nama: string;
    kapasitas: number;
    tarifPerhari: number;
    aktif: boolean;
  }> = {},
) {
  const id = `test-bus-${randomUUID()}`;
  await db.firestore
    .collection(COLLECTIONS.buses)
    .doc(id)
    .create(
      busSchema.parse({
        nama: overrides.nama ?? "Bus Uji",
        kelas: "Big Bus",
        kapasitas: overrides.kapasitas ?? 40,
        fasilitas: ["AC"],
        tarifPerhari: overrides.tarifPerhari ?? 4_000_000,
        aktif: overrides.aktif ?? true,
        fotoKey: null,
        dibuatPada: stamp(),
        diubahPada: stamp(),
      }),
    );
  return id;
}

export async function insertPackage(
  db: TestDatabase,
  overrides: Partial<{ nama: string; hargaPaket: number; aktif: boolean }> = {},
) {
  const id = `test-pkg-${randomUUID()}`;
  await db.firestore
    .collection(COLLECTIONS.packages)
    .doc(id)
    .create(
      packageSchema.parse({
        nama: overrides.nama ?? "Paket Uji",
        kategori: "Study Tour",
        rute: "Jakarta - Bandung",
        deskripsi: "",
        durasiHari: 2,
        hargaPaket: overrides.hargaPaket ?? 1_500_000,
        aktif: overrides.aktif ?? true,
        fotoKey: null,
        dibuatPada: stamp(),
        diubahPada: stamp(),
      }),
    );
  return id;
}

export async function busDayIds(db: TestDatabase, busId: string) {
  const snapshot = await db.firestore
    .collection(COLLECTIONS.busDays)
    .where("busId", "==", busId)
    .get();
  return snapshot.docs.map((d) => d.id).sort();
}
