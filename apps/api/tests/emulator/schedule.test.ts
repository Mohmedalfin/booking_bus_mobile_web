import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  auditRows,
  bearer,
  createTestApp,
  makeAdmin,
  registerCustomer,
  signUp,
} from "./api-helpers.js";
import {
  busDayIds,
  insertBus,
  insertPackage,
  openTestDatabase,
  type TestDatabase,
} from "./helpers.js";

const clock = new Date("2026-12-14T03:00:00Z");
let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: { token: string };
let alice: { token: string };

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db, undefined, () => clock);
  const a = await signUp();
  await makeAdmin(db, a.uid, a.email);
  admin = a;
  alice = await registerCustomer(app, "Alice Kalender");
});
afterAll(async () => db.close());

const maint = (
  busId: string,
  mulai: string,
  selesai: string,
  keterangan = "Servis berkala",
) =>
  request(app)
    .post("/api/v1/admin/maintenance")
    .set(bearer(admin.token))
    .send({ busId, mulai, selesai, keterangan });
const book = (packageId: string, busId: string, from: string, to: string) =>
  request(app).post("/api/v1/bookings").set(bearer(alice.token)).send({
    packageId,
    busId,
    tanggalBerangkat: from,
    tanggalPulang: to,
    jumlahPeserta: 10,
  });

describe("AC-09 maintenance", () => {
  it("AC-09.1 maintenance mengunci hari bertipe Maintenance, memblokir booking & availability, ada audit", async () => {
    const busId = await insertBus(db);
    const packageId = await insertPackage(db);
    const res = await maint(busId, "2027-01-10", "2027-01-12");
    expect(res.status).toBe(201);
    expect(await busDayIds(db, busId)).toEqual([
      `${busId}_2027-01-10`,
      `${busId}_2027-01-11`,
      `${busId}_2027-01-12`,
    ]);
    expect((await auditRows(db, res.body.data.id)).map((a) => a.aksi)).toEqual([
      "maintenance.buat",
    ]);

    const blocked = await book(packageId, busId, "2027-01-12", "2027-01-13");
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("SCHEDULE_CONFLICT");
    const avail = await request(app)
      .get("/api/v1/availability")
      .query({
        packageId,
        tanggalBerangkat: "2027-01-11",
        tanggalPulang: "2027-01-11",
        jumlahPeserta: 10,
      })
      .set(bearer(alice.token));
    expect(
      avail.body.data.buses.map((b: { id: string }) => b.id),
    ).not.toContain(busId);
  });

  it("AC-09.2 maintenance bertabrakan dengan booking/maintenance lain ditolak 409 tanpa jejak parsial", async () => {
    const busId = await insertBus(db);
    const packageId = await insertPackage(db);
    expect(
      (await book(packageId, busId, "2027-02-05", "2027-02-06")).status,
    ).toBe(201);
    const clash = await maint(busId, "2027-02-04", "2027-02-05");
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe("SCHEDULE_CONFLICT");
    expect(await busDayIds(db, busId)).toHaveLength(2);
    expect((await maint(busId, "2027-02-07", "2027-02-08")).status).toBe(201);
    expect((await maint(busId, "2027-02-08", "2027-02-09")).status).toBe(409);
  });

  it("validasi: bus tak ada 404, tanggal lampau/terbalik 422, customer 403", async () => {
    const busId = await insertBus(db);
    expect((await maint("tidak-ada", "2027-03-01", "2027-03-02")).status).toBe(
      404,
    );
    expect((await maint(busId, "2026-12-01", "2026-12-02")).status).toBe(422);
    expect((await maint(busId, "2027-03-05", "2027-03-04")).status).toBe(422);
    const denied = await request(app)
      .post("/api/v1/admin/maintenance")
      .set(bearer(alice.token))
      .send({
        busId,
        mulai: "2027-03-01",
        selesai: "2027-03-02",
        keterangan: "x",
      });
    expect(denied.status).toBe(403);
  });

  it("AC-09.3 hapus maintenance hanya melepas hari miliknya", async () => {
    const busId = await insertBus(db);
    const first = await maint(busId, "2027-04-01", "2027-04-02");
    const second = await maint(busId, "2027-04-03", "2027-04-03");
    const del = await request(app)
      .delete(`/api/v1/admin/maintenance/${first.body.data.id}`)
      .set(bearer(admin.token));
    expect(del.status).toBe(204);
    expect(await busDayIds(db, busId)).toEqual([`${busId}_2027-04-03`]);
    expect(
      (await auditRows(db, first.body.data.id)).map((a) => a.aksi).sort(),
    ).toEqual(["maintenance.buat", "maintenance.hapus"]);
    expect(
      (
        await request(app)
          .delete(`/api/v1/admin/maintenance/${first.body.data.id}`)
          .set(bearer(admin.token))
      ).status,
    ).toBe(404);
    const list = await request(app)
      .get(`/api/v1/admin/maintenance?busId=${busId}`)
      .set(bearer(admin.token));
    expect(list.body.data.map((m: { id: string }) => m.id)).toEqual([
      second.body.data.id,
    ]);
  });
});

describe("AC-08 kalender armada", () => {
  it("AC-08.1 kalender bulanan: Tersedia / Terbooking (dengan detail) / Maintenance, konsisten dengan busDays", async () => {
    const busId = await insertBus(db);
    const packageId = await insertPackage(db);
    const booked = await book(packageId, busId, "2027-05-10", "2027-05-12");
    expect(booked.status).toBe(201);
    await maint(busId, "2027-05-20", "2027-05-21", "Ganti ban");

    const res = await request(app)
      .get("/api/v1/admin/calendar")
      .query({ busId, bulan: "2027-05" })
      .set(bearer(admin.token));
    expect(res.status).toBe(200);
    const { days } = res.body.data;
    expect(days).toHaveLength(31);
    const byDate = Object.fromEntries(
      days.map((d: { tanggal: string }) => [d.tanggal, d]),
    );
    expect(byDate["2027-05-09"].status).toBe("Tersedia");
    expect(byDate["2027-05-10"]).toMatchObject({
      status: "Terbooking",
      kodeBooking: booked.body.data.kodeBooking,
      namaCustomer: "Alice Kalender",
      statusBooking: "Pending",
    });
    expect(byDate["2027-05-12"].status).toBe("Terbooking");
    expect(byDate["2027-05-13"].status).toBe("Tersedia");
    expect(byDate["2027-05-20"]).toMatchObject({
      status: "Maintenance",
      keterangan: "Ganti ban",
    });

    // Dibatalkan → kembali Tersedia
    await request(app)
      .post(`/api/v1/bookings/${booked.body.data.id}/cancel`)
      .set(bearer(alice.token))
      .send({});
    const after = await request(app)
      .get("/api/v1/admin/calendar")
      .query({ busId, bulan: "2027-05" })
      .set(bearer(admin.token));
    expect(
      after.body.data.days.find(
        (d: { tanggal: string }) => d.tanggal === "2027-05-10",
      ).status,
    ).toBe("Tersedia");
  });

  it("validasi bulan/bus; Februari 28 hari; Desember 31 hari", async () => {
    const busId = await insertBus(db);
    const get = (q: Record<string, string>) =>
      request(app)
        .get("/api/v1/admin/calendar")
        .query(q)
        .set(bearer(admin.token));
    expect((await get({ busId, bulan: "2027-13" })).status).toBe(422);
    expect((await get({ busId: "tidak-ada", bulan: "2027-05" })).status).toBe(
      404,
    );
    expect(
      (await get({ busId, bulan: "2027-02" })).body.data.days,
    ).toHaveLength(28);
    expect(
      (await get({ busId, bulan: "2026-12" })).body.data.days,
    ).toHaveLength(31);
  });
});
