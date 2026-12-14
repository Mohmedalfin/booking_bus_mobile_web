import { FieldPath, Timestamp, type Firestore } from "firebase-admin/firestore";
import { datesInRange, validateRentalRange } from "../../common/dates.js";
import { AppError } from "../../common/errors.js";
import { toWibDate } from "../../common/wib-time.js";
import {
  busDayDocId,
  COLLECTIONS,
  generateBookingCode,
} from "../../db/collections.js";
import {
  bookingSchema,
  busDaySchema,
  busSchema,
  packageSchema,
  type BookingDoc,
  type BookingStatus,
  type BusDoc,
  type PackageDoc,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import {
  hasTripEnded,
  nextStatus,
  releasesSchedule,
  type Actor,
} from "../../domain/booking-status.js";
import {
  batasPelunasanRencana,
  dpDitawarkan,
  hitungDp,
} from "../../domain/dp.js";
import { hitungHarga } from "../../domain/pricing.js";
import { writeAudit } from "../security/audit.js";
import { decodeCursor, encodeCursor } from "../security/pagination.js";
import type { CreateBookingInput } from "./booking.schemas.js";

export interface BookingConfig {
  maxRentalDays: number;
  paymentDeadlineHours: number;
  /** Skema DP (DEC-R03): persentase dan batas pelunasan H-n. */
  enableDp: boolean;
  dpPercent: number;
  pelunasanLeadDays: number;
}

export interface Principal {
  uid: string;
  role: "customer" | "admin";
  correlationId: string;
}

const MAX_CODE_ATTEMPTS = 5;
class CodeCollision extends Error {}

export function createBookingService(
  firestore: Firestore,
  now: () => Date,
  config: BookingConfig,
) {
  const bookings = firestore.collection(COLLECTIONS.bookings);
  const busDays = firestore.collection(COLLECTIONS.busDays);
  const dayRefs = (busId: string, dates: string[]) =>
    dates.map((date) => busDays.doc(busDayDocId(busId, date)));

  async function loadCatalog(packageId: string, busId: string) {
    const [pkgSnap, busSnap] = await Promise.all([
      firestore.collection(COLLECTIONS.packages).doc(packageId).get(),
      firestore.collection(COLLECTIONS.buses).doc(busId).get(),
    ]);
    return validateCatalog(pkgSnap, busSnap);
  }

  function validateCatalog(
    pkgSnap: FirebaseFirestore.DocumentSnapshot,
    busSnap: FirebaseFirestore.DocumentSnapshot,
  ): { pkg: PackageDoc; bus: BusDoc } {
    if (!pkgSnap.exists)
      throw new AppError("NOT_FOUND", "Paket tidak ditemukan");
    if (!busSnap.exists) throw new AppError("NOT_FOUND", "Bus tidak ditemukan");
    const pkg = packageSchema.parse(pkgSnap.data());
    const bus = busSchema.parse(busSnap.data());
    if (!pkg.aktif || !bus.aktif) {
      throw new AppError("RESOURCE_INACTIVE", "Paket atau bus tidak aktif");
    }
    return { pkg, bus };
  }

  const priceOf = (
    pkg: PackageDoc,
    bus: BusDoc,
    jumlahPeserta: number,
    jumlahHari: number,
  ) =>
    hitungHarga({
      namaPaket: pkg.nama,
      hargaPaket: pkg.hargaPaket,
      namaBus: bus.nama,
      tarifPerhari: bus.tarifPerhari,
      kapasitas: bus.kapasitas,
      jumlahPeserta,
      jumlahHari,
    });

  const rangeOf = (input: {
    tanggalBerangkat: string;
    tanggalPulang: string;
  }) => validateRentalRange(input, toWibDate(now()), config.maxRentalDays);

  return {
    /** F-04: bus aktif, muat peserta, tanpa busDays di seluruh rentang (non-otoritatif; transaksi menjamin). */
    async availability(input: {
      packageId: string;
      tanggalBerangkat: string;
      tanggalPulang: string;
      jumlahPeserta?: number;
    }) {
      const jumlahHari = rangeOf(input);
      const pkgSnap = await firestore
        .collection(COLLECTIONS.packages)
        .doc(input.packageId)
        .get();
      if (!pkgSnap.exists)
        throw new AppError("NOT_FOUND", "Paket tidak ditemukan");
      const pkg = packageSchema.parse(pkgSnap.data());
      if (!pkg.aktif)
        throw new AppError("RESOURCE_INACTIVE", "Paket tidak aktif");
      const dates = datesInRange(input.tanggalBerangkat, input.tanggalPulang);
      const busSnaps = await firestore
        .collection(COLLECTIONS.buses)
        .where("aktif", "==", true)
        .get();
      const candidates = busSnaps.docs
        .map((d) => ({ id: d.id, doc: busSchema.parse(d.data()) }))
        .filter(
          (b) =>
            input.jumlahPeserta === undefined ||
            b.doc.kapasitas >= input.jumlahPeserta,
        );
      const available = [];
      for (const bus of candidates) {
        const days = await firestore.getAll(...dayRefs(bus.id, dates));
        if (days.some((d) => d.exists)) continue;
        available.push({
          id: bus.id,
          doc: bus.doc,
          rincianHarga:
            input.jumlahPeserta === undefined
              ? undefined
              : priceOf(pkg, bus.doc, input.jumlahPeserta, jumlahHari),
        });
      }
      available.sort((a, b) => a.doc.tarifPerhari - b.doc.tarifPerhari);
      return { jumlahHari, buses: available };
    },

    /** POST /pricing/quote — pratinjau harga memakai hitungHarga yang sama (BR-PRC-06). */
    async quote(input: {
      packageId: string;
      busId: string;
      tanggalBerangkat: string;
      tanggalPulang: string;
      jumlahPeserta: number;
    }) {
      const jumlahHari = rangeOf(input);
      const { pkg, bus } = await loadCatalog(input.packageId, input.busId);
      const rincianHarga = priceOf(pkg, bus, input.jumlahPeserta, jumlahHari);
      const days = await firestore.getAll(
        ...dayRefs(
          input.busId,
          datesInRange(input.tanggalBerangkat, input.tanggalPulang),
        ),
      );
      return { rincianHarga, tersedia: !days.some((d) => d.exists) };
    },

    /** BR-SCH-03: baca semua busDays rentang → kunci semuanya dalam satu transaksi. */
    async create(
      userId: string,
      input: CreateBookingInput,
      correlationId: string,
    ) {
      const jumlahHari = rangeOf(input);
      const dates = datesInRange(input.tanggalBerangkat, input.tanggalPulang);
      for (let attempt = 1; attempt <= MAX_CODE_ATTEMPTS; attempt += 1) {
        try {
          return await runDomainTransaction(firestore, async (tx) => {
            const pkgRef = firestore
              .collection(COLLECTIONS.packages)
              .doc(input.packageId);
            const busRef = firestore
              .collection(COLLECTIONS.buses)
              .doc(input.busId);
            const kode = generateBookingCode();
            const codeRef = firestore
              .collection(COLLECTIONS.bookingCodes)
              .doc(kode);
            const refs = dayRefs(input.busId, dates);
            const [pkgSnap, busSnap, codeSnap, ...daySnaps] = await tx.getAll(
              pkgRef,
              busRef,
              codeRef,
              ...refs,
            );
            const { pkg, bus } = validateCatalog(pkgSnap, busSnap);
            if (daySnaps.some((d) => d.exists)) {
              throw new AppError(
                "SCHEDULE_CONFLICT",
                "Bus sudah terisi pada sebagian tanggal; pilih bus atau tanggal lain",
              );
            }
            const rincianHarga = priceOf(
              pkg,
              bus,
              input.jumlahPeserta,
              jumlahHari,
            );
            if (
              input.expectedTotal !== undefined &&
              input.expectedTotal !== rincianHarga.totalHarga
            ) {
              throw new AppError(
                "PRICE_CHANGED",
                "Harga berubah, konfirmasi ulang",
                {
                  totalHarga: rincianHarga.totalHarga,
                },
              );
            }
            if (codeSnap.exists) throw new CodeCollision();

            const at = now();
            const stamp = Timestamp.fromDate(at);
            // BR-PAY-09/10: DP dihitung server; hanya bila berangkat cukup jauh.
            const dp =
              config.enableDp &&
              dpDitawarkan(
                toWibDate(at),
                input.tanggalBerangkat,
                config.pelunasanLeadDays,
              );
            const bookingRef = bookings.doc();
            const booking = bookingSchema.parse({
              kodeBooking: kode,
              userId,
              packageId: input.packageId,
              busId: input.busId,
              tanggalBerangkat: input.tanggalBerangkat,
              tanggalPulang: input.tanggalPulang,
              jumlahHari,
              jumlahPeserta: input.jumlahPeserta,
              titikJemput: input.titikJemput ?? null,
              tujuan: input.tujuan ?? null,
              catatan: input.catatan ?? null,
              rincianHarga,
              totalHarga: rincianHarga.totalHarga,
              totalDibayar: 0,
              nominalDp: dp
                ? hitungDp(rincianHarga.totalHarga, config.dpPercent)
                : null,
              batasPelunasan: dp
                ? Timestamp.fromDate(
                    batasPelunasanRencana(
                      input.tanggalBerangkat,
                      config.pelunasanLeadDays,
                    ),
                  )
                : null,
              pembayaranMenungguId: null,
              status: "Pending",
              batasBayar: Timestamp.fromMillis(
                at.getTime() + config.paymentDeadlineHours * 3_600_000,
              ),
              alasanBatal: null,
              dibatalkanOleh: null,
              dibuatPada: stamp,
              diubahPada: stamp,
            });
            tx.create(bookingRef, booking);
            tx.create(codeRef, { bookingId: bookingRef.id, dibuatPada: stamp });
            refs.forEach((ref, index) =>
              tx.create(
                ref,
                busDaySchema.parse({
                  busId: input.busId,
                  tanggal: dates[index],
                  tipe: "Booking",
                  bookingId: bookingRef.id,
                  maintenanceId: null,
                }),
              ),
            );
            writeAudit(
              firestore,
              tx,
              {
                aksi: "booking.buat",
                entitas: "booking",
                entitasId: bookingRef.id,
                aktorUid: userId,
                aktorRole: "customer",
                sesudah: {
                  status: "Pending",
                  busId: input.busId,
                  totalHarga: booking.totalHarga,
                },
                correlationId,
              },
              at,
            );
            return { id: bookingRef.id, doc: booking };
          });
        } catch (error) {
          if (!(error instanceof CodeCollision)) throw error;
        }
      }
      throw new AppError(
        "DEPENDENCY_UNAVAILABLE",
        "Gagal membuat kode booking, coba lagi",
      );
    },

    async get(id: string, principal: Principal) {
      const snapshot = await bookings.doc(id).get();
      if (!snapshot.exists)
        throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
      const doc = bookingSchema.parse(snapshot.data());
      // 404 (bukan 403) agar keberadaan booking milik orang lain tidak bocor (BR-ACC-01).
      if (principal.role !== "admin" && doc.userId !== principal.uid) {
        throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
      }
      return { id, doc };
    },

    async list(
      scope: { userId?: string; status?: BookingStatus },
      page: { limit: number; cursor?: string },
    ) {
      let query: FirebaseFirestore.Query = bookings;
      if (scope.userId) query = query.where("userId", "==", scope.userId);
      if (scope.status) query = query.where("status", "==", scope.status);
      query = query
        .orderBy("dibuatPada", "desc")
        .orderBy(FieldPath.documentId(), "desc");
      if (page.cursor) {
        const cursor = decodeCursor(page.cursor, "bookings");
        query = query.startAfter(
          Timestamp.fromMillis(Number(cursor.value)),
          cursor.id,
        );
      }
      const snapshot = await query.limit(page.limit + 1).get();
      const rows = snapshot.docs.slice(0, page.limit).map((d) => ({
        id: d.id,
        doc: bookingSchema.parse(d.data()),
      }));
      const last = rows.at(-1);
      const nextCursor =
        snapshot.docs.length > page.limit && last
          ? encodeCursor({
              mode: "bookings",
              value: String(last.doc.dibuatPada.toMillis()),
              id: last.id,
            })
          : null;
      return { rows, nextCursor };
    },

    /** BR-STS: pembatalan oleh customer pemilik (Pending), admin, atau sistem. */
    cancel(
      id: string,
      principal:
        | Principal
        | { role: "system"; uid: null; correlationId: string },
      alasan: string | undefined,
    ) {
      return cancelBooking(firestore, now, id, principal, alasan);
    },

    /** BR-STS: Lunas → Selesai oleh admin setelah tanggal pulang terlewat. */
    async complete(id: string, principal: Principal) {
      return runDomainTransaction(firestore, async (tx) => {
        const ref = bookings.doc(id);
        const snapshot = await tx.get(ref);
        if (!snapshot.exists)
          throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
        const current = bookingSchema.parse(snapshot.data());
        const to = nextStatus(current.status, "selesai", "admin");
        const at = now();
        if (!hasTripEnded(current.tanggalPulang, toWibDate(at))) {
          throw new AppError(
            "INVALID_TRANSITION",
            "Perjalanan belum selesai (tanggal pulang belum terlewat)",
          );
        }
        const next = bookingSchema.parse({
          ...current,
          status: to,
          diubahPada: Timestamp.fromDate(at),
        });
        tx.set(ref, next);
        writeAudit(
          firestore,
          tx,
          {
            aksi: "booking.selesai",
            entitas: "booking",
            entitasId: id,
            aktorUid: principal.uid,
            aktorRole: "admin",
            sebelum: { status: current.status },
            sesudah: { status: to },
            correlationId: principal.correlationId,
          },
          at,
        );
        return { id, doc: next };
      });
    },
  };
}

/** Pembatalan bersama (customer/admin/penjadwal): status + busDays + audit atomik (BR-STS-02). */
export async function cancelBooking(
  firestore: Firestore,
  now: () => Date,
  id: string,
  principal: Principal | { role: "system"; uid: null; correlationId: string },
  alasan: string | undefined,
): Promise<{ id: string; doc: BookingDoc }> {
  return (await cancelInternal(firestore, now, id, principal, alasan))!;
}

/**
 * Pembatalan otomatis (AC-07.4): Pending melewati batasBayar, atau DP Dibayar melewati
 * batasPelunasan (BR-PAY-11); keduanya hanya bila tidak ada payment Menunggu — dicek ulang
 * di dalam transaksi. null = dilewati.
 */
export function expireBooking(
  firestore: Firestore,
  now: () => Date,
  id: string,
  correlationId: string,
) {
  const due = (booking: BookingDoc) => {
    if (booking.pembayaranMenungguId !== null) return false;
    const nowMs = now().getTime();
    if (booking.status === "Pending") {
      return booking.batasBayar.toMillis() <= nowMs;
    }
    return (
      booking.status === "DP Dibayar" &&
      booking.batasPelunasan !== null &&
      booking.batasPelunasan.toMillis() <= nowMs
    );
  };
  return cancelInternal(
    firestore,
    now,
    id,
    { role: "system", uid: null, correlationId },
    (booking) =>
      booking.status === "DP Dibayar"
        ? "Melewati batas pelunasan"
        : "Melewati batas waktu pembayaran",
    due,
  );
}

async function cancelInternal(
  firestore: Firestore,
  now: () => Date,
  id: string,
  principal: Principal | { role: "system"; uid: null; correlationId: string },
  alasan: string | undefined | ((booking: BookingDoc) => string),
  onlyIf?: (booking: BookingDoc) => boolean,
): Promise<{ id: string; doc: BookingDoc } | null> {
  return runDomainTransaction(firestore, async (tx) => {
    const ref = firestore.collection(COLLECTIONS.bookings).doc(id);
    const snapshot = await tx.get(ref);
    if (!snapshot.exists)
      throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
    const current = bookingSchema.parse(snapshot.data());
    if (onlyIf && !onlyIf(current)) return null;
    if (principal.role === "customer" && current.userId !== principal.uid) {
      throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
    }
    const actor: Actor = principal.role;
    const to = nextStatus(current.status, "batal", actor);
    const alasanFinal = typeof alasan === "function" ? alasan(current) : alasan;
    if (current.totalDibayar > 0 && !alasanFinal) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Alasan wajib untuk membatalkan booking yang sudah dibayar",
      );
    }
    const dates = datesInRange(current.tanggalBerangkat, current.tanggalPulang);
    const refs = dates.map((date) =>
      firestore
        .collection(COLLECTIONS.busDays)
        .doc(busDayDocId(current.busId, date)),
    );
    const daySnaps = await tx.getAll(...refs);
    const at = now();
    const next = bookingSchema.parse({
      ...current,
      status: to,
      alasanBatal: alasanFinal ?? null,
      dibatalkanOleh: actor,
      diubahPada: Timestamp.fromDate(at),
    });
    tx.set(ref, next);
    if (releasesSchedule(to)) {
      daySnaps.forEach((snap, index) => {
        if (snap.exists && snap.get("bookingId") === id) tx.delete(refs[index]);
      });
    }
    writeAudit(
      firestore,
      tx,
      {
        aksi: "booking.batal",
        entitas: "booking",
        entitasId: id,
        aktorUid: principal.uid,
        aktorRole: actor,
        sebelum: { status: current.status },
        sesudah: { status: to, totalDibayar: current.totalDibayar },
        catatan: alasanFinal ?? null,
        correlationId: principal.correlationId,
      },
      at,
    );
    return { id, doc: next };
  });
}
