import { Router, type Express } from "express";
import {
  appCheckGuard,
  type AppCheckMode,
  type AppCheckVerifier,
} from "./common/app-check.js";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import {
  authenticate,
  requireProfile,
  requireRole,
} from "./modules/auth/auth.middleware.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createBookingRouters } from "./modules/bookings/booking.routes.js";
import type { BookingConfig } from "./modules/bookings/booking.service.js";
import { createCustomersRouter } from "./modules/customers/customers.routes.js";
import { createReportsRouters } from "./modules/reports/reports.routes.js";
import { createScheduleRouter } from "./modules/schedule/schedule.routes.js";
import { createJobsRouter } from "./modules/jobs/jobs.routes.js";
import { createPaymentsRouters } from "./modules/payments/payments.routes.js";
import type { PaymentsConfig } from "./modules/payments/payments.service.js";
import { createCatalogRouters } from "./modules/catalog/catalog.routes.js";
import {
  DEFAULT_RATE_LIMIT,
  createRateLimiters,
  type RateLimitSettings,
} from "./modules/security/rate-limit.js";

export interface ApiDependencies {
  firestore: Firestore;
  auth: Auth;
  /** Jam server tepercaya; dapat diinjeksi untuk uji deterministik. */
  now?: () => Date;
  rateLimit?: RateLimitSettings;
  booking?: BookingConfig;
  payments?: PaymentsConfig;
  /** Rahasia job terjadwal; kosong = /internal/jobs nonaktif. */
  jobSecret?: string;
  /** App Check (F-01/NF-01); tanpa ini dianggap off. */
  appCheck?: { mode: AppCheckMode; verify?: AppCheckVerifier };
}

const DEFAULT_BOOKING_CONFIG: BookingConfig = {
  maxRentalDays: 14,
  paymentDeadlineHours: 24,
  enableDp: true,
  dpPercent: 30,
  pelunasanLeadDays: 7,
};

/** Memasang router tiap modul di /api/v1 (dipakai createApp.registerRoutes). */
export function registerApiRoutes(app: Express, deps: ApiDependencies) {
  const now = deps.now ?? (() => new Date());
  const limiters = createRateLimiters(deps.rateLimit ?? DEFAULT_RATE_LIMIT);
  const config = deps.booking ?? DEFAULT_BOOKING_CONFIG;
  const catalog = createCatalogRouters({ firestore: deps.firestore, now });
  const booking = createBookingRouters({
    firestore: deps.firestore,
    now,
    config,
  });
  const payments = createPaymentsRouters({
    firestore: deps.firestore,
    now,
    config: deps.payments ?? { storage: null, enableDp: true },
  });
  const reports = createReportsRouters({ firestore: deps.firestore, now });
  const verify = authenticate(deps.auth);
  const profile = requireProfile(deps.firestore);

  // Katalog aktif dibaca customer maupun admin yang terautentikasi.
  const shared = Router();
  shared.use(["/categories", "/packages"], verify, profile);
  shared.use(catalog.publicRouter);

  // Satu rantai CUSTOMER untuk rute booking/ketersediaan/harga (admin lewat /admin).
  const customer = Router();
  customer.use(
    verify,
    profile,
    requireRole("customer"),
    booking.customerRouter,
    payments.customerRouter,
    reports.customerRouter,
  );

  // Satu rantai ADMIN agar token diverifikasi sekali per request.
  const admin = Router();
  admin.use(verify, profile, requireRole("admin"));
  admin.use(
    catalog.adminRouter,
    booking.adminRouter,
    payments.adminRouter,
    reports.adminRouter,
    createScheduleRouter({ firestore: deps.firestore, now }),
    createCustomersRouter({ firestore: deps.firestore, now }),
  );

  app.use(
    "/api/v1",
    createJobsRouter({
      firestore: deps.firestore,
      now,
      secret: deps.jobSecret,
    }),
  );
  // Setelah job internal (memakai x-job-secret) dan health (dipasang di createApp).
  app.use(
    "/api/v1",
    appCheckGuard({
      mode: deps.appCheck?.mode ?? "off",
      verify: deps.appCheck?.verify,
    }),
  );
  app.use("/api/v1", limiters.global);
  app.use(
    "/api/v1",
    createAuthRouter({ ...deps, now, bootstrapLimiter: limiters.bootstrap }),
  );
  app.use("/api/v1/admin", admin);
  app.use("/api/v1", shared);
  app.use("/api/v1", customer);
}
