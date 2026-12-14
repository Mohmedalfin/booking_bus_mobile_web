import { Timestamp, type Firestore } from "firebase-admin/firestore";
import {
  addDays,
  assertDateOnly,
  datesInRange,
  validateRentalRange,
} from "../../common/dates.js";
import { AppError } from "../../common/errors.js";
import { toWibDate } from "../../common/wib-time.js";
import { busDayDocId, COLLECTIONS } from "../../db/collections.js";
import {
  bookingSchema,
  busDaySchema,
  busSchema,
  maintenanceSchema,
  userSchema,
  type MaintenanceDoc,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import { writeAudit } from "../security/audit.js";

export interface ScheduleActor {
  uid: string;
  correlationId: string;
}

/** Batas panjang satu periode maintenance (hari). */
export const MAX_MAINTENANCE_DAYS = 60;

export type DayStatus = "Tersedia" | "Terbooking" | "Maintenance";

export function createScheduleService(firestore: Firestore, now: () => Date) {
  const maintenance = firestore.collection(COLLECTIONS.maintenance);
  const busDays = firestore.collection(COLLECTIONS.busDays);

  return {
    /** AC-09.1/09.2: catat maintenance dan kunci hari; tabrakan dengan hari terisi ditolak. */
    async createMaintenance(
      input: {
        busId: string;
        mulai: string;
        selesai: string;
        keterangan: string;
      },
      actor: ScheduleActor,
    ) {
      const today = toWibDate(now());
      validateRentalRange(
        { tanggalBerangkat: input.mulai, tanggalPulang: input.selesai },
        today,
        MAX_MAINTENANCE_DAYS,
      );
      const dates = datesInRange(input.mulai, input.selesai);
      return runDomainTransaction(firestore, async (tx) => {
        const busRef = firestore.collection(COLLECTIONS.buses).doc(input.busId);
        const refs = dates.map((d) => busDays.doc(busDayDocId(input.busId, d)));
        const [busSnap, ...daySnaps] = await tx.getAll(busRef, ...refs);
        if (!busSnap.exists)
          throw new AppError("NOT_FOUND", "Bus tidak ditemukan");
        busSchema.parse(busSnap.data());
        const taken = daySnaps.filter((s) => s.exists);
        if (taken.length > 0) {
          throw new AppError(
            "SCHEDULE_CONFLICT",
            "Sebagian tanggal sudah terisi booking atau maintenance lain",
            { tanggal: taken.map((s) => String(s.get("tanggal"))) },
          );
        }
        const at = now();
        const ref = maintenance.doc();
        const doc = maintenanceSchema.parse({
          busId: input.busId,
          mulai: input.mulai,
          selesai: input.selesai,
          keterangan: input.keterangan,
          dibuatOleh: actor.uid,
          dibuatPada: Timestamp.fromDate(at),
        });
        tx.create(ref, doc);
        refs.forEach((dayRef, index) =>
          tx.create(
            dayRef,
            busDaySchema.parse({
              busId: input.busId,
              tanggal: dates[index],
              tipe: "Maintenance",
              bookingId: null,
              maintenanceId: ref.id,
            }),
          ),
        );
        writeAudit(
          firestore,
          tx,
          {
            aksi: "maintenance.buat",
            entitas: "maintenance",
            entitasId: ref.id,
            aktorUid: actor.uid,
            aktorRole: "admin",
            sesudah: {
              busId: input.busId,
              mulai: input.mulai,
              selesai: input.selesai,
            },
            correlationId: actor.correlationId,
          },
          at,
        );
        return { id: ref.id, doc };
      });
    },

    /** AC-09.3: hapus maintenance dan lepas hanya hari miliknya. */
    async deleteMaintenance(id: string, actor: ScheduleActor) {
      await runDomainTransaction(firestore, async (tx) => {
        const ref = maintenance.doc(id);
        const snap = await tx.get(ref);
        if (!snap.exists)
          throw new AppError("NOT_FOUND", "Maintenance tidak ditemukan");
        const doc = maintenanceSchema.parse(snap.data());
        const refs = datesInRange(doc.mulai, doc.selesai).map((d) =>
          busDays.doc(busDayDocId(doc.busId, d)),
        );
        const daySnaps = await tx.getAll(...refs);
        daySnaps.forEach((day, index) => {
          if (day.exists && day.get("maintenanceId") === id)
            tx.delete(refs[index]);
        });
        tx.delete(ref);
        writeAudit(
          firestore,
          tx,
          {
            aksi: "maintenance.hapus",
            entitas: "maintenance",
            entitasId: id,
            aktorUid: actor.uid,
            aktorRole: "admin",
            sebelum: {
              busId: doc.busId,
              mulai: doc.mulai,
              selesai: doc.selesai,
            },
            correlationId: actor.correlationId,
          },
          now(),
        );
      });
    },

    async listMaintenance(filter: { busId?: string }) {
      let query: FirebaseFirestore.Query = maintenance;
      if (filter.busId) query = query.where("busId", "==", filter.busId);
      const snapshot = await query.get();
      return snapshot.docs
        .map((d) => ({ id: d.id, doc: maintenanceSchema.parse(d.data()) }))
        .sort((a, b) => b.doc.mulai.localeCompare(a.doc.mulai));
    },

    /** AC-08.1: kalender bulanan per bus dari busDays (Tersedia/Terbooking/Maintenance). */
    async calendar(busId: string, bulan: string) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) {
        throw new AppError("VALIDATION_ERROR", "bulan harus berformat YYYY-MM");
      }
      const first = `${bulan}-01`;
      assertDateOnly(first);
      const last = addDays(`${nextMonth(bulan)}-01`, -1);
      const busSnap = await firestore
        .collection(COLLECTIONS.buses)
        .doc(busId)
        .get();
      if (!busSnap.exists)
        throw new AppError("NOT_FOUND", "Bus tidak ditemukan");
      const bus = busSchema.parse(busSnap.data());
      const snapshot = await busDays
        .where("busId", "==", busId)
        .where("tanggal", ">=", first)
        .where("tanggal", "<=", last)
        .get();
      const byDate = new Map(
        snapshot.docs.map((d) => {
          const day = busDaySchema.parse(d.data());
          return [day.tanggal, day] as const;
        }),
      );
      const bookingIds = [
        ...new Set(
          [...byDate.values()].flatMap((d) =>
            d.bookingId ? [d.bookingId] : [],
          ),
        ),
      ];
      const maintenanceIds = [
        ...new Set(
          [...byDate.values()].flatMap((d) =>
            d.maintenanceId ? [d.maintenanceId] : [],
          ),
        ),
      ];
      const bookingSnaps = bookingIds.length
        ? await firestore.getAll(
            ...bookingIds.map((id) =>
              firestore.collection(COLLECTIONS.bookings).doc(id),
            ),
          )
        : [];
      const bookings = new Map(
        bookingSnaps
          .filter((s) => s.exists)
          .map((s) => [s.id, bookingSchema.parse(s.data())] as const),
      );
      const userIds = [...new Set([...bookings.values()].map((b) => b.userId))];
      const userSnaps = userIds.length
        ? await firestore.getAll(
            ...userIds.map((id) =>
              firestore.collection(COLLECTIONS.users).doc(id),
            ),
          )
        : [];
      const names = new Map(
        userSnaps
          .filter((s) => s.exists)
          .map((s) => [s.id, userSchema.parse(s.data()).nama] as const),
      );
      const maintSnaps = maintenanceIds.length
        ? await firestore.getAll(
            ...maintenanceIds.map((id) => maintenance.doc(id)),
          )
        : [];
      const maint = new Map(
        maintSnaps
          .filter((s) => s.exists)
          .map((s) => [s.id, maintenanceSchema.parse(s.data())] as const),
      );
      const days = datesInRange(first, last).map((tanggal) => {
        const day = byDate.get(tanggal);
        if (!day) {
          return { tanggal, status: "Tersedia" as DayStatus };
        }
        if (day.tipe === "Maintenance") {
          const m: MaintenanceDoc | undefined = maint.get(
            day.maintenanceId ?? "",
          );
          return {
            tanggal,
            status: "Maintenance" as DayStatus,
            maintenanceId: day.maintenanceId,
            keterangan: m?.keterangan ?? null,
          };
        }
        const b = bookings.get(day.bookingId ?? "");
        return {
          tanggal,
          status: "Terbooking" as DayStatus,
          bookingId: day.bookingId,
          kodeBooking: b?.kodeBooking ?? null,
          statusBooking: b?.status ?? null,
          namaCustomer: b ? (names.get(b.userId) ?? null) : null,
          jumlahPeserta: b?.jumlahPeserta ?? null,
        };
      });
      return { busId, namaBus: bus.nama, bulan, days };
    },
  };
}

function nextMonth(bulan: string): string {
  const [year, month] = bulan.split("-").map(Number);
  return month === 12
    ? `${year + 1}-01`
    : `${year}-${String(month + 1).padStart(2, "0")}`;
}
