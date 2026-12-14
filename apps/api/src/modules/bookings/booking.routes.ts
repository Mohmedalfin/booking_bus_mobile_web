import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { sendData } from "../../common/http.js";
import { COLLECTIONS } from "../../db/collections.js";
import { getAuthContext } from "../auth/auth.middleware.js";
import { toBusDto } from "../catalog/catalog.schemas.js";
import {
  availabilityQuerySchema,
  bookingListQuerySchema,
  cancelSchema,
  createBookingSchema,
  quoteSchema,
  toBookingDto,
} from "./booking.schemas.js";
import {
  createBookingService,
  type BookingConfig,
  type Principal,
} from "./booking.service.js";

export function createBookingRouters(deps: {
  firestore: Firestore;
  now: () => Date;
  config: BookingConfig;
}) {
  const service = createBookingService(deps.firestore, deps.now, deps.config);
  const principal = (res: Parameters<typeof getAuthContext>[0]): Principal => {
    const context = getAuthContext(res);
    return {
      uid: context.uid,
      role: context.profile.role,
      correlationId: res.locals.requestId as string,
    };
  };

  // Semua route customer berada di belakang authenticate+requireProfile+requireRole(customer).
  const customerRouter = Router();
  customerRouter.get("/availability", async (req, res) => {
    const query = availabilityQuerySchema.parse(req.query);
    const result = await service.availability(query);
    sendData(res, {
      jumlahHari: result.jumlahHari,
      buses: result.buses.map((b) => ({
        ...toBusDto(b.id, b.doc),
        rincianHarga: b.rincianHarga,
      })),
    });
  });
  customerRouter.post("/pricing/quote", async (req, res) => {
    sendData(res, await service.quote(quoteSchema.parse(req.body)));
  });
  customerRouter.post("/bookings", async (req, res) => {
    const input = createBookingSchema.parse(req.body);
    const created = await service.create(
      principal(res).uid,
      input,
      res.locals.requestId as string,
    );
    sendData(res, toBookingDto(created.id, created.doc), 201);
  });
  customerRouter.get("/bookings", async (req, res) => {
    const query = bookingListQuerySchema.parse(req.query);
    const { rows, nextCursor } = await service.list(
      { userId: principal(res).uid, status: query.status },
      { limit: query.limit, cursor: query.cursor },
    );
    sendData(
      res,
      rows.map((r) => toBookingDto(r.id, r.doc)),
      200,
      { nextCursor },
    );
  });
  customerRouter.get("/bookings/:id", async (req, res) => {
    const found = await service.get(String(req.params.id), principal(res));
    sendData(res, toBookingDto(found.id, found.doc));
  });
  customerRouter.post("/bookings/:id/cancel", async (req, res) => {
    const body = cancelSchema.parse(req.body ?? {});
    const result = await service.cancel(
      String(req.params.id),
      principal(res),
      body.alasan,
    );
    sendData(res, toBookingDto(result.id, result.doc));
  });

  // Admin perlu nama/HP pemesan di tabel; satu getAll untuk seluruh halaman.
  const contacts = async (userIds: string[]) => {
    const unique = [...new Set(userIds)];
    const snaps = unique.length
      ? await deps.firestore.getAll(
          ...unique.map((id) =>
            deps.firestore.collection(COLLECTIONS.users).doc(id),
          ),
        )
      : [];
    return new Map(
      snaps.map((s) => [
        s.id,
        {
          namaCustomer: s.exists ? String(s.get("nama") ?? "") : "",
          noHpCustomer: s.exists ? (s.get("noHp") ?? null) : null,
        },
      ]),
    );
  };

  const adminRouter = Router();
  adminRouter.get("/bookings", async (req, res) => {
    const query = bookingListQuerySchema.parse(req.query);
    const { rows, nextCursor } = await service.list(
      { status: query.status },
      { limit: query.limit, cursor: query.cursor },
    );
    const who = await contacts(rows.map((r) => r.doc.userId));
    sendData(
      res,
      rows.map((r) => ({
        ...toBookingDto(r.id, r.doc),
        ...who.get(r.doc.userId),
      })),
      200,
      { nextCursor },
    );
  });
  adminRouter.get("/bookings/:id", async (req, res) => {
    const found = await service.get(String(req.params.id), principal(res));
    const who = await contacts([found.doc.userId]);
    sendData(res, {
      ...toBookingDto(found.id, found.doc),
      ...who.get(found.doc.userId),
    });
  });
  adminRouter.post("/bookings/:id/cancel", async (req, res) => {
    const body = cancelSchema.parse(req.body ?? {});
    const result = await service.cancel(
      String(req.params.id),
      principal(res),
      body.alasan,
    );
    sendData(res, toBookingDto(result.id, result.doc));
  });
  adminRouter.post("/bookings/:id/complete", async (req, res) => {
    const result = await service.complete(
      String(req.params.id),
      principal(res),
    );
    sendData(res, toBookingDto(result.id, result.doc));
  });

  return { customerRouter, adminRouter, service };
}
