import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { createDatabase } from "../src/db/client.js";

// Cloud mode with a missing credential file fails locally (ENOENT) before any
// network call, so this never reaches the real project.
const missingCredential = "/nonexistent/mahendra-test-adc.json";
const previousCredential = process.env.GOOGLE_APPLICATION_CREDENTIALS;

describe("Firebase readiness without ADC", () => {
  afterEach(() => {
    if (previousCredential === undefined)
      delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
    else process.env.GOOGLE_APPLICATION_CREDENTIALS = previousCredential;
  });

  it("returns 503 and leaves no unhandled rejection", async () => {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = missingCredential;
    const unhandled: unknown[] = [];
    const record = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", record);
    const db = createDatabase(
      parseEnv({
        NODE_ENV: "development",
        FIREBASE_MODE: "cloud",
        FIREBASE_PROJECT_ID: "mahendra-booking-dev",
        CORS_ORIGINS: "http://localhost:5173",
      }),
    );
    try {
      const app = createApp({ origins: [], checkDatabase: db.checkReady });
      const response = await request(app).get("/api/v1/health/ready");
      expect(response.status).toBe(503);
      expect(response.body.error.code).toBe("DATABASE_UNAVAILABLE");
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", record);
      await db.close();
    }
  });
});
