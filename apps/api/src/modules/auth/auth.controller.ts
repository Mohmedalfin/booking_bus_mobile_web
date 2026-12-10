import type { RequestHandler } from "express";
import { getAuthContext, getIdentity } from "./auth.middleware.js";
import {
  bootstrapSchema,
  toProfileDto,
  updateProfileSchema,
} from "./auth.schemas.js";
import type { createAuthService } from "./auth.service.js";

type AuthService = ReturnType<typeof createAuthService>;

export function createAuthController(service: AuthService) {
  const bootstrap: RequestHandler = async (req, res) => {
    const identity = getIdentity(res);
    const input = bootstrapSchema.parse(req.body);
    const result = await service.bootstrap(
      identity,
      input,
      res.locals.requestId,
    );
    res.status(result.created ? 201 : 200).json({
      data: toProfileDto(identity.uid, result.profile),
      meta: { requestId: res.locals.requestId },
    });
  };

  const me: RequestHandler = (_req, res) => {
    const context = getAuthContext(res);
    res.json({
      data: toProfileDto(context.uid, context.profile),
      meta: { requestId: res.locals.requestId },
    });
  };

  const updateMe: RequestHandler = async (req, res) => {
    const context = getAuthContext(res);
    const input = updateProfileSchema.parse(req.body);
    const updated = await service.updateProfile(
      context.uid,
      context.profile.role === "ADMIN" ? "ADMIN" : "CUSTOMER",
      input,
      res.locals.requestId,
    );
    res.json({
      data: toProfileDto(context.uid, updated),
      meta: { requestId: res.locals.requestId },
    });
  };

  return { bootstrap, me, updateMe };
}
