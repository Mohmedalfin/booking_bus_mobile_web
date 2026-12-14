import { randomUUID } from "node:crypto";
import { FieldPath, Timestamp, type Firestore } from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { COLLECTIONS, SETTINGS_DOCS } from "../../db/collections.js";
import {
  bookingSchema,
  paymentInstructionsSchema,
  paymentSchema,
  userSchema,
  type PaymentStatus,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import { nextStatus } from "../../domain/booking-status.js";
import type { ProofStorage } from "../../integrations/storage/proof-storage.js";
import { writeAudit } from "../security/audit.js";
import { decodeCursor, encodeCursor } from "../security/pagination.js";
import type { InstructionsInput } from "./payments.schemas.js";
import { inspectProofFile } from "./proof-file.js";

export interface PaymentsConfig {
  storage: ProofStorage | null;
  enableDp: boolean;
}

export interface PaymentPrincipal {
  uid: string;
  role: "customer" | "admin";
  correlationId: string;
}

const notFound = () => new AppError("NOT_FOUND", "Pembayaran tidak ditemukan");

export function createPaymentsService(
  firestore: Firestore,
  now: () => Date,
  config: PaymentsConfig,
) {
  const payments = firestore.collection(COLLECTIONS.payments);
  const bookings = firestore.collection(COLLECTIONS.bookings);
  const settings = firestore.collection(COLLECTIONS.settings);

  const requireStorage = () => {
    if (!config.storage) {
      throw new AppError(
        "DEPENDENCY_UNAVAILABLE",
        "Penyimpanan bukti pembayaran belum dikonfigurasi",
      );
    }
    return config.storage;
  };

  async function loadBookingFor(
    bookingId: string,
    principal: PaymentPrincipal,
  ) {
    const snapshot = await bookings.doc(bookingId).get();
    if (!snapshot.exists)
      throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
    const booking = bookingSchema.parse(snapshot.data());
    // 404 agar keberadaan booking orang lain tidak bocor (BR-ACC-01).
    if (principal.role !== "admin" && booking.userId !== principal.uid) {
      throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
    }
    return booking;
  }

  return {
    async getInstructions() {
      const snapshot = await settings
        .doc(SETTINGS_DOCS.paymentInstructions)
        .get();
      return snapshot.exists
        ? paymentInstructionsSchema.parse(snapshot.data())
        : null;
    },

    /** BR-PAY-08: pengaturan info tujuan bayar (diganti utuh, di-audit). */
    async saveInstructions(
      input: InstructionsInput,
      actor: { uid: string; correlationId: string },
    ) {
      const at = now();
      const doc = paymentInstructionsSchema.parse({
        ...input,
        diubahPada: Timestamp.fromDate(at),
        diubahOleh: actor.uid,
      });
      await runDomainTransaction(firestore, async (tx) => {
        tx.set(settings.doc(SETTINGS_DOCS.paymentInstructions), doc);
        writeAudit(
          firestore,
          tx,
          {
            aksi: "pengaturan.info-bayar",
            entitas: "settings",
            entitasId: SETTINGS_DOCS.paymentInstructions,
            aktorUid: actor.uid,
            aktorRole: "admin",
            sesudah: {
              rekening: doc.transfer.length,
              qris: doc.qris !== null,
              cash: doc.cash !== null,
            },
            correlationId: actor.correlationId,
          },
          at,
        );
      });
      return doc;
    },

    /** AC-06.2: unggah bukti → payment Menunggu; berkas disimpan di luar transaksi. */
    async upload(
      bookingId: string,
      principal: PaymentPrincipal,
      input: {
        metode: "Transfer" | "QRIS";
        jenis: "Pelunasan" | "DP";
        bytes: Buffer;
        declaredType: string;
      },
    ) {
      const storage = requireStorage();
      if (input.jenis === "DP" && !config.enableDp) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Pembayaran DP tidak diaktifkan",
        );
      }
      const file = inspectProofFile(input.bytes, input.declaredType);
      const early = await loadBookingFor(bookingId, principal);
      if (early.status !== "Pending" && early.status !== "DP Dibayar") {
        throw new AppError(
          "INVALID_TRANSITION",
          "Booking tidak lagi menunggu pembayaran",
        );
      }
      const paymentRef = payments.doc();
      const buktiPath = `payments/${bookingId}/${paymentRef.id}-${randomUUID().slice(0, 8)}.${file.extension}`;
      await storage.put(buktiPath, input.bytes, file.contentType);
      try {
        return await runDomainTransaction(firestore, async (tx) => {
          const bookingRef = bookings.doc(bookingId);
          const snapshot = await tx.get(bookingRef);
          if (!snapshot.exists)
            throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
          const booking = bookingSchema.parse(snapshot.data());
          if (booking.userId !== principal.uid) {
            throw new AppError("NOT_FOUND", "Booking tidak ditemukan");
          }
          if (booking.status !== "Pending" && booking.status !== "DP Dibayar") {
            throw new AppError(
              "INVALID_TRANSITION",
              "Booking tidak lagi menunggu pembayaran",
            );
          }
          if (booking.pembayaranMenungguId !== null) {
            throw new AppError(
              "PAYMENT_PENDING_EXISTS",
              "Masih ada bukti pembayaran yang menunggu verifikasi",
            );
          }
          const sisa = booking.totalHarga - booking.totalDibayar;
          const at = now();
          // BR-PAY-09: nominal selalu dari server — DP persentase tetap, pelunasan = sisa.
          let nominal = sisa;
          if (input.jenis === "DP") {
            if (booking.status !== "Pending") {
              throw new AppError("INVALID_TRANSITION", "DP sudah dibayar");
            }
            if (booking.nominalDp === null) {
              throw new AppError(
                "VALIDATION_ERROR",
                "DP tidak tersedia untuk booking ini; bayar lunas",
              );
            }
            nominal = booking.nominalDp;
          } else if (
            booking.status === "DP Dibayar" &&
            booking.batasPelunasan !== null &&
            booking.batasPelunasan.toMillis() <= at.getTime()
          ) {
            throw new AppError(
              "INVALID_TRANSITION",
              "Batas pelunasan sudah terlewat",
            );
          }
          if (nominal < 1 || nominal > sisa) {
            throw new AppError(
              "VALIDATION_ERROR",
              "Nominal melebihi sisa tagihan",
              { sisaTagihan: sisa },
            );
          }
          const stamp = Timestamp.fromDate(at);
          const payment = paymentSchema.parse({
            bookingId,
            userId: principal.uid,
            jenis: input.jenis,
            nominal,
            metode: input.metode,
            buktiPath,
            buktiContentType: file.contentType,
            buktiSha256: file.sha256,
            status: "Menunggu",
            catatanAdmin: null,
            diverifikasiOleh: null,
            diverifikasiPada: null,
            dibuatPada: stamp,
            diubahPada: stamp,
          });
          tx.create(paymentRef, payment);
          tx.update(bookingRef, {
            pembayaranMenungguId: paymentRef.id,
            diubahPada: stamp,
          });
          writeAudit(
            firestore,
            tx,
            {
              aksi: "pembayaran.unggah",
              entitas: "payment",
              entitasId: paymentRef.id,
              aktorUid: principal.uid,
              aktorRole: "customer",
              sesudah: {
                bookingId,
                nominal,
                jenis: input.jenis,
                metode: input.metode,
                status: "Menunggu",
              },
              correlationId: principal.correlationId,
            },
            at,
          );
          return { id: paymentRef.id, doc: payment };
        });
      } catch (error) {
        await storage.remove(buktiPath).catch(() => undefined);
        throw error;
      }
    },

    async listForBooking(bookingId: string, principal: PaymentPrincipal) {
      await loadBookingFor(bookingId, principal);
      const snapshot = await payments.where("bookingId", "==", bookingId).get();
      return snapshot.docs
        .map((d) => ({ id: d.id, doc: paymentSchema.parse(d.data()) }))
        .sort(
          (a, b) => b.doc.dibuatPada.toMillis() - a.doc.dibuatPada.toMillis(),
        );
    },

    /** Antrean verifikasi admin, dilengkapi kode booking dan nama customer. */
    async listForAdmin(
      filter: { status?: PaymentStatus },
      page: { limit: number; cursor?: string },
    ) {
      let query: FirebaseFirestore.Query = payments;
      if (filter.status) query = query.where("status", "==", filter.status);
      query = query
        .orderBy("dibuatPada", "desc")
        .orderBy(FieldPath.documentId(), "desc");
      if (page.cursor) {
        const cursor = decodeCursor(page.cursor, "payments");
        query = query.startAfter(
          Timestamp.fromMillis(Number(cursor.value)),
          cursor.id,
        );
      }
      const snapshot = await query.limit(page.limit + 1).get();
      const rows = snapshot.docs.slice(0, page.limit).map((d) => ({
        id: d.id,
        doc: paymentSchema.parse(d.data()),
      }));
      const bookingIds = [...new Set(rows.map((r) => r.doc.bookingId))];
      const userIds = [...new Set(rows.map((r) => r.doc.userId))];
      const [bookingSnaps, userSnaps] = await Promise.all([
        bookingIds.length
          ? firestore.getAll(...bookingIds.map((id) => bookings.doc(id)))
          : [],
        userIds.length
          ? firestore.getAll(
              ...userIds.map((id) =>
                firestore.collection(COLLECTIONS.users).doc(id),
              ),
            )
          : [],
      ]);
      const kode = new Map(
        bookingSnaps.map((s) => [
          s.id,
          s.exists ? String(s.get("kodeBooking")) : "",
        ]),
      );
      const nama = new Map(
        userSnaps.map((s) => [
          s.id,
          s.exists ? userSchema.parse(s.data()).nama : "",
        ]),
      );
      const last = rows.at(-1);
      const nextCursor =
        snapshot.docs.length > page.limit && last
          ? encodeCursor({
              mode: "payments",
              value: String(last.doc.dibuatPada.toMillis()),
              id: last.id,
            })
          : null;
      return {
        rows: rows.map((r) => ({
          ...r,
          kodeBooking: kode.get(r.doc.bookingId) ?? "",
          namaCustomer: nama.get(r.doc.userId) ?? "",
        })),
        nextCursor,
      };
    },

    async get(id: string, principal: PaymentPrincipal) {
      const snapshot = await payments.doc(id).get();
      if (!snapshot.exists) throw notFound();
      const doc = paymentSchema.parse(snapshot.data());
      if (principal.role !== "admin" && doc.userId !== principal.uid)
        throw notFound();
      return { id, doc };
    },

    /** Bukti hanya dialirkan lewat API ke pemilik/admin; tidak ada URL publik (BR-PAY-04). */
    async readProof(id: string, principal: PaymentPrincipal) {
      const { doc } = await this.get(id, principal);
      const stored = await requireStorage().read(doc.buktiPath);
      if (!stored)
        throw new AppError("NOT_FOUND", "Berkas bukti tidak ditemukan");
      return stored;
    },

    /** AC-06.3 / BR-PAY-05: setujui; total dibayar dan status booking berubah atomik. */
    async approve(id: string, principal: PaymentPrincipal) {
      return runDomainTransaction(firestore, async (tx) => {
        const paymentRef = payments.doc(id);
        const paymentSnap = await tx.get(paymentRef);
        if (!paymentSnap.exists) throw notFound();
        const payment = paymentSchema.parse(paymentSnap.data());
        if (payment.status !== "Menunggu") {
          throw new AppError(
            "PAYMENT_ALREADY_DECIDED",
            "Pembayaran sudah diputuskan",
          );
        }
        const bookingRef = bookings.doc(payment.bookingId);
        const bookingSnap = await tx.get(bookingRef);
        const booking = bookingSchema.parse(bookingSnap.data());
        if (booking.status !== "Pending" && booking.status !== "DP Dibayar") {
          // BR-PAY-07: pembayaran terlambat tidak menghidupkan booking; admin menolak manual.
          throw new AppError(
            "INVALID_TRANSITION",
            "Booking sudah tidak menunggu pembayaran; tolak pembayaran dan tangani dana secara manual",
            { statusBooking: booking.status },
          );
        }
        const at = now();
        const stamp = Timestamp.fromDate(at);
        const totalDibayar = booking.totalDibayar + payment.nominal;
        const lunas = totalDibayar >= booking.totalHarga;
        // BR-STS: lunas → Lunas; DP (belum lunas) dari Pending → DP Dibayar.
        const status = lunas
          ? nextStatus(booking.status, "verifikasi", "admin")
          : booking.status === "Pending"
            ? nextStatus(booking.status, "verifikasi-dp", "admin")
            : booking.status;
        // Bila H-n sudah lewat saat DP disetujui, beri tenggang 24 jam agar tidak langsung hangus.
        const batasPelunasan =
          status === "DP Dibayar" && booking.status === "Pending"
            ? Timestamp.fromMillis(
                Math.max(
                  booking.batasPelunasan?.toMillis() ?? 0,
                  at.getTime() + 24 * 3_600_000,
                ),
              )
            : booking.batasPelunasan;
        tx.update(paymentRef, {
          status: "Diterima",
          diverifikasiOleh: principal.uid,
          diverifikasiPada: stamp,
          diubahPada: stamp,
        });
        tx.update(bookingRef, {
          totalDibayar,
          status,
          batasPelunasan,
          pembayaranMenungguId: null,
          diubahPada: stamp,
        });
        writeAudit(
          firestore,
          tx,
          {
            aksi: "pembayaran.setuju",
            entitas: "payment",
            entitasId: id,
            aktorUid: principal.uid,
            aktorRole: "admin",
            sebelum: { status: "Menunggu", totalDibayar: booking.totalDibayar },
            sesudah: { status: "Diterima", totalDibayar },
            correlationId: principal.correlationId,
          },
          at,
        );
        if (status !== booking.status) {
          writeAudit(
            firestore,
            tx,
            {
              aksi: status === "Lunas" ? "booking.lunas" : "booking.dp-dibayar",
              entitas: "booking",
              entitasId: payment.bookingId,
              aktorUid: principal.uid,
              aktorRole: "admin",
              sebelum: { status: booking.status },
              sesudah: { status, totalDibayar },
              correlationId: principal.correlationId,
            },
            at,
          );
        }
        return {
          id,
          doc: paymentSchema.parse({
            ...payment,
            status: "Diterima",
            diverifikasiOleh: principal.uid,
            diverifikasiPada: stamp,
            diubahPada: stamp,
          }),
          bookingStatus: status,
        };
      });
    },

    /** AC-06.4: tolak dengan catatan; booking tetap Pending sehingga customer dapat upload ulang. */
    async reject(id: string, principal: PaymentPrincipal, catatan: string) {
      return runDomainTransaction(firestore, async (tx) => {
        const paymentRef = payments.doc(id);
        const paymentSnap = await tx.get(paymentRef);
        if (!paymentSnap.exists) throw notFound();
        const payment = paymentSchema.parse(paymentSnap.data());
        if (payment.status !== "Menunggu") {
          throw new AppError(
            "PAYMENT_ALREADY_DECIDED",
            "Pembayaran sudah diputuskan",
          );
        }
        const bookingRef = bookings.doc(payment.bookingId);
        const bookingSnap = await tx.get(bookingRef);
        const booking = bookingSchema.parse(bookingSnap.data());
        const at = now();
        const stamp = Timestamp.fromDate(at);
        tx.update(paymentRef, {
          status: "Ditolak",
          catatanAdmin: catatan,
          diverifikasiOleh: principal.uid,
          diverifikasiPada: stamp,
          diubahPada: stamp,
        });
        if (booking.pembayaranMenungguId === id) {
          tx.update(bookingRef, {
            pembayaranMenungguId: null,
            diubahPada: stamp,
          });
        }
        writeAudit(
          firestore,
          tx,
          {
            aksi: "pembayaran.tolak",
            entitas: "payment",
            entitasId: id,
            aktorUid: principal.uid,
            aktorRole: "admin",
            sebelum: { status: "Menunggu" },
            sesudah: { status: "Ditolak", statusBooking: booking.status },
            catatan,
            correlationId: principal.correlationId,
          },
          at,
        );
        return {
          id,
          doc: paymentSchema.parse({
            ...payment,
            status: "Ditolak",
            catatanAdmin: catatan,
            diverifikasiOleh: principal.uid,
            diverifikasiPada: stamp,
            diubahPada: stamp,
          }),
        };
      });
    },
  };
}
