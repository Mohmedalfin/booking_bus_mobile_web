import {
  Timestamp,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import {
  assertExpectedVersion,
  CATALOG_LIST_LIMIT,
  omitKey,
} from "../../common/concurrency.js";
import { AppError } from "../../common/errors.js";
import {
  COLLECTIONS,
  uniqueKeyDocId,
  type UniqueKeyKind,
} from "../../db/collections.js";
import { busSchema, type BusDoc } from "../../db/schemas/index.js";
import {
  prepareUniqueKey,
  runDomainTransaction,
} from "../../db/transaction.js";
import {
  bumpScheduleGuard,
  newScheduleGuard,
  readScheduleGuard,
  scheduleGuardRef,
} from "../scheduling/schedule-guard.js";
import { diffFields, writeAudit } from "../security/audit.js";
import type { CreateBusInput, UpdateBusInput } from "./fleet.schemas.js";

// Fields that decide whether a bus can take new bookings (BR-MST-04). Changing them
// bumps the per-bus schedule guard so a concurrent booking submit must retry.
const ELIGIBILITY_FIELDS = [
  "capacity",
  "operationalStatus",
  "isPublished",
] as const;

export interface Actor {
  uid: string;
  correlationId: string;
}

const toPhotos = (photos: CreateBusInput["photos"]) =>
  photos.map((p, order) => ({
    storageKey: p.storageKey,
    caption: p.caption ?? null,
    order,
  }));

/** Moves a unique-key claim (code/plate/slug) inside the caller's transaction. */
export async function prepareUniqueKeySwap(
  firestore: Firestore,
  tx: Transaction,
  input: {
    kind: UniqueKeyKind;
    from: string | null;
    to: string | null;
    ownerPath: string;
    now: Date;
  },
) {
  if (input.from === input.to) return () => {};
  const claim = input.to
    ? await prepareUniqueKey(firestore, tx, {
        kind: input.kind,
        value: input.to,
        ownerPath: input.ownerPath,
        now: input.now,
      })
    : () => {};
  return () => {
    if (input.from) {
      tx.delete(
        firestore
          .collection(COLLECTIONS.uniqueKeys)
          .doc(uniqueKeyDocId(input.kind, input.from)),
      );
    }
    claim();
  };
}

export function createFleetService(firestore: Firestore, now: () => Date) {
  const buses = firestore.collection(COLLECTIONS.buses);

  async function getBus(id: string) {
    const snapshot = await buses.doc(id).get();
    if (!snapshot.exists)
      throw new AppError("NOT_FOUND", "Bus tidak ditemukan");
    return busSchema.parse(snapshot.data());
  }

  return {
    getBus,

    async listAdmin(filter: { status?: BusDoc["operationalStatus"] }) {
      let query = buses.orderBy("code");
      if (filter.status)
        query = buses
          .where("operationalStatus", "==", filter.status)
          .orderBy("code");
      const snapshot = await query.limit(CATALOG_LIST_LIMIT).get();
      return snapshot.docs.map((doc) => ({
        id: doc.id,
        bus: busSchema.parse(doc.data()),
      }));
    },

    /** BR-MST-02: customers only see published, ACTIVE buses. */
    async listPublic() {
      const snapshot = await buses
        .where("isPublished", "==", true)
        .where("operationalStatus", "==", "ACTIVE")
        .orderBy("code")
        .limit(CATALOG_LIST_LIMIT)
        .get();
      return snapshot.docs.map((doc) => ({
        id: doc.id,
        bus: busSchema.parse(doc.data()),
      }));
    },

    async getPublic(id: string) {
      const snapshot = await buses.doc(id).get();
      const bus = snapshot.exists ? busSchema.parse(snapshot.data()) : null;
      if (!bus || !bus.isPublished || bus.operationalStatus !== "ACTIVE") {
        throw new AppError("NOT_FOUND", "Bus tidak ditemukan");
      }
      return bus;
    },

    /** Bus, its schedule guard, unique keys and audit are created atomically. */
    async create(input: CreateBusInput, actor: Actor) {
      const ref = buses.doc();
      return runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const ownerPath = ref.path;
        const claimCode = await prepareUniqueKey(firestore, tx, {
          kind: "busCode",
          value: input.code,
          ownerPath,
          now: at,
        });
        const claimPlate = input.plateNumber
          ? await prepareUniqueKey(firestore, tx, {
              kind: "busPlate",
              value: input.plateNumber,
              ownerPath,
              now: at,
            })
          : () => {};
        const stamp = Timestamp.fromDate(at);
        const bus = busSchema.parse({
          ...input,
          photos: toPhotos(input.photos),
          createdAt: stamp,
          updatedAt: stamp,
          version: 1,
        });
        claimCode();
        claimPlate();
        tx.create(ref, bus);
        tx.create(
          scheduleGuardRef(firestore, ref.id),
          newScheduleGuard(ref.id, at),
        );
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "bus",
            resourceId: ref.id,
            action: "bus.create",
            after: {
              code: bus.code,
              capacity: bus.capacity,
              operationalStatus: bus.operationalStatus,
              isPublished: bus.isPublished,
            },
            correlationId: actor.correlationId,
          },
          at,
        );
        return { id: ref.id, bus };
      });
    },

    /** BR-MST-06: buses are never deleted; INACTIVE/unpublished is the "remove" path. */
    async update(id: string, input: UpdateBusInput, actor: Actor) {
      const ref = buses.doc(id);
      return runDomainTransaction(firestore, async (tx) => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists)
          throw new AppError("NOT_FOUND", "Bus tidak ditemukan");
        const current = busSchema.parse(snapshot.data());
        assertExpectedVersion(current.version, input.expectedVersion);

        const { photos, ...fields } = omitKey(input, "expectedVersion");
        const changes: Partial<BusDoc> = { ...fields };
        if (photos) changes.photos = toPhotos(photos);
        const diff = diffFields(current, changes);
        if (Object.keys(diff.after).length === 0) return current;

        const at = now();
        const eligibilityChanged = ELIGIBILITY_FIELDS.some(
          (f) => f in diff.after,
        );
        const guard = eligibilityChanged
          ? await readScheduleGuard(firestore, tx, id)
          : null;
        const swapCode = await prepareUniqueKeySwap(firestore, tx, {
          kind: "busCode",
          from: current.code,
          to: changes.code ?? current.code,
          ownerPath: ref.path,
          now: at,
        });
        const swapPlate = await prepareUniqueKeySwap(firestore, tx, {
          kind: "busPlate",
          from: current.plateNumber,
          to:
            changes.plateNumber === undefined
              ? current.plateNumber
              : changes.plateNumber,
          ownerPath: ref.path,
          now: at,
        });
        const next = busSchema.parse({
          ...current,
          ...changes,
          updatedAt: Timestamp.fromDate(at),
          version: current.version + 1,
        });
        swapCode();
        swapPlate();
        tx.set(ref, next);
        if (guard) bumpScheduleGuard(tx, guard, at, actor.correlationId);
        writeAudit(
          firestore,
          tx,
          {
            actorUid: actor.uid,
            source: "ADMIN",
            resourceType: "bus",
            resourceId: id,
            action: "bus.update",
            // Photo arrays are summarised so audit rows stay small.
            before: {
              ...diff.before,
              ...(diff.before.photos ? { photos: current.photos.length } : {}),
            },
            after: {
              ...diff.after,
              ...(diff.after.photos ? { photos: next.photos.length } : {}),
            },
            correlationId: actor.correlationId,
          },
          at,
        );
        return next;
      });
    },
  };
}
