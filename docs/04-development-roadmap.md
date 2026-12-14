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
| R4 | PASS (customer; admin client belum) | lihat §9 |
| R5–R7 | NOT_RUN | — |

Keputusan terbuka untuk PO: DEC-R03 (DP), DEC-R05 (batas bayar), DEC-R06 (refund) — lihat 01 §5.

## 6. Catatan R1 — backend inti (14 Des 2026)

- **Cakupan:** auth/profil, master bus+paket (admin), katalog aktif, `availability`, `pricing/quote`, `createBooking` (transaksi `busDays`), batal (customer/admin), selesai (admin), audit, rules deny-all, seed demo, `.http`.
- **Dihapus** (riwayat Git + tag lokal `legacy-v0.3.1`): Midtrans, policy/tariff/invoice/hold, scheduleGuards, modul payments/reports/fleet/customers/scheduling lama, `src/generated/prisma`, seed/skrip lama, uji lama. Modul pembayaran, laporan, kalender dibangun ulang di R2/R3.
- **Klien lama** (`apps/customer-mobile`, `apps/admin-flutter`, `packages/mahendra_api`) dan `tools/blackbox` belum disesuaikan dan tidak kompatibel dengan API baru sampai R4–R6.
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

