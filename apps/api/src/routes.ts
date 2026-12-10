import { Router, type Express } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import {
  authenticate,
  requireProfile,
  requireRole,
} from "./modules/auth/auth.middleware.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createBookingRouters } from "./modules/bookings/booking.routes.js";
import { createCatalogRouters } from "./modules/catalog/catalog.routes.js";
import { createCustomersRouter } from "./modules/customers/customers.routes.js";
import { createFleetRouters } from "./modules/fleet/fleet.routes.js";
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
  const fleet = createFleetRouters({ firestore: deps.firestore, now });
  const catalog = createCatalogRouters({ firestore: deps.firestore, now });
  const booking = createBookingRouters({
    firestore: deps.firestore,
    auth: deps.auth,
    now,
  });

  // One auth chain for every /admin route, so the token is verified once per request.
  const admin = Router();
  admin.use(
    authenticate(deps.auth),
    requireProfile(deps.firestore),
    requireRole("ADMIN"),
  );
  admin.use(
    createCustomersRouter(deps),
    fleet.adminRouter,
    catalog.adminRouter,
    booking.adminRouter,
  );

  app.use("/api/v1", limiters.global);
  app.use(
    "/api/v1",
    createAuthRouter({ ...deps, now, bootstrapLimiter: limiters.bootstrap }),
  );
  app.use("/api/v1/admin", admin);
  app.use("/api/v1", booking.customerRouter);
  app.use(
    "/api/v1",
    fleet.publicRouter,
    catalog.publicRouter,
    booking.publicRouter,
  );
}
