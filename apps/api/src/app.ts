import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler, type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import { ZodError } from "zod";
import { AppError } from "./common/errors.js";

/** Maps any thrown value to the stable error envelope without leaking internals. */
export function toErrorResponse(error: unknown): {
  status: number;
  body: { code: string; message: string; details?: unknown };
} {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    };
  }
  if (error instanceof ZodError) {
    return {
      status: 422,
      body: {
        code: "VALIDATION_ERROR",
        message: "Input tidak valid",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    };
  }
  const candidate = error as { type?: string } | null;
  if (error instanceof SyntaxError && "body" in error) {
    return {
      status: 400,
      body: { code: "INVALID_JSON", message: "JSON tidak valid" },
    };
  }
  if (candidate?.type === "entity.too.large") {
    return {
      status: 413,
      body: { code: "PAYLOAD_TOO_LARGE", message: "Request terlalu besar" },
    };
  }
  return {
    status: 500,
    body: { code: "INTERNAL_ERROR", message: "Terjadi kesalahan server" },
  };
}

export function createApp(options: {
  origins: string[];
  checkDatabase: () => Promise<void>;
  /** Mounts module routers before the 404 handler (used from PH-02 onwards). */
  registerRoutes?: (app: Express) => void;
}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: options.origins, credentials: true }));
  app.use((_req, res, next) => {
    res.locals.requestId = randomUUID();
    res.setHeader("X-Request-Id", res.locals.requestId);
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.get("/api/v1/health/live", (_req, res) => {
    res.json({
      data: { status: "ok" },
      meta: { requestId: res.locals.requestId },
    });
  });
  app.get("/api/v1/health/ready", async (_req, res) => {
    try {
      await options.checkDatabase();
      res.json({
        data: { status: "ready" },
        meta: { requestId: res.locals.requestId },
      });
    } catch {
      res.status(503).json({
        error: {
          code: "DATABASE_UNAVAILABLE",
          message: "Database belum tersedia",
        },
        meta: { requestId: res.locals.requestId },
      });
    }
  });
  options.registerRoutes?.(app);
  app.use((_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Endpoint tidak ditemukan" },
      meta: { requestId: res.locals.requestId },
    });
  });
  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    const { status, body } = toErrorResponse(error);
    res
      .status(status)
      .json({ error: body, meta: { requestId: res.locals.requestId } });
  };
  app.use(errorHandler);
  return app;
}
