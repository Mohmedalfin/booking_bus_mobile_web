import type { RequestHandler } from "express";
import { z } from "zod";
import { sendData } from "../../common/http.js";
import { parseInstant } from "../../common/wib-time.js";
import { getAuthContext } from "../auth/auth.middleware.js";
import type { createScheduleService } from "./schedule.service.js";

type ScheduleService = ReturnType<typeof createScheduleService>;

const docId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/);
const instant = z
  .string()
  .max(40)
  .transform((v) => parseInstant(v));

const availabilityQuery = z.strictObject({
  start: instant,
  end: instant,
  participants: z.coerce.number().int().positive().max(1000).optional(),
});
const calendarQuery = z.strictObject({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Format bulan YYYY-MM"),
  busId: docId.optional(),
});
const maintenanceBody = z.strictObject({
  start: instant,
  end: instant,
  reason: z.string().trim().min(1).max(500),
});
const releaseBody = z.strictObject({
  reason: z.string().trim().min(1).max(500),
});

const actorOf = (res: Parameters<RequestHandler>[1]) => ({
  uid: getAuthContext(res).uid,
  correlationId: res.locals.requestId as string,
});

export function createScheduleController(service: ScheduleService) {
  const availability: RequestHandler = async (req, res) => {
    const busId = docId.parse(req.params.busId);
    const q = availabilityQuery.parse(req.query);
    sendData(
      res,
      await service.availability(
        busId,
        { start: q.start, end: q.end },
        q.participants,
      ),
    );
  };

  const calendar: RequestHandler = async (req, res) => {
    const q = calendarQuery.parse(req.query);
    sendData(res, {
      month: q.month,
      items: await service.calendar(q.month, q.busId),
    });
  };

  const createMaintenance: RequestHandler = async (req, res) => {
    const busId = docId.parse(req.params.busId);
    const body = maintenanceBody.parse(req.body);
    const result = await service.createMaintenance(
      busId,
      { trip: { start: body.start, end: body.end }, reason: body.reason },
      actorOf(res),
    );
    sendData(res, result, 201);
  };

  const releaseMaintenance: RequestHandler = async (req, res) => {
    const busId = docId.parse(req.params.busId);
    const maintenanceId = docId.parse(req.params.maintenanceId);
    const { reason } = releaseBody.parse(req.body);
    sendData(
      res,
      await service.releaseMaintenance(
        busId,
        maintenanceId,
        reason,
        actorOf(res),
      ),
    );
  };

  return { availability, calendar, createMaintenance, releaseMaintenance };
}
