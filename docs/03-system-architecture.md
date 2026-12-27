# 03 — System Architecture & Technical Design

Versi 1.0.0-draft · 14 Desember 2026. Pemilik skema Firestore, transaksi, API, Rules, job.

## 1. Stack

| Lapisan | Pilihan |
| ------- | ------- |
| Customer | Flutter (Android; web hanya untuk uji black-box) |
| Admin | Flutter Web |
| API | Express 5 + TypeScript + firebase-admin + Zod (modular monolith) |
| Auth | Firebase Authentication (email/sandi) + custom claim `role`; App Check pada staging/prod |
| Data | Cloud Firestore |
| File | Firebase Storage (bukti bayar, foto, QRIS) |
| Job | Cloud Function/Scheduler memanggil use case `expirePending`; lokal: skrip/endpoint internal |
| Dokumen | PDF (invoice, laporan), Excel (laporan) dibuat server |
| Klien API | paket Dart bersama `packages/mahendra_api` |

Dependency baru butuh alasan dan persetujuan. Tidak ada gateway pembayaran.

## 2. Topologi

```
Flutter Customer ─┐                      ┌─ Firebase Auth (+App Check)
                  ├─ HTTPS /api/v1 ─ Express ─┼─ Firestore (transaksi)
Flutter Admin Web ┘   (Bearer ID token)       └─ Storage
Cloud Scheduler ── expirePending ───────────────┘
```

Klien hanya berbicara ke API (kecuali login ke Firebase Auth). Security Rules sebagai
pertahanan berlapis: klien tidak memiliki akses tulis ke koleksi bisnis.

## 3. Struktur kode (target)

```
apps/api/src/
  app.ts, config/, middleware/ (auth, role, error, requestId)
  modules/{auth,users,packages,buses,bookings,payments,maintenance,schedule,reports,settings}/
        route → controller → service → repository(bila perlu)
  domain/{pricing.ts, bookingStatus.ts, dates.ts}   # fungsi murni, diuji unit
  db/ (firestore client, schemas Zod, collection names)
```

## 4. Skema Firestore

Nama field mengikuti laporan (camelCase Indonesia). Nominal `int` rupiah. Tanggal bisnis
`string YYYY-MM-DD`; timestamp `Timestamp`. Semua dokumen: `dibuatPada`, `diubahPada`.

**users/{uid}**: `uid, nama, email, noHp, instansi, alamat, role('customer'|'admin')`.

**packages/{packageId}**: `nama, kategori, rute, deskripsi, durasiHari, hargaPaket, aktif, fotoKey`.

**buses/{busId}**: `nama, kelas, kapasitas, fasilitas[], tarifPerhari, aktif, fotoKey`.

**bookings/{bookingId}**: `kodeBooking('BK-XXXXXX'), userId, packageId, busId, tanggalBerangkat, tanggalPulang, jumlahHari, jumlahPeserta, titikJemput, tujuan, catatan, rincianHarga{…BR-PRC-05}, totalHarga, totalDibayar, pembayaranMenungguId, status, batasBayar(Timestamp), alasanBatal, dibatalkanOleh`.

**payments/{paymentId}**: `bookingId, userId, jenis, nominal, metode, buktiPath, status, catatanAdmin, diverifikasiOleh, diverifikasiPada`.

**maintenance/{maintenanceId}**: `busId, mulai, selesai, keterangan, dibuatOleh`.

**busDays/{busId}_{YYYY-MM-DD}**: `busId, tanggal, tipe('Booking'|'Maintenance'), bookingId|maintenanceId`.

**bookingCodes/{kode}**: `bookingId` — menjamin kode unik (dibuat dalam transaksi booking).

**auditLogs/{id}**: lihat BR-AUD-01.

**settings/paymentInstructions**: `transfer[{bank, noRekening, atasNama}]`, `qris{imageKey,label}`, `cash{keterangan}`.

### Indeks (dirancang di R1, dideploy hanya dengan persetujuan)
bookings: `userId + dibuatPada desc`, `status + dibuatPada desc`, `busId + tanggalBerangkat`;
payments: `status + dibuatPada`, `bookingId + dibuatPada`; busDays: `busId + tanggal` (range);
packages: `kategori + aktif`.

## 5. Transaksi booking (anti double booking)

`createBooking(uid, {packageId, busId, tanggalBerangkat, tanggalPulang, jumlahPeserta, …})`:

1. Validasi input (Zod) dan tanggal (BR-TIME).
2. `db.runTransaction`:
   1. Baca `packages/{id}`, `buses/{id}`, pastikan `aktif`, kapasitas.
   2. Baca **semua** `busDays/{busId}_{tanggal}` rentang (`tx.getAll`). Bila ada yang ada → lempar `SCHEDULE_CONFLICT`.
   3. `hitungHarga` → bandingkan dengan pratinjau (opsional `expectedTotal`) → `PRICE_CHANGED`.
   4. Buat `kodeBooking` acak; `tx.create(bookingCodes/{kode})` (gagal bila ada → ulang di luar tx, maks 5×).
   5. `tx.create` booking (`Pending`, `batasBayar`), semua `busDays`, audit.
3. Dokumen `busDays` ber-ID deterministik sehingga dua transaksi bersamaan pada hari yang sama
   berkontensi pada dokumen yang sama; Firestore mengulang/menggagalkan salah satunya.
4. Tidak ada I/O eksternal (file/HTTP) di dalam callback transaksi (retry).

Transisi status (verifikasi, batal, selesai) juga transaksi: baca booking (+payment) → validasi BR-STS →
tulis perubahan + hapus `busDays` bila batal + audit.

Maintenance: transaksi baca hari rentang → bila ada → 409; tulis `maintenance` + `busDays`.

## 6. Kontrak HTTP (`/api/v1`)

Envelope sukses `{data, meta?}`; error `{error:{code,message,details?}}`. Validasi 422; konflik 409; auth 401/403.
Header `Authorization: Bearer <ID token>`; tulis sensitif menerima `Idempotency-Key` (opsional MVP).

| Area | Endpoint | Akses |
| ---- | -------- | ----- |
| Auth/Profil | `POST /auth/register`, `GET/PATCH /me` | publik / user |
| Katalog | `GET /categories`, `GET /packages?kategori=`, `GET /packages/:id` | user |
| Ketersediaan | `GET /availability?packageId&tanggalBerangkat&tanggalPulang[&jumlahPeserta]` → bus tersedia; `jumlahPeserta` opsional (tanpa itu: tanpa filter kapasitas dan tanpa harga; peserta diisi di Form Booking, harga dari `/pricing/quote`) | user |
| Harga | `POST /pricing/quote` | user |
| Booking | `POST /bookings`, `GET /bookings` (milik), `GET /bookings/:id`, `POST /bookings/:id/cancel` | customer |
| Pembayaran | `GET /payment-instructions`, `POST /bookings/:id/payments` (multipart: `file`, `metode`), `GET /bookings/:id/payments`, `GET /payments/:id/proof` | customer |
| Invoice | `GET /bookings/:id/invoice.pdf`, `GET /admin/bookings/:id/invoice.pdf` | pemilik / admin |
| Admin master | `GET/POST/PATCH /admin/buses`, `/admin/packages`; `GET /admin/customers(?cari&limit&offset)`, `GET/PATCH /admin/customers/:id` (PATCH `{aktif}`); `GET /admin/dashboard` | admin |
| Admin booking | `GET /admin/bookings`, `POST /admin/bookings/:id/cancel`, `/complete` | admin |
| Admin payment | `GET /admin/payments?status=`, `POST /admin/payments/:id/approve`, `/reject` | admin |
| Jadwal | `GET /admin/calendar?busId&bulan=YYYY-MM`, `GET/POST /admin/maintenance`, `DELETE /admin/maintenance/:id` | admin |
| Laporan | `GET /admin/reports/summary?from&to`, `/admin/reports/export.pdf|xlsx?from&to&jenis=booking|pendapatan` | admin |
| Pengaturan | `GET/PUT /admin/payment-instructions` (gambar QRIS dirujuk lewat `imageKey`) | admin |
| Job | `POST /internal/jobs/expire-pending` (header `x-job-secret` = `JOB_SECRET`; nonaktif bila kosong) | scheduler |
| Ops | `GET /health/live`, `/health/ready` | publik |

Detail request/response didokumentasikan sebagai `docs/api/*.http` per fase.

## 7. Auth, Rules, file

- Registrasi: server membuat user Auth + dokumen `users` (role `customer`); claim `role` diset server.
- Admin: skrip `provision:admin` (claim + dokumen). Middleware memeriksa ID token, `role`, dan dokumen aktif.
- **firestore.rules**: `users/{uid}` read oleh pemilik; selain itu semua koleksi `read, write: false` untuk klien
  (admin SDK mengabaikan Rules). Rules diuji emulator (NF-01).
- **storage.rules**: seluruh akses klien ditolak; unggah/unduh bukti via API (dialirkan server, tanpa URL publik).
- App Check dipaksakan di API pada staging/prod (header `X-Firebase-AppCheck`); mati di emulator. Rate limit per IP/UID pada login-related dan upload.
- Log tidak memuat token, kata sandi, PII berlebih.

## 8. Job

`expirePending` (tiap 15 menit): cari `Pending` dengan `batasBayar < now`, batalkan yang tidak punya payment `Menunggu`
lewat use case batal yang sama (sistem sebagai aktor), idempoten.

## 9. Environment dan pengujian

- Env: `FIREBASE_MODE=emulator|cloud`, `GCLOUD_PROJECT`, `CORS_ORIGINS`, `PAYMENT_DEADLINE_HOURS`, `EXPIRE_JOB_INTERVAL_MINUTES` (0 = mati; timer dalam API), `MAX_RENTAL_DAYS`, `ENABLE_DP` (default true), `DP_PERCENT` (30), `FULL_PAYMENT_LEAD_DAYS` (7). Booking menyimpan `nominalDp`, `batasPelunasan`; upload bukti memakai `jenis` (DP|Pelunasan) tanpa `nominal`; job `expire-pending` juga membatalkan `DP Dibayar` lewat `batasPelunasan`; indeks status+`batasPelunasan`. `.env.example` placeholder saja.
- Emulator Auth+Firestore(+Storage) project `demo-mahendra-booking`; seed demo hanya emulator.
- Uji: unit (`domain/*`), integrasi emulator (transaksi, konkurensi, Rules), klien Dart, black-box Playwright 20 TC.
- Uji wajib konkurensi: N submit paralel pada bus/hari sama → tepat 1 berhasil; rollback tidak meninggalkan `busDays` yatim; batal melepas hari; verifikasi ganda idempoten.
- Staging nyata dan deploy Rules/index hanya dengan persetujuan terpisah.

## 10. Pemakaian ulang dari 0.3.1

Dipakai ulang: konfigurasi Firebase/emulator, middleware (auth, error, requestId), envelope, harness black-box,
tema/komponen Flutter, paket `mahendra_api` (model diganti). Diganti: skema, layanan booking/harga/pembayaran,
seed. Dilepas: Midtrans, policy versi, hold, invoice DP/saldo, biaya tambahan.
