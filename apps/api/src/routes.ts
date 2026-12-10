import type { Express } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createCustomersRouter } from "./modules/customers/customers.routes.js";
import {
  DEFAULT_RATE_LIMIT,
  createRateLimiters,
  type RateLimitSettings,
} from "./modules/security/rate-limit.js";

export interface ApiDependencies {
  firestore: Firestore;
  auth: Auth;
  /** Trusted server clock; injectable for deterministic tests. */
  now?: () => Date;
  rateLimit?: RateLimitSettings;
}

/** Mounts every module router under /api/v1 (passed to createApp.registerRoutes). */
export function registerApiRoutes(app: Express, deps: ApiDependencies) {
  const now = deps.now ?? (() => new Date());
  const limiters = createRateLimiters(deps.rateLimit ?? DEFAULT_RATE_LIMIT);
  app.use("/api/v1", limiters.global);
  app.use(
    "/api/v1",
    createAuthRouter({ ...deps, now, bootstrapLimiter: limiters.bootstrap }),
  );
  app.use("/api/v1/admin", createCustomersRouter(deps));
}
