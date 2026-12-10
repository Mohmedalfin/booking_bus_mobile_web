import type { Response } from "express";
import { getAuthContext } from "../modules/auth/auth.middleware.js";

/** Standard success envelope (architecture §6). */
export function sendData(
  res: Response,
  data: unknown,
  status = 200,
  meta: Record<string, unknown> = {},
) {
  res
    .status(status)
    .json({ data, meta: { requestId: res.locals.requestId, ...meta } });
}

/** Admin actor for audit rows; requires the admin router's auth middleware. */
export const adminActor = (res: Response) => ({
  uid: getAuthContext(res).uid,
  correlationId: res.locals.requestId as string,
});
