import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bearer,
  createTestApp,
  makeAdmin,
  registerCustomer,
  signUp,
} from "./api-helpers.js";
import {
  insertBus,
  insertPackage,
  openTestDatabase,
  type TestDatabase,
} from "./helpers.js";

let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: { token: string };

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db, undefined, () => new Date("2026-12-14T03:00:00Z"));
  const a = await signUp();
  await makeAdmin(db, a.uid, a.email);
  admin = a;
});
afterAll(async () => db.close());

describe("AC-02.4 kelola customer", () => {
  it("daftar + cari + detail dengan riwayat booking; customer tidak boleh akses", async () => {
    const unik = `Zulkarnain${Date.now()}`;
    const cust = await registerCustomer(app, unik);
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    const booked = await request(app)
      .post("/api/v1/bookings")
      .set(bearer(cust.token))
      .send({
        packageId,
        busId,
        tanggalBerangkat: "2027-06-01",
        tanggalPulang: "2027-06-02",
        jumlahPeserta: 5,
      });
    expect(booked.status).toBe(201);

    const list = await request(app)
      .get(`/api/v1/admin/customers?cari=${unik.toLowerCase()}`)
      .set(bearer(admin.token));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({
      nama: unik,
      role: "customer",
      uid: cust.uid,
    });
    expect(list.body.meta.total).toBe(1);

    const detail = await request(app)
      .get(`/api/v1/admin/customers/${cust.uid}`)
      .set(bearer(admin.token));
    expect(detail.body.data.nama).toBe(unik);
    expect(
      detail.body.data.riwayatBooking.map((b: { id: string }) => b.id),
    ).toEqual([booked.body.data.id]);

    expect(
      (
        await request(app)
          .get("/api/v1/admin/customers")
          .set(bearer(cust.token))
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .get(`/api/v1/admin/customers/${admin.token}`)
          .set(bearer(admin.token))
      ).status,
    ).toBe(404);
  });

  it("nonaktifkan customer → ditolak ACCOUNT_DISABLED; aktifkan kembali", async () => {
    const cust = await registerCustomer(app, "Dina Nonaktif");
    const off = await request(app)
      .patch(`/api/v1/admin/customers/${cust.uid}`)
      .set(bearer(admin.token))
      .send({ aktif: false });
    expect(off.status).toBe(200);
    const blocked = await request(app)
      .get("/api/v1/bookings")
      .set(bearer(cust.token));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("ACCOUNT_DISABLED");
    await request(app)
      .patch(`/api/v1/admin/customers/${cust.uid}`)
      .set(bearer(admin.token))
      .send({ aktif: true });
    expect(
      (await request(app).get("/api/v1/bookings").set(bearer(cust.token)))
        .status,
    ).toBe(200);
  });

  it("pagination daftar customer", async () => {
    await registerCustomer(app, "Paging Satu");
    await registerCustomer(app, "Paging Dua");
    const page1 = await request(app)
      .get("/api/v1/admin/customers?cari=paging&limit=1")
      .set(bearer(admin.token));
    expect(page1.body.data).toHaveLength(1);
    expect(page1.body.meta.nextOffset).toBe(1);
    const page2 = await request(app)
      .get("/api/v1/admin/customers?cari=paging&limit=1&offset=1")
      .set(bearer(admin.token));
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.data[0].uid).not.toBe(page1.body.data[0].uid);
  });
});
