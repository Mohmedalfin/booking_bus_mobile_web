import { Router } from "express";
import type { Auth } from "firebase-admin/auth";
import type { Firestore } from "firebase-admin/firestore";
import {
  authenticate,
  requireProfile,
  requireRole,
} from "../auth/auth.middleware.js";
import { createScheduleController } from "../scheduling/schedule.controller.js";
import { createScheduleService } from "../scheduling/schedule.service.js";
import { createBookingController } from "./booking.controller.js";
import { createBookingService } from "./booking.service.js";

/** M05 booking + M06 scheduling routers (customer, public availability, admin). */
export function createBookingRouters(deps: {
  firestore: Firestore;
  auth: Auth;
  now: () => Date;
}) {
  const bookings = createBookingController(
    createBookingService(deps.firestore, deps.now),
    deps.now,
  );
  const schedule = createScheduleController(
    createScheduleService(deps.firestore, deps.now),
  );

  const publicRouter = Router();
  publicRouter.get("/buses/:busId/availability", schedule.availability);

  // Customer booking routes: only CUSTOMER profiles book (admins act via /admin).
  const customerRouter = Router();
  customerRouter.use(
    "/bookings",
    authenticate(deps.auth),
    requireProfile(deps.firestore),
    requireRole("CUSTOMER"),
  );
  customerRouter.post("/bookings/quote", bookings.quote);
  customerRouter.post("/bookings", bookings.submit);
  customerRouter.get("/bookings", bookings.listOwn);
  customerRouter.get("/bookings/:bookingId", bookings.getOwn);
  customerRouter.post("/bookings/:bookingId/cancel", bookings.cancel);

  const adminRouter = Router();
  adminRouter.get("/bookings", bookings.listAdmin);
  adminRouter.get("/bookings/:bookingId", bookings.getAdmin);
  adminRouter.post("/bookings/:bookingId/cancel", bookings.cancel);
  adminRouter.post("/bookings/:bookingId/start", bookings.start);
  adminRouter.post("/bookings/:bookingId/complete", bookings.complete);
  adminRouter.get("/schedule", schedule.calendar);
  adminRouter.post("/buses/:busId/maintenance", schedule.createMaintenance);
  adminRouter.post(
    "/buses/:busId/maintenance/:slotId/release",
    schedule.releaseMaintenance,
  );
  adminRouter.post("/jobs/expire-holds", bookings.sweep);

  return { publicRouter, customerRouter, adminRouter };
}
