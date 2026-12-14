import { Router } from "express";
import type { Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { adminActor, sendData } from "../../common/http.js";
import { dateOnly } from "../../db/schemas/index.js";
import { createScheduleService } from "./schedule.service.js";

const maintenanceInput = z.strictObject({
  busId: z.string().trim().min(1).max(200),
  mulai: dateOnly,
  selesai: dateOnly,
  keterangan: z.string().trim().min(1).max(300),
});
const calendarQuery = z.strictObject({
  busId: z.string().trim().min(1).max(200),
  bulan: z.string(),
});
const maintenanceQuery = z.strictObject({
  busId: z.string().trim().min(1).max(200).optional(),
});

export function createScheduleRouter(deps: {
  firestore: Firestore;
  now: () => Date;
}) {
  const service = createScheduleService(deps.firestore, deps.now);
  const router = Router();
  router.get("/calendar", async (req, res) => {
    const query = calendarQuery.parse(req.query);
    sendData(res, await service.calendar(query.busId, query.bulan));
  });
  router.get("/maintenance", async (req, res) => {
    const query = maintenanceQuery.parse(req.query);
    const rows = await service.listMaintenance(query);
    sendData(
      res,
      rows.map((r) => ({
        id: r.id,
        ...r.doc,
        dibuatPada: r.doc.dibuatPada.toDate().toISOString(),
      })),
    );
  });
  router.post("/maintenance", async (req, res) => {
    const created = await service.createMaintenance(
      maintenanceInput.parse(req.body),
      adminActor(res),
    );
    sendData(
      res,
      {
        id: created.id,
        ...created.doc,
        dibuatPada: created.doc.dibuatPada.toDate().toISOString(),
      },
      201,
    );
  });
  router.delete("/maintenance/:id", async (req, res) => {
    await service.deleteMaintenance(String(req.params.id), adminActor(res));
    res.status(204).end();
  });
  return router;
}
