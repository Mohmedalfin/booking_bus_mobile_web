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

## 13. Penyempurnaan R4 — tampilan Pilih Bus (14 Desember 2026)

- **Scope disetujui developer:** tampilan Customer pada FR-03/04 dan AC-03.1. Ringkasan paket sejajar dengan kartu bus, foto lanskap menyesuaikan lebar, spesifikasi diberi ruang, dan tarif serta aksi dapat bertumpuk saat ruang terbatas.
- **Verifikasi:** `flutter test --no-pub` PASS (19/19), termasuk uji layout 390 px dan 320 px dengan teks 200% serta alur ke Form Booking. `flutter analyze --no-pub --no-fatal-infos` exit 0 dengan info deprecation Material. `flutter build web --profile` untuk pratinjau layar dengan data demo PASS dan hasilnya direview di Chrome pada 320 dan 390 px.
- **Batas:** verifikasi visual memakai data demo terisolasi. Uji perangkat Android dan E2E penuh R6 tetap `NOT_RUN`.

## 14. Penyempurnaan R4 — tampilan Pilih Tanggal (14 Desember 2026)

- **Scope disetujui developer:** UI Customer pada FR-03/04, AC-03.1 dan AC-03.6. Ringkasan paket tanpa garis luar, satu pemisah di panel jadwal, dan label berangkat/kembali tetap terbaca setelah terisi. Pilihan tanggal mengikuti BR-TIME-01/02/04.
- **Verifikasi:** `flutter test --no-pub` PASS (20/20), termasuk label tanggal saat tanggal sama, perubahan tanggal kembali, hitung durasi, dan alur menuju daftar bus. `flutter analyze --no-pub --no-fatal-infos` exit 0 dengan info deprecation Material. Pratinjau `flutter build web --profile` PASS dan pemilihan tanggal diverifikasi di Chrome pada 320 dan 390 px dengan data demo.
- **Batas:** verifikasi visual memakai pratinjau terisolasi. Uji perangkat Android dan E2E penuh R6 tetap `NOT_RUN`.

## 15. Penyempurnaan R5 — Dashboard dan Booking Admin (14 Desember 2026)

- **Scope disetujui developer:** tampilan Dashboard dan Kelola Booking. Statistik Dashboard disusun dalam satu panel dengan distribusi status. Booking menampilkan jumlah pada filter yang dapat dipilih. Tabel memakai kolom Perjalanan untuk paket dan bus, tinggi baris adaptif, nominal rata kanan, dan scrollbar horizontal pada layar sempit.
- **Verifikasi:** `flutter test --no-pub` PASS (9/9), termasuk layout 1440 dan 768 px, nama panjang, pencarian, filter Dibatalkan, dan buka detail melalui tabel yang digeser. `flutter analyze --no-pub --no-fatal-infos` exit 0 dengan info yang sudah ada. Build profil `flutter build web --profile --no-pub` untuk Admin dengan konfigurasi Firebase Emulator PASS. Pratinjau di Chrome pada 1440 dan 768 px memakai data demo, termasuk pergeseran ke kolom status dan detail.
- **Batas:** uji E2E penuh R6 tetap `NOT_RUN`.

## 16. Penyempurnaan R5 — ringkasan operasional Dashboard (14 Desember 2026)

- **Scope disetujui developer:** empat kartu KPI terpisah, 2×2 pada lebar sempit, panel bukti pembayaran dengan pintasan ke antrean verifikasi, serta maksimal lima booking terbaru. Dashboard memakai tabel dan dialog detail yang sama dengan Kelola Booking.
- **Verifikasi:** `flutter test --no-pub` PASS (11/11), termasuk kartu terpisah, `limit=5`, keadaan kosong, detail, dan kedua pintasan. `flutter analyze --no-pub --no-fatal-infos` exit 0 dengan info lint, dan `flutter build web --profile --no-pub` untuk Admin dengan konfigurasi Firebase Emulator PASS. API lokal dengan token Auth Emulator mengembalikan statistik dan tiga booking terurut terbaru dahulu untuk permintaan `limit=5`. Pratinjau dengan data demo diperiksa di Chrome pada 1440 dan 768 px.
- **Batas:** uji E2E penuh R6 tetap `NOT_RUN`.

## 17. Penyempurnaan R5 — antrean verifikasi dan modal Admin (14 Desember 2026)

- **Scope disetujui developer:** UI Verifikasi Pembayaran dan modal bukti serta detail booking (FR-06, FR-07, AC-10.1). Antrean memakai tabel responsif yang sama dengan Kelola Booking. Kedua modal menahan judul dan aksi di tempatnya ketika isi digulir, dengan dua kolom di desktop dan satu kolom saat ruang terbatas.
- **Verifikasi:** `flutter test --no-pub` PASS (13/13), termasuk persetujuan DP/pelunasan, catatan penolakan, retry PDF, buka bukti dari riwayat, dan posisi footer saat digulir. `flutter analyze --no-pub --no-fatal-infos` exit 0 dengan info lint. Build profil Admin dengan konfigurasi Firebase Emulator PASS. Antrean dan kedua modal diperiksa di Chrome pada 1440 dan 768 px dengan data dan bukti sintetis.
- **Batas:** uji E2E penuh R6 tetap `NOT_RUN`.

## 18. Penyelarasan R5 — daftar Verifikasi Pembayaran dan Bus (27 Desember 2026)

- **Scope disetujui developer:** FR-02 / AC-02.1 dan FR-06 sisi Admin. Kedua menu memakai header daftar dengan jumlah hasil dan pencarian mengikuti referensi Kelola Booking. Bus memakai tabel responsif bersama, filter aktif/nonaktif, teks fasilitas yang membungkus, tarif rata kanan, dan aksi ubah yang terlihat.
- **Pencarian:** pembayaran berdasarkan kode booking/nama customer pada seluruh halaman API dalam filter status terpilih. Bus berdasarkan nama/kelas/fasilitas, dipadukan dengan filter status. Header pencarian tetap tersedia pada hasil kosong.
- **Verifikasi:** `flutter test --no-pub` PASS (15/15). Uji pencarian terarah diulang setelah penyesuaian loader PASS (2/2). `flutter analyze --no-pub --no-fatal-infos` exit 0 dengan 27 info deprecation Material dan satu info lint existing. Pemeriksaan format dan `git diff --check` PASS. Build `flutter build web --profile --no-pub` dengan konfigurasi emulator PASS.
- **Batas:** pengujian memakai widget dan respons API uji, termasuk pagination pembayaran serta layar 768 px. Review visual browser dan E2E emulator untuk perubahan ini `NOT_RUN`. Fase R6 tetap `NOT_RUN`.

## 19. Penyelarasan R5 — daftar Paket dan Customer (27 Desember 2026)

- **Scope disetujui developer:** FR-02 / AC-02.2 dan AC-02.4. Kedua menu memakai header pencarian serta tabel responsif bersama sesuai referensi Kelola Booking. Paket menampilkan jumlah per kategori, nama/rute yang membungkus, harga rata kanan, dan aksi ubah.
- **Customer:** nama dan email bertumpuk dalam satu kolom, kontak dan instansi mendapat ruang, serta tersedia aksi buka detail. Pencarian langsung berdasarkan nama/email/nomor HP/instansi mencakup seluruh halaman yang dikembalikan API. Backend existing membatasi pemindaian hingga 2000 profil.
- **Verifikasi:** `flutter test --no-pub` PASS (17/17), termasuk pencarian lintas halaman Customer, nama/email panjang, filter kategori, buka detail Customer, dan ubah Paket pada lebar 768 px. `flutter analyze --no-pub --no-fatal-infos` exit 0 dengan info deprecation Material dan lint existing. Format dan `git diff --check` PASS. `flutter build web --profile --no-pub` dengan konfigurasi emulator PASS.
- **Batas:** review visual browser dan E2E emulator untuk perubahan ini `NOT_RUN`. Fase R6 tetap `NOT_RUN`.

## 20. Penyelarasan R5 — Maintenance dan Laporan (27 Desember 2026)

- **Scope disetujui developer:** FR-09 / AC-09.1–09.3 dan FR-10 / AC-10.2 sisi Admin. Maintenance memakai header pencarian, jumlah hasil, tabel responsif bersama, dan keterangan panjang yang membungkus. Konfirmasi hapus tetap mendahului operasi API.
- **Laporan:** tiga KPI terpisah mengikuti hierarki Dashboard, sejajar di desktop dan vertikal saat ruang terbatas. Rekap status dari API ditampilkan dalam tabel dengan pencarian. Konten mengikuti tinggi data. Periode dan pilihan jenis laporan dikunci selama ekspor berlangsung.
- **Verifikasi:** `flutter test --no-pub` PASS (19/19). Setelah penyesuaian tinggi kartu, uji Maintenance/Laporan PASS (2/2), termasuk pencarian keterangan panjang, konfirmasi hapus, nominal KPI besar, serta periode dan jenis ekspor. `flutter analyze --no-pub --no-fatal-infos` exit 0 dengan info deprecation Material dan lint existing. Format, `git diff --check`, dan build profil Admin Web dengan konfigurasi emulator PASS.
- **Batas:** pengujian menggunakan widget dan respons API uji. Review visual browser dan E2E emulator untuk perubahan ini `NOT_RUN`. Fase R6 tetap `NOT_RUN`.

## 21. Penyempurnaan R5 — kontrol dan rekap Laporan (27 Desember 2026)

- **Scope disetujui developer:** FR-10 / AC-10.2 sisi Admin. Periode, pilihan jenis laporan, dan ekspor disusun dalam satu panel. Tombol tanggal memakai garis netral dan label terpisah dari nilainya. Pilihan jenis laporan mengikuti chip filter Admin. PDF menjadi tombol utama, Excel memakai tombol garis netral dengan tinggi sama.
- **Rekap:** kolom jumlah booking dibuat berlebar tetap, ditambah proporsi terhadap seluruh booking pada periode terpilih. Proporsi memakai warna status dan menangani jumlah nol. Pencarian mempertahankan dasar perhitungan seluruh periode.
- **Verifikasi:** uji terarah `flutter test --no-pub test/maintenance_reports_test.dart` PASS (3/3), termasuk keselarasan tombol pada 1440 dan 768 px, proporsi 66,7% setelah pencarian, proporsi nol, serta periode/jenis ekspor. Analisis kode dan format PASS dengan info lint existing. Build profil Admin Web dengan konfigurasi emulator PASS.
- **Batas:** review visual browser dan E2E emulator untuk perubahan ini `NOT_RUN`.

## 22. Penyelarasan R5 — Info Pembayaran dan Profil (27 Desember 2026)

- **Scope disetujui developer:** tampilan Info Pembayaran (BR-PAY-08) dan Profil Admin. Rekening memakai panel lebar dengan isian responsif, QRIS dan Tunai berdampingan di desktop, serta tombol simpan rata kanan dan indikator proses. Identitas Profil dan detail akun memakai panel, tipografi, serta jarak yang konsisten.
- **Form:** isian dan aksi rekening dikunci selama simpan. Baris rekening memakai identitas stabil, dan controller rekening yang dihapus dilepas setelah widget dilepas dari layar. Data kosong di Profil ditampilkan sebagai “Belum diisi”.
- **Verifikasi:** `flutter test --no-pub` PASS (23/23), termasuk hapus rekening pertama lalu simpan rekening yang tersisa, validasi isian, batas lima rekening, dan identitas Profil panjang pada 1440/768 px. Format, `git diff --check`, dan analisis kode PASS dengan info lint existing. Build profil Admin Web dengan konfigurasi emulator PASS.
- **Batas:** review visual browser dan E2E emulator untuk perubahan ini `NOT_RUN`.

## 23. Penyelarasan R5 — modal Admin dan navigasi verifikasi (27 Desember 2026)

- **Scope disetujui developer:** modal Bus, Paket, Maintenance, Customer, Booking, Verifikasi Pembayaran, konfirmasi, dan isian alasan memakai komponen dialog bersama. Header, jarak, tombol tutup, pembagian isi, dan footer konsisten. Isi dapat digulir dengan header dan aksi tetap terlihat; form serta penutupan dikunci selama simpan.
- **Navigasi:** Lihat/Tinjau pembayaran dari Booking mengganti isi dalam satu route dialog. Tombol kembali atau Escape kembali ke detail Booking; tombol Tutup menutup dialog. Setelah verifikasi berhasil, detail dimuat ulang dan daftar Booking diperbarui saat dialog ditutup. Tidak ada perubahan kontrak API, schema, dependency, atau aturan verifikasi.
- **Verifikasi:** uji regresi awal mereproduksi dua dialog aktif, lalu lulus setelah perbaikan. `flutter test --no-pub --reporter expanded` PASS (29/29), termasuk persetujuan dari Booking, pembaruan status, Escape, kegagalan API, footer form saat digulir pada 768 × 620 px, validasi, dan penguncian selama simpan. Setelah perapian lint pada tes, uji modal diulang PASS (4/4). `flutter analyze --no-pub --no-fatal-infos` exit 0, tanpa error/warning, dengan 31 info deprecation Material/lint existing. Build profil Admin Web dengan konfigurasi emulator PASS; format dan `git diff --check` PASS.
- **Batas:** pengujian memakai widget dan respons API uji. Review visual browser dan E2E emulator untuk perubahan ini `NOT_RUN`. Fase R6 tetap `NOT_RUN`.

## 18. Mode hybrid Spark — Firestore/Auth cloud + API di laptop (27 Des 2026)

- **Scope disetujui developer:** opsi B (paket Spark tanpa kartu): API tetap di laptop, Auth + Firestore memakai project `mahendra-booking-dev`, bukti bayar di disk (`PROOF_LOCAL_DIR`). Panduan: `docs/08-hybrid-firebase-spark.md`.
- **Perubahan:** `createFileProofStorage` (path di luar folder ditolak), env `PROOF_LOCAL_DIR`, seed cloud hanya dengan `CONFIRM_SEED_CLOUD=<project>` dan hanya bila `buses` kosong, `.env.cloud.example`, Dockerfile API (tidak diuji build image).
- **Verifikasi (emulator, kode terbaru termasuk redesain UI):** API 69/69 PASS dengan penyimpanan memori dan 69/69 dengan penyimpanan disk (`PROOF_STORAGE_KIND=file` pada suite payments); unit 16/16; Flutter customer 20/20, admin 29/29; paket Dart 13/13; lint/typecheck bersih.
- **NOT_RUN:** koneksi ke Firebase Cloud nyata (deploy Rules/indeks, seed cloud, login ADC) — dikerjakan developer di laptop; black-box browser harus disesuaikan: tanggal di `customer.cjs`/`admin.cjs` hardcode Des 2026 sehingga DP tidak ditawarkan setelah ±6 Des (butuh berangkat ≥ 8 hari); selektor teks diperbarui sebagian ("Jadwal perjalanan", "/hari").

## 19. Pemicu kedaluwarsa dalam API (27 Des 2026)

- **Scope disetujui developer:** pengganti Cloud Scheduler/Function pada mode Spark (BR-PAY-11, AC-07.4). `startPeriodicJob` memanggil `expirePending` tiap `EXPIRE_JOB_INTERVAL_MINUTES` menit (0 = mati) dan sekali saat start; tidak tumpang tindih, kegagalan hanya dilog.
- **Verifikasi:** unit 19/19 PASS (3 tes baru dengan fake timer: interval, runOnStart, tanpa tumpang tindih + tetap jalan setelah gagal); API start dengan timer di emulator (log "Job kedaluwarsa otomatis aktif", tanpa error); lint/typecheck bersih.
- **Batas:** hanya berjalan selama proses API hidup; bila beberapa instans API berjalan, tiap instans memicu job (aman karena idempoten, tetapi boros). Produksi memakai Cloud Scheduler (Blaze). Eksekusi nyata ke Firestore cloud NOT_RUN.

## 20. Penyegaran otomatis tampilan / real-time (27 Des 2026)

- **Scope disetujui developer (opsi C):** `AsyncView` (customer dan admin) menerima `refreshInterval`; penyegaran diam-diam (tanpa spinner, data lama bertahan bila gagal), berhenti saat aplikasi tidak aktif atau tertutup halaman lain, muat ulang eksplisit tidak tertelan penyegaran yang sedang berjalan. Aktif di Riwayat dan Detail pesanan (customer), Dashboard, Kelola Booking, Antrean Pembayaran (admin). Selang 15 dtk, atur lewat `--dart-define=POLL_SECONDS=n` (0 = mati).
- **Verifikasi:** Flutter customer 25/25 dan admin 34/34 PASS (5 tes baru per aplikasi: penyegaran diam-diam, gagal mempertahankan data, tanpa interval, tertutup halaman lain, muat ulang eksplisit); black-box `tools/blackbox/realtime.cjs` PASS (emulator, POLL_SECONDS=3): layar customer berubah ke "DP Dibayar" 2,6 dtk setelah persetujuan admin via API.
- **Batas:** polling, bukan push; beban API naik sebanding jumlah layar aktif (15 dtk per layar). Dialog detail admin dan formulir tidak disegarkan otomatis. Uji browser admin NOT_RUN.

## 21. App Check (27 Des 2026)

- **Scope disetujui:** F-01/NF-01; dependensi baru `firebase_app_check` 0.5.3 (customer dan admin) disetujui developer.
- **API:** `APP_CHECK_MODE=off|monitor|enforce` (bawaan off; emulator wajib off), middleware `common/app-check.ts` memverifikasi `X-Firebase-AppCheck` lewat Admin SDK; penolakan 403 `APP_CHECK_FAILED`; health dan job internal dikecualikan.
- **Klien:** `ApiClient.appCheckTokenProvider`; aktivasi opt-in lewat `--dart-define=APP_CHECK=true`.
- **Verifikasi:** emulator API 74/74 PASS (5 tes App Check baru: off, enforce tanpa/palsu/sah, monitor, pengecualian + preflight CORS); unit 22/22; Flutter customer 29/29, admin 38/38, `mahendra_api` 15/15; build web customer dan admin dengan define App Check berhasil; black-box `realtime.cjs` PASS pada emulator (perilaku lama tidak berubah). Harness: bundel lokal Firebase JS kini memuat `firebase-app-check.js` (plugin web memuatnya dari gstatic).
- **NOT_RUN:** token reCAPTCHA/Play Integrity nyata, build Android, mode `monitor`/`enforce` terhadap project cloud. Perlu setup Console (docs/10) dan uji di perangkat developer.

