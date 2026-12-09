import { describe, expect, it } from "vitest";
import { parseEnv } from "../src/config/env.js";

const base = {
  NODE_ENV: "development",
  FIREBASE_MODE: "cloud",
  FIREBASE_PROJECT_ID: "mahendra-booking-dev",
  CORS_ORIGINS: "http://localhost:5173",
};
describe("Firebase environment isolation", () => {
  it("accepts explicit cloud configuration", () => {
    expect(parseEnv(base).FIREBASE_PROJECT_ID).toBe("mahendra-booking-dev");
  });
  it("rejects cloud mode with unsigned emulator token acceptance", () => {
    expect(() =>
      parseEnv({ ...base, FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099" }),
    ).toThrow();
  });
  it("rejects test runs targeting a cloud project", () => {
    expect(() => parseEnv({ ...base, NODE_ENV: "test" })).toThrow();
  });
  it("rejects emulator mode without an isolated demo target", () => {
    expect(() => parseEnv({ ...base, FIREBASE_MODE: "emulator" })).toThrow();
  });
  it("accepts a complete isolated emulator configuration", () => {
    expect(
      parseEnv({
        ...base,
        NODE_ENV: "test",
        FIREBASE_MODE: "emulator",
        FIREBASE_PROJECT_ID: "demo-mahendra-booking",
        FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
        FIRESTORE_EMULATOR_HOST: "127.0.0.1:8085",
      }).FIREBASE_MODE,
    ).toBe("emulator");
  });
});
