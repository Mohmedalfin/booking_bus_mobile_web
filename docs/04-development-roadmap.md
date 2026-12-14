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
| R0 | IN_PROGRESS | Dokumen v1.0 ditulis, menunggu review developer |
| R1–R7 | NOT_RUN | — |

Keputusan terbuka untuk PO: DEC-R03 (DP), DEC-R05 (batas bayar), DEC-R06 (refund) — lihat 01 §5.
