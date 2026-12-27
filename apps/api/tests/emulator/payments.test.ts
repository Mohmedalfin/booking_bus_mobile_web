import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLLECTIONS } from "../../src/db/collections.js";
import {
  createFileProofStorage,
  createMemoryProofStorage,
} from "../../src/integrations/storage/proof-storage.js";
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
const PDF = Buffer.from("%PDF-1.4\n%mock");
const JOB_SECRET = "rahasia-job-uji-1234567890";

const clock = new Date("2026-12-14T03:00:00Z");
let db: TestDatabase;
let app: ReturnType<typeof createTestApp>;
let storage: ReturnType<typeof createMemoryProofStorage>;
let proofDir: string | null = null;

/** PROOF_STORAGE_KIND=file menjalankan seluruh suite pada penyimpanan disk (mode hybrid Spark). */
function createStorage(): ReturnType<typeof createMemoryProofStorage> {
  if (process.env.PROOF_STORAGE_KIND !== "file")
    return createMemoryProofStorage();
  const dir = mkdtempSync(path.join(tmpdir(), "proofs-"));
  proofDir = dir;
  const files = (sub: string): string[] =>
    readdirSync(path.join(dir, sub), { withFileTypes: true }).flatMap((e) =>
      e.isDirectory()
        ? files(path.join(sub, e.name))
        : e.name.endsWith(".type")
          ? []
          : [path.posix.join(...sub.split(path.sep), e.name)],
    );
  return {
    ...createFileProofStorage(dir),
    keys: () => {
      try {
        return files("");
      } catch {
        return [];
      }
    },
  };
}
let admin: { token: string; uid: string };
let alice: { token: string; uid: string };
let bob: { token: string };

beforeAll(async () => {
  db = openTestDatabase();
  storage = createStorage();
  app = createTestApp(db, undefined, () => clock, undefined, {
    payments: { storage, enableDp: true },
    jobSecret: JOB_SECRET,
  });
  const a = await signUp();
  await makeAdmin(db, a.uid, a.email);
  admin = a;
  alice = await registerCustomer(app, "Alice");
  bob = await registerCustomer(app, "Bob");
});
afterAll(async () => {
  await db.close();
  if (proofDir) rmSync(proofDir, { recursive: true, force: true });
});

async function newBooking(
  token = alice.token,
  tanggalBerangkat = "2026-12-20",
) {
  const packageId = await insertPackage(db, { hargaPaket: 1_000_000 });
  const busId = await insertBus(db, { tarifPerhari: 2_000_000 });
  const res = await request(app)
    .post("/api/v1/bookings")
    .set(bearer(token))
    .send({
      packageId,
      busId,
      tanggalBerangkat,
      tanggalPulang: "2026-12-22",
      jumlahPeserta: 20,
    });
  expect(res.status).toBe(201);
  return {
    id: res.body.data.id as string,
    busId,
    total: res.body.data.totalHarga as number,
  };
}

const upload = (
  token: string,
  bookingId: string,
  opts: { file?: Buffer; type?: string; fields?: Record<string, string> } = {},
) => {
  let req = request(app)
    .post(`/api/v1/bookings/${bookingId}/payments`)
    .set(bearer(token));
  for (const [k, v] of Object.entries({ metode: "Transfer", ...opts.fields }))
    req = req.field(k, v);
  return req.attach("file", opts.file ?? PNG, {
    filename: "bukti.png",
    contentType: opts.type ?? "image/png",
  });
};
const getBooking = async (id: string) =>
  (
    await request(app)
      .get(`/api/v1/admin/bookings/${id}`)
      .set(bearer(admin.token))
  ).body.data;

describe("AC-06 pembayaran", () => {
  it("AC-06.1 info bayar: kosong dulu, lalu Transfer/QRIS/Cash dari pengaturan admin", async () => {
    const before = await request(app)
      .get("/api/v1/payment-instructions")
      .set(bearer(alice.token));
    expect(before.status).toBe(200);
    expect(before.body.data.transfer).toBeDefined();
    const saved = await request(app)
      .put("/api/v1/admin/payment-instructions")
      .set(bearer(admin.token))
      .send({
        transfer: [
          {
            bank: "BCA",
            noRekening: "1234567890",
            atasNama: "PO Mahendra (DEMO)",
          },
        ],
        qris: { imageKey: "asset:qris-demo.png", label: "QRIS DEMO" },
        cash: { keterangan: "Bayar tunai di kantor" },
      });
    expect(saved.status).toBe(200);
    const res = await request(app)
      .get("/api/v1/payment-instructions")
      .set(bearer(alice.token));
    expect(res.body.data).toMatchObject({
      transfer: [{ bank: "BCA", noRekening: "1234567890" }],
      qris: { label: "QRIS DEMO" },
      cash: { keterangan: "Bayar tunai di kantor" },
    });
    const denied = await request(app)
      .put("/api/v1/admin/payment-instructions")
      .set(bearer(alice.token))
      .send({});
    expect(denied.status).toBe(403);
  });

  it("AC-06.2 unggah bukti → payment Menunggu; nominal = sisa tagihan; audit; bukti tersimpan privat", async () => {
    const b = await newBooking();
    const res = await upload(alice.token, b.id);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      bookingId: b.id,
      jenis: "Pelunasan",
      nominal: b.total,
      metode: "Transfer",
      status: "Menunggu",
    });
    expect(storage.keys().some((k) => k.startsWith(`payments/${b.id}/`))).toBe(
      true,
    );
    expect((await getBooking(b.id)).status).toBe("Pending");
    expect((await auditRows(db, res.body.data.id)).map((a) => a.aksi)).toEqual([
      "pembayaran.unggah",
    ]);
    // Pemilik dan admin dapat mengunduh bukti; customer lain tidak.
    const mine = await request(app)
      .get(`/api/v1/payments/${res.body.data.id}/proof`)
      .set(bearer(alice.token));
    expect(mine.status).toBe(200);
    expect(mine.headers["content-type"]).toContain("image/png");
    expect(mine.headers["x-content-type-options"]).toBe("nosniff");
    expect(
      (
        await request(app)
          .get(`/api/v1/payments/${res.body.data.id}/proof`)
          .set(bearer(bob.token))
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/admin/payments/${res.body.data.id}/proof`)
          .set(bearer(admin.token))
      ).status,
    ).toBe(200);
  });

  it("validasi unggah: tipe/ukuran/metode/jenis, booking orang lain, DP tanpa nominal klien", async () => {
    const b = await newBooking();
    expect(
      (
        await upload(alice.token, b.id, {
          file: Buffer.from("bukan gambar"),
          type: "image/png",
        })
      ).status,
    ).toBe(422);
    expect(
      (await upload(alice.token, b.id, { file: PNG, type: "application/pdf" }))
        .status,
    ).toBe(422);
    expect(
      (
        await upload(alice.token, b.id, {
          file: Buffer.alloc(5 * 1024 * 1024 + 1, 0x25),
          type: "application/pdf",
        })
      ).status,
    ).toBe(413);
    expect(
      (await upload(alice.token, b.id, { fields: { metode: "Cash" } })).status,
    ).toBe(422);
    expect(
      (
        await upload(alice.token, b.id, {
          fields: { jenis: "DP", nominal: "100000" },
        })
      ).status,
    ).toBe(422);
    expect(
      (await upload(alice.token, b.id, { fields: { nominal: "5" } })).status,
    ).toBe(422);
    expect((await upload(bob.token, b.id)).status).toBe(404);
    const noFile = await request(app)
      .post(`/api/v1/bookings/${b.id}/payments`)
      .set(bearer(alice.token))
      .field("metode", "Transfer");
    expect(noFile.status).toBe(422);
    expect(
      storage.keys().filter((k) => k.startsWith(`payments/${b.id}/`)),
    ).toHaveLength(0);
    expect(
      (
        await upload(alice.token, b.id, {
          file: PDF,
          type: "application/pdf",
          fields: { metode: "QRIS" },
        })
      ).status,
    ).toBe(201);
  });

  it("BR-PAY-03 hanya satu bukti Menunggu; unggah bersamaan hanya satu yang lolos dan tanpa berkas yatim", async () => {
    const b = await newBooking();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => upload(alice.token, b.id)),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(
      results
        .filter((r) => r.status === 409)
        .every((r) => r.body.error.code === "PAYMENT_PENDING_EXISTS"),
    ).toBe(true);
    expect(
      storage.keys().filter((k) => k.startsWith(`payments/${b.id}/`)),
    ).toHaveLength(1);
    const rows = await db.firestore
      .collection(COLLECTIONS.payments)
      .where("bookingId", "==", b.id)
      .get();
    expect(rows.size).toBe(1);
  });

  it("AC-06.3 admin menyetujui → Diterima, totalDibayar, booking Lunas, audit; idempoten", async () => {
    const b = await newBooking();
    const paymentId = (await upload(alice.token, b.id)).body.data.id as string;
    const queue = await request(app)
      .get("/api/v1/admin/payments?status=Menunggu&limit=50")
      .set(bearer(admin.token));
    const row = queue.body.data.find((p: { id: string }) => p.id === paymentId);
    expect(row).toMatchObject({ namaCustomer: "Alice", status: "Menunggu" });
    expect(row.kodeBooking).toMatch(/^BK-/);

    const ok = await request(app)
      .post(`/api/v1/admin/payments/${paymentId}/approve`)
      .set(bearer(admin.token));
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({
      status: "Diterima",
      diverifikasiOleh: admin.uid,
      statusBooking: "Lunas",
    });
    const booking = await getBooking(b.id);
    expect(booking).toMatchObject({
      status: "Lunas",
      totalDibayar: b.total,
      sisaTagihan: 0,
    });
    expect(await busDayIds(db, b.busId)).toHaveLength(3);
    const audits = (await auditRows(db, b.id)).map((a) => a.aksi).sort();
    expect(audits).toEqual(["booking.buat", "booking.lunas"]);

    // AC-06.5 verifikasi ganda tidak menggandakan total
    const twice = await request(app)
      .post(`/api/v1/admin/payments/${paymentId}/approve`)
      .set(bearer(admin.token));
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe("PAYMENT_ALREADY_DECIDED");
    expect((await getBooking(b.id)).totalDibayar).toBe(b.total);

    // Booking Lunas tidak menerima bukti baru
    expect((await upload(alice.token, b.id)).status).toBe(409);
    const list = await request(app)
      .get(`/api/v1/bookings/${b.id}/payments`)
      .set(bearer(alice.token));
    expect(list.body.data).toHaveLength(1);
  });

  it("persetujuan bersamaan: tepat satu menang dan total tidak ganda", async () => {
    const b = await newBooking();
    const paymentId = (await upload(alice.token, b.id)).body.data.id as string;
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        request(app)
          .post(`/api/v1/admin/payments/${paymentId}/approve`)
          .set(bearer(admin.token)),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect((await getBooking(b.id)).totalDibayar).toBe(b.total);
  });

  it("AC-06.4 tolak wajib catatan; customer melihat catatan dan unggah ulang sampai Lunas", async () => {
    const b = await newBooking();
    const first = (await upload(alice.token, b.id)).body.data.id as string;
    const noNote = await request(app)
      .post(`/api/v1/admin/payments/${first}/reject`)
      .set(bearer(admin.token))
      .send({});
    expect(noNote.status).toBe(422);
    const rejected = await request(app)
      .post(`/api/v1/admin/payments/${first}/reject`)
      .set(bearer(admin.token))
      .send({ catatan: "Nominal tidak sesuai" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data).toMatchObject({
      status: "Ditolak",
      catatanAdmin: "Nominal tidak sesuai",
    });
    expect((await getBooking(b.id)).status).toBe("Pending");
    const seen = await request(app)
      .get(`/api/v1/bookings/${b.id}/payments`)
      .set(bearer(alice.token));
    expect(seen.body.data[0].catatanAdmin).toBe("Nominal tidak sesuai");
    const again = await request(app)
      .post(`/api/v1/admin/payments/${first}/reject`)
      .set(bearer(admin.token))
      .send({ catatan: "lagi" });
    expect(again.status).toBe(409);

    const second = (await upload(alice.token, b.id)).body.data.id as string;
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/payments/${second}/approve`)
          .set(bearer(admin.token))
      ).status,
    ).toBe(200);
    expect((await getBooking(b.id)).status).toBe("Lunas");
    const rejectAudit = (await auditRows(db, first)).find(
      (a) => a.aksi === "pembayaran.tolak",
    )!;
    expect(rejectAudit.catatan).toBe("Nominal tidak sesuai");
  });

  it("BR-PAY-07 pembayaran terlambat: booking Dibatalkan tidak hidup lagi; admin menolak manual", async () => {
    const b = await newBooking();
    const paymentId = (await upload(alice.token, b.id)).body.data.id as string;
    const cancel = await request(app)
      .post(`/api/v1/admin/bookings/${b.id}/cancel`)
      .set(bearer(admin.token))
      .send({});
    expect(cancel.status).toBe(200);
    const approve = await request(app)
      .post(`/api/v1/admin/payments/${paymentId}/approve`)
      .set(bearer(admin.token));
    expect(approve.status).toBe(409);
    expect(approve.body.error.code).toBe("INVALID_TRANSITION");
    expect(await busDayIds(db, b.busId)).toHaveLength(0);
    expect((await getBooking(b.id)).status).toBe("Dibatalkan");
    const reject = await request(app)
      .post(`/api/v1/admin/payments/${paymentId}/reject`)
      .set(bearer(admin.token))
      .send({ catatan: "Booking dibatalkan; dana dikembalikan manual" });
    expect(reject.status).toBe(200);
    expect((await upload(alice.token, b.id)).status).toBe(409);
  });

  it("race batal vs verifikasi: hasil konsisten (Lunas+hari terkunci, atau Dibatalkan+hari bebas)", async () => {
    for (let i = 0; i < 3; i += 1) {
      const b = await newBooking();
      const paymentId = (await upload(alice.token, b.id)).body.data
        .id as string;
      const [approve, cancel] = await Promise.all([
        request(app)
          .post(`/api/v1/admin/payments/${paymentId}/approve`)
          .set(bearer(admin.token)),
        request(app)
          .post(`/api/v1/bookings/${b.id}/cancel`)
          .set(bearer(alice.token))
          .send({}),
      ]);
      const booking = await getBooking(b.id);
      const days = await busDayIds(db, b.busId);
      if (booking.status === "Lunas") {
        expect(approve.status).toBe(200);
        expect(cancel.status).toBe(409);
        expect(days).toHaveLength(3);
      } else {
        expect(booking.status).toBe("Dibatalkan");
        expect(cancel.status).toBe(200);
        expect(approve.status).toBe(409);
        expect(days).toHaveLength(0);
      }
    }
  });

  it("customer tidak boleh memakai endpoint verifikasi admin", async () => {
    const b = await newBooking();
    const paymentId = (await upload(alice.token, b.id)).body.data.id as string;
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/payments/${paymentId}/approve`)
          .set(bearer(alice.token))
      ).status,
    ).toBe(403);
  });
});

describe("AC-07.4 penjadwal expire-pending", () => {
  const run = (secret?: string) => {
    const req = request(app).post("/api/v1/internal/jobs/expire-pending");
    return secret ? req.set("x-job-secret", secret) : req;
  };

  it("menolak tanpa/dengan rahasia salah", async () => {
    expect((await run()).status).toBe(403);
    expect((await run("salah-salah-salah-salah")).status).toBe(403);
  });

  it("membatalkan Pending lewat batas, melewati yang punya bukti Menunggu, idempoten", async () => {
    const expired = await newBooking();
    const withProof = await newBooking();
    const fresh = await newBooking();
    await upload(alice.token, withProof.id);
    const bookings = db.firestore.collection(COLLECTIONS.bookings);
    const past = new Date(clock.getTime() - 60_000);
    await bookings.doc(expired.id).update({ batasBayar: past });
    await bookings.doc(withProof.id).update({ batasBayar: past });

    const first = await run(JOB_SECRET);
    expect(first.status).toBe(200);
    expect(first.body.data.dibatalkan).toBeGreaterThanOrEqual(1);
    expect(first.body.data.gagal).toBe(0);

    const cancelled = await getBooking(expired.id);
    expect(cancelled).toMatchObject({
      status: "Dibatalkan",
      dibatalkanOleh: "system",
    });
    expect(await busDayIds(db, expired.busId)).toHaveLength(0);
    expect((await getBooking(withProof.id)).status).toBe("Pending");
    expect((await getBooking(fresh.id)).status).toBe("Pending");
    const audit = (await auditRows(db, expired.id)).find(
      (a) => a.aksi === "booking.batal",
    )!;
    expect(audit).toMatchObject({ aktorRole: "system", aktorUid: null });

    const second = await run(JOB_SECRET);
    expect(second.body.data.dibatalkan).toBe(0);
  });
});
