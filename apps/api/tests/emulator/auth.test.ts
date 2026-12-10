import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTIONS } from "../../src/db/collections.js";
import {
  auditRows,
  bearer,
  createTestApp,
  forgeToken,
  signIn,
  signUp,
} from "./api-helpers.js";
import { openTestDatabase, type TestDatabase } from "./helpers.js";

let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;

beforeAll(() => {
  db = openTestDatabase();
  app = createTestApp(db);
});
afterAll(async () => db.close());

const profileBody = {
  name: "Budi Santoso",
  phone: "0812-3456-7890",
  institution: "SMA 1",
};

async function registeredCustomer() {
  const account = await signUp();
  const response = await request(app)
    .post("/api/v1/auth/bootstrap")
    .set(bearer(account.token))
    .send(profileBody);
  expect(response.status).toBe(201);
  return account;
}

describe("AC-M01-01 bootstrap", () => {
  it("creates one CUSTOMER profile with normalised phone and token email", async () => {
    const account = await signUp();
    const first = await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send(profileBody);
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      uid: account.uid,
      role: "CUSTOMER",
      isActive: true,
      email: account.email,
      phone: "+6281234567890",
      institution: "SMA 1",
      address: null,
      version: 1,
    });
    const again = await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send(profileBody);
    expect(again.status).toBe(200);
    expect(again.body.data.createdAt).toBe(first.body.data.createdAt);
  });

  it("is idempotent under concurrent calls: one profile, one audit row", async () => {
    const account = await signUp();
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app)
          .post("/api/v1/auth/bootstrap")
          .set(bearer(account.token))
          .send(profileBody),
      ),
    );
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 200, 200, 200, 201]);
    const audits = (await auditRows(db, account.uid)).filter(
      (row) => row.action === "profile.bootstrap",
    );
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      actorUid: account.uid,
      source: "CUSTOMER",
      resourceType: "user",
    });
    expect(JSON.stringify(audits[0])).not.toContain(account.token);
  });

  it.each([
    ["role injection", { ...profileBody, role: "ADMIN" }],
    ["uid injection", { ...profileBody, uid: "someone-else" }],
    ["email from body", { ...profileBody, email: "x@y.z" }],
    ["invalid phone", { ...profileBody, phone: "12" }],
    ["empty name", { ...profileBody, name: "  " }],
  ])("rejects %s with 422", async (_label, body) => {
    const account = await signUp();
    const response = await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send(body);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(
      (await db.firestore.collection(COLLECTIONS.users).doc(account.uid).get())
        .exists,
    ).toBe(false);
  });

  it("refuses to turn an ADMIN into a customer (409 ROLE_CONFLICT)", async () => {
    const account = await signUp();
    const { provisionAdmin } = await import("../../scripts/provision-admin.js");
    await provisionAdmin(db.firestore, db.auth, {
      email: account.email,
      now: new Date(),
    });
    const response = await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send(profileBody);
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("ROLE_CONFLICT");
  });
});

describe("AC-M01-02 token verification", () => {
  it("returns the profile for a valid token", async () => {
    const account = await registeredCustomer();
    const response = await request(app)
      .get("/api/v1/me")
      .set(bearer(account.token));
    expect(response.status).toBe(200);
    expect(response.body.data.uid).toBe(account.uid);
  });

  it("returns 403 PROFILE_NOT_PROVISIONED before bootstrap", async () => {
    const account = await signUp();
    const response = await request(app)
      .get("/api/v1/me")
      .set(bearer(account.token));
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("PROFILE_NOT_PROVISIONED");
  });

  it.each([
    ["missing", undefined, "missing"],
    ["not bearer", "Basic abc", "missing"],
    ["garbage", "Bearer not-a-jwt", "invalid"],
  ])("rejects %s header with 401", async (_label, header, reason) => {
    const call = request(app).get("/api/v1/me");
    const response = await (header ? call.set("Authorization", header) : call);
    expect(response.status).toBe(401);
    expect(response.body.error).toMatchObject({
      code: "UNAUTHENTICATED",
      details: { reason },
    });
  });

  it("rejects a token for another project and an expired token", async () => {
    const account = await registeredCustomer();
    const otherProject = await request(app)
      .get("/api/v1/me")
      .set(bearer(forgeToken({ uid: account.uid, aud: "demo-other-project" })));
    expect(otherProject.status).toBe(401);
    const expired = await request(app)
      .get("/api/v1/me")
      .set(
        bearer(
          forgeToken({
            uid: account.uid,
            exp: Math.floor(Date.now() / 1000) - 10,
          }),
        ),
      );
    expect(expired.status).toBe(401);
    expect(expired.body.error.details.reason).toBe("expired");
  });
});

describe("AC-M01-03 revoked and disabled accounts", () => {
  it("rejects a token issued before revokeRefreshTokens", async () => {
    const account = await registeredCustomer();
    // Revocation has one-second granularity: the token must be strictly older.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await db.auth.revokeRefreshTokens(account.uid);
    const response = await request(app)
      .get("/api/v1/me")
      .set(bearer(account.token));
    expect(response.status).toBe(401);
    expect(response.body.error.details.reason).toBe("revoked");
  });

  it("rejects a disabled Firebase account", async () => {
    const account = await registeredCustomer();
    await db.auth.updateUser(account.uid, { disabled: true });
    const response = await request(app)
      .get("/api/v1/me")
      .set(bearer(account.token));
    expect(response.status).toBe(401);
    expect(response.body.error.details.reason).toBe("disabled");
  });

  it("returns 403 ACCOUNT_DISABLED for an inactive profile on every route", async () => {
    const account = await registeredCustomer();
    await db.firestore
      .collection(COLLECTIONS.users)
      .doc(account.uid)
      .update({ isActive: false });
    for (const call of [
      request(app).get("/api/v1/me"),
      request(app).patch("/api/v1/me").send({ expectedVersion: 1, name: "X" }),
      request(app).post("/api/v1/auth/bootstrap").send(profileBody),
      request(app).get("/api/v1/admin/customers"),
    ]) {
      const response = await call.set(bearer(account.token));
      expect(response.status).toBe(403);
      expect(response.body.error.code).toBe("ACCOUNT_DISABLED");
    }
  });
});

describe("AC-M02-01/02 own profile update", () => {
  it("updates allowlisted fields, bumps version and audits only the diff", async () => {
    const account = await registeredCustomer();
    const response = await request(app)
      .patch("/api/v1/me")
      .set(bearer(account.token))
      .send({
        expectedVersion: 1,
        name: "Budi S.",
        address: "Jl. Mawar 1",
        institution: "",
      });
    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      name: "Budi S.",
      address: "Jl. Mawar 1",
      institution: null,
      version: 2,
    });
    const stored = (
      await db.firestore.collection(COLLECTIONS.users).doc(account.uid).get()
    ).data();
    expect(stored?.nameLower).toBe("budi s.");
    const audit = (await auditRows(db, account.uid)).find(
      (row) => row.action === "profile.update",
    );
    expect(audit?.before).toEqual({
      name: "Budi Santoso",
      address: null,
      institution: "SMA 1",
    });
    expect(audit?.after).toEqual({
      name: "Budi S.",
      address: "Jl. Mawar 1",
      institution: null,
    });
    expect(audit?.before).not.toHaveProperty("email");
  });

  it("returns 409 VERSION_CONFLICT for a stale expectedVersion", async () => {
    const account = await registeredCustomer();
    await request(app)
      .patch("/api/v1/me")
      .set(bearer(account.token))
      .send({ expectedVersion: 1, name: "A" });
    const stale = await request(app)
      .patch("/api/v1/me")
      .set(bearer(account.token))
      .send({ expectedVersion: 1, name: "B" });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({
      code: "VERSION_CONFLICT",
      details: { currentVersion: 2 },
    });
  });

  it.each([
    ["role", { expectedVersion: 1, role: "ADMIN" }],
    ["isActive", { expectedVersion: 1, isActive: false }],
    ["email", { expectedVersion: 1, email: "a@b.c" }],
    ["no fields", { expectedVersion: 1 }],
    ["missing version", { name: "X" }],
    ["bad phone", { expectedVersion: 1, phone: "abc" }],
  ])("rejects %s with 422", async (_label, body) => {
    const account = await registeredCustomer();
    const response = await request(app)
      .patch("/api/v1/me")
      .set(bearer(account.token))
      .send(body);
    expect(response.status).toBe(422);
  });

  it("keeps working after a fresh sign-in token", async () => {
    const account = await registeredCustomer();
    const token = await signIn(account.email);
    const response = await request(app).get("/api/v1/me").set(bearer(token));
    expect(response.status).toBe(200);
  });
});

describe("P4 rate limit", () => {
  it("returns 429 RATE_LIMITED on the bootstrap route once the limit is hit", async () => {
    const limited = createTestApp(db, {
      windowMs: 60_000,
      globalMax: 100,
      bootstrapMax: 2,
    });
    const statuses: number[] = [];
    let last;
    for (let i = 0; i < 3; i += 1) {
      last = await request(limited)
        .post("/api/v1/auth/bootstrap")
        .send(profileBody);
      statuses.push(last.status);
    }
    expect(statuses).toEqual([401, 401, 429]);
    expect(last?.body.error.code).toBe("RATE_LIMITED");
  });
});
