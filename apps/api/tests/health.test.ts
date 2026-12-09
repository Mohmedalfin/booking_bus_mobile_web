import request from "supertest";
import { describe, it, expect } from "vitest";
import { createApp } from "../src/app.js";

describe("API foundation", () => {
  const app = createApp({
    origins: ["http://localhost:5173"],
    checkDatabase: async () => {},
  });
  it("is live and provides a request ID", async () => {
    const response = await request(app).get("/api/v1/health/live");
    expect(response.status).toBe(200);
    expect(response.body.meta.requestId).toBe(response.headers["x-request-id"]);
  });
  it("fails readiness when the database is unavailable without leaking errors", async () => {
    const failed = createApp({
      origins: [],
      checkDatabase: async () => {
        throw new Error("secret database URL");
      },
    });
    const response = await request(failed).get("/api/v1/health/ready");
    expect(response.status).toBe(503);
    expect(response.text).not.toContain("secret");
  });
  it("returns a stable 404 envelope", async () => {
    expect((await request(app).get("/api/v1/missing")).body.error.code).toBe(
      "NOT_FOUND",
    );
  });
  it("rejects malformed JSON", async () => {
    const response = await request(app)
      .post("/api/v1/missing")
      .set("Content-Type", "application/json")
      .send("{");
    expect(response.status).toBe(400);
  });
});
