import type { RequestHandler } from "express";
import { toProfileDto } from "../auth/auth.schemas.js";
import {
  customerUidSchema,
  listCustomersQuerySchema,
  toCustomerSummaryDto,
} from "./customers.schemas.js";
import type { createCustomersService } from "./customers.service.js";

type CustomersService = ReturnType<typeof createCustomersService>;

export function createCustomersController(service: CustomersService) {
  const list: RequestHandler = async (req, res) => {
    const query = listCustomersQuerySchema.parse(req.query);
    const result = await service.list(query);
    res.json({
      data: {
        items: result.items.map(({ uid, user }) =>
          toCustomerSummaryDto(uid, user),
        ),
      },
      meta: { requestId: res.locals.requestId, nextCursor: result.nextCursor },
    });
  };

  const detail: RequestHandler = async (req, res) => {
    const uid = customerUidSchema.parse(req.params.uid);
    const user = await service.get(uid);
    res.json({
      data: toProfileDto(uid, user),
      meta: { requestId: res.locals.requestId },
    });
  };

  return { list, detail };
}
