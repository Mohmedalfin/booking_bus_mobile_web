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
  insertBus,
  insertPackage,
  openTestDatabase,
  type TestDatabase,
} from "./helpers.js";

let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: { token: string; uid: string };
let customer: { token: string };
beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db, undefined, () => new Date("2026-12-14T03:00:00Z"));
  const a = await signUp();
  await makeAdmin(db, a.uid, a.email);
  admin = a;
  customer = await registerCustomer(app);
});
afterAll(async () => db.close());

const busBody = {
  nama: "Jetbus 5 SHD",
  kelas: "Super Executive",
  kapasitas: 45,
  fasilitas: ["AC", "Reclining Seat"],
  tarifPerhari: 4_500_000,
};
const packageBody = {
  nama: "Study Tour Jogja",
  kategori: "Study Tour",
  rute: "Jakarta - Yogyakarta",
  deskripsi: "3 hari 2 malam",
  durasiHari: 3,
  hargaPaket: 1_550_000,
};

describe("AC-02 master data (admin)", () => {
  it("AC-02.1 CRUD bus + audit; AC-02.3 nonaktif tidak ditawarkan", async () => {
    const created = await request(app)
      .post("/api/v1/admin/buses")
      .set(bearer(admin.token))
      .send(busBody);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      nama: "Jetbus 5 SHD",
      aktif: true,
      kapasitas: 45,
    });
    const id = created.body.data.id as string;

    const patched = await request(app)
      .patch(`/api/v1/admin/buses/${id}`)
      .set(bearer(admin.token))
      .send({ tarifPerhari: 5_000_000, aktif: false });
    expect(patched.status).toBe(200);
    expect(patched.body.data).toMatchObject({
      tarifPerhari: 5_000_000,
      aktif: false,
    });
    const audits = await auditRows(db, id);
    expect(audits.map((a) => a.aksi).sort()).toEqual(["bus.buat", "bus.ubah"]);
    const ubah = audits.find((a) => a.aksi === "bus.ubah")!;
    expect(ubah.sebelum).toMatchObject({
      tarifPerhari: 4_500_000,
      aktif: true,
    });

    const filtered = await request(app)
      .get("/api/v1/admin/buses?aktif=false")
      .set(bearer(admin.token));
    expect(filtered.body.data.some((b: { id: string }) => b.id === id)).toBe(
      true,
    );
  });

  it("AC-02.2 CRUD paket; hanya yang aktif terlihat oleh customer (AC-02.3)", async () => {
    const created = await request(app)
      .post("/api/v1/admin/packages")
      .set(bearer(admin.token))
      .send(packageBody);
    expect(created.status).toBe(201);
    const id = created.body.data.id as string;
    expect(
      (
        await request(app)
          .get(`/api/v1/packages/${id}`)
          .set(bearer(customer.token))
      ).status,
    ).toBe(200);
    const list = await request(app)
      .get("/api/v1/packages?kategori=Study%20Tour")
      .set(bearer(customer.token));
    expect(list.body.data.some((p: { id: string }) => p.id === id)).toBe(true);

    await request(app)
      .patch(`/api/v1/admin/packages/${id}`)
      .set(bearer(admin.token))
      .send({ aktif: false });
    expect(
      (
        await request(app)
          .get(`/api/v1/packages/${id}`)
          .set(bearer(customer.token))
      ).status,
    ).toBe(404);
    const after = await request(app)
      .get("/api/v1/packages")
      .set(bearer(customer.token));
    expect(after.body.data.some((p: { id: string }) => p.id === id)).toBe(
      false,
    );
  });

  it("validasi: harga nol, kategori salah, field tak dikenal → 422; kategori tetap 4", async () => {
    const bad = [
      { ...packageBody, hargaPaket: 0 },
      { ...packageBody, kategori: "Wisata Lain" },
      { ...packageBody, hargaPersen: 10 },
    ];
    for (const body of bad) {
      const res = await request(app)
        .post("/api/v1/admin/packages")
        .set(bearer(admin.token))
        .send(body);
      expect(res.status).toBe(422);
    }
    const cats = await request(app)
      .get("/api/v1/categories")
      .set(bearer(customer.token));
    expect(cats.body.data).toEqual([
      "Study Tour",
      "City Tour",
      "Family Gathering",
      "Ziarah",
    ]);
  });

  it("customer tidak boleh menulis master data", async () => {
    const res = await request(app)
      .post("/api/v1/admin/buses")
      .set(bearer(customer.token))
      .send(busBody);
    expect(res.status).toBe(403);
  });

  it("BR-MST-04 kapasitas tidak boleh di bawah peserta booking aktif", async () => {
    const busId = await insertBus(db, { kapasitas: 40 });
    const packageId = await insertPackage(db);
    const booked = await request(app)
      .post("/api/v1/bookings")
      .set(bearer(customer.token))
      .send({
        packageId,
        busId,
        tanggalBerangkat: "2026-12-20",
        tanggalPulang: "2026-12-21",
        jumlahPeserta: 35,
      });
    expect(booked.status).toBe(201);
    const res = await request(app)
      .patch(`/api/v1/admin/buses/${busId}`)
      .set(bearer(admin.token))
      .send({ kapasitas: 30 });
    expect(res.status).toBe(422);
    const ok = await request(app)
      .patch(`/api/v1/admin/buses/${busId}`)
      .set(bearer(admin.token))
      .send({ kapasitas: 36 });
    expect(ok.status).toBe(200);
  });
});
