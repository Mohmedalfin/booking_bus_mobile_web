import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";

export function createApp(options: {
  origins: string[];
  checkDatabase: () => Promise<void>;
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
  app.use((_req, res) => {
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Endpoint tidak ditemukan" },
      meta: { requestId: res.locals.requestId },
    });
  });
  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    const malformed = error instanceof SyntaxError && "body" in error;
    const tooLarge = error?.type === "entity.too.large";
    res.status(malformed ? 400 : tooLarge ? 413 : 500).json({
      error: {
        code: malformed
          ? "INVALID_JSON"
          : tooLarge
            ? "PAYLOAD_TOO_LARGE"
            : "INTERNAL_ERROR",
        message: malformed
          ? "JSON tidak valid"
          : tooLarge
            ? "Request terlalu besar"
            : "Terjadi kesalahan server",
      },
      meta: { requestId: res.locals.requestId },
    });
  };
  app.use(errorHandler);
  return app;
}
