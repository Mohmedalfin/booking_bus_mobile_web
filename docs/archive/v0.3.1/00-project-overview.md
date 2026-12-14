# 00 — Project Overview

## Mahendra Booking | Penyewaan Bus Charter Satu PO

| Atribut           | Keterangan                                                                 |
| ----------------- | -------------------------------------------------------------------------- |
| Versi             | 0.3.1 — menggantikan baseline 0.2.0                                        |
| Status            | Konsep dan stack disetujui developer; parameter kebijakan PO masih terbuka |
| Tanggal           | 9 Desember 2026                                                            |
| Platform          | Customer Android Flutter dan Administrator Web React                       |
| Pemilik kebutuhan | PO Mahendra Jaya Gemilang; validasi kebijakan operasional tetap diperlukan |

## 1. Konteks dan tujuan

Digitalisasi penyewaan bus rombongan untuk satu PO. Unit yang dipesan adalah kendaraan
pada rentang waktu berangkat–pulang, bukan kursi individual. Tujuan OBJ-01–08 tetap:
pengajuan/reservasi dan histori, anti double booking, transparansi status, DP/pelunasan,
monitoring kalender/laporan, notifikasi kondisional, tracking kondisional, serta
integritas dan akses data.

Developer menyetujui penggabungan alur booking terbaru dengan payment gateway:
Firebase Authentication untuk identitas, Cloud Firestore sebagai database utama,
Express sebagai lapisan tepercaya, Midtrans Snap untuk DP dan pelunasan.
Data/project Firebase lama belum diverifikasi. Dokumen ini bukan bukti implementasi.

## 2. Alur produk yang dikunci

Customer login, memilih kategori/paket, bus dan periode; server memvalidasi katalog,
kapasitas, jadwal serta menghitung rincian harga. Setelah customer menyetujui ringkasan,
submit memvalidasi ulang dan menciptakan booking, snapshot harga, hold armada serta
invoice DP secara atomik. Customer membayar DP melalui gateway. Backend memverifikasi
pembayaran dan hold sebelum konfirmasi. Customer melunasi invoice saldo melalui gateway.
Admin mencatat perjalanan dimulai dan selesai. Pembatalan, expiry dan anomali dana
mempertahankan histori; pembayaran tidak pernah dianggap sah dari redirect client.

Baseline ini tidak memerlukan review harga/persetujuan admin sebelum setiap DP.
Admin menetapkan master tarif/biaya dan policy terlebih dahulu. Perubahan harga
sebelum submit meminta customer mengonfirmasi ulang. Sesudah submit, harga snapshot
tidak boleh berubah sepihak. Custom trip/negosiasi penawaran merupakan perubahan scope.

## 3. Aktor dan batas akses

- Customer: katalog, reservasi, pembayaran dan dokumen miliknya sendiri.
- Administrator: master, kalender/blok operasional, monitoring booking/pembayaran,
  laporan dan penanganan exception terkontrol.
- Provider gateway: callback terverifikasi, bukan role pengguna.
- Sender GPS P1: sesi teknis terbatas; bukan aplikasi/role driver baru.

## 4. Scope dan prioritas

| Modul | Prioritas dan kebutuhan                                                                  |
| ----- | ---------------------------------------------------------------------------------------- |
| M01   | P0 Firebase Auth, sesi, reset dan role/ownership server                                  |
| M02   | P0 profil customer dan lookup admin                                                      |
| M03   | P0 armada, kapasitas, fasilitas, foto dan status operasional                             |
| M04   | P0 kategori/paket, tarif harian dan biaya tambahan terdefinisi                           |
| M05   | P0 booking langsung, snapshot, histori, lifecycle, invoice PDF                           |
| M06   | P0 interval per bus, Firestore Transaction, hold/expiry dan kalender bulanan/maintenance |
| M07   | P0 DP/pelunasan Midtrans sandbox, verifikasi server, idempotensi dan reconciliation      |
| M08   | P1 satu kanal notifikasi setelah persetujuan; riwayat status dalam aplikasi tetap P0     |
| M09   | P0 rekap booking/penerimaan dan ekspor PDF/Excel; grafik/utilisasi lanjutan P1           |
| M10   | P1 GPS foreground dengan izin, sesi dan retensi yang disetujui                           |
| M11   | P0 Security Rules, backend authorization, audit, validasi, integritas dan pengujian      |
| M12   | P0 Flutter terhubung API/Firebase Auth, Android build uji dan state UX                   |

Enam kebutuhan penelitian masuk P0 dengan penyesuaian pembayaran: bukti keberhasilan
gateway menggantikan upload bukti transfer dan verifikasi admin rutin. Admin tidak
dapat memalsukan status gateway. Verifikasi manual hanya bila scope tambahan disetujui.

## 5. Batas

Satu unit per booking UI MVP; data tidak boleh menghalangi perluasan sah tetapi UI multi-unit
belum diaktifkan. Tidak mencakup multi-PO, tiket per kursi, driver app lengkap, hardware GPS,
tracking background terjamin, promo/dynamic pricing, payroll/akuntansi penuh, store publishing,
refund otomatis kompleks atau gateway production. Forecast dan laba-rugi tidak masuk laporan.
Rekap penerimaan kas tidak boleh dilabeli laba.

## 6. Fondasi dan kesiapan aktual

Source memakai React/Express/Flutter dengan Firebase Auth dan Firestore; scaffold
Prisma/PostgreSQL baseline lama sudah dihapus. Arsitektur target 0.3.1 memakai
Firestore saja untuk data bisnis; tidak ada sinkronisasi database transaksi ganda.
Perubahan kode, dependency, rules/deploy dan data memerlukan plan fase berikutnya.
Docker PostgreSQL tidak menjadi dependency target; emulator Firebase dapat dipakai
pada testing setelah disiapkan. Tidak ada data existing yang diasumsikan kosong.

## 7. Approval, parameter dan release

Konsep di atas disetujui developer pada sesi 9 Desember 2026. Persetujuan tersebut
mengunci CALENDAR_WIB dan komponen harga sesuai BR-PRC; tidak mengisi nominal tarif/fee aktual, besaran DP, batas hold/pelunasan, buffer,
pembatalan/refund, hosting, merchant production atau retensi. Pemilik policy PO
menyelesaikan DEC terkait dalam Business Rules. Use case berbayar diblokir bila
policy wajib belum sah; fixture test tidak menjadi tarif operasional.

Target 14 hari pada versi lama adalah estimasi historis dan harus direbaseline
setelah akses Firebase/merchant serta effort perubahan diketahui. Tidak ada tanggal
release atau production readiness yang dijanjikan oleh revisi ini.

## 8. Source of truth

PRD 01 memiliki FR/menu/AC dan indeks DEC. Business Rules 02 memiliki status, harga,
jadwal, dana dan kebijakan. Architecture 03 memiliki kontrak teknis konseptual.
Roadmap 04 memiliki fase/approval/evidence. Skenario collection/index/rules konkret
disusun pada foundation 01 setelah konsistensi konsep direview. Semua hasil uji fitur
0.3.1 masih NOT_RUN. Catatan initialization 0.2.0 adalah bukti historis tooling saja.
