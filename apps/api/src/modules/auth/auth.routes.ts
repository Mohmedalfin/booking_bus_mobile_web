import { Router, type RequestHandler } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { createAuthController } from "./auth.controller.js";
import { authenticate, requireProfile } from "./auth.middleware.js";
import { createAuthService } from "./auth.service.js";

export function createAuthRouter(deps: {
  firestore: Firestore;
  auth: Auth;
  now: () => Date;
  bootstrapLimiter: RequestHandler;
}) {
  const controller = createAuthController(
    createAuthService(deps.firestore, deps.now),
  );
  const router = Router();
  const verify = authenticate(deps.auth);
  const profile = requireProfile(deps.firestore);

  router.post(
    "/auth/bootstrap",
    deps.bootstrapLimiter,
    verify,
    controller.bootstrap,
  );
  router.get("/me", verify, profile, controller.me);
  router.patch("/me", verify, profile, controller.updateMe);
  return router;
}
