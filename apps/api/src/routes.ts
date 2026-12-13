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
import { createPaymentsRouters } from "./modules/payments/payments.routes.js";
import { createReportsRouters } from "./modules/reports/reports.routes.js";
import type { ProofsConfig } from "./modules/payments/proofs.service.js";
import type { PaymentsConfig } from "./modules/payments/payments.service.js";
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
  /** Midtrans sandbox; omitted = payments answer 503 PROVIDER_UNAVAILABLE. */
  payments?: PaymentsConfig;
  /** Manual-transfer proof storage; omitted = uploads answer 503. */
  proofs?: ProofsConfig;
}

const NO_PAYMENTS: PaymentsConfig = {
  method: "manual",
  gateway: null,
  merchantId: null,
  signatureKey: null,
  clientKey: null,
  finishUrl: null,
};

/** Mounts every module router under /api/v1 (passed to createApp.registerRoutes). */
export function registerApiRoutes(app: Express, deps: ApiDependencies) {
  const now = deps.now ?? (() => new Date());
  const limiters = createRateLimiters(deps.rateLimit ?? DEFAULT_RATE_LIMIT);
  const fleet = createFleetRouters({ firestore: deps.firestore, now });
  const catalog = createCatalogRouters({ firestore: deps.firestore, now });
  const booking = createBookingRouters({ firestore: deps.firestore, now });
  const payments = createPaymentsRouters({
    firestore: deps.firestore,
    now,
    payments: deps.payments ?? NO_PAYMENTS,
    proofs: deps.proofs ?? { storage: null, graceMinutes: 0 },
  });

  const reports = createReportsRouters({ firestore: deps.firestore, now });

  // One CUSTOMER chain for every /bookings route (admins act via /admin).
  const customer = Router();
  customer.use(
    "/bookings",
    authenticate(deps.auth),
    requireProfile(deps.firestore),
    requireRole("CUSTOMER"),
  );
  customer.get(
    "/payment-instructions",
    authenticate(deps.auth),
    requireProfile(deps.firestore),
    requireRole("CUSTOMER"),
    payments.instructionsForCustomer,
  );
  customer.use(
    booking.customerRouter,
    payments.customerRouter,
    reports.customerRouter,
  );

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
    payments.adminRouter,
    reports.adminRouter,
  );

  // Midtrans retries from a few fixed IPs, so the webhook sits before the per-IP limiter;
  // it does no work for an invalid signature.
  app.use("/api/v1", payments.webhookRouter);

  app.use("/api/v1", limiters.global);
  app.use(
    "/api/v1",
    createAuthRouter({ ...deps, now, bootstrapLimiter: limiters.bootstrap }),
  );
  app.use("/api/v1/admin", admin);
  app.use("/api/v1", customer);
  app.use(
    "/api/v1",
    fleet.publicRouter,
    catalog.publicRouter,
    booking.publicRouter,
  );
}
