import type { RequestHandler } from "express";
import { adminActor, sendData } from "../../common/http.js";
import { idrToApi } from "../../common/money.js";
import { toAdminBusDto, toPublicBusDto } from "../fleet/fleet.schemas.js";
import {
  createCategorySchema,
  createPackageSchema,
  createPolicyVersionSchema,
  docIdParam,
  listPackagesQuerySchema,
  toCategoryDto,
  toPackageDto,
  toPolicyDto,
  toTariffDto,
  updateCategorySchema,
  updatePackageSchema,
  upsertTariffSchema,
} from "./catalog.schemas.js";
import type { CatalogService } from "./catalog.service.js";
import type { createPolicyService } from "./policy.service.js";
import { z } from "zod";

type PolicyService = ReturnType<typeof createPolicyService>;
const emptyQuery = z.strictObject({});
const param = (value: unknown) => docIdParam.parse(value);

export function createCatalogController(
  catalog: CatalogService,
  policy: PolicyService,
) {
  // ---------- public (CU-02/CU-04) ----------
  const listCategoriesPublic: RequestHandler = async (req, res) => {
    emptyQuery.parse(req.query);
    const items = await catalog.listCategories(true);
    sendData(res, {
      items: items.map(({ id, category }) =>
        toCategoryDto(id, category, false),
      ),
    });
  };

  const listPackagesPublic: RequestHandler = async (req, res) => {
    const filter = listPackagesQuerySchema.parse(req.query);
    const items = await catalog.listPackagesPublic(filter);
    sendData(res, {
      items: items.map(({ id, pkg }) => toPackageDto(id, pkg, false)),
    });
  };

  const getPackagePublic: RequestHandler = async (req, res) => {
    const id = param(req.params.packageId);
    const { pkg, category, options } = await catalog.getPackagePublic(id);
    sendData(res, {
      ...toPackageDto(id, pkg, false),
      category: toCategoryDto(category.id, category, false),
      busOptions: options.map(({ tariffId, tariff, bus }) => ({
        bus: toPublicBusDto(tariff.busId, bus),
        tariff: {
          ...toTariffDto(tariffId, tariff),
          // Label for "mulai dari …/bus/hari"; the final total comes from the quote (PH-04).
          priceUnit: "PER_BUS_PER_CALENDAR_DAY",
        },
      })),
    });
  };

  // ---------- admin categories (AD-05) ----------
  const listCategoriesAdmin: RequestHandler = async (req, res) => {
    emptyQuery.parse(req.query);
    const items = await catalog.listCategories(false);
    sendData(res, {
      items: items.map(({ id, category }) => toCategoryDto(id, category, true)),
    });
  };
  const getCategoryAdmin: RequestHandler = async (req, res) => {
    const id = param(req.params.categoryId);
    sendData(res, toCategoryDto(id, await catalog.getCategory(id), true));
  };
  const createCategory: RequestHandler = async (req, res) => {
    const { id, category } = await catalog.createCategory(
      createCategorySchema.parse(req.body),
      adminActor(res),
    );
    sendData(res, toCategoryDto(id, category, true), 201);
  };
  const updateCategory: RequestHandler = async (req, res) => {
    const id = param(req.params.categoryId);
    const input = updateCategorySchema.parse(req.body);
    sendData(
      res,
      toCategoryDto(
        id,
        await catalog.updateCategory(id, input, adminActor(res)),
        true,
      ),
    );
  };

  // ---------- admin packages ----------
  const listPackagesAdmin: RequestHandler = async (req, res) => {
    const filter = z
      .strictObject({ categoryId: docIdParam.optional() })
      .parse(req.query);
    const items = await catalog.listPackagesAdmin(filter);
    sendData(res, {
      items: items.map(({ id, pkg }) => toPackageDto(id, pkg, true)),
    });
  };
  const getPackageAdmin: RequestHandler = async (req, res) => {
    const id = param(req.params.packageId);
    sendData(res, toPackageDto(id, await catalog.getPackageAdmin(id), true));
  };
  const createPackage: RequestHandler = async (req, res) => {
    const { id, pkg } = await catalog.createPackage(
      createPackageSchema.parse(req.body),
      adminActor(res),
    );
    sendData(res, toPackageDto(id, pkg, true), 201);
  };
  const updatePackage: RequestHandler = async (req, res) => {
    const id = param(req.params.packageId);
    const input = updatePackageSchema.parse(req.body);
    sendData(
      res,
      toPackageDto(
        id,
        await catalog.updatePackage(id, input, adminActor(res)),
        true,
      ),
    );
  };

  // ---------- admin tariffs ----------
  const listTariffs: RequestHandler = async (req, res) => {
    const packageId = param(req.params.packageId);
    await catalog.getPackageAdmin(packageId);
    const items = await catalog.listTariffs(packageId);
    sendData(res, {
      items: items.map(({ id, tariff, bus }) => ({
        ...toTariffDto(id, tariff),
        bus: bus ? toAdminBusDto(tariff.busId, bus) : null,
        updatedAt: tariff.updatedAt.toDate().toISOString(),
      })),
    });
  };
  const upsertTariff: RequestHandler = async (req, res) => {
    const packageId = param(req.params.packageId);
    const busId = param(req.params.busId);
    const input = upsertTariffSchema.parse(req.body);
    const { id, tariff, created } = await catalog.upsertTariff(
      packageId,
      busId,
      input,
      adminActor(res),
    );
    sendData(res, toTariffDto(id, tariff), created ? 201 : 200);
  };
  const listTariffVersions: RequestHandler = async (req, res) => {
    const versions = await catalog.listTariffVersions(
      param(req.params.packageId),
      param(req.params.busId),
    );
    sendData(res, {
      items: versions.map((v) => ({
        version: v.version,
        dailyRate: idrToApi(v.dailyRate),
        fees: v.fees.map((f) => ({ ...f, amount: idrToApi(f.amount) })),
        isActive: v.isActive,
        changedBy: v.changedBy,
        createdAt: v.createdAt.toDate().toISOString(),
      })),
    });
  };

  // ---------- admin booking policy (AD-11) ----------
  const getPolicy: RequestHandler = async (_req, res) => {
    const [active, history] = await Promise.all([
      policy.getActive(),
      policy.listVersions(),
    ]);
    sendData(res, {
      active: active ? toPolicyDto(active.id, active.policy) : null,
      history: history.map(({ id, policy: p }) => toPolicyDto(id, p)),
    });
  };
  const activatePolicy: RequestHandler = async (req, res) => {
    const input = createPolicyVersionSchema.parse(req.body);
    const { id, policy: created } = await policy.activateNewVersion(
      input,
      adminActor(res),
    );
    sendData(res, toPolicyDto(id, created), 201);
  };

  return {
    listCategoriesPublic,
    listPackagesPublic,
    getPackagePublic,
    listCategoriesAdmin,
    getCategoryAdmin,
    createCategory,
    updateCategory,
    listPackagesAdmin,
    getPackageAdmin,
    createPackage,
    updatePackage,
    listTariffs,
    upsertTariff,
    listTariffVersions,
    getPolicy,
    activatePolicy,
  };
}
