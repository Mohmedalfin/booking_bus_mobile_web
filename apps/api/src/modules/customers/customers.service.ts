import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { COLLECTIONS } from "../../db/collections.js";
import { bookingSchema, userSchema } from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import { writeAudit } from "../security/audit.js";

/** Batas pemindaian daftar customer (satu PO; pencarian dilakukan di memori). */
const MAX_SCAN = 2000;

export function createCustomersService(firestore: Firestore, now: () => Date) {
  const users = firestore.collection(COLLECTIONS.users);

  return {
    /** AC-02.4: daftar customer dengan pencarian nama/email/noHp dan pagination offset. */
    async list(input: { cari?: string; limit: number; offset: number }) {
      const snapshot = await users
        .where("role", "==", "customer")
        .limit(MAX_SCAN)
        .get();
      const needle = input.cari?.trim().toLowerCase();
      const all = snapshot.docs
        .map((d) => userSchema.parse(d.data()))
        .filter(
          (u) =>
            !needle ||
            u.nama.toLowerCase().includes(needle) ||
            u.email.toLowerCase().includes(needle) ||
            (u.noHp ?? "").includes(needle),
        )
        .sort((a, b) => a.nama.localeCompare(b.nama, "id"));
      const rows = all.slice(input.offset, input.offset + input.limit);
      return {
        rows,
        total: all.length,
        nextOffset:
          input.offset + input.limit < all.length
            ? input.offset + input.limit
            : null,
      };
    },

    async detail(uid: string) {
      const snap = await users.doc(uid).get();
      if (!snap.exists)
        throw new AppError("NOT_FOUND", "Customer tidak ditemukan");
      const user = userSchema.parse(snap.data());
      if (user.role !== "customer")
        throw new AppError("NOT_FOUND", "Customer tidak ditemukan");
      const bookings = await firestore
        .collection(COLLECTIONS.bookings)
        .where("userId", "==", uid)
        .get();
      const riwayat = bookings.docs
        .map((d) => ({ id: d.id, doc: bookingSchema.parse(d.data()) }))
        .sort(
          (a, b) => b.doc.dibuatPada.toMillis() - a.doc.dibuatPada.toMillis(),
        );
      return { user, riwayat };
    },

    /** Menonaktifkan/mengaktifkan akun customer (audit). Booking existing tidak berubah. */
    async setActive(
      uid: string,
      aktif: boolean,
      actor: { uid: string; correlationId: string },
    ) {
      return runDomainTransaction(firestore, async (tx) => {
        const ref = users.doc(uid);
        const snap = await tx.get(ref);
        if (!snap.exists)
          throw new AppError("NOT_FOUND", "Customer tidak ditemukan");
        const current = userSchema.parse(snap.data());
        if (current.role !== "customer")
          throw new AppError("NOT_FOUND", "Customer tidak ditemukan");
        if (current.aktif === aktif) return current;
        const at = now();
        const next = userSchema.parse({
          ...current,
          aktif,
          diubahPada: Timestamp.fromDate(at),
          version: current.version + 1,
        });
        tx.set(ref, next);
        writeAudit(
          firestore,
          tx,
          {
            aksi: aktif ? "customer.aktifkan" : "customer.nonaktifkan",
            entitas: "user",
            entitasId: uid,
            aktorUid: actor.uid,
            aktorRole: "admin",
            sebelum: { aktif: current.aktif },
            sesudah: { aktif },
            correlationId: actor.correlationId,
          },
          at,
        );
        return next;
      });
    },
  };
}
