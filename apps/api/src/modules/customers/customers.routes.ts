import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { createCustomersController } from "./customers.controller.js";
import { createCustomersService } from "./customers.service.js";

/** Admin-only customer lookup (AD-06); mounted behind the admin auth chain. */
export function createCustomersRouter(deps: { firestore: Firestore }) {
  const controller = createCustomersController(
    createCustomersService(deps.firestore),
  );
  const router = Router();
  router.get("/customers", controller.list);
  router.get("/customers/:uid", controller.detail);
  return router;
}
