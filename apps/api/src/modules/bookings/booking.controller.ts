import type { RequestHandler } from "express";
import { z } from "zod";
import { sendData } from "../../common/http.js";
import { idrToApi } from "../../common/money.js";
import { getAuthContext } from "../auth/auth.middleware.js";
import {
  bookingIdParam,
  cancelSchema,
  commandSchema,
  idempotencyKeyHeader,
  listAdminBookingsQuerySchema,
  listOwnBookingsQuerySchema,
  quoteInputSchema,
  submitBookingSchema,
  toBookingDto,
} from "./booking.schemas.js";
import type { createBookingService } from "./booking.service.js";

type BookingService = ReturnType<typeof createBookingService>;

const actorOf = (res: Parameters<RequestHandler>[1]) => {
  const auth = getAuthContext(res);
  return {
    uid: auth.uid,
    role: auth.profile.role,
    correlationId: res.locals.requestId as string,
  };
};

export function createBookingController(
  service: BookingService,
  now: () => Date,
) {
  async function detailPayload(
    id: string,
    booking: Parameters<typeof toBookingDto>[1],
  ) {
    const [history, invoices] = await Promise.all([
      service.history(id),
      service.invoices(id),
    ]);
    return {
      ...toBookingDto(id, booking, now()),
      history: history.map((h) => ({ ...h, at: h.at.toDate().toISOString() })),
      invoices: invoices.map(({ id: invoiceId, invoice }) => ({
        id: invoiceId,
        code: invoice.code,
        kind: invoice.kind,
        amount: idrToApi(invoice.amount),
        status: invoice.status,
        dueAt: invoice.dueAt?.toDate().toISOString() ?? null,
        paidAt: invoice.paidAt?.toDate().toISOString() ?? null,
      })),
    };
  }

  // ---------- customer ----------
  const quote: RequestHandler = async (req, res) => {
    sendData(res, await service.quote(quoteInputSchema.parse(req.body)));
  };

  const submit: RequestHandler = async (req, res) => {
    const key = idempotencyKeyHeader.parse(req.get("idempotency-key") ?? "");
    const input = submitBookingSchema.parse(req.body);
    const actor = actorOf(res);
    const result = await service.submit(
      actor.uid,
      input,
      req.body,
      key,
      actor.correlationId,
    );
    sendData(
      res,
      await detailPayload(result.id, result.booking),
      result.replayed ? 200 : 201,
      {
        replayed: result.replayed,
      },
    );
  };

  const listOwn: RequestHandler = async (req, res) => {
    const page = listOwnBookingsQuerySchema.parse(req.query);
    const result = await service.listOwn(actorOf(res).uid, page);
    sendData(
      res,
      {
        items: result.items.map(({ id, booking }) =>
          toBookingDto(id, booking, now()),
        ),
      },
      200,
      {
        nextCursor: result.nextCursor,
      },
    );
  };

  const getOwn: RequestHandler = async (req, res) => {
    const id = bookingIdParam.parse(req.params.bookingId);
    sendData(
      res,
      await detailPayload(id, await service.getOwned(id, actorOf(res).uid)),
    );
  };

  const cancel: RequestHandler = async (req, res) => {
    const id = bookingIdParam.parse(req.params.bookingId);
    const booking = await service.cancel(
      id,
      cancelSchema.parse(req.body),
      actorOf(res),
    );
    sendData(res, toBookingDto(id, booking, now()));
  };

  // ---------- admin ----------
  const listAdmin: RequestHandler = async (req, res) => {
    const result = await service.listAdmin(
      listAdminBookingsQuerySchema.parse(req.query),
    );
    sendData(
      res,
      {
        items: result.items.map(({ id, booking }) =>
          toBookingDto(id, booking, now()),
        ),
      },
      200,
      {
        nextCursor: result.nextCursor,
      },
    );
  };

  const getAdmin: RequestHandler = async (req, res) => {
    const id = bookingIdParam.parse(req.params.bookingId);
    sendData(res, await detailPayload(id, await service.getAny(id)));
  };

  const start: RequestHandler = async (req, res) => {
    const id = bookingIdParam.parse(req.params.bookingId);
    const { expectedVersion } = commandSchema.parse(req.body);
    sendData(
      res,
      toBookingDto(
        id,
        await service.startTrip(id, expectedVersion, actorOf(res)),
        now(),
      ),
    );
  };

  const complete: RequestHandler = async (req, res) => {
    const id = bookingIdParam.parse(req.params.bookingId);
    const { expectedVersion } = commandSchema.parse(req.body);
    sendData(
      res,
      toBookingDto(
        id,
        await service.completeTrip(id, expectedVersion, actorOf(res)),
        now(),
      ),
    );
  };

  const sweep: RequestHandler = async (req, res) => {
    const { limit } = z
      .strictObject({ limit: z.number().int().min(1).max(500).default(100) })
      .parse(req.body ?? {});
    sendData(res, await service.sweepExpiredHolds(limit, res.locals.requestId));
  };

  return {
    quote,
    submit,
    listOwn,
    getOwn,
    cancel,
    listAdmin,
    getAdmin,
    start,
    complete,
    sweep,
  };
}
