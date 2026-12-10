import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  assertProvisionAllowed,
  provisionAdmin,
} from "../../scripts/provision-admin.js";
import { COLLECTIONS } from "../../src/db/collections.js";
import {
  auditRows,
  bearer,
  createTestApp,
  insertCustomer,
  signUp,
} from "./api-helpers.js";
import { openTestDatabase, type TestDatabase } from "./helpers.js";

let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let adminToken: string;
let customerToken: string;
// A run-unique prefix isolates this suite from data left by earlier runs.
const tag = `zq${randomUUID().slice(0, 8)}`;
const fixtures: string[] = [];

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db);
  const admin = await signUp();
  await provisionAdmin(db.firestore, db.auth, {
    email: admin.email,
    now: new Date(),
  });
  adminToken = admin.token;
  const customer = await signUp();
  await request(app)
    .post("/api/v1/auth/bootstrap")
    .set(bearer(customer.token))
    .send({ name: "Customer Biasa", phone: "081200000001" });
  customerToken = customer.token;
  for (let i = 1; i <= 5; i += 1) {
    fixtures.push(
      await insertCustomer(db, {
        name: `${tag} Pelanggan ${i}`,
        email: `${tag}.${i}@sekolah.test`,
        phone: `+62813${tag.length}${String(Date.now()).slice(-6)}${i}`,
      }),
    );
  }
});
afterAll(async () => db.close());

const list = (query: Record<string, string | number>, token = adminToken) =>
  request(app).get("/api/v1/admin/customers").query(query).set(bearer(token));

describe("AC-M01-05 / AC-M11-01 RBAC", () => {
  it("forbids customers from admin routes", async () => {
    const response = await list({}, customerToken);
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
    const detail = await request(app)
      .get(`/api/v1/admin/customers/${fixtures[0]}`)
      .set(bearer(customerToken));
    expect(detail.status).toBe(403);
  });

  it("requires authentication", async () => {
    expect((await request(app).get("/api/v1/admin/customers")).status).toBe(
      401,
    );
  });
});

describe("AC-M02-03 admin customer search", () => {
  it("pages through a name prefix with a stable cursor", async () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page += 1) {
      const response = await list({
        q: tag.toUpperCase(),
        limit: 2,
        ...(cursor ? { cursor } : {}),
      });
      expect(response.status).toBe(200);
      seen.push(
        ...response.body.data.items.map((item: { uid: string }) => item.uid),
      );
      cursor = response.body.meta.nextCursor ?? undefined;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    expect(seen).toEqual([...fixtures]);
  });

  it("searches by email prefix and exact phone", async () => {
    const byEmail = await list({ q: `${tag}.3@` });
    expect(byEmail.body.data.items.map((i: { uid: string }) => i.uid)).toEqual([
      fixtures[2],
    ]);
    const stored = (
      await db.firestore.collection(COLLECTIONS.users).doc(fixtures[3]).get()
    ).get("phone") as string;
    const local = `0${stored.slice(3)}`;
    const byPhone = await list({ q: local });
    expect(byPhone.body.data.items.map((i: { uid: string }) => i.uid)).toEqual([
      fixtures[3],
    ]);
    expect(byPhone.body.data.items[0]).toEqual({
      uid: fixtures[3],
      name: `${tag} Pelanggan 4`,
      email: `${tag}.4@sekolah.test`,
      phone: stored,
      institution: null,
      isActive: true,
      createdAt: "2026-12-01T00:00:00.000Z",
    });
  });

  it.each([
    ["limit too large", { limit: 51 }],
    ["limit zero", { limit: 0 }],
    ["unknown param", { role: "ADMIN" }],
    ["tampered cursor", { cursor: "bm90LWEtY3Vyc29y" }],
  ])("rejects %s with 422", async (_label, query) => {
    expect((await list(query)).status).toBe(422);
  });

  it("rejects a cursor reused with a different query", async () => {
    const first = await list({ q: tag, limit: 1 });
    const response = await list({
      q: `${tag} pelanggan 9`,
      limit: 1,
      cursor: first.body.meta.nextCursor,
    });
    expect(response.status).toBe(422);
  });

  it("returns detail for a customer and 404 for unknown or admin UIDs", async () => {
    const ok = await request(app)
      .get(`/api/v1/admin/customers/${fixtures[0]}`)
      .set(bearer(adminToken));
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({
      uid: fixtures[0],
      role: "CUSTOMER",
      version: 1,
    });
    const missing = await request(app)
      .get("/api/v1/admin/customers/does-not-exist")
      .set(bearer(adminToken));
    expect(missing.status).toBe(404);
    const me = await request(app).get("/api/v1/me").set(bearer(adminToken));
    const adminUid = me.body.data.uid as string;
    expect(
      (
        await request(app)
          .get(`/api/v1/admin/customers/${adminUid}`)
          .set(bearer(adminToken))
      ).status,
    ).toBe(404);
  });
});

describe("Admin provisioning (BR-ID-02)", () => {
  it("fails safely for an unknown email and never creates an account", async () => {
    const email = `ghost-${randomUUID()}@test.local`;
    await expect(
      provisionAdmin(db.firestore, db.auth, { email, now: new Date() }),
    ).rejects.toThrow(/belum ada/);
    await expect(db.auth.getUserByEmail(email)).rejects.toMatchObject({
      code: "auth/user-not-found",
    });
  });

  it("is idempotent and audited", async () => {
    const account = await signUp();
    const first = await provisionAdmin(db.firestore, db.auth, {
      email: account.email,
      now: new Date(),
    });
    const second = await provisionAdmin(db.firestore, db.auth, {
      email: account.email,
      now: new Date(),
    });
    expect([first.status, second.status]).toEqual(["created", "unchanged"]);
    const audits = (await auditRows(db, account.uid)).filter(
      (row) => row.action === "admin.provision",
    );
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({
      source: "SYSTEM",
      actorUid: null,
      after: { role: "ADMIN", isActive: true },
    });
  });

  it("promotes an existing customer and lets the new admin in", async () => {
    const account = await signUp();
    await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send({ name: "Calon Admin", phone: "081299999999" });
    expect((await list({}, account.token)).status).toBe(403);
    const result = await provisionAdmin(db.firestore, db.auth, {
      email: account.email,
      now: new Date(),
    });
    expect(result.status).toBe("promoted");
    expect((await list({ limit: 1 }, account.token)).status).toBe(200);
  });

  it("refuses cloud mode without the exact project confirmation", () => {
    const env = {
      FIREBASE_MODE: "cloud",
      FIREBASE_PROJECT_ID: "mahendra-booking-dev",
    };
    expect(() => assertProvisionAllowed(env, undefined)).toThrow(
      /CONFIRM_PROVISION_ADMIN/,
    );
    expect(() => assertProvisionAllowed(env, "other-project")).toThrow();
    expect(() =>
      assertProvisionAllowed(env, "mahendra-booking-dev"),
    ).not.toThrow();
    expect(() =>
      assertProvisionAllowed({ ...env, FIREBASE_MODE: "emulator" }, undefined),
    ).not.toThrow();
  });
});
