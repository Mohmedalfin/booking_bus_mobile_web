import { Router, type RequestHandler } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { sendData, adminActor } from "../../common/http.js";
import {
  adminListQuerySchema,
  busInputSchema,
  busPatchSchema,
  packageInputSchema,
  packageListQuerySchema,
  packagePatchSchema,
  toBusDto,
  toPackageDto,
} from "./catalog.schemas.js";
import { CATEGORIES, createCatalogService } from "./catalog.service.js";

const bool = (v: "true" | "false" | undefined) =>
  v === undefined ? undefined : v === "true";

export function createCatalogRouters(deps: {
  firestore: Firestore;
  now: () => Date;
}) {
  const service = createCatalogService(deps.firestore, deps.now);

  // Dibaca customer dan admin yang sudah terautentikasi; hanya yang aktif (BR-MST-02).
  const publicRouter = Router();
  publicRouter.get("/categories", ((_req, res) => {
    sendData(res, CATEGORIES);
  }) as RequestHandler);
  publicRouter.get("/packages", async (req, res) => {
    const query = packageListQuerySchema.parse(req.query);
    const rows = await service.listPackages({
      aktif: true,
      kategori: query.kategori,
    });
    sendData(
      res,
      rows.map((r) => toPackageDto(r.id, r.doc)),
    );
  });
  publicRouter.get("/packages/:id", async (req, res) => {
    const found = await service.getPackage(String(req.params.id), {
      onlyActive: true,
    });
    sendData(res, toPackageDto(found.id, found.doc));
  });

  const adminRouter = Router();
  adminRouter.get("/packages", async (req, res) => {
    const query = adminListQuerySchema.parse(req.query);
    const rows = await service.listPackages({
      aktif: bool(query.aktif),
      kategori: query.kategori,
    });
    sendData(
      res,
      rows.map((r) => toPackageDto(r.id, r.doc)),
    );
  });
  adminRouter.get("/packages/:id", async (req, res) => {
    const found = await service.getPackage(String(req.params.id), {
      onlyActive: false,
    });
    sendData(res, toPackageDto(found.id, found.doc));
  });
  adminRouter.post("/packages", async (req, res) => {
    const created = await service.createPackage(
      packageInputSchema.parse(req.body),
      adminActor(res),
    );
    sendData(res, toPackageDto(created.id, created.doc), 201);
  });
  adminRouter.patch("/packages/:id", async (req, res) => {
    const updated = await service.updatePackage(
      String(req.params.id),
      packagePatchSchema.parse(req.body),
      adminActor(res),
    );
    sendData(res, toPackageDto(updated.id, updated.doc));
  });

  adminRouter.get("/buses", async (req, res) => {
    const query = adminListQuerySchema
      .omit({ kategori: true })
      .parse(req.query);
    const rows = await service.listBuses({ aktif: bool(query.aktif) });
    sendData(
      res,
      rows.map((r) => toBusDto(r.id, r.doc)),
    );
  });
  adminRouter.get("/buses/:id", async (req, res) => {
    const found = await service.getBus(String(req.params.id), {
      onlyActive: false,
    });
    sendData(res, toBusDto(found.id, found.doc));
  });
  adminRouter.post("/buses", async (req, res) => {
    const created = await service.createBus(
      busInputSchema.parse(req.body),
      adminActor(res),
    );
    sendData(res, toBusDto(created.id, created.doc), 201);
  });
  adminRouter.patch("/buses/:id", async (req, res) => {
    const updated = await service.updateBus(
      String(req.params.id),
      busPatchSchema.parse(req.body),
      adminActor(res),
    );
    sendData(res, toBusDto(updated.id, updated.doc));
  });

  return { publicRouter, adminRouter };
}
