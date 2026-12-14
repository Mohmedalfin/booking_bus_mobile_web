import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { toWibDate } from "../../common/wib-time.js";
import { COLLECTIONS } from "../../db/collections.js";
import {
  bookingSchema,
  busSchema,
  kategoriSchema,
  packageSchema,
  type BusDoc,
  type Kategori,
  type PackageDoc,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import { diffFields, writeAudit } from "../security/audit.js";
import type { BusInput, PackageInput } from "./catalog.schemas.js";

export interface Actor {
  uid: string;
  correlationId: string;
}

export const CATEGORIES: readonly Kategori[] = kategoriSchema.options;

export function createCatalogService(firestore: Firestore, now: () => Date) {
  const packages = firestore.collection(COLLECTIONS.packages);
  const buses = firestore.collection(COLLECTIONS.buses);

  const parsePackage = (doc: FirebaseFirestore.DocumentSnapshot) => ({
    id: doc.id,
    doc: packageSchema.parse(doc.data()),
  });
  const parseBus = (doc: FirebaseFirestore.DocumentSnapshot) => ({
    id: doc.id,
    doc: busSchema.parse(doc.data()),
  });

  return {
    async listPackages(filter: {
      aktif?: boolean;
      kategori?: Kategori;
    }): Promise<{ id: string; doc: PackageDoc }[]> {
      let query: FirebaseFirestore.Query = packages;
      if (filter.aktif !== undefined)
        query = query.where("aktif", "==", filter.aktif);
      if (filter.kategori)
        query = query.where("kategori", "==", filter.kategori);
      const snapshot = await query.get();
      return snapshot.docs
        .map(parsePackage)
        .sort((a, b) => a.doc.nama.localeCompare(b.doc.nama, "id"));
    },

    async getPackage(id: string, options: { onlyActive: boolean }) {
      const snapshot = await packages.doc(id).get();
      if (!snapshot.exists) throw notFound("Paket");
      const found = parsePackage(snapshot);
      if (options.onlyActive && !found.doc.aktif) throw notFound("Paket");
      return found;
    },

    async createPackage(input: PackageInput, actor: Actor) {
      const at = Timestamp.fromDate(now());
      const ref = packages.doc();
      const doc = packageSchema.parse({
        ...input,
        dibuatPada: at,
        diubahPada: at,
      });
      await runDomainTransaction(firestore, async (tx) => {
        tx.create(ref, doc);
        writeAudit(
          firestore,
          tx,
          {
            aksi: "paket.buat",
            entitas: "package",
            entitasId: ref.id,
            aktorUid: actor.uid,
            aktorRole: "admin",
            sesudah: { hargaPaket: doc.hargaPaket, aktif: doc.aktif },
            correlationId: actor.correlationId,
          },
          at.toDate(),
        );
      });
      return { id: ref.id, doc };
    },

    async updatePackage(
      id: string,
      patch: Partial<PackageInput>,
      actor: Actor,
    ) {
      return runDomainTransaction(firestore, async (tx) => {
        const ref = packages.doc(id);
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) throw notFound("Paket");
        const current = packageSchema.parse(snapshot.data());
        const at = now();
        const next = packageSchema.parse({
          ...current,
          ...patch,
          diubahPada: Timestamp.fromDate(at),
        });
        const diff = diffFields(current, next);
        delete diff.sebelum.diubahPada;
        delete diff.sesudah.diubahPada;
        if (Object.keys(diff.sesudah).length === 0) return { id, doc: current };
        tx.set(ref, next);
        writeAudit(
          firestore,
          tx,
          {
            aksi: "paket.ubah",
            entitas: "package",
            entitasId: id,
            aktorUid: actor.uid,
            aktorRole: "admin",
            ...diff,
            correlationId: actor.correlationId,
          },
          at,
        );
        return { id, doc: next };
      });
    },

    async listBuses(filter: { aktif?: boolean }) {
      let query: FirebaseFirestore.Query = buses;
      if (filter.aktif !== undefined)
        query = query.where("aktif", "==", filter.aktif);
      const snapshot = await query.get();
      return snapshot.docs
        .map(parseBus)
        .sort((a, b) => a.doc.nama.localeCompare(b.doc.nama, "id"));
    },

    async getBus(id: string, options: { onlyActive: boolean }) {
      const snapshot = await buses.doc(id).get();
      if (!snapshot.exists) throw notFound("Bus");
      const found = parseBus(snapshot);
      if (options.onlyActive && !found.doc.aktif) throw notFound("Bus");
      return found;
    },

    async createBus(input: BusInput, actor: Actor) {
      const at = Timestamp.fromDate(now());
      const ref = buses.doc();
      const doc = busSchema.parse({ ...input, dibuatPada: at, diubahPada: at });
      await runDomainTransaction(firestore, async (tx) => {
        tx.create(ref, doc);
        writeAudit(
          firestore,
          tx,
          {
            aksi: "bus.buat",
            entitas: "bus",
            entitasId: ref.id,
            aktorUid: actor.uid,
            aktorRole: "admin",
            sesudah: {
              tarifPerhari: doc.tarifPerhari,
              kapasitas: doc.kapasitas,
            },
            correlationId: actor.correlationId,
          },
          at.toDate(),
        );
      });
      return { id: ref.id, doc };
    },

    /** BR-MST-04: kapasitas tidak boleh di bawah peserta booking aktif mendatang. */
    async updateBus(id: string, patch: Partial<BusInput>, actor: Actor) {
      const today = toWibDate(now());
      const activeBookings = patch.kapasitas
        ? (
            await firestore
              .collection(COLLECTIONS.bookings)
              .where("busId", "==", id)
              .get()
          ).docs
            .map((d) => bookingSchema.parse(d.data()))
            .filter(
              (b) =>
                (b.status === "Pending" ||
                  b.status === "DP Dibayar" ||
                  b.status === "Lunas") &&
                b.tanggalPulang >= today,
            )
        : [];
      return runDomainTransaction(firestore, async (tx) => {
        const ref = buses.doc(id);
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) throw notFound("Bus");
        const current = busSchema.parse(snapshot.data());
        const largest = Math.max(
          0,
          ...activeBookings.map((b) => b.jumlahPeserta),
        );
        if (patch.kapasitas !== undefined && patch.kapasitas < largest) {
          throw new AppError(
            "VALIDATION_ERROR",
            "Kapasitas lebih kecil dari peserta booking aktif",
            { pesertaTerbesar: largest },
          );
        }
        const at = now();
        const next = busSchema.parse({
          ...current,
          ...patch,
          diubahPada: Timestamp.fromDate(at),
        });
        const diff = diffFields(current as BusDoc, next);
        delete diff.sebelum.diubahPada;
        delete diff.sesudah.diubahPada;
        if (Object.keys(diff.sesudah).length === 0) return { id, doc: current };
        tx.set(ref, next);
        writeAudit(
          firestore,
          tx,
          {
            aksi: "bus.ubah",
            entitas: "bus",
            entitasId: id,
            aktorUid: actor.uid,
            aktorRole: "admin",
            ...diff,
            correlationId: actor.correlationId,
          },
          at,
        );
        return { id, doc: next };
      });
    },
  };
}

export const notFound = (label: string) =>
  new AppError("NOT_FOUND", `${label} tidak ditemukan`);
