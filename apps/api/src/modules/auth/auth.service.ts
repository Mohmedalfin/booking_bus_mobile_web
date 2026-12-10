import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { AppError } from "../../common/errors.js";
import { COLLECTIONS } from "../../db/collections.js";
import { userSchema, type UserDoc } from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import { diffFields, writeAudit } from "../security/audit.js";
import type { TokenIdentity } from "./auth.middleware.js";
import type { BootstrapInput, UpdateProfileInput } from "./auth.schemas.js";

const PROFILE_FIELDS = ["name", "phone", "institution", "address"] as const;

export function createAuthService(firestore: Firestore, now: () => Date) {
  const users = firestore.collection(COLLECTIONS.users);

  return {
    /**
     * BR-ID-02/03/04: creates a CUSTOMER profile once. Repeated or concurrent calls
     * return the existing profile; an existing ADMIN is never downgraded.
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
          if (existing.role !== "CUSTOMER") {
            throw new AppError("ROLE_CONFLICT", "Akun ini bukan akun customer");
          }
          if (!existing.isActive)
            throw new AppError("ACCOUNT_DISABLED", "Akun dinonaktifkan");
          return { created: false, profile: existing };
        }
        const at = Timestamp.fromDate(now());
        const profile = userSchema.parse({
          role: "CUSTOMER",
          isActive: true,
          name: input.name,
          email,
          phone: input.phone,
          institution: input.institution ?? null,
          address: input.address ?? null,
          nameLower: input.name.toLowerCase(),
          emailLower: email.toLowerCase(),
          createdAt: at,
          updatedAt: at,
          version: 1,
        });
        tx.create(ref, profile);
        writeAudit(
          firestore,
          tx,
          {
            actorUid: identity.uid,
            source: "CUSTOMER",
            resourceType: "user",
            resourceId: identity.uid,
            action: "profile.bootstrap",
            after: { role: "CUSTOMER", isActive: true },
            correlationId,
          },
          at.toDate(),
        );
        return { created: true, profile };
      });
    },

    /** Allowlisted self-service edit with optimistic concurrency (expectedVersion). */
    async updateProfile(
      uid: string,
      source: "CUSTOMER" | "ADMIN",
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
        if (!current.isActive)
          throw new AppError("ACCOUNT_DISABLED", "Akun dinonaktifkan");
        if (current.version !== input.expectedVersion) {
          throw new AppError(
            "VERSION_CONFLICT",
            "Profil sudah berubah, muat ulang lalu coba lagi",
            {
              currentVersion: current.version,
            },
          );
        }
        const changes: Partial<Pick<UserDoc, (typeof PROFILE_FIELDS)[number]>> =
          {};
        for (const field of PROFILE_FIELDS) {
          if (input[field] !== undefined)
            Object.assign(changes, { [field]: input[field] });
        }
        const diff = diffFields(current, changes);
        if (Object.keys(diff.after).length === 0) return current;

        const at = now();
        const next = userSchema.parse({
          ...current,
          ...changes,
          nameLower: (changes.name ?? current.name).toLowerCase(),
          updatedAt: Timestamp.fromDate(at),
          version: current.version + 1,
        });
        tx.set(ref, next);
        writeAudit(
          firestore,
          tx,
          {
            actorUid: uid,
            source,
            resourceType: "user",
            resourceId: uid,
            action: "profile.update",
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
