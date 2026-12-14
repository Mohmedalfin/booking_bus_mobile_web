import { Timestamp, type Firestore } from "firebase-admin/firestore";
import {
  addDays,
  assertDateOnly,
  inclusiveDayCount,
} from "../../common/dates.js";
import { AppError } from "../../common/errors.js";
import { wibDayStart } from "../../common/wib-time.js";
import { COLLECTIONS } from "../../db/collections.js";
import {
  BOOKING_STATUS,
  bookingSchema,
  paymentSchema,
  userSchema,
  type BookingStatus,
} from "../../db/schemas/index.js";
import type { TabularReport } from "./report-model.js";
import type { InvoiceModel } from "./pdf.js";

export const MAX_REPORT_DAYS = 366;
export const MAX_REPORT_ROWS = 5000;
export const DOCUMENT_ISSUER = "Mahendra Booking";

export type ReportKind = "booking" | "pendapatan";

const CHUNK = 300;

export function createReportsService(firestore: Firestore, now: () => Date) {
  const col = (name: string) => firestore.collection(name);

  async function namesOf(userIds: string[]) {
    const unique = [...new Set(userIds)];
    const names = new Map<string, string>();
    for (let i = 0; i < unique.length; i += CHUNK) {
      const snaps = await firestore.getAll(
        ...unique
          .slice(i, i + CHUNK)
          .map((id) => col(COLLECTIONS.users).doc(id)),
      );
      for (const s of snaps)
        if (s.exists) names.set(s.id, userSchema.parse(s.data()).nama);
    }
    return names;
  }

  /** BR-RPT-01/02: periode WIB inklusif → [from 00:00, to+1 00:00). */
  function period(from: string, to: string) {
    assertDateOnly(from, "from");
    assertDateOnly(to, "to");
    const days = inclusiveDayCount(from, to);
    if (days < 1)
      throw new AppError("INVALID_DATE_RANGE", "to tidak boleh sebelum from");
    if (days > MAX_REPORT_DAYS) {
      throw new AppError(
        "INVALID_DATE_RANGE",
        `Periode maksimal ${MAX_REPORT_DAYS} hari`,
      );
    }
    return {
      start: Timestamp.fromDate(wibDayStart(from)),
      end: Timestamp.fromDate(wibDayStart(addDays(to, 1))),
    };
  }

  async function bookingsIn(from: string, to: string) {
    const { start, end } = period(from, to);
    const snap = await col(COLLECTIONS.bookings)
      .where("dibuatPada", ">=", start)
      .where("dibuatPada", "<", end)
      .orderBy("dibuatPada", "asc")
      .limit(MAX_REPORT_ROWS + 1)
      .get();
    if (snap.size > MAX_REPORT_ROWS) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Data melebihi ${MAX_REPORT_ROWS} baris; persempit periode`,
      );
    }
    return snap.docs.map((d) => ({
      id: d.id,
      doc: bookingSchema.parse(d.data()),
    }));
  }

  /** BR-RPT-01: pembayaran Diterima dengan diverifikasiPada dalam periode. */
  async function revenueIn(from: string, to: string) {
    const { start, end } = period(from, to);
    const snap = await col(COLLECTIONS.payments)
      .where("diverifikasiPada", ">=", start)
      .where("diverifikasiPada", "<", end)
      .orderBy("diverifikasiPada", "asc")
      .limit(MAX_REPORT_ROWS + 1)
      .get();
    if (snap.size > MAX_REPORT_ROWS) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Data melebihi ${MAX_REPORT_ROWS} baris; persempit periode`,
      );
    }
    return snap.docs
      .map((d) => ({ id: d.id, doc: paymentSchema.parse(d.data()) }))
      .filter((p) => p.doc.status === "Diterima");
  }

  return {
    /** Kartu dashboard admin (count agregat, tanpa membaca dokumen). */
    async dashboard() {
      const count = async (q: FirebaseFirestore.Query) =>
        (await q.count().get()).data().count;
      const [
        totalBooking,
        totalCustomer,
        totalArmada,
        totalPaket,
        menunggu,
        ...perStatus
      ] = await Promise.all([
        count(col(COLLECTIONS.bookings)),
        count(col(COLLECTIONS.users).where("role", "==", "customer")),
        count(col(COLLECTIONS.buses).where("aktif", "==", true)),
        count(col(COLLECTIONS.packages).where("aktif", "==", true)),
        count(col(COLLECTIONS.payments).where("status", "==", "Menunggu")),
        ...BOOKING_STATUS.map((s) =>
          count(col(COLLECTIONS.bookings).where("status", "==", s)),
        ),
      ]);
      return {
        totalBooking,
        totalCustomer,
        totalArmada,
        totalPaket,
        pembayaranMenunggu: menunggu,
        bookingPerStatus: Object.fromEntries(
          BOOKING_STATUS.map((s, i) => [s, perStatus[i]]),
        ),
      };
    },

    /** AC-10.2: ringkasan periode. */
    async summary(from: string, to: string) {
      const [bookings, revenue] = await Promise.all([
        bookingsIn(from, to),
        revenueIn(from, to),
      ]);
      const perStatus = Object.fromEntries(
        BOOKING_STATUS.map((s) => [s, 0]),
      ) as Record<BookingStatus, number>;
      for (const b of bookings) perStatus[b.doc.status] += 1;
      return {
        periode: {
          from,
          to,
          basis:
            "Booking: tanggal dibuat (WIB). Pendapatan: tanggal verifikasi (WIB).",
        },
        jumlahBooking: bookings.length,
        bookingPerStatus: perStatus,
        jumlahPembayaranDiterima: revenue.length,
        pendapatanTerverifikasi: revenue.reduce(
          (sum, p) => sum + p.doc.nominal,
          0,
        ),
      };
    },

    /** Model tabel bersama untuk PDF dan Excel (isi keduanya tidak bisa berbeda). */
    async report(
      kind: ReportKind,
      from: string,
      to: string,
    ): Promise<TabularReport> {
      const generatedAt = now();
      const filters = [{ label: "Periode", value: `${from} s.d. ${to}` }];
      const notes = [
        "Pendapatan terverifikasi adalah rekap penerimaan, bukan laba.",
      ];
      if (kind === "booking") {
        const rows = await bookingsIn(from, to);
        const names = await namesOf(rows.map((r) => r.doc.userId));
        const perStatus = Object.fromEntries(
          BOOKING_STATUS.map((s) => [s, 0]),
        ) as Record<string, number>;
        for (const r of rows) perStatus[r.doc.status] += 1;
        return {
          title: "Laporan Booking",
          fileStem: `laporan-booking-${from}_${to}`,
          basis: "Tanggal dibuat (WIB)",
          generatedAt,
          filters,
          columns: [
            { key: "kode", header: "Kode", type: "text", width: 8 },
            { key: "customer", header: "Customer", type: "text", width: 14 },
            { key: "paket", header: "Paket", type: "text", width: 18 },
            { key: "bus", header: "Bus", type: "text", width: 14 },
            { key: "berangkat", header: "Berangkat", type: "text", width: 9 },
            { key: "pulang", header: "Pulang", type: "text", width: 9 },
            { key: "peserta", header: "Peserta", type: "int", width: 6 },
            { key: "total", header: "Total", type: "money", width: 11 },
            { key: "dibayar", header: "Dibayar", type: "money", width: 11 },
            { key: "status", header: "Status", type: "text", width: 8 },
          ],
          rows: rows.map((r) => ({
            kode: r.doc.kodeBooking,
            customer: names.get(r.doc.userId) ?? "",
            paket: r.doc.rincianHarga.namaPaket,
            bus: r.doc.rincianHarga.namaBus,
            berangkat: r.doc.tanggalBerangkat,
            pulang: r.doc.tanggalPulang,
            peserta: r.doc.jumlahPeserta,
            total: r.doc.totalHarga,
            dibayar: r.doc.totalDibayar,
            status: r.doc.status,
          })),
          summary: [
            { label: "Jumlah booking", value: rows.length, type: "int" },
            ...BOOKING_STATUS.map((s) => ({
              label: `Booking ${s}`,
              value: perStatus[s],
              type: "int" as const,
            })),
          ],
          notes,
        };
      }
      const rows = await revenueIn(from, to);
      const [bookingSnaps, names] = await Promise.all([
        (async () => {
          const ids = [...new Set(rows.map((r) => r.doc.bookingId))];
          const out = new Map<string, string>();
          for (let i = 0; i < ids.length; i += CHUNK) {
            const snaps = await firestore.getAll(
              ...ids
                .slice(i, i + CHUNK)
                .map((id) => col(COLLECTIONS.bookings).doc(id)),
            );
            for (const s of snaps)
              if (s.exists) out.set(s.id, String(s.get("kodeBooking")));
          }
          return out;
        })(),
        namesOf(rows.map((r) => r.doc.userId)),
      ]);
      return {
        title: "Laporan Pendapatan Terverifikasi",
        fileStem: `laporan-pendapatan-${from}_${to}`,
        basis: "Tanggal verifikasi pembayaran (WIB)",
        generatedAt,
        filters,
        columns: [
          { key: "kode", header: "Kode booking", type: "text", width: 10 },
          { key: "customer", header: "Customer", type: "text", width: 16 },
          { key: "jenis", header: "Jenis", type: "text", width: 8 },
          { key: "metode", header: "Metode", type: "text", width: 8 },
          { key: "nominal", header: "Nominal", type: "money", width: 12 },
          {
            key: "diverifikasi",
            header: "Diverifikasi (UTC)",
            type: "text",
            width: 16,
          },
        ],
        rows: rows.map((r) => ({
          kode: bookingSnaps.get(r.doc.bookingId) ?? "",
          customer: names.get(r.doc.userId) ?? "",
          jenis: r.doc.jenis,
          metode: r.doc.metode,
          nominal: r.doc.nominal,
          diverifikasi: r.doc.diverifikasiPada?.toDate().toISOString() ?? "",
        })),
        summary: [
          {
            label: "Jumlah pembayaran diterima",
            value: rows.length,
            type: "int",
          },
          {
            label: "Pendapatan terverifikasi",
            value: rows.reduce((s, r) => s + r.doc.nominal, 0),
            type: "money",
          },
        ],
        notes,
      };
    },

    /** Data invoice; otorisasi pemilik/admin dilakukan pemanggil via `ownerUid`. */
    async invoiceModel(
      bookingId: string,
      principal: { uid: string; role: "customer" | "admin" },
    ): Promise<InvoiceModel> {
      const snap = await col(COLLECTIONS.bookings).doc(bookingId).get();
      if (!snap.exists)
        throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
      const booking = bookingSchema.parse(snap.data());
      if (principal.role !== "admin" && booking.userId !== principal.uid) {
        throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
      }
      const [userSnap, paymentSnap] = await Promise.all([
        col(COLLECTIONS.users).doc(booking.userId).get(),
        col(COLLECTIONS.payments).where("bookingId", "==", bookingId).get(),
      ]);
      const user = userSchema.parse(userSnap.data());
      const pembayaran = paymentSnap.docs
        .map((d) => paymentSchema.parse(d.data()))
        .sort((a, b) => a.dibuatPada.toMillis() - b.dibuatPada.toMillis())
        .map((p) => ({
          waktu: (p.diverifikasiPada ?? p.dibuatPada).toDate(),
          jenis: p.jenis,
          metode: p.metode,
          nominal: p.nominal,
          status: p.status,
        }));
      return {
        issuer: DOCUMENT_ISSUER,
        kodeBooking: booking.kodeBooking,
        status: booking.status,
        dicetak: now(),
        customer: {
          nama: user.nama,
          instansi: user.instansi,
          noHp: user.noHp,
          email: user.email,
        },
        perjalanan: {
          berangkat: booking.tanggalBerangkat,
          pulang: booking.tanggalPulang,
          jumlahHari: booking.jumlahHari,
          jumlahPeserta: booking.jumlahPeserta,
          titikJemput: booking.titikJemput,
          tujuan: booking.tujuan,
        },
        rincian: booking.rincianHarga,
        totalDibayar: booking.totalDibayar,
        sisaTagihan: Math.max(0, booking.totalHarga - booking.totalDibayar),
        pembayaran,
      };
    },
  };
}
