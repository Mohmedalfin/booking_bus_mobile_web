# 04 — Development Roadmap (Rebuild dari Laporan)

Versi 1.0.0-draft · 14 Desember 2026. Urutan **backend-first**; approval developer di tiap gerbang.
Status fase: `NOT_RUN` / `IN_PROGRESS` / `PASS` / `BLOCKED`.

## 1. Prinsip

- Satu fase = satu rencana singkat → approval → eksekusi → bukti → review → commit/push.
- Backend per fase selesai dengan kontrak `.http` dan uji API nyata (emulator) sebelum klien.
- Status dilaporkan "backend PASS, klien NOT_RUN" sampai klien teruji.
- Tag Git `legacy-v0.3.1` dibuat sebelum R1 sebagai titik kembali.

## 2. Fase

| Fase | Isi | Gate (bukti) |
| ---- | --- | ------------ |
| **R0** Dokumen | Arsipkan 0.3.1; tulis 00–05 v1.0 | Developer menyetujui dokumen |
| **R1** Backend inti | Skema Zod/koleksi, `domain/pricing`, `dates`, status machine; auth+profil; master bus/paket; ketersediaan; quote; `createBooking` + `busDays`; batal; audit; Rules; seed demo baru | Unit pricing/status; emulator: AC-01, 02, 03, 05, 07.1/07.3/07.5; konkurensi N=10; Rules |
| **R2** Pembayaran | Info bayar, upload bukti (Storage emulator), approve/reject idempoten, auto-Lunas, `expirePending`, race batal/verifikasi | Emulator AC-06, AC-07.4; TC 13–16 |
| **R3** Admin backend | Kalender, maintenance, customer admin, invoice PDF, laporan PDF/Excel, dashboard stat | Emulator AC-08, 09, 10; TC 17–20 |
| **R4** Klien API + UI customer | Paket Dart model baru; layar customer sesuai 01 §3 (tema gelap-emas, tanggal dulu) | widget test + black-box customer |
| **R5** UI admin | Login, Dashboard, Booking+verifikasi, Bus, Paket, Customer, Kalender, Maintenance, Laporan, Pengaturan | widget test + black-box admin |
| **R6** Verifikasi total | 20 TC black-box E2E, regresi, audit keamanan, Android build uji | Laporan bukti, status per AC |
| R7 (opsional, izin terpisah) | Staging Firebase: deploy Rules/index, Storage, App Check, Scheduler | Bukti staging |

Dependensi: R1 → R2 → R3 → R4/R5 → R6. R4 dapat mulai setelah R2.

## 3. Rencana R1 (ringkas, diajukan setelah R0 disetujui)

1. Tag `legacy-v0.3.1`; pindahkan kode modul lama yang diganti (tanpa hapus massal) ke jalur yang jelas atau hapus hanya dengan izin.
2. Skema Zod koleksi §03.4, nama koleksi konstan.
3. Domain murni + unit test (pricing, status, tanggal WIB).
4. Modul users/auth, packages, buses, availability, quote, bookings.
5. Firestore rules + uji emulator.
6. Seed demo (4 kategori, paket per orang, 5 bus, foto lama dipakai ulang).
7. Dokumen `.http` R1.

Risiko: seed/test lama tidak kompatibel (ditulis ulang); perbedaan nama field Indonesia vs English
di klien (model Dart diganti di R4).

## 4. Definition of Done per fase

Lint, typecheck, build, test relevan PASS dengan bukti perintah nyata; AC fase tercatat PASS/FAIL/BLOCKED/NOT_RUN;
tidak ada rahasia dalam diff; dokumen pemilik diperbarui bila kontrak berubah; catatan fase di §5.

## 5. Log fase dan handover

| Fase | Status | Catatan |
| ---- | ------ | ------- |
| R0 | PASS | Dokumen v1.0 disetujui developer 14 Des 2026 (commit ff44e67) |
| R1 | backend PASS, klien NOT_RUN | Lihat §6 |
| R2 | backend PASS, klien NOT_RUN | Lihat §7 |
| R3 | backend PASS, klien NOT_RUN | Lihat §8 |
| R4 | PASS (customer) | lihat §9 |
| R5 | PASS (admin Flutter Web) | lihat §10 |
| DP | PASS (backend + customer + admin) | lihat §11 |
| R6–R7 | NOT_RUN | — |

Keputusan terbuka untuk PO: DEC-R03 (DP), DEC-R05 (batas bayar), DEC-R06 (refund) — lihat 01 §5.

## 6. Catatan R1 — backend inti (14 Des 2026)

- **Cakupan:** auth/profil, master bus+paket (admin), katalog aktif, `availability`, `pricing/quote`, `createBooking` (transaksi `busDays`), batal (customer/admin), selesai (admin), audit, rules deny-all, seed demo, `.http`.
- **Dihapus** (riwayat Git + tag lokal `legacy-v0.3.1`): Midtrans, policy/tariff/invoice/hold, scheduleGuards, modul payments/reports/fleet/customers/scheduling lama, `src/generated/prisma`, seed/skrip lama, uji lama. Modul pembayaran, laporan, kalender dibangun ulang di R2/R3.
- Klien customer, admin, paket Dart dan `tools/blackbox` sudah disesuaikan (R4–R5); R6 menjalankan E2E penuh dan build Android.
- **Bukti:** `npm run typecheck`, `lint`, `build`, `format:check` PASS; unit 14/14; emulator 29/29 (auth, katalog, booking termasuk 10 request bersamaan → tepat 1 berhasil, rules, seed).
- **Catatan:** tag `legacy-v0.3.1` hanya lokal (push tag ditolak jaringan sesi); titik kembali remote: commit `ff44e67^`.

## 7. Catatan R2 — pembayaran (14 Des 2026)

- **Cakupan:** info bayar (admin PUT, customer GET), upload bukti (multipart, validasi magic bytes, ≤ 5 MB, jpg/png/pdf) ke penyimpanan privat, antrean admin dengan kode booking + nama customer, approve (total dibayar + Lunas atomik, idempoten), reject dengan catatan, stream bukti untuk pemilik/admin, job `expire-pending` (rahasia `JOB_SECRET`), booking menyimpan `pembayaranMenungguId`.
- **Keputusan:** satu bukti Menunggu per booking dijamin penunjuk di booking (bukan query); berkas ditulis sebelum transaksi dan dihapus bila transaksi gagal; pembayaran terlambat pada booking Dibatalkan ditolak (409) dan hanya dapat di-reject manual; job melewati booking yang punya bukti Menunggu; DP dinonaktifkan (`ENABLE_DP=false`).
- **Bukti:** typecheck, lint, build, format:check PASS; unit 14/14; emulator 41/41 (termasuk 5 unggah bersamaan → 1 lolos, 4 approve bersamaan → 1 menang, race batal vs verifikasi ×3, expire idempoten).
- **Belum:** Storage nyata (bucket) dan Cloud Scheduler diuji hanya di R7 dengan persetujuan; emulator memakai penyimpanan memori.

## 8. Catatan R3 — admin backend (14 Des 2026)

- **Cakupan:** maintenance (buat/hapus/daftar, kunci `busDays` tipe Maintenance), kalender bulanan per bus, daftar/detail/nonaktifkan customer, dashboard (agregat `count`), invoice PDF (pemilik/admin), ringkasan dan ekspor laporan PDF/Excel (booking per tanggal dibuat, pendapatan per tanggal verifikasi).
- **Keputusan:** daftar customer memindai maksimal 2000 profil dan menyaring di memori (skala satu PO); laporan dibatasi 366 hari dan 5000 baris (persempit periode bila lebih); sel Excel berawalan `= + - @` dinetralkan; invoice memakai snapshot harga dan hanya menghitung pembayaran Diterima sebagai dibayar; maintenance minimal mulai hari ini, maksimal 60 hari.
- **Bukti:** typecheck, lint, build, format:check PASS; unit 14/14; emulator 56/56 (maintenance tabrakan atomik, kalender konsisten dengan `busDays`, ekspor XLSX dibaca ulang, PDF `%PDF-`, otorisasi pemilik/admin).
- **Belum:** font PDF bawaan Helvetica (cukup untuk Latin); tata letak invoice final menunggu data PO (logo, alamat) dan review UI.

## 9. Catatan R4 — klien API + UI customer (14 Des 2026)

- **Cakupan:** `packages/mahendra_api` ditulis ulang (model Indonesian-camelCase, uang integer, `CustomerApi` sesuai kontrak R1–R3; klien admin dihapus dan dibangun ulang di R5). Aplikasi customer: auth/profil, Beranda (4 kategori tetap, pesanan aktif), Daftar Paket, Detail Paket, **Pilih Tanggal** (baru; kembali terisi saran durasi paket, maks. 14 hari, peserta), Pilih Bus (hanya bus tersedia + total dari server), Form Booking (jadwal hanya baca), Ringkasan (Harga Paket + Harga Bus = Total; submit mengirim `expectedTotal`), Pembayaran (Transfer/QRIS/Cash; nominal = `sisaTagihan`), unggah bukti, Booking Berhasil, Riwayat (filter Pending/Lunas/Selesai/Dibatalkan), Detail (batas bayar, alasan batal, catatan penolakan admin, unggah ulang, invoice PDF, batal untuk Pending), Profil.
- **Keputusan:** klien tidak menghitung harga final; 409 `PRICE_CHANGED`/`SCHEDULE_CONFLICT` ditampilkan sebagai pesan dan pengguna tetap di Ringkasan; data demo kini menyertakan info bayar fiktif (rekening "Bank Demo", QRIS demo) agar layar Pembayaran dapat diuji.
- **Harness black-box** `tools/blackbox` dibangun ulang: `reset.sh` (emulator + seed-demo + admin uji + `src/server.ts`), `run-flutter.sh` (customer :7001), `customer.cjs` (8 TC). Suite lama (A–G) dan skrip bertumpu Midtrans/blackbox-server dihapus (ada di riwayat Git).
- **Bukti:** `dart analyze` paket bersih; `dart test` paket 10/10; `flutter test` customer 10/10 (alur lengkap, expectedTotal, 409, penolakan admin, Lunas tanpa aksi); Flutter Web + API + emulator nyata: TC-C01..C08 PASS (daftar, Pilih Tanggal, rincian harga, bukti palsu/terlalu besar ditolak, unggah → Pending, bus tidak tersedia untuk customer lain pada tanggal sama, batal → bus tersedia kembali). Backend: `typecheck` PASS.
- **Belum / diketahui:** `apps/admin-flutter` tidak dapat dikompilasi terhadap paket baru sampai R5 (klien admin dihapus); build APK Android dan uji perangkat nyata di R6; foto di `assets/photos` adalah materi pihak ketiga (ganti dengan foto armada milik PO sebelum produksi).

## 10. Catatan R5 — Admin Flutter Web (14 Des 2026)

**Scope:** F-02..F-10 admin dengan acuan mockup laporan BAB IV §4.1.2 (login, dashboard 4 kartu, kelola booking, profil).

**Perubahan:**
- Backend: `GET /admin/bookings` dan `/:id` menambah `namaCustomer`, `noHpCustomer` (uji emulator memeriksa BR-ACC-01).
- `packages/mahendra_api`: `AdminApi` + `models/admin.dart`; `ApiClient.delete` dan respons 204; `aktif` pada `Bus`/`TravelPackage`.
- `apps/admin-flutter` ditulis ulang: sidebar 11 menu (Dashboard, Booking, Verifikasi Pembayaran, Bus, Paket, Customer, Kalender, Maintenance, Laporan, Info Pembayaran, Profil), tema gelap-emas sama dengan customer.
- `tools/blackbox/admin.cjs`: TC-A01..A12 lintas aplikasi (customer memesan → admin memverifikasi).

**Verifikasi (14 Des 2026, Flutter Web + emulator Auth/Firestore):**
- Black-box TC-A01..A12: PASS (login, antrean bukti, tolak+catatan, unggah ulang+setujui → Lunas di kedua sisi, cari+rincian harga+invoice PDF, kalender, maintenance, batal dengan alasan, laporan PDF/XLSX, info pembayaran, customer+profil).
- `flutter test` admin 6/6, customer 10/10; `dart test` paket 13/13; emulator API 56/56; `typecheck`, `lint`, `format:check` PASS.

**Limitasi:**
- Belum ada unggah foto bus/paket (butuh Storage, R7); kunci QRIS diisi sebagai teks.
- Daftar booking admin memuat hingga 500 baris dan memfilter di klien; pencarian customer di server (Enter).
- Tampilnya info pembayaran di layar customer belum diuji black-box (hanya tersimpan).
- Android build belum dijalankan (R6).

## 11. Catatan skema DP (14 Des 2026)

- **Cakupan:** DEC-R03/R06 diputuskan: DP 30% server-side, pelunasan paling lambat akhir hari H-7 (WIB), DP hanya bila berangkat ≥ 8 hari lagi; status baru `DP Dibayar`; DP hangus bila tidak dilunasi/dibatalkan customer, dikembalikan manual bila PO membatalkan (BR-PAY-02, 09–12, BR-STS).
- **Backend:** `domain/dp.ts`, field `nominalDp`/`batasPelunasan`/`danaPembatalan`, transisi `verifikasi-dp`, upload tanpa `nominal`, job kedaluwarsa dua tahap, kapasitas katalog menghitung `DP Dibayar`. Env `ENABLE_DP`, `DP_PERCENT`, `FULL_PAYMENT_LEAD_DAYS`.
- **Customer/Admin:** pilihan skema DP/Lunas, nominal & batas pelunasan, bayar pelunasan, tanpa tombol batal setelah DP; admin: kartu/filter DP Dibayar, jenis pembayaran di antrean & review, konfirmasi pengembalian manual saat batal.
- **Verifikasi:** emulator API 69 tes PASS (12 tes DP); Flutter customer 14, admin 8 PASS; black-box TC-C01–C08 dan TC-A01–A14 PASS.
- **Batas:** kedaluwarsa otomatis hanya lewat endpoint job (tidak ada lazy-expire saat dibuka); penjadwalan nyata butuh Cloud Scheduler (R7). Indeks `batasPelunasan` belum di-deploy. DEC-R05 (24 jam) masih sementara.

## 12. Koreksi R4 — pemulihan sesi profil customer (14 Desember 2026)

- **Scope disetujui developer:** M01 / FR-01 / AC-01.2, penanganan 401 saat memuat profil, aksi keluar pada error, uji regresi dan panduan lokal. Tidak mengubah schema, kontrak API atau dependency.
- **Diagnosis:** API readiness dan CORS origin customer semula PASS, tetapi emulator berisi 0 akun Auth dan 0 profil. Browser masih menyimpan sesi. Token dengan akun emulator yang sudah hilang ditolak `GET /me` sebagai 401 `UNAUTHENTICATED`; customer sebelumnya menampilkan pesan koneksi dan tidak menyediakan aksi keluar.
- **Perubahan:** `session_gate.dart` mengeluarkan sesi saat API menyatakan tidak terautentikasi; error lain mempertahankan retry dan menyediakan `Keluar`. Future retry dipasang penanganan error sebelum FutureBuilder berlangganan agar kegagalan cepat tidak menjadi unhandled exception. `PROFILE_NOT_PROVISIONED` tetap menuju form profil; akun nonaktif tetap ditolak.
- **Verifikasi:** `flutter test --no-pub test/widget_test.dart` FAIL sebelum perbaikan (3 skenario), PASS setelah perbaikan (5/5); `flutter test --no-pub` PASS (18/18). `dart format --output=none --set-exit-if-changed lib/features/auth/session_gate.dart test/widget_test.dart` PASS. `dart analyze` exit 0: tanpa error/warning, 26 info deprecation Material existing. `flutter build web --profile --no-pub --dart-define=USE_FIREBASE_EMULATOR=true --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1` PASS.
- **API nyata:** probe HTTP melalui `node --input-type=module`, API :4000 + Auth :9099 + Firestore :8085, token Firebase asli dari akun uji sementara: readiness 200; profil belum dibuat 403; bootstrap 201; profil valid 200; akun uji dihapus, token tersimpan ditolak 401; CORS :7001 PASS. Hanya data akun uji tersebut dibersihkan, tanpa reset database. API sementara :4010 sudah dihentikan; API :4000 dan emulator dinyalakan kembali setelah layanan pengguna berhenti saat verifikasi.
- **Batas / next:** widget dan API PASS; uji browser terhadap build baru NOT_RUN. Hot restart Flutter dan refresh browser, lalu daftar ulang akun emulator. R6/R7 tetap NOT_RUN; belum commit.
