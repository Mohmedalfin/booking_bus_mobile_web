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
  SUBCOLLECTIONS,
  tariffDocId,
} from "../../db/collections.js";
import {
  busSchema,
  categorySchema,
  packageSchema,
  tariffSchema,
  tariffVersionSchema,
  type BusDoc,
  type PackageDoc,
  type TariffDoc,
} from "../../db/schemas/index.js";
import {
  prepareUniqueKey,
  runDomainTransaction,
} from "../../db/transaction.js";
import { prepareUniqueKeySwap, type Actor } from "../fleet/fleet.service.js";
import { diffFields, writeAudit } from "../security/audit.js";
import type {
  CreateCategoryInput,
  CreatePackageInput,
  UpdateCategoryInput,
  UpdatePackageInput,
  UpsertTariffInput,
} from "./catalog.schemas.js";

const isBookable = (bus: BusDoc) =>
  bus.isPublished && bus.operationalStatus === "ACTIVE";

export function createCatalogService(firestore: Firestore, now: () => Date) {
  const categories = firestore.collection(COLLECTIONS.categories);
  const packages = firestore.collection(COLLECTIONS.packages);
  const tariffs = firestore.collection(COLLECTIONS.tariffs);
  const buses = firestore.collection(COLLECTIONS.buses);

  const audit = (
    tx: Transaction,
    actor: Actor,
    at: Date,
    entry: {
      resourceType: string;
      resourceId: string;
      action: string;
      before?: Record<string, unknown> | null;
      after?: Record<string, unknown> | null;
    },
  ) =>
    writeAudit(
      firestore,
      tx,
      {
        actorUid: actor.uid,
        source: "ADMIN",
        correlationId: actor.correlationId,
        ...entry,
      },
      at,
    );

  async function publishedCategoryIds() {
    const snapshot = await categories
      .where("isPublished", "==", true)
      .limit(CATALOG_LIST_LIMIT)
      .get();
    return new Set(snapshot.docs.map((doc) => doc.id));
  }

  return {
    // ---------------- categories ----------------
    async listCategories(publicOnly: boolean) {
      const query = publicOnly
        ? categories
            .where("isPublished", "==", true)
            .orderBy("sortOrder")
            .orderBy("name")
        : categories.orderBy("sortOrder").orderBy("name");
      const snapshot = await query.limit(CATALOG_LIST_LIMIT).get();
      return snapshot.docs.map((doc) => ({
        id: doc.id,
        category: categorySchema.parse(doc.data()),
      }));
    },

    async getCategory(id: string) {
      const snapshot = await categories.doc(id).get();
      if (!snapshot.exists)
        throw new AppError("NOT_FOUND", "Kategori tidak ditemukan");
      return categorySchema.parse(snapshot.data());
    },

    async createCategory(input: CreateCategoryInput, actor: Actor) {
      const ref = categories.doc();
      return runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const claim = await prepareUniqueKey(firestore, tx, {
          kind: "categorySlug",
          value: input.slug,
          ownerPath: ref.path,
          now: at,
        });
        const stamp = Timestamp.fromDate(at);
        const category = categorySchema.parse({
          ...input,
          createdAt: stamp,
          updatedAt: stamp,
          version: 1,
        });
        claim();
        tx.create(ref, category);
        audit(tx, actor, at, {
          resourceType: "category",
          resourceId: ref.id,
          action: "category.create",
          after: { slug: category.slug, isPublished: category.isPublished },
        });
        return { id: ref.id, category };
      });
    },

    async updateCategory(id: string, input: UpdateCategoryInput, actor: Actor) {
      const ref = categories.doc(id);
      return runDomainTransaction(firestore, async (tx) => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists)
          throw new AppError("NOT_FOUND", "Kategori tidak ditemukan");
        const current = categorySchema.parse(snapshot.data());
        assertExpectedVersion(current.version, input.expectedVersion);
        const changes = omitKey(input, "expectedVersion");
        const diff = diffFields(current, changes);
        if (Object.keys(diff.after).length === 0) return current;
        const at = now();
        const swap = await prepareUniqueKeySwap(firestore, tx, {
          kind: "categorySlug",
          from: current.slug,
          to: changes.slug ?? current.slug,
          ownerPath: ref.path,
          now: at,
        });
        const next = categorySchema.parse({
          ...current,
          ...changes,
          updatedAt: Timestamp.fromDate(at),
          version: current.version + 1,
        });
        swap();
        tx.set(ref, next);
        audit(tx, actor, at, {
          resourceType: "category",
          resourceId: id,
          action: "category.update",
          ...diff,
        });
        return next;
      });
    },

    // ---------------- packages ----------------
    async listPackagesAdmin(filter: { categoryId?: string }) {
      const query = filter.categoryId
        ? packages.where("categoryId", "==", filter.categoryId).orderBy("name")
        : packages.orderBy("name");
      const snapshot = await query.limit(CATALOG_LIST_LIMIT).get();
      return snapshot.docs.map((doc) => ({
        id: doc.id,
        pkg: packageSchema.parse(doc.data()),
      }));
    },

    /** FR-M04-03: published packages in published categories; name search in memory (small catalog). */
    async listPackagesPublic(filter: { categoryId?: string; q?: string }) {
      let query = packages.where("isPublished", "==", true);
      if (filter.categoryId)
        query = query.where("categoryId", "==", filter.categoryId);
      const [snapshot, visibleCategories] = await Promise.all([
        query.orderBy("name").limit(CATALOG_LIST_LIMIT).get(),
        publishedCategoryIds(),
      ]);
      const term = filter.q?.toLowerCase();
      return snapshot.docs
        .map((doc) => ({ id: doc.id, pkg: packageSchema.parse(doc.data()) }))
        .filter(({ pkg }) => visibleCategories.has(pkg.categoryId))
        .filter(({ pkg }) => !term || pkg.name.toLowerCase().includes(term));
    },

    async getPackageAdmin(id: string) {
      const snapshot = await packages.doc(id).get();
      if (!snapshot.exists)
        throw new AppError("NOT_FOUND", "Paket tidak ditemukan");
      return packageSchema.parse(snapshot.data());
    },

    /**
     * Customer package detail with the buses that can actually be booked on it:
     * active tariff + published ACTIVE bus (BR-MST-02, BR-PRC-12).
     */
    async getPackagePublic(id: string) {
      const snapshot = await packages.doc(id).get();
      const pkg = snapshot.exists ? packageSchema.parse(snapshot.data()) : null;
      const category = pkg ? await categories.doc(pkg.categoryId).get() : null;
      if (
        !pkg ||
        !pkg.isPublished ||
        !category?.exists ||
        category.get("isPublished") !== true
      ) {
        throw new AppError("NOT_FOUND", "Paket tidak ditemukan");
      }
      const tariffSnapshot = await tariffs
        .where("packageId", "==", id)
        .where("isActive", "==", true)
        .get();
      const tariffDocs = tariffSnapshot.docs.map((doc) => ({
        id: doc.id,
        tariff: tariffSchema.parse(doc.data()),
      }));
      const busDocs = tariffDocs.length
        ? await firestore.getAll(
            ...tariffDocs.map((t) => buses.doc(t.tariff.busId)),
          )
        : [];
      const busById = new Map(
        busDocs
          .filter((doc) => doc.exists)
          .map((doc) => [doc.id, busSchema.parse(doc.data())]),
      );
      const options = tariffDocs
        .flatMap(({ id: tariffId, tariff }) => {
          const bus = busById.get(tariff.busId);
          return bus && isBookable(bus) ? [{ tariffId, tariff, bus }] : [];
        })
        .sort(
          (a, b) =>
            a.tariff.dailyRate - b.tariff.dailyRate ||
            a.bus.code.localeCompare(b.bus.code),
        );
      return {
        pkg,
        category: { id: category.id, ...categorySchema.parse(category.data()) },
        options,
      };
    },

    async createPackage(input: CreatePackageInput, actor: Actor) {
      const ref = packages.doc();
      return runDomainTransaction(firestore, async (tx) => {
        const at = now();
        const category = await tx.get(categories.doc(input.categoryId));
        if (!category.exists)
          throw new AppError("VALIDATION_ERROR", "Kategori tidak ditemukan", {
            field: "categoryId",
          });
        const claim = await prepareUniqueKey(firestore, tx, {
          kind: "packageSlug",
          value: input.slug,
          ownerPath: ref.path,
          now: at,
        });
        const stamp = Timestamp.fromDate(at);
        const pkg = packageSchema.parse({
          ...input,
          startingDailyRate: null,
          createdAt: stamp,
          updatedAt: stamp,
          version: 1,
        });
        claim();
        tx.create(ref, pkg);
        audit(tx, actor, at, {
          resourceType: "package",
          resourceId: ref.id,
          action: "package.create",
          after: {
            slug: pkg.slug,
            categoryId: pkg.categoryId,
            isPublished: pkg.isPublished,
          },
        });
        return { id: ref.id, pkg };
      });
    },

    async updatePackage(id: string, input: UpdatePackageInput, actor: Actor) {
      const ref = packages.doc(id);
      return runDomainTransaction(firestore, async (tx) => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists)
          throw new AppError("NOT_FOUND", "Paket tidak ditemukan");
        const current = packageSchema.parse(snapshot.data());
        assertExpectedVersion(current.version, input.expectedVersion);
        const changes = omitKey(input, "expectedVersion");
        const diff = diffFields(current, changes);
        if (Object.keys(diff.after).length === 0) return current;
        const at = now();

        if ("categoryId" in diff.after) {
          const category = await tx.get(
            categories.doc(changes.categoryId as string),
          );
          if (!category.exists)
            throw new AppError("VALIDATION_ERROR", "Kategori tidak ditemukan", {
              field: "categoryId",
            });
          // database-design §5.4: category is fixed once a booking references the package.
          const used = await tx.get(
            firestore
              .collection(COLLECTIONS.bookings)
              .where("catalogSnapshot.packageId", "==", id)
              .limit(1),
          );
          if (!used.empty)
            throw new AppError(
              "RESOURCE_CHANGED",
              "Kategori paket yang sudah dipesan tidak dapat dipindah",
            );
        }
        const swap = await prepareUniqueKeySwap(firestore, tx, {
          kind: "packageSlug",
          from: current.slug,
          to: changes.slug ?? current.slug,
          ownerPath: ref.path,
          now: at,
        });
        const next = packageSchema.parse({
          ...current,
          ...changes,
          updatedAt: Timestamp.fromDate(at),
          version: current.version + 1,
        });
        swap();
        tx.set(ref, next);
        audit(tx, actor, at, {
          resourceType: "package",
          resourceId: id,
          action: "package.update",
          ...diff,
        });
        return next;
      });
    },

    // ---------------- tariffs ----------------
    async listTariffs(packageId: string) {
      const snapshot = await tariffs.where("packageId", "==", packageId).get();
      const items = snapshot.docs.map((doc) => ({
        id: doc.id,
        tariff: tariffSchema.parse(doc.data()),
      }));
      const busDocs = items.length
        ? await firestore.getAll(...items.map((t) => buses.doc(t.tariff.busId)))
        : [];
      const busById = new Map(
        busDocs
          .filter((d) => d.exists)
          .map((d) => [d.id, busSchema.parse(d.data())]),
      );
      return items
        .map((item) => ({
          ...item,
          bus: busById.get(item.tariff.busId) ?? null,
        }))
        .sort((a, b) => (a.bus?.code ?? "").localeCompare(b.bus?.code ?? ""));
    },

    async listTariffVersions(packageId: string, busId: string) {
      const id = tariffDocId(packageId, busId);
      const snapshot = await tariffs
        .doc(id)
        .collection(SUBCOLLECTIONS.tariffVersions)
        .orderBy("version", "desc")
        .limit(100)
        .get();
      if (snapshot.empty)
        throw new AppError("NOT_FOUND", "Tarif tidak ditemukan");
      return snapshot.docs.map((doc) => tariffVersionSchema.parse(doc.data()));
    },

    /**
     * One tariff per package–bus pair (BR-PRC-08). Every change writes an immutable
     * version copy and refreshes the package "starting from" label in the same
     * transaction. Bookings never read tariffs back: prices are snapshotted (FR-M04-04).
     */
    async upsertTariff(
      packageId: string,
      busId: string,
      input: UpsertTariffInput,
      actor: Actor,
    ) {
      const id = tariffDocId(packageId, busId);
      const ref = tariffs.doc(id);
      return runDomainTransaction(firestore, async (tx) => {
        const [pkgSnap, busSnap, tariffSnap, siblings] = await Promise.all([
          tx.get(packages.doc(packageId)),
          tx.get(buses.doc(busId)),
          tx.get(ref),
          tx.get(tariffs.where("packageId", "==", packageId)),
        ]);
        if (!pkgSnap.exists)
          throw new AppError("NOT_FOUND", "Paket tidak ditemukan");
        if (!busSnap.exists)
          throw new AppError("NOT_FOUND", "Bus tidak ditemukan");
        const current = tariffSnap.exists
          ? tariffSchema.parse(tariffSnap.data())
          : null;
        if (current === null && input.expectedVersion !== null) {
          throw new AppError(
            "VERSION_CONFLICT",
            "Tarif belum ada; kirim expectedVersion null",
            { currentVersion: null },
          );
        }
        if (current !== null) {
          if (input.expectedVersion === null) {
            throw new AppError(
              "VERSION_CONFLICT",
              "Tarif sudah ada, muat ulang lalu coba lagi",
              { currentVersion: current.version },
            );
          }
          assertExpectedVersion(current.version, input.expectedVersion);
        }
        const body = {
          packageId,
          busId,
          dailyRate: input.dailyRate,
          fees: input.fees,
          isActive: input.isActive,
        };
        const pricing = {
          dailyRate: body.dailyRate,
          fees: body.fees,
          isActive: body.isActive,
        };
        const diff = current
          ? diffFields(
              {
                dailyRate: current.dailyRate,
                fees: current.fees,
                isActive: current.isActive,
              },
              pricing,
            )
          : { before: null, after: pricing };
        if (current && Object.keys(diff.after ?? {}).length === 0)
          return { id, tariff: current, created: false };

        const at = now();
        const stamp = Timestamp.fromDate(at);
        const version = (current?.version ?? 0) + 1;
        const tariff: TariffDoc = tariffSchema.parse({
          ...body,
          createdAt: current?.createdAt ?? stamp,
          updatedAt: stamp,
          version,
        });
        const pkg = packageSchema.parse(pkgSnap.data());
        const activeRates = siblings.docs
          .filter((doc) => doc.id !== id && doc.get("isActive") === true)
          .map((doc) => doc.get("dailyRate") as number);
        if (tariff.isActive) activeRates.push(tariff.dailyRate);
        const startingDailyRate: PackageDoc["startingDailyRate"] =
          activeRates.length ? Math.min(...activeRates) : null;

        tx.set(ref, tariff);
        tx.create(
          ref.collection(SUBCOLLECTIONS.tariffVersions).doc(String(version)),
          tariffVersionSchema.parse({
            ...body,
            version,
            changedBy: actor.uid,
            createdAt: stamp,
          }),
        );
        // Derived label only: no version bump, so admin edits of the package do not conflict.
        if (pkg.startingDailyRate !== startingDailyRate)
          tx.update(packages.doc(packageId), { startingDailyRate });
        audit(tx, actor, at, {
          resourceType: "tariff",
          resourceId: id,
          action: current ? "tariff.update" : "tariff.create",
          before: diff.before,
          after: { ...diff.after, version },
        });
        return { id, tariff, created: current === null };
      });
    },
  };
}

export type CatalogService = ReturnType<typeof createCatalogService>;
