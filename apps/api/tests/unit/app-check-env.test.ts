import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/config/env.js";

const emulator = {
  NODE_ENV: "development",
  FIREBASE_MODE: "emulator",
  FIREBASE_PROJECT_ID: "demo-mahendra-booking",
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8085",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  CORS_ORIGINS: "http://localhost:7001",
};
const cloud = {
  NODE_ENV: "development",
  FIREBASE_MODE: "cloud",
  FIREBASE_PROJECT_ID: "mahendra-booking-dev",
  CORS_ORIGINS: "http://localhost:7001",
};

describe("APP_CHECK_MODE", () => {
  it("default off", () => {
    expect(parseEnv(emulator).APP_CHECK_MODE).toBe("off");
    expect(parseEnv(cloud).APP_CHECK_MODE).toBe("off");
  });
  it("monitor/enforce hanya untuk cloud", () => {
    expect(
      parseEnv({ ...cloud, APP_CHECK_MODE: "enforce" }).APP_CHECK_MODE,
    ).toBe("enforce");
    expect(() =>
      parseEnv({ ...emulator, APP_CHECK_MODE: "monitor" }),
    ).toThrow();
  });
  it("nilai lain ditolak", () => {
    expect(() => parseEnv({ ...cloud, APP_CHECK_MODE: "on" })).toThrow();
  });
});
