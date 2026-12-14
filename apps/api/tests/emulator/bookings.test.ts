import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTIONS } from "../../src/db/collections.js";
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

// Jam server tetap: 14 Des 2026 10:00 WIB.
let clock = new Date("2026-12-14T03:00:00Z");
let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: { token: string };
let alice: { token: string; uid: string };
let bob: { token: string };

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(db, undefined, () => clock);
  const a = await signUp();
  await makeAdmin(db, a.uid, a.email);
  admin = a;
  alice = await registerCustomer(app, "Alice");
  bob = await registerCustomer(app, "Bob");
});
afterAll(async () => db.close());

const trip = (overrides: Record<string, unknown> = {}) => ({
  tanggalBerangkat: "2026-12-20",
  tanggalPulang: "2026-12-22",
  jumlahPeserta: 20,
  ...overrides,
});
const book = (
  token: string,
  packageId: string,
  busId: string,
  overrides: Record<string, unknown> = {},
) =>
  request(app)
    .post("/api/v1/bookings")
    .set(bearer(token))
    .send({ packageId, busId, ...trip(overrides) });

describe("F-03/04/05 ketersediaan, harga, booking", () => {
  it("AC-03.1/03.2 availability hanya menampilkan bus aktif, cukup kapasitas, dan kosong", async () => {
    const packageId = await insertPackage(db);
    const ok = await insertBus(db, { nama: "Bus OK", tarifPerhari: 3_000_000 });
    const small = await insertBus(db, { nama: "Bus Kecil", kapasitas: 10 });
    const off = await insertBus(db, { nama: "Bus Nonaktif", aktif: false });
    const taken = await insertBus(db, { nama: "Bus Terisi" });
    expect(
      (
        await book(alice.token, packageId, taken, {
          tanggalBerangkat: "2026-12-22",
          tanggalPulang: "2026-12-23",
        })
      ).status,
    ).toBe(201);

    const res = await request(app)
      .get("/api/v1/availability")
      .query({
        packageId,
        tanggalBerangkat: "2026-12-20",
        tanggalPulang: "2026-12-22",
        jumlahPeserta: 20,
      })
      .set(bearer(bob.token));
    expect(res.status).toBe(200);
    const ids = res.body.data.buses.map((b: { id: string }) => b.id);
    expect(ids).toContain(ok);
    expect(ids).not.toContain(small);
    expect(ids).not.toContain(off);
    expect(ids).not.toContain(taken);
    expect(res.body.data.jumlahHari).toBe(3);
    const row = res.body.data.buses.find((b: { id: string }) => b.id === ok);
    // 1.500.000 × 20 + 3.000.000 × 3
    expect(row.rincianHarga.totalHarga).toBe(39_000_000);
  });

  it("availability tanpa jumlahPeserta: semua bus kosong tampil, tanpa harga (peserta diisi di Form Booking)", async () => {
    const packageId = await insertPackage(db);
    const big = await insertBus(db, { nama: "Bus Besar", kapasitas: 50 });
    const small = await insertBus(db, { nama: "Bus Kecil", kapasitas: 10 });
    const res = await request(app)
      .get("/api/v1/availability")
      .query({
        packageId,
        tanggalBerangkat: "2026-12-20",
        tanggalPulang: "2026-12-22",
      })
      .set(bearer(bob.token));
    expect(res.status).toBe(200);
    const rows = res.body.data.buses as {
      id: string;
      rincianHarga?: unknown;
    }[];
    expect(rows.map((b) => b.id)).toEqual(expect.arrayContaining([big, small]));
    expect(rows.every((b) => b.rincianHarga === undefined)).toBe(true);
  });

  it("AC-05.1/05.2 quote memakai hitungHarga dan melaporkan ketersediaan", async () => {
    const packageId = await insertPackage(db, { hargaPaket: 1_550_000 });
    const busId = await insertBus(db, { tarifPerhari: 4_500_000 });
    const res = await request(app)
      .post("/api/v1/pricing/quote")
      .set(bearer(alice.token))
      .send({ packageId, busId, ...trip() });
    expect(res.status).toBe(200);
    expect(res.body.data.tersedia).toBe(true);
    expect(res.body.data.rincianHarga).toMatchObject({
      subtotalPaket: 31_000_000,
      subtotalBus: 13_500_000,
      totalHarga: 44_500_000,
      jumlahHari: 3,
    });
  });

  it("AC-03.3 booking valid: Pending, kode BK-XXXXXX, busDays terkunci, audit", async () => {
    const packageId = await insertPackage(db, { hargaPaket: 1_000_000 });
    const busId = await insertBus(db, { tarifPerhari: 2_000_000 });
    const res = await book(alice.token, packageId, busId, {
      expectedTotal: 26_000_000,
      catatan: "Tolong tepat waktu",
    });
    expect(res.status).toBe(201);
    const data = res.body.data;
    expect(data.kodeBooking).toMatch(/^BK-[0-9A-HJKMNP-TV-Z]{6}$/);
    expect(data).toMatchObject({
      status: "Pending",
      userId: alice.uid,
      totalHarga: 26_000_000,
      totalDibayar: 0,
      sisaTagihan: 26_000_000,
      jumlahHari: 3,
      catatan: "Tolong tepat waktu",
    });
    // BR-STS-04: batas bayar = dibuat + 24 jam (konfigurasi default)
    expect(new Date(data.batasBayar).getTime() - clock.getTime()).toBe(
      24 * 3_600_000,
    );
    expect(await busDayIds(db, busId)).toEqual([
      `${busId}_2026-12-20`,
      `${busId}_2026-12-21`,
      `${busId}_2026-12-22`,
    ]);
    const audit = await auditRows(db, data.id);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({
      aksi: "booking.buat",
      aktorRole: "customer",
      aktorUid: alice.uid,
    });
    const code = await db.firestore
      .collection(COLLECTIONS.bookingCodes)
      .doc(data.kodeBooking)
      .get();
    expect(code.get("bookingId")).toBe(data.id);
  });

  it("AC-05.3 snapshot rincianHarga tidak berubah saat master berubah", async () => {
    const packageId = await insertPackage(db, { hargaPaket: 1_000_000 });
    const busId = await insertBus(db, { tarifPerhari: 2_000_000 });
    const created = await book(alice.token, packageId, busId);
    const id = created.body.data.id as string;
    await request(app)
      .patch(`/api/v1/admin/buses/${busId}`)
      .set(bearer(admin.token))
      .send({ tarifPerhari: 9_000_000 });
    await db.firestore
      .collection(COLLECTIONS.packages)
      .doc(packageId)
      .update({ hargaPaket: 5_000_000 });
    const res = await request(app)
      .get(`/api/v1/bookings/${id}`)
      .set(bearer(alice.token));
    expect(res.body.data.totalHarga).toBe(26_000_000);
    expect(res.body.data.rincianHarga).toMatchObject({
      tarifPerhari: 2_000_000,
      hargaPaket: 1_000_000,
    });
  });

  it("BR-PRC-06 harga pratinjau berbeda → 409 PRICE_CHANGED tanpa menyimpan apa pun", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    const res = await book(alice.token, packageId, busId, { expectedTotal: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PRICE_CHANGED");
    expect(await busDayIds(db, busId)).toEqual([]);
  });

  it("AC-03.6 validasi tanggal dan peserta → 422", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db, { kapasitas: 30 });
    const cases = [
      { tanggalBerangkat: "2026-12-13" },
      { tanggalBerangkat: "2026-12-25", tanggalPulang: "2026-12-24" },
      { tanggalBerangkat: "2026-12-20", tanggalPulang: "2027-01-10" },
      { jumlahPeserta: 31 },
      { jumlahPeserta: 0 },
      { tanggalBerangkat: "2026-02-30" },
    ];
    for (const overrides of cases) {
      const res = await book(alice.token, packageId, busId, overrides);
      expect(res.status, JSON.stringify(overrides)).toBe(422);
    }
    expect(await busDayIds(db, busId)).toEqual([]);
  });

  it("booking pada paket/bus nonaktif atau tak ada ditolak", async () => {
    const goodBus = await insertBus(db);
    const goodPkg = await insertPackage(db);
    expect(
      (
        await book(
          alice.token,
          await insertPackage(db, { aktif: false }),
          goodBus,
        )
      ).status,
    ).toBe(409);
    expect(
      (await book(alice.token, goodPkg, await insertBus(db, { aktif: false })))
        .status,
    ).toBe(409);
    expect((await book(alice.token, "tidak-ada", goodBus)).status).toBe(404);
  });
});

describe("F-04 anti double booking (NF-02)", () => {
  it("AC-03.4 tumpang tindih sebagian ditolak 409 SCHEDULE_CONFLICT dan atomik", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    expect((await book(alice.token, packageId, busId)).status).toBe(201); // 20–22
    const clash = await book(bob.token, packageId, busId, {
      tanggalBerangkat: "2026-12-22",
      tanggalPulang: "2026-12-24",
    });
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe("SCHEDULE_CONFLICT");
    // Hari 23–24 tidak boleh ikut terkunci (tidak ada penulisan parsial).
    expect(await busDayIds(db, busId)).toHaveLength(3);
    // Hari berikutnya tersedia (BR-SCH-07: tanpa buffer).
    expect(
      (
        await book(bob.token, packageId, busId, {
          tanggalBerangkat: "2026-12-23",
          tanggalPulang: "2026-12-24",
        })
      ).status,
    ).toBe(201);
  });

  it("AC-03.5 sepuluh permintaan bersamaan pada bus/hari sama: tepat satu berhasil", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    const results = await Promise.all(
      Array.from({ length: 10 }, (_unused, i) =>
        book(i % 2 === 0 ? alice.token : bob.token, packageId, busId, {
          jumlahPeserta: 10 + i,
        }),
      ),
    );
    const statuses = results.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(9);
    expect(await busDayIds(db, busId)).toHaveLength(3);
    const winner = results.find((r) => r.status === 201)!.body.data
      .id as string;
    const bookings = await db.firestore
      .collection(COLLECTIONS.bookings)
      .where("busId", "==", busId)
      .get();
    expect(bookings.docs.map((d) => d.id)).toEqual([winner]);
  });

  it("rentang berbeda pada bus sama berjalan paralel tanpa saling menolak", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    const ranges = [
      ["2026-12-20", "2026-12-21"],
      ["2026-12-22", "2026-12-23"],
      ["2026-12-24", "2026-12-25"],
    ];
    const results = await Promise.all(
      ranges.map(([a, b]) =>
        book(alice.token, packageId, busId, {
          tanggalBerangkat: a,
          tanggalPulang: b,
        }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(await busDayIds(db, busId)).toHaveLength(6);
  });
});

describe("F-07 status, pembatalan, kepemilikan", () => {
  it("AC-07.3 customer membatalkan Pending → hari dilepas, bus bisa dipesan lagi, audit", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    const created = await book(alice.token, packageId, busId);
    const id = created.body.data.id as string;
    const cancelled = await request(app)
      .post(`/api/v1/bookings/${id}/cancel`)
      .set(bearer(alice.token))
      .send({ alasan: "Jadwal sekolah berubah" });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.data).toMatchObject({
      status: "Dibatalkan",
      dibatalkanOleh: "customer",
      alasanBatal: "Jadwal sekolah berubah",
    });
    expect(await busDayIds(db, busId)).toEqual([]);
    expect((await book(bob.token, packageId, busId)).status).toBe(201);
    const audit = (await auditRows(db, id)).find(
      (a) => a.aksi === "booking.batal",
    )!;
    expect(audit).toMatchObject({
      sebelum: { status: "Pending" },
      sesudah: { status: "Dibatalkan", totalDibayar: 0 },
    });
  });

  it("AC-07.1 pembatalan kedua → 409 INVALID_TRANSITION; hari booking lain tidak ikut terhapus", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    const first = (await book(alice.token, packageId, busId)).body.data
      .id as string;
    await request(app)
      .post(`/api/v1/bookings/${first}/cancel`)
      .set(bearer(alice.token))
      .send({});
    const second = (await book(bob.token, packageId, busId)).body.data
      .id as string;
    const again = await request(app)
      .post(`/api/v1/bookings/${first}/cancel`)
      .set(bearer(alice.token))
      .send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("INVALID_TRANSITION");
    expect(await busDayIds(db, busId)).toHaveLength(3);
    const still = await request(app)
      .get(`/api/v1/bookings/${second}`)
      .set(bearer(bob.token));
    expect(still.body.data.status).toBe("Pending");
  });

  it("BR-ACC-01 customer lain tidak melihat/membatalkan booking (404); admin bisa melihat semua", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    const id = (await book(alice.token, packageId, busId)).body.data
      .id as string;
    expect(
      (await request(app).get(`/api/v1/bookings/${id}`).set(bearer(bob.token)))
        .status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/bookings/${id}/cancel`)
          .set(bearer(bob.token))
          .send({})
      ).status,
    ).toBe(404);
    const adminView = await request(app)
      .get(`/api/v1/admin/bookings/${id}`)
      .set(bearer(admin.token));
    expect(adminView.status).toBe(200);
    expect(typeof adminView.body.data.namaCustomer).toBe("string");
    expect(adminView.body.data.namaCustomer.length).toBeGreaterThan(0);
    const adminList = await request(app)
      .get("/api/v1/admin/bookings")
      .query({ limit: 50 })
      .set(bearer(admin.token));
    expect(
      adminList.body.data.find((b: { id: string }) => b.id === id).namaCustomer,
    ).toBe(adminView.body.data.namaCustomer);
    const mine = await request(app)
      .get("/api/v1/bookings")
      .set(bearer(bob.token));
    expect(mine.body.data.some((b: { id: string }) => b.id === id)).toBe(false);
  });

  it("BR-STS-03/AC-07.2 Lunas: customer tidak boleh batal; admin wajib beri alasan; Selesai hanya setelah pulang", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    const id = (await book(alice.token, packageId, busId)).body.data
      .id as string;
    // Fixture: Lunas hanya dapat dicapai lewat verifikasi bayar (R2); di sini ditulis langsung.
    await db.firestore
      .collection(COLLECTIONS.bookings)
      .doc(id)
      .update({ status: "Lunas", totalDibayar: 39_000_000 });

    const byCustomer = await request(app)
      .post(`/api/v1/bookings/${id}/cancel`)
      .set(bearer(alice.token))
      .send({ alasan: "batal saja" });
    expect(byCustomer.status).toBe(409);
    const noReason = await request(app)
      .post(`/api/v1/admin/bookings/${id}/cancel`)
      .set(bearer(admin.token))
      .send({});
    expect(noReason.status).toBe(422);
    const early = await request(app)
      .post(`/api/v1/admin/bookings/${id}/complete`)
      .set(bearer(admin.token));
    expect(early.status).toBe(409);

    clock = new Date("2026-12-23T03:00:00Z"); // 23 Des WIB: sudah lewat 22 Des
    try {
      const done = await request(app)
        .post(`/api/v1/admin/bookings/${id}/complete`)
        .set(bearer(admin.token));
      expect(done.status).toBe(200);
      expect(done.body.data.status).toBe("Selesai");
      expect(await busDayIds(db, busId)).toHaveLength(3); // riwayat dipertahankan
      const cancelDone = await request(app)
        .post(`/api/v1/admin/bookings/${id}/cancel`)
        .set(bearer(admin.token))
        .send({ alasan: "salah klik" });
      expect(cancelDone.status).toBe(409);
    } finally {
      clock = new Date("2026-12-14T03:00:00Z");
    }
  });

  it("admin membatalkan Lunas dengan alasan: hari dilepas dan jumlah terbayar tercatat di audit (BR-PAY-09)", async () => {
    const packageId = await insertPackage(db);
    const busId = await insertBus(db);
    const id = (await book(alice.token, packageId, busId)).body.data
      .id as string;
    await db.firestore
      .collection(COLLECTIONS.bookings)
      .doc(id)
      .update({ status: "Lunas", totalDibayar: 39_000_000 });
    const res = await request(app)
      .post(`/api/v1/admin/bookings/${id}/cancel`)
      .set(bearer(admin.token))
      .send({ alasan: "Bus rusak, dana dikembalikan manual" });
    expect(res.status).toBe(200);
    expect(res.body.data.dibatalkanOleh).toBe("admin");
    expect(await busDayIds(db, busId)).toEqual([]);
    const audit = (await auditRows(db, id)).find(
      (a) => a.aksi === "booking.batal",
    )!;
    expect(audit.sesudah).toMatchObject({
      status: "Dibatalkan",
      totalDibayar: 39_000_000,
    });
    expect(audit.aktorRole).toBe("admin");
  });

  it("daftar booking dipaginasi dan dapat difilter status", async () => {
    const packageId = await insertPackage(db);
    const carol = await registerCustomer(app, "Carol");
    for (let i = 0; i < 3; i += 1) {
      const busId = await insertBus(db);
      clock = new Date(clock.getTime() + 1000);
      expect((await book(carol.token, packageId, busId)).status).toBe(201);
    }
    const page1 = await request(app)
      .get("/api/v1/bookings?limit=2")
      .set(bearer(carol.token));
    expect(page1.body.data).toHaveLength(2);
    expect(page1.body.meta.nextCursor).toBeTruthy();
    const page2 = await request(app)
      .get(`/api/v1/bookings?limit=2&cursor=${page1.body.meta.nextCursor}`)
      .set(bearer(carol.token));
    expect(page2.body.data).toHaveLength(1);
    expect(page2.body.meta.nextCursor).toBeNull();
    const none = await request(app)
      .get("/api/v1/bookings?status=Lunas")
      .set(bearer(carol.token));
    expect(none.body.data).toHaveLength(0);
    const adminList = await request(app)
      .get("/api/v1/admin/bookings?status=Pending&limit=5")
      .set(bearer(admin.token));
    expect(adminList.status).toBe(200);
    expect(
      adminList.body.data.every(
        (b: { status: string }) => b.status === "Pending",
      ),
    ).toBe(true);
  });
});
