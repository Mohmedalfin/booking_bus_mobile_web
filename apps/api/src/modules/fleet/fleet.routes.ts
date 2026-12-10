import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { createFleetController } from "./fleet.controller.js";
import { createFleetService } from "./fleet.service.js";

export function createFleetRouters(deps: {
  firestore: Firestore;
  now: () => Date;
}) {
  const controller = createFleetController(
    createFleetService(deps.firestore, deps.now),
  );

  /** Public catalog (CU-05), no login required. */
  const publicRouter = Router();
  publicRouter.get("/buses", controller.listPublic);
  publicRouter.get("/buses/:busId", controller.getPublic);

  /** AD-04; mounted behind the admin auth chain. */
  const adminRouter = Router();
  adminRouter.get("/buses", controller.listAdmin);
  adminRouter.post("/buses", controller.create);
  adminRouter.get("/buses/:busId", controller.getAdmin);
  adminRouter.patch("/buses/:busId", controller.update);

  return { publicRouter, adminRouter };
}
