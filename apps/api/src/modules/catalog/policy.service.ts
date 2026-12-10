import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { omitKey } from "../../common/concurrency.js";
import { AppError } from "../../common/errors.js";
import { COLLECTIONS, SETTINGS_DOCS } from "../../db/collections.js";
import {
  bookingPolicySettingSchema,
  policyVersionSchema,
} from "../../db/schemas/index.js";
import { runDomainTransaction } from "../../db/transaction.js";
import type { Actor } from "../fleet/fleet.service.js";
import { writeAudit } from "../security/audit.js";
import type { CreatePolicyVersionInput } from "./catalog.schemas.js";

/**
 * Booking policy is versioned and immutable (database-design §5.6). There are no
 * defaults in code: until an admin activates a version with the PO's values,
 * quote/submit must fail with POLICY_NOT_CONFIGURED (DEC-05/06).
 */
export function createPolicyService(firestore: Firestore, now: () => Date) {
  const pointerRef = firestore
    .collection(COLLECTIONS.settings)
    .doc(SETTINGS_DOCS.bookingPolicy);
  const versions = firestore.collection(COLLECTIONS.policyVersions);

  return {
    async getActive() {
      const pointer = await pointerRef.get();
      if (!pointer.exists) return null;
      const setting = bookingPolicySettingSchema.parse(pointer.data());
      const snapshot = await versions.doc(setting.activePolicyVersionId).get();
      if (!snapshot.exists)
        throw new AppError(
          "POLICY_NOT_CONFIGURED",
          "Policy aktif tidak ditemukan",
        );
      return {
        id: snapshot.id,
        policy: policyVersionSchema.parse(snapshot.data()),
        setting,
      };
    },

    async listVersions() {
      const snapshot = await versions
        .orderBy("createdAt", "desc")
        .limit(50)
        .get();
      return snapshot.docs.map((doc) => ({
        id: doc.id,
        policy: policyVersionSchema.parse(doc.data()),
      }));
    },

    /** Creates a new immutable version and moves the active pointer in one transaction. */
    async activateNewVersion(input: CreatePolicyVersionInput, actor: Actor) {
      const ref = versions.doc();
      return runDomainTransaction(firestore, async (tx) => {
        const pointer = await tx.get(pointerRef);
        const current = pointer.exists
          ? bookingPolicySettingSchema.parse(pointer.data())
          : null;
        if (
          (current?.activePolicyVersionId ?? null) !==
          input.expectedActivePolicyVersionId
        ) {
          throw new AppError(
            "VERSION_CONFLICT",
            "Policy aktif sudah berubah, muat ulang lalu coba lagi",
            {
              activePolicyVersionId: current?.activePolicyVersionId ?? null,
            },
          );
        }
        const at = now();
        const stamp = Timestamp.fromDate(at);
        const values = omitKey(input, "expectedActivePolicyVersionId");
        const policy = policyVersionSchema.parse({
          ...values,
          dayCountingMode: "CALENDAR_WIB",
          createdBy: actor.uid,
          createdAt: stamp,
        });
        tx.create(ref, policy);
        tx.set(
          pointerRef,
          bookingPolicySettingSchema.parse({
            activePolicyVersionId: ref.id,
            updatedBy: actor.uid,
            updatedAt: stamp,
            version: (current?.version ?? 0) + 1,
          }),
        );
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "bookingPolicy",
            resourceId: SETTINGS_DOCS.bookingPolicy,
            action: "policy.activate",
            before: {
              activePolicyVersionId: current?.activePolicyVersionId ?? null,
            },
            after: { activePolicyVersionId: ref.id },
            correlationId: actor.correlationId,
          },
          at,
        );
        return { id: ref.id, policy };
      });
    },
  };
}
