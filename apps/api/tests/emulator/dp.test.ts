import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMemoryProofStorage } from "../../src/integrations/storage/proof-storage.js";
import { dpDitawarkan, hitungDp } from "../../src/domain/dp.js";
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

const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4,
]);
const JOB_SECRET = "rahasia-job-uji-1234567890";

// 14 Des 2026 10:00 WIB; DP 30%, pelunasan paling lambat H-7.
let clock = new Date("2026-12-14T03:00:00Z");
let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let admin: { token: string; uid: string };
let alice: { token: string; uid: string };

beforeAll(async () => {
  db = openTestDatabase();
  app = createTestApp(
    db,
    undefined,
    () => clock,
    {
      maxRentalDays: 14,
      paymentDeadlineHours: 24,
      enableDp: true,
      dpPercent: 30,
      pelunasanLeadDays: 7,
    },
    {
      payments: { storage: createMemoryProofStorage(), enableDp: true },
      jobSecret: JOB_SECRET,
    },
  );
  const a = await signUp();
  await makeAdmin(db, a.uid, a.email);
  admin = a;
  alice = await registerCustomer(app, "Alice");
});
afterAll(async () => db.close());

// 1.000.000 × 20 + 2.000.000 × 3 = 26.000.000 → DP 30% = 7.800.000
async function newBooking(tanggalBerangkat: string, tanggalPulang: string) {
  const packageId = await insertPackage(db, { hargaPaket: 1_000_000 });
  const busId = await insertBus(db, { tarifPerhari: 2_000_000 });
  const res = await request(app)
    .post("/api/v1/bookings")
    .set(bearer(alice.token))
    .send({
      packageId,
      busId,
      tanggalBerangkat,
      tanggalPulang,
      jumlahPeserta: 20,
    });
  expect(res.status).toBe(201);
  return { id: res.body.data.id as string, busId, body: res.body.data };
}
const far = () => newBooking("2026-12-25", "2026-12-27");

const upload = (
  bookingId: string,
  fields: Record<string, string> = {},
  token = alice.token,
) => {
  let req = request(app)
    .post(`/api/v1/bookings/${bookingId}/payments`)
    .set(bearer(token));
  for (const [k, v] of Object.entries({ metode: "Transfer", ...fields }))
    req = req.field(k, v);
  return req.attach("file", PNG, {
    filename: "bukti.png",
    contentType: "image/png",
  });
};
const decide = (paymentId: string, action: "approve" | "reject") =>
  request(app)
    .post(`/api/v1/admin/payments/${paymentId}/${action}`)
    .set(bearer(admin.token))
    .send(action === "reject" ? { catatan: "Nominal tidak sesuai" } : {});
const booking = async (id: string) =>
  (
    await request(app)
      .get(`/api/v1/admin/bookings/${id}`)
      .set(bearer(admin.token))
  ).body.data;
const runJob = () =>
  request(app)
    .post("/api/v1/internal/jobs/expire-pending")
    .set("x-job-secret", JOB_SECRET);

describe("fungsi DP (unit)", () => {
  it("hitungDp membulatkan ke atas dan tidak melebihi total", () => {
    expect(hitungDp(26_000_000, 30)).toBe(7_800_000);
    expect(hitungDp(1_000_001, 30)).toBe(300_001);
    expect(hitungDp(100, 99)).toBe(99);
  });
  it("dpDitawarkan: berangkat harus lebih jauh dari H-7", () => {
    expect(dpDitawarkan("2026-12-14", "2026-12-22", 7)).toBe(true);
    expect(dpDitawarkan("2026-12-14", "2026-12-21", 7)).toBe(false);
    expect(dpDitawarkan("2026-12-14", "2026-12-20", 7)).toBe(false);
  });
});

describe("skema DP: tawaran dan pembayaran", () => {
  it("booking jauh: nominalDp dihitung server dan batas pelunasan H-7 akhir hari WIB", async () => {
    const b = await far();
    expect(b.body.nominalDp).toBe(7_800_000);
    // H-7 dari 25 Des = 18 Des 23:59:59.999 WIB
    expect(b.body.batasPelunasan).toBe("2026-12-18T16:59:59.999Z");
    expect(b.body.status).toBe("Pending");
  });

  it("booking mendadak (kurang dari H-7): DP tidak ditawarkan dan ditolak, wajib lunas", async () => {
    const b = await newBooking("2026-12-20", "2026-12-21");
    expect(b.body.nominalDp).toBeNull();
    expect(b.body.batasPelunasan).toBeNull();
    const res = await upload(b.id, { jenis: "DP" });
    expect(res.status).toBe(422);
    const full = await upload(b.id);
    expect(full.status).toBe(201);
    expect(full.body.data.jenis).toBe("Pelunasan");
  });

  it("nominal tidak boleh dikirim klien (DP maupun pelunasan)", async () => {
    const b = await far();
    expect((await upload(b.id, { jenis: "DP", nominal: "1000" })).status).toBe(
      422,
    );
    expect((await upload(b.id, { nominal: "1000" })).status).toBe(422);
  });

  it("alur penuh: DP → DP Dibayar (bus tetap terkunci) → pelunasan sisa → Lunas", async () => {
    const b = await far();
    const dp = await upload(b.id, { jenis: "DP" });
    expect(dp.status).toBe(201);
    expect(dp.body.data).toMatchObject({
      jenis: "DP",
      nominal: 7_800_000,
      status: "Menunggu",
    });

    const ok = await decide(dp.body.data.id, "approve");
    expect(ok.status).toBe(200);
    let cur = await booking(b.id);
    expect(cur).toMatchObject({
      status: "DP Dibayar",
      totalDibayar: 7_800_000,
      sisaTagihan: 18_200_000,
    });
    expect(await busDayIds(db, b.busId)).toHaveLength(3);

    // DP kedua ditolak; customer tidak bisa membatalkan sendiri setelah DP.
    expect((await upload(b.id, { jenis: "DP" })).status).toBe(409);
    const own = await request(app)
      .post(`/api/v1/bookings/${b.id}/cancel`)
      .set(bearer(alice.token))
      .send({});
    expect(own.status).toBe(409);

    const rest = await upload(b.id);
    expect(rest.status).toBe(201);
    expect(rest.body.data).toMatchObject({
      jenis: "Pelunasan",
      nominal: 18_200_000,
    });
    expect((await decide(rest.body.data.id, "approve")).status).toBe(200);
    cur = await booking(b.id);
    expect(cur).toMatchObject({
      status: "Lunas",
      totalDibayar: 26_000_000,
      sisaTagihan: 0,
    });
    const audit = await auditRows(db, b.id);
    expect(audit.map((a) => a.aksi)).toEqual(
      expect.arrayContaining(["booking.dp-dibayar", "booking.lunas"]),
    );
  });

  it("DP ditolak: booking tetap Pending dan customer dapat mengunggah ulang", async () => {
    const b = await far();
    const dp = await upload(b.id, { jenis: "DP" });
    expect((await decide(dp.body.data.id, "reject")).status).toBe(200);
    expect((await booking(b.id)).status).toBe("Pending");
    expect((await upload(b.id, { jenis: "DP" })).status).toBe(201);
  });

  it("DP Dibayar tidak bisa ditandai Selesai", async () => {
    const b = await far();
    const dp = await upload(b.id, { jenis: "DP" });
    await decide(dp.body.data.id, "approve");
    const res = await request(app)
      .post(`/api/v1/admin/bookings/${b.id}/complete`)
      .set(bearer(admin.token))
      .send({});
    expect(res.status).toBe(409);
  });

  it("DP disetujui setelah H-7 lewat: pelunasan diberi tenggang 24 jam", async () => {
    clock = new Date("2026-12-14T03:00:00Z");
    const b = await newBooking("2026-12-22", "2026-12-23"); // H-7 = 15 Des
    const dp = await upload(b.id, { jenis: "DP" });
    clock = new Date("2026-12-16T03:00:00Z"); // 16 Des 10:00 WIB, lewat H-7
    await decide(dp.body.data.id, "approve");
    const cur = await booking(b.id);
    expect(cur.status).toBe("DP Dibayar");
    expect(cur.batasPelunasan).toBe("2026-12-17T03:00:00.000Z");
    clock = new Date("2026-12-14T03:00:00Z");
  });
});

describe("skema DP: batas pelunasan dan pembatalan", () => {
  it("lewat batas pelunasan: pelunasan ditolak dan job membatalkan, DP hangus, bus bebas", async () => {
    clock = new Date("2026-12-14T03:00:00Z");
    const b = await far();
    const dp = await upload(b.id, { jenis: "DP" });
    await decide(dp.body.data.id, "approve");

    clock = new Date("2026-12-18T10:00:00Z"); // 18 Des 17:00 WIB, masih sebelum batas
    expect((await runJob()).status).toBe(200);
    expect((await booking(b.id)).status).toBe("DP Dibayar");

    clock = new Date("2026-12-18T17:00:00Z"); // 19 Des 00:00 WIB, lewat batas
    expect((await upload(b.id)).status).toBe(409);
    const job = await runJob();
    expect(job.status).toBe(200);
    expect(job.body.data.dibatalkan).toBeGreaterThanOrEqual(1);
    const cur = await booking(b.id);
    expect(cur).toMatchObject({
      status: "Dibatalkan",
      dibatalkanOleh: "system",
      alasanBatal: "Melewati batas pelunasan",
      danaPembatalan: "HANGUS",
      totalDibayar: 7_800_000,
    });
    expect(await busDayIds(db, b.busId)).toHaveLength(0);
    clock = new Date("2026-12-14T03:00:00Z");
  });

  it("bukti pelunasan yang sedang menunggu mencegah pembatalan otomatis", async () => {
    clock = new Date("2026-12-14T03:00:00Z");
    const b = await far();
    await decide((await upload(b.id, { jenis: "DP" })).body.data.id, "approve");
    clock = new Date("2026-12-18T10:00:00Z");
    expect((await upload(b.id)).status).toBe(201);
    clock = new Date("2026-12-18T17:00:00Z");
    await runJob();
    expect((await booking(b.id)).status).toBe("DP Dibayar");
    clock = new Date("2026-12-14T03:00:00Z");
  });

  it("admin membatalkan DP Dibayar: alasan wajib; dana dikembalikan manual", async () => {
    const b = await far();
    await decide((await upload(b.id, { jenis: "DP" })).body.data.id, "approve");
    const cancel = (body: object) =>
      request(app)
        .post(`/api/v1/admin/bookings/${b.id}/cancel`)
        .set(bearer(admin.token))
        .send(body);
    expect((await cancel({})).status).toBe(422);
    const res = await cancel({ alasan: "Armada rusak mendadak" });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: "Dibatalkan",
      dibatalkanOleh: "admin",
      danaPembatalan: "DIKEMBALIKAN_MANUAL",
    });
    expect(await busDayIds(db, b.busId)).toHaveLength(0);
  });
});
