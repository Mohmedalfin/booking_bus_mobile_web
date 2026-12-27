import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import type { AppCheckMode } from "../../src/common/app-check.js";
import { registerApiRoutes } from "../../src/routes.js";
import { bearer, registerCustomer, createTestApp } from "./api-helpers.js";
import { openTestDatabase, type TestDatabase } from "./helpers.js";

const VALID = "token-appcheck-sah";
const verify = vi.fn(async (token: string) => {
  if (token !== VALID) throw new Error("token tidak sah");
  return { appId: "app" };
});

let db: TestDatabase;
beforeAll(() => {
  db = openTestDatabase();
});
afterAll(async () => {
  await db.close();
});

function appWith(mode: AppCheckMode) {
  return createApp({
    origins: ["http://localhost:5173"],
    checkDatabase: async () => {},
    registerRoutes: (app) =>
      registerApiRoutes(app, {
        firestore: db.firestore,
        auth: db.auth,
        jobSecret: "rahasia-job-minimal-16-karakter",
        appCheck: { mode, verify },
      }),
  });
}

describe("App Check (F-01/NF-01)", () => {
  it("off: tidak memeriksa apa pun", async () => {
    verify.mockClear();
    const res = await request(createTestApp(db)).get("/api/v1/categories");
    expect(res.status).toBe(401); // lanjut ke autentikasi biasa
    expect(verify).not.toHaveBeenCalled();
  });

  it("enforce: tanpa header ditolak 403 APP_CHECK_FAILED", async () => {
    const app = appWith("enforce");
    const account = await registerCustomer(createTestApp(db));
    const res = await request(app)
      .get("/api/v1/categories")
      .set(bearer(account.token));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("APP_CHECK_FAILED");
    expect(res.body.error.details).toEqual({ reason: "missing" });
  });

  it("enforce: token palsu ditolak, token sah diteruskan", async () => {
    const app = appWith("enforce");
    const account = await registerCustomer(createTestApp(db));
    const bad = await request(app)
      .get("/api/v1/categories")
      .set(bearer(account.token))
      .set("X-Firebase-AppCheck", "palsu");
    expect(bad.status).toBe(403);
    expect(bad.body.error.details).toEqual({ reason: "invalid" });
    const ok = await request(app)
      .get("/api/v1/categories")
      .set(bearer(account.token))
      .set("X-Firebase-AppCheck", VALID);
    expect(ok.status).toBe(200);
  });

  it("monitor: permintaan tanpa token tetap lolos", async () => {
    const app = appWith("monitor");
    const account = await registerCustomer(createTestApp(db));
    const res = await request(app)
      .get("/api/v1/categories")
      .set(bearer(account.token));
    expect(res.status).toBe(200);
  });

  it("enforce: health, job internal, dan preflight CORS dikecualikan", async () => {
    const app = appWith("enforce");
    expect((await request(app).get("/api/v1/health/live")).status).toBe(200);
    const job = await request(app)
      .post("/api/v1/internal/jobs/expire-pending")
      .set("x-job-secret", "rahasia-job-minimal-16-karakter");
    expect(job.status).toBe(200);
    const pre = await request(app)
      .options("/api/v1/bookings")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "POST")
      .set(
        "Access-Control-Request-Headers",
        "authorization,x-firebase-appcheck",
      );
    expect(pre.status).toBe(204);
    expect(pre.headers["access-control-allow-headers"]).toMatch(
      /x-firebase-appcheck/i,
    );
  });
});
