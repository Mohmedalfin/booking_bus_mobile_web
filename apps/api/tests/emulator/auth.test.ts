import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bearer,
  createTestApp,
  forgeToken,
  makeAdmin,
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

const profile = {
  nama: "Budi Santoso",
  noHp: "0812-3456-7890",
  instansi: "SMA 1",
};

describe("AC-01 akun dan role", () => {
  it("AC-01.1 bootstrap membuat profil customer, role tidak dapat dipilih klien", async () => {
    const account = await signUp();
    const created = await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send(profile);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      uid: account.uid,
      email: account.email,
      nama: "Budi Santoso",
      noHp: "+6281234567890",
      role: "customer",
      aktif: true,
      version: 1,
    });
    const again = await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send(profile);
    expect(again.status).toBe(200);
    const forged = await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer((await signUp()).token))
      .send({ ...profile, role: "admin" });
    expect(forged.status).toBe(422);
  });

  it("AC-01.2 token tidak valid ditolak 401 dan profil belum dibuat 403", async () => {
    expect((await request(app).get("/api/v1/me")).status).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/v1/me")
          .set(bearer(forgeToken({ uid: "x", aud: "proyek-lain" })))
      ).status,
    ).toBe(401);
    const bare = await signUp();
    const res = await request(app).get("/api/v1/me").set(bearer(bare.token));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("PROFILE_NOT_PROVISIONED");
  });

  it("GET/PATCH /me memakai expectedVersion", async () => {
    const account = await signUp();
    await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(account.token))
      .send(profile);
    const patched = await request(app)
      .patch("/api/v1/me")
      .set(bearer(account.token))
      .send({ expectedVersion: 1, nama: "Budi S." });
    expect(patched.status).toBe(200);
    expect(patched.body.data).toMatchObject({ nama: "Budi S.", version: 2 });
    const stale = await request(app)
      .patch("/api/v1/me")
      .set(bearer(account.token))
      .send({ expectedVersion: 1, nama: "Lain" });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("VERSION_CONFLICT");
    const role = await request(app)
      .patch("/api/v1/me")
      .set(bearer(account.token))
      .send({ expectedVersion: 2, role: "admin" });
    expect(role.status).toBe(422);
  });

  it("AC-01.3 customer ditolak 403 pada endpoint admin; admin ditolak pada rute customer", async () => {
    const customer = await signUp();
    await request(app)
      .post("/api/v1/auth/bootstrap")
      .set(bearer(customer.token))
      .send(profile);
    const denied = await request(app)
      .get("/api/v1/admin/buses")
      .set(bearer(customer.token));
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("FORBIDDEN");

    const admin = await signUp();
    await makeAdmin(db, admin.uid, admin.email);
    expect(
      (await request(app).get("/api/v1/admin/buses").set(bearer(admin.token)))
        .status,
    ).toBe(200);
    expect(
      (await request(app).get("/api/v1/bookings").set(bearer(admin.token)))
        .status,
    ).toBe(403);
  });
});
