import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { COLLECTIONS } from "../../db/collections.js";
import { userSchema, type UserDoc } from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import { diffFields, writeAudit } from "../security/audit.js";
import type { TokenIdentity } from "./auth.middleware.js";
import type { BootstrapInput, UpdateProfileInput } from "./auth.schemas.js";

const PROFILE_FIELDS = ["nama", "noHp", "instansi", "alamat"] as const;

export function createAuthService(firestore: Firestore, now: () => Date) {
  const users = firestore.collection(COLLECTIONS.users);

  return {
    /**
     * BR-ACC-03/04: membuat profil customer satu kali. Panggilan ulang/bersamaan
     * mengembalikan profil yang ada; admin tidak pernah diturunkan.
     */
    async bootstrap(
      identity: TokenIdentity,
      input: BootstrapInput,
      correlationId: string,
    ) {
      if (!identity.email) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Akun Firebase belum memiliki email",
        );
      }
      const email = identity.email;
      return runDomainTransaction(firestore, async (tx) => {
        const ref = users.doc(identity.uid);
        const snapshot = await tx.get(ref);
        if (snapshot.exists) {
          const existing = userSchema.parse(snapshot.data());
          if (existing.role !== "customer") {
            throw new AppError("ROLE_CONFLICT", "Akun ini bukan akun customer");
          }
          if (!existing.aktif)
            throw new AppError("ACCOUNT_DISABLED", "Akun dinonaktifkan");
          return { created: false, profile: existing };
        }
        const at = Timestamp.fromDate(now());
        const profile = userSchema.parse({
          uid: identity.uid,
          nama: input.nama,
          email,
          noHp: input.noHp,
          instansi: input.instansi ?? null,
          alamat: input.alamat ?? null,
          role: "customer",
          aktif: true,
          dibuatPada: at,
          diubahPada: at,
          version: 1,
        });
        tx.create(ref, profile);
        writeAudit(
          firestore,
          tx,
          {
            aksi: "profil.registrasi",
            entitas: "user",
            entitasId: identity.uid,
            aktorUid: identity.uid,
            aktorRole: "customer",
            sesudah: { role: "customer", aktif: true },
            correlationId,
          },
          at.toDate(),
        );
        return { created: true, profile };
      });
    },

    /** Edit profil dengan allowlist dan optimistic concurrency (expectedVersion). */
    async updateProfile(
      uid: string,
      role: UserDoc["role"],
      input: UpdateProfileInput,
      correlationId: string,
    ): Promise<UserDoc> {
      return runDomainTransaction(firestore, async (tx) => {
        const ref = users.doc(uid);
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) {
          throw new AppError(
            "PROFILE_NOT_PROVISIONED",
            "Profil belum dibuat, lengkapi pendaftaran",
          );
        }
        const current = userSchema.parse(snapshot.data());
        if (!current.aktif)
          throw new AppError("ACCOUNT_DISABLED", "Akun dinonaktifkan");
        if (current.version !== input.expectedVersion) {
          throw new AppError(
            "VERSION_CONFLICT",
            "Profil sudah berubah, muat ulang lalu coba lagi",
            { currentVersion: current.version },
          );
        }
        const changes: Partial<Pick<UserDoc, (typeof PROFILE_FIELDS)[number]>> =
          {};
        for (const field of PROFILE_FIELDS) {
          if (input[field] !== undefined)
            Object.assign(changes, { [field]: input[field] });
        }
        const diff = diffFields(current, changes);
        if (Object.keys(diff.sesudah).length === 0) return current;

        const at = now();
        const next = userSchema.parse({
          ...current,
          ...changes,
          diubahPada: Timestamp.fromDate(at),
          version: current.version + 1,
        });
        tx.set(ref, next);
        writeAudit(
          firestore,
          tx,
          {
            aksi: "profil.ubah",
            entitas: "user",
            entitasId: uid,
            aktorUid: uid,
            aktorRole: role,
            ...diff,
            correlationId,
          },
          at,
        );
        return next;
      });
    },
  };
}
