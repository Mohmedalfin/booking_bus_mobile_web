import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { createCatalogController } from "./catalog.controller.js";
import { createCatalogService } from "./catalog.service.js";
import { createPolicyService } from "./policy.service.js";

export function createCatalogRouters(deps: {
  firestore: Firestore;
  now: () => Date;
}) {
  const c = createCatalogController(
    createCatalogService(deps.firestore, deps.now),
    createPolicyService(deps.firestore, deps.now),
  );

  /** Public catalog (CU-02/CU-04), no login required. */
  const publicRouter = Router();
  publicRouter.get("/categories", c.listCategoriesPublic);
  publicRouter.get("/packages", c.listPackagesPublic);
  publicRouter.get("/packages/:packageId", c.getPackagePublic);

  /** AD-05 and AD-11 policy; mounted behind the admin auth chain. */
  const adminRouter = Router();
  adminRouter.get("/categories", c.listCategoriesAdmin);
  adminRouter.post("/categories", c.createCategory);
  adminRouter.get("/categories/:categoryId", c.getCategoryAdmin);
  adminRouter.patch("/categories/:categoryId", c.updateCategory);
  adminRouter.get("/packages", c.listPackagesAdmin);
  adminRouter.post("/packages", c.createPackage);
  adminRouter.get("/packages/:packageId", c.getPackageAdmin);
  adminRouter.patch("/packages/:packageId", c.updatePackage);
  adminRouter.get("/packages/:packageId/tariffs", c.listTariffs);
  adminRouter.put("/packages/:packageId/tariffs/:busId", c.upsertTariff);
  adminRouter.get(
    "/packages/:packageId/tariffs/:busId/versions",
    c.listTariffVersions,
  );
  adminRouter.get("/booking-policy", c.getPolicy);
  adminRouter.post("/booking-policy/versions", c.activatePolicy);

  return { publicRouter, adminRouter };
}
