import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createApp } from "../../src/app.js";
import { AppError } from "../../src/common/errors.js";
import { idrToApi } from "../../src/common/money.js";

const app = createApp({
  origins: [],
  checkDatabase: async () => {},
  registerRoutes(server) {
    server.get("/api/v1/test/conflict", () => {
      throw new AppError(
        "SCHEDULE_CONFLICT",
        "Bus sudah terpakai pada periode tersebut",
      );
    });
    server.get("/api/v1/test/policy", async () => {
      throw new AppError(
        "POLICY_NOT_CONFIGURED",
        "Kebijakan belum dikonfigurasi",
      );
    });
    server.get("/api/v1/test/busy", () => {
      throw new AppError(
        "DEPENDENCY_UNAVAILABLE",
        "Database sedang sibuk, silakan coba lagi",
      );
    });
    server.post("/api/v1/test/validate", (req) => {
      z.strictObject({ participants: z.number().int().positive() }).parse(
        req.body,
      );
    });
    server.get("/api/v1/test/crash", () => {
      throw new Error("credential=secret-value");
    });
    server.get("/api/v1/test/amount", (_req, res) => {
      res.json({ data: { total: idrToApi(1_100_000) } });
    });
  },
});

describe("stable error envelope (BE-AC-05/06/08)", () => {
  it.each([
    ["/api/v1/test/conflict", 409, "SCHEDULE_CONFLICT"],
    ["/api/v1/test/policy", 422, "POLICY_NOT_CONFIGURED"],
    ["/api/v1/test/busy", 503, "DEPENDENCY_UNAVAILABLE"],
  ])("%s → %i %s", async (path, status, code) => {
    const response = await request(app).get(path);
    expect(response.status).toBe(status);
    expect(response.body.error.code).toBe(code);
    expect(response.body.meta.requestId).toBe(response.headers["x-request-id"]);
  });
  it("maps schema violations to 422 with field paths", async () => {
    const response = await request(app)
      .post("/api/v1/test/validate")
      .send({ participants: 0, extra: true });
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details.length).toBeGreaterThan(0);
  });
  it("hides unknown errors", async () => {
    const response = await request(app).get("/api/v1/test/crash");
    expect(response.status).toBe(500);
    expect(response.text).not.toContain("secret-value");
  });
  it("serialises money as a decimal string", async () => {
    expect(
      (await request(app).get("/api/v1/test/amount")).body.data.total,
    ).toBe("1100000");
  });
});
