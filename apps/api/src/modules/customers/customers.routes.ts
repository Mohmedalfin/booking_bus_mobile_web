import { Router } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import {
  authenticate,
  requireProfile,
  requireRole,
} from "../auth/auth.middleware.js";
import { createCustomersController } from "./customers.controller.js";
import { createCustomersService } from "./customers.service.js";

/** Admin-only customer lookup (AD-06). Mounted under /api/v1/admin. */
export function createCustomersRouter(deps: {
  firestore: Firestore;
  auth: Auth;
}) {
  const controller = createCustomersController(
    createCustomersService(deps.firestore),
  );
  const router = Router();
  router.use(
    authenticate(deps.auth),
    requireProfile(deps.firestore),
    requireRole("ADMIN"),
  );
  router.get("/customers", controller.list);
  router.get("/customers/:uid", controller.detail);
  return router;
}
