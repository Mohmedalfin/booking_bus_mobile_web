import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";

export interface RateLimitSettings {
  windowMs: number;
  globalMax: number;
  bootstrapMax: number;
}

// Per client IP. Generous enough for normal app use; bootstrap is stricter because
// it is the only route usable before a profile exists. Behind a reverse proxy the
// deployment must configure Express "trust proxy" so req.ip is the real client.
export const DEFAULT_RATE_LIMIT: RateLimitSettings = {
  windowMs: 15 * 60 * 1000,
  globalMax: 300,
  bootstrapMax: 20,
};

const limiter = (windowMs: number, limit: number): RequestHandler =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: "RATE_LIMITED",
          message: "Terlalu banyak permintaan, coba lagi nanti",
        },
        meta: { requestId: res.locals.requestId },
      });
    },
  });

export function createRateLimiters(settings: RateLimitSettings) {
  return {
    global: limiter(settings.windowMs, settings.globalMax),
    bootstrap: limiter(settings.windowMs, settings.bootstrapMax),
  };
}
