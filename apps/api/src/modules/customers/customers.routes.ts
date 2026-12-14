import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { adminActor, sendData } from "../../common/http.js";
import { toBookingDto } from "../bookings/booking.schemas.js";
import { toProfileDto } from "../auth/auth.schemas.js";
import { createCustomersService } from "./customers.service.js";

const listQuery = z.strictObject({
  cari: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
const activeBody = z.strictObject({ aktif: z.boolean() });

export function createCustomersRouter(deps: {
  firestore: Firestore;
  now: () => Date;
}) {
  const service = createCustomersService(deps.firestore, deps.now);
  const router = Router();
  router.get("/customers", async (req, res) => {
    const query = listQuery.parse(req.query);
    const result = await service.list(query);
    sendData(res, result.rows.map(toProfileDto), 200, {
      total: result.total,
      nextOffset: result.nextOffset,
    });
  });
  router.get("/customers/:id", async (req, res) => {
    const { user, riwayat } = await service.detail(String(req.params.id));
    sendData(res, {
      ...toProfileDto(user),
      riwayatBooking: riwayat.map((r) => toBookingDto(r.id, r.doc)),
    });
  });
  router.patch("/customers/:id", async (req, res) => {
    const body = activeBody.parse(req.body);
    const updated = await service.setActive(
      String(req.params.id),
      body.aktif,
      adminActor(res),
    );
    sendData(res, toProfileDto(updated));
  });
  return router;
}
