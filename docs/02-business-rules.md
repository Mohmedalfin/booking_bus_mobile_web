# 02 — Business Rules

Versi 1.0.0-draft · 14 Desember 2026. Pemilik kontrak harga, status, jadwal, pembayaran dan audit.

## 1. Waktu dan tanggal

- **BR-TIME-01** Zona bisnis `Asia/Jakarta` (WIB). Tanggal booking berupa `YYYY-MM-DD` tanpa jam.
- **BR-TIME-02** Rentang inklusif: `jumlahHari = tanggalPulang − tanggalBerangkat + 1` (hari kalender WIB). Setiap hari dalam rentang menempati bus.
- **BR-TIME-03** Waktu keputusan (batas bayar, "sudah lewat tanggal pulang") memakai waktu server, bukan klien.
- **BR-TIME-04** `tanggalBerangkat` ≥ hari ini (WIB); `tanggalPulang` ≥ `tanggalBerangkat`; `jumlahHari` ≤ `MAX_RENTAL_DAYS` (14).

## 2. Harga (BR-PRC)

- **BR-PRC-01** Hanya satu fungsi `hitungHarga` (server) menghitung harga; klien tidak menghitung nominal final.
- **BR-PRC-02** `subtotalPaket = hargaPaket × jumlahPeserta`; `subtotalBus = tarifPerhari × jumlahHari`; `totalHarga = subtotalPaket + subtotalBus`.
- **BR-PRC-03** Seluruh nominal bilangan bulat rupiah ≥ 0; hargaPaket dan tarifPerhari wajib > 0 untuk entitas aktif.
- **BR-PRC-04** `jumlahPeserta` bilangan bulat 1..`kapasitas` bus.
- **BR-PRC-05** Snapshot `rincianHarga` = `{hargaPaket, jumlahPeserta, subtotalPaket, tarifPerhari, jumlahHari, subtotalBus, totalHarga, namaPaket, namaBus}` disimpan saat booking dibuat dan **tidak pernah berubah**. Perubahan master tidak memengaruhi booking existing.
- **BR-PRC-06** Pratinjau harga di Ringkasan memakai fungsi yang sama; saat submit server menghitung ulang. Bila berbeda dari pratinjau yang dikirim klien, tolak 409 `PRICE_CHANGED` agar customer mengonfirmasi ulang.
- **BR-PRC-07** Tidak ada biaya tambahan, diskon, atau pajak di MVP.

## 3. Ketersediaan dan jadwal (BR-SCH)

- **BR-SCH-01** Satu dokumen `busDays/{busId}_{YYYYMMDD}` per bus per hari memuat `tipe` (`Booking`|`Maintenance`) dan `bookingId`/`maintenanceId`. Keberadaan dokumen = hari terisi.
- **BR-SCH-02** Bus tersedia pada rentang bila `aktif`, kapasitas ≥ peserta, dan tidak ada `busDays` pada seluruh hari rentang.
- **BR-SCH-03** Pembuatan booking: dalam satu transaksi baca semua dokumen `busDays` rentang; bila salah satu ada → batal; bila tidak → buat booking, semua `busDays`, kode booking, audit.
- **BR-SCH-04** Booking berstatus `Pending`, `Lunas`, `Selesai` mengunci hari. `Dibatalkan` melepas semua hari miliknya. Saat `Selesai`, hari dipertahankan sebagai riwayat.
- **BR-SCH-05** Maintenance mengunci hari seperti booking; ditolak bila ada hari terisi. Menghapus maintenance melepas hanya hari miliknya.
- **BR-SCH-06** Perubahan `aktif=false` pada bus tidak membatalkan booking existing.
- **BR-SCH-07** Tidak ada buffer antar booking (hari pulang = hari terisi; bus tersedia hari berikutnya).

## 4. Status booking (BR-STS)

Status: `Pending`, `DP Dibayar`, `Lunas`, `Selesai`, `Dibatalkan`.

| Dari | Ke | Pemicu | Aktor | Syarat |
| ---- | -- | ------ | ----- | ------ |
| (baru) | Pending | Konfirmasi booking | Customer | BR-SCH-03 lolos |
| Pending | DP Dibayar | Verifikasi payment `Diterima` jenis DP | Admin | `0 < totalDibayar < totalHarga`; `batasPelunasan` diisi |
| Pending | Lunas | Verifikasi payment `Diterima` | Admin | `totalDibayar ≥ totalHarga` |
| DP Dibayar | Lunas | Verifikasi payment Pelunasan `Diterima` | Admin | `totalDibayar ≥ totalHarga` |
| DP Dibayar | Dibatalkan | Batal | Admin / Penjadwal | Penjadwal: lewat `batasPelunasan` dan tidak ada payment `Menunggu`; alasan wajib |
| Pending | Dibatalkan | Batal | Customer pemilik / Admin / Penjadwal | Penjadwal: lewat `batasBayar` dan tidak ada payment `Menunggu` |
| Lunas | Selesai | Tandai selesai | Admin | Hari ini (WIB) > `tanggalPulang` |
| Lunas | Dibatalkan | Batal | Admin | Alasan wajib |

- **BR-STS-01** Transisi lain ditolak 409 `INVALID_TRANSITION`. `Selesai` dan `Dibatalkan` terminal.
- **BR-STS-02** Transisi dilakukan dalam transaksi bersama update `busDays` dan penulisan audit.
- **BR-STS-03** Customer tidak dapat membatalkan booking `DP Dibayar` maupun `Lunas` (hubungi admin). Pembatalan oleh admin pada booking yang sudah ada pembayaran wajib beralasan.
- **BR-STS-04** `batasBayar = dibuat + PAYMENT_DEADLINE_HOURS` (DEC-R05, default 24).
- **BR-STS-05** Race: verifikasi dan pembatalan pada booking sama dijalankan dalam transaksi; pemenang ditentukan status terbaca; yang kalah menerima 409.

## 5. Pembayaran (BR-PAY)

- **BR-PAY-01** Payment: `jenis` ∈ {`Pelunasan`, `DP`}, `metode` ∈ {`Transfer`, `QRIS`}, `status` ∈ {`Menunggu`, `Diterima`, `Ditolak`}.
- **BR-PAY-02** Nominal selalu dihitung server, klien tidak mengirim nominal: `jenis=DP` → `nominalDp`; `jenis=Pelunasan` → sisa tagihan (`totalHarga − totalDibayar`). Flag `ENABLE_DP` (default true) mematikan DP bila false.
- **BR-PAY-03** Hanya customer pemilik yang mengunggah bukti, hanya untuk booking `Pending` (DP atau lunas) dan `DP Dibayar` (pelunasan; ditolak 409 setelah `batasPelunasan`). Maksimal satu payment `Menunggu` per booking (dijamin penunjuk `pembayaranMenungguId` pada booking, diubah dalam transaksi).
- **BR-PAY-04** Bukti: jpg/png/pdf ≤ 5 MB, divalidasi tipe isi, disimpan di Storage path `payments/{bookingId}/{paymentId}-{acak}.{ext}`; hanya server menulis; bukti dialirkan lewat API (`GET /payments/:id/proof`, hanya pemilik/admin, `nosniff`, tanpa URL publik).
- **BR-PAY-05** Admin `Diterima`: `totalDibayar += nominal` dan evaluasi BR-STS dalam satu transaksi; payment yang sudah diputuskan tidak dapat diputuskan lagi (idempoten, 409).
- **BR-PAY-06** Admin `Ditolak`: catatan wajib 3..500 karakter; booking tetap `Pending`; customer dapat upload ulang selama belum `Dibatalkan`.
- **BR-PAY-07** Booking `Dibatalkan` tidak menerima payment baru. Payment `Menunggu` yang diputuskan setelah booking `Dibatalkan` ditolak 409; admin menangani manual dan mencatat di audit (pembayaran terlambat tidak menghidupkan booking).
- **BR-PAY-08** Info tujuan bayar (rekening transfer, gambar QRIS, keterangan Cash) dikelola admin di pengaturan. Cash hanya tampilan, tanpa alur pembayaran di MVP.
- **BR-PAY-09** (DEC-R03) `nominalDp = min(total, ceil(total × DP_PERCENT / 100))`, default 30%, disimpan pada booking saat dibuat. Satu DP per booking; DP kedua atau DP pada status selain `Pending` ditolak 409.
- **BR-PAY-10** DP hanya ditawarkan bila `tanggalBerangkat ≥ hari ini + FULL_PAYMENT_LEAD_DAYS + 1` (default 7, jadi berangkat ≥ 8 hari lagi). Selain itu `nominalDp = null` dan customer wajib bayar penuh (DP ditolak 422). `batasPelunasan` = akhir hari (WIB) `tanggalBerangkat − 7 hari`.
- **BR-PAY-11** DP diterima → `DP Dibayar`, bus tetap terkunci. `batasBayar` DP tetap 24 jam (DEC-R05); setelah DP diterima `batasPelunasan = max(rencana, waktu verifikasi + 24 jam)` agar customer sempat melunasi. Booking `DP Dibayar` yang lewat `batasPelunasan` tanpa payment `Menunggu` dibatalkan sistem lewat job kedaluwarsa dan DP hangus.
- **BR-PAY-12** (DEC-R06) Refund tidak diproses sistem. `danaPembatalan` pada DTO: `HANGUS` bila pembatalan oleh customer/sistem (kedaluwarsa); `DIKEMBALIKAN_MANUAL` bila admin/PO membatalkan; admin diminta konfirmasi dan alasan, `totalDibayar` dicatat di audit untuk penanganan manual.

## 6. Audit (BR-AUD)

- **BR-AUD-01** Koleksi `auditLogs` append-only ditulis server: `aksi`, `entitas`, `entitasId`, `aktorUid`, `aktorRole` (`customer|admin|system`), `sebelum`, `sesudah`, `catatan`, `waktu`.
- **BR-AUD-02** Wajib untuk: pembuatan booking, perubahan status, upload/verifikasi payment, maintenance, perubahan master harga.
- **BR-AUD-03** Audit tidak memuat token, kata sandi, atau isi bukti.

## 7. Akses (BR-ACC)

- **BR-ACC-01** Customer hanya melihat/mengubah data miliknya (profil, booking, payment, invoice).
- **BR-ACC-02** Admin melihat seluruh data; hanya admin mengubah master, memverifikasi, menandai selesai, kelola maintenance, laporan.
- **BR-ACC-03** Role ditentukan server (claim + dokumen `users`), tidak pernah dari klien.
- **BR-ACC-04** Profil customer: `role`, `uid`, `email` tidak dapat diubah lewat endpoint profil.

## 8. Master data (BR-MST)

- **BR-MST-01** Kategori paket terbatas: `Study Tour`, `City Tour`, `Family Gathering`, `Ziarah`.
- **BR-MST-02** Entitas dengan booking tidak dihapus fisik; hanya `aktif=false`.
- **BR-MST-03** Perubahan `hargaPaket`/`tarifPerhari` dicatat di audit dan hanya berlaku untuk booking baru.
- **BR-MST-04** Kapasitas bus ≥ 1; tidak dapat diturunkan di bawah jumlah peserta booking aktif mendatang pada bus tersebut.

## 9. Laporan (BR-RPT)

- **BR-RPT-01** Pendapatan = jumlah `nominal` payment `Diterima` dengan `diverifikasiPada` dalam periode (WIB).
- **BR-RPT-02** Laporan booking = booking berdasarkan `dibuatPada` dalam periode, dikelompokkan status.
- **BR-RPT-03** Label "Pendapatan terverifikasi", bukan laba.

## 10. Keputusan terbuka (perlu PO)

DEC-R05 batas bayar (DEC-R03 DP dan DEC-R06 refund sudah diputuskan, lihat 01 §5). Nilai default di atas hanya
parameter konfigurasi sementara, bukan kebijakan PO.
