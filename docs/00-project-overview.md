# 00 — Project Overview

## Mahendra Booking | Sistem Informasi Booking Bus Pariwisata Multi-Platform

| Atribut           | Keterangan                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------- |
| Versi             | 1.0.0-draft — baseline hasil rebuild dari laporan; menggantikan 0.3.1 (arsip `docs/archive/v0.3.1`) |
| Status            | **Menunggu persetujuan developer** (fase R0). Belum ada kode rebuild.                              |
| Tanggal           | 14 Desember 2026                                                                                   |
| Sumber utama      | Laporan "Sistem Informasi Booking Bus Pariwisata Multi-Platform PO Mahendra Jaya Gemilang" (BAB III–IV) |
| Platform          | Customer: Flutter (Android). Admin: Flutter Web                                                    |
| Pemilik kebutuhan | PO Mahendra Jaya Gemilang                                                                          |

## 1. Konteks dan tujuan

Digitalisasi pemesanan bus pariwisata satu PO menggantikan pencatatan manual. Unit
yang dipesan adalah **bus pada rentang tanggal** (berangkat–pulang), bukan kursi.
Tujuan: booking mandiri oleh customer, cegah double booking, harga transparan
dengan rincian, pembayaran terdokumentasi dan terverifikasi, kalender armada,
laporan dan invoice.

## 2. Keputusan arsitektur yang dikunci

Disetujui developer (sesi 14 Desember 2026), ringkas:

1. **Skema dan perilaku mengikuti laporan** (koleksi `users`, `packages`, `buses`,
   `bookings`, `payments`, `maintenance`, `busDays`; 4 status booking).
2. **Tulis kritis lewat server tepercaya** (Express/TypeScript + firebase-admin):
   transaksi booking, `hitungHarga`, verifikasi pembayaran, pembatalan. Klien tidak
   pernah menulis `bookings`, `payments`, `busDays` langsung; Security Rules menolak
   akses klien selain yang diizinkan §03.
3. **Harga**: `total = hargaPaket × jumlahPeserta + tarifPerhari × jumlahHari`.
   Tanpa biaya tambahan. Rincian disimpan sebagai snapshot.
4. **Pembayaran**: DP 30% (dihitung server) atau bayar penuh; pelunasan paling lambat
   H-7 sebelum berangkat. DP hanya ditawarkan bila berangkat ≥ 8 hari lagi.
5. **Urutan booking**: kategori → paket → **tanggal** → bus yang tersedia → form →
   ringkasan → pembayaran.
6. **Metode bayar** Transfer/QRIS/Cash hanya informasi tujuan bayar; customer
   mengunggah bukti, admin memverifikasi. Tidak ada payment gateway.

## 3. Aktor

- **Customer**: registrasi/login, booking, bayar (upload bukti), riwayat, invoice.
- **Admin**: master data, verifikasi pembayaran, kelola status, kalender,
  maintenance, laporan.
- **Penjadwal** (Cloud Function/job terjadwal): membatalkan Pending kedaluwarsa;
  bukan role pengguna.

Tidak ada role lain (driver, owner, super admin).

## 4. Scope

| Kode | Kebutuhan laporan | Prioritas |
| ---- | ----------------- | --------- |
| F-01 | Registrasi/login + App Check, role | P0 |
| F-02 | Admin kelola bus, paket, customer | P0 |
| F-03 | Booking: paket + bus + tanggal berangkat/pulang | P0 |
| F-04 | Cek ketersediaan, anti bentrok (`busDays`) | P0 |
| F-05 | Harga otomatis + rincian + snapshot | P0 |
| F-06 | Upload bukti, admin verifikasi/tolak | P0 |
| F-07 | Status Pending/Lunas/Selesai/Dibatalkan | P0 |
| F-08 | Kalender armada bulanan per bus | P0 |
| F-09 | Maintenance memblokir jadwal | P0 |
| F-10 | Laporan PDF/Excel dan invoice PDF | P0 |

NF-01 Rules+App Check+throttling · NF-02 booking atomik · NF-03 satu fungsi harga
+ snapshot · NF-04 responsif mobile+web · NF-05 audit status dan verifikasi.

## 5. Di luar scope

Payment gateway (Midtrans dll.), refund otomatis, cicilan selain DP+pelunasan,
notifikasi push/email, GPS tracking, multi-PO, tiket per kursi, promo/dynamic
pricing, driver app, akuntansi penuh. Laporan pendapatan = rekap penerimaan
terverifikasi, bukan laba.

## 6. Kondisi kode saat ini

Kode sistem 0.3.1 masih ada di `apps/*` dan `packages/mahendra_api` sebagai
sumber pemakaian ulang (tema, emulator, harness black-box, konfigurasi Firebase).
Rebuild dilakukan bertahap per fase (04); kode lama tidak dihapus tanpa izin dan
diarsipkan di tag Git `legacy-v0.3.1` sebelum perubahan skema pertama (R1).

## 7. Dokumen

| Dokumen | Isi |
| ------- | --- |
| 01 | PRD: modul, FR, layar, AC |
| 02 | Business Rules: harga, status, jadwal, pembayaran, audit, DEC |
| 03 | Arsitektur: skema Firestore, transaksi, API, Rules, job |
| 04 | Roadmap R0–R6, gate, bukti |
| 05 | Setup lokal / emulator |

Setiap kontrak domain didefinisikan sekali: harga/status/jadwal di 02, skema/API di 03.
