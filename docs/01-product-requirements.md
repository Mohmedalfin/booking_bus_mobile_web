# 01 — Product Requirements

Versi 1.0.0-draft · 14 Desember 2026 · acuan: laporan BAB III–IV. Aturan bisnis ada di 02,
skema/API di 03.

## 1. Modul

| Modul | Cakupan | FR |
| ----- | ------- | -- |
| M01 Auth & Profil | registrasi, login, role, profil | F-01 |
| M02 Master Data | bus, paket, customer (admin) | F-02 |
| M03 Booking | pilih paket/tanggal/bus, harga, buat booking | F-03/04/05 |
| M04 Pembayaran | info bayar, upload bukti, verifikasi | F-06 |
| M05 Status & Audit | transisi status, pembatalan, audit | F-07, NF-05 |
| M06 Jadwal Armada | kalender bulanan, maintenance | F-08/09 |
| M07 Dokumen & Laporan | invoice PDF, laporan PDF/Excel | F-10 |

## 2. Functional requirements dan acceptance criteria

**FR-01 Akun (M01)**
- AC-01.1 Registrasi dengan nama, email, noHp, instansi (opsional), kata sandi; role selalu `customer`.
- AC-01.2 Login valid mengembalikan sesi dan role; salah → pesan kesalahan generik.
- AC-01.3 Customer tidak dapat memanggil endpoint admin (403).
- AC-01.4 Admin dibuat hanya lewat provisioning server, bukan registrasi.

**FR-02 Master data (M02)**
- AC-02.1 Admin CRUD bus: nama, kelas, kapasitas, fasilitas[], tarifPerhari, aktif, foto.
- AC-02.2 Admin CRUD paket: nama, kategori, rute, durasiHari, hargaPaket (per orang), aktif, foto.
- AC-02.3 Bus/paket nonaktif tidak ditawarkan untuk booking baru; booking lama tetap utuh.
- AC-02.4 Admin melihat daftar customer + profil + riwayat booking.
- AC-02.5 Kategori tetap: Study Tour, City Tour, Family Gathering, Ziarah.

**FR-03/04 Booking dan ketersediaan (M03)**
- AC-03.1 Customer memilih kategori → paket → tanggal berangkat/pulang → daftar **hanya bus tersedia**.
- AC-03.2 Bus dengan kapasitas < jumlahPeserta tidak ditawarkan.
- AC-03.3 Konfirmasi membuat booking `Pending`, mengunci seluruh hari di `busDays` dalam satu transaksi, dan mengembalikan kode `BK-XXXXXX`.
- AC-03.4 Jika ada hari terisi (booking/maintenance) → 409 `SCHEDULE_CONFLICT`, tidak ada data tersimpan.
- AC-03.5 Dua permintaan bersamaan pada bus/hari sama: tepat satu berhasil.
- AC-03.6 Tanggal lampau, pulang < berangkat, atau jumlahHari > batas → 422.

**FR-05 Harga (M03)**
- AC-05.1 `hitungHarga` server menghasilkan rincian dan total sesuai BR-PRC; klien hanya menampilkan.
- AC-05.2 Ringkasan menampilkan Harga Paket (per orang × peserta), Harga Bus (tarif × hari), Total.
- AC-05.3 Snapshot `rincianHarga` tidak berubah walau tarif master berubah.

**FR-06 Pembayaran (M04)**
- AC-06.1 Halaman Pembayaran menampilkan Total, info Transfer (rekening), QRIS (gambar), Cash (keterangan saja).
- AC-06.2 Customer mengunggah bukti (jpg/png/pdf ≤ 5 MB) → payment `Menunggu`.
- AC-06.3 Admin menyetujui → payment `Diterima`, `totalDibayar` bertambah, booking `Lunas` bila `totalDibayar ≥ totalHarga`, audit tercatat.
- AC-06.4 Admin menolak dengan catatan wajib → `Ditolak`; customer melihat catatan dan dapat upload ulang.
- AC-06.5 Verifikasi ganda payment yang sama tidak menggandakan `totalDibayar`.

**FR-07 Status (M05)**
- AC-07.1 Hanya transisi di BR-STS yang diterima; lainnya 409 `INVALID_TRANSITION`.
- AC-07.2 `Selesai` hanya oleh admin dari `Lunas` setelah tanggalPulang (WIB) terlewat.
- AC-07.3 Pembatalan (admin, customer untuk Pending miliknya, atau penjadwal) menghapus `busDays` booking tersebut.
- AC-07.4 Penjadwal membatalkan Pending melewati `batasBayar` yang tidak punya payment `Menunggu`.
- AC-07.5 Setiap perubahan status dan verifikasi menulis audit (aktor, waktu, sebelum/sesudah).

**FR-08/09 Jadwal armada (M06)**
- AC-08.1 Kalender bulanan per bus menampilkan Tersedia/Terbooking/Maintenance dari `busDays`; klik hari terbooking → detail booking.
- AC-09.1 Admin mencatat maintenance (bus, mulai, selesai, keterangan) → `busDays` tipe Maintenance.
- AC-09.2 Maintenance ditolak 409 bila rentang bertabrakan dengan booking aktif.
- AC-09.3 Hapus maintenance melepas hari terkait.

**FR-10 Dokumen dan laporan (M07)**
- AC-10.1 Invoice PDF (customer pemilik atau admin): data booking, rincian harga, riwayat pembayaran.
- AC-10.2 Laporan periode (berdasar tanggal verifikasi pembayaran): jumlah booking per status, total pendapatan terverifikasi, ekspor PDF dan Excel.

## 3. Layar

**Customer (tema gelap-emas, tab Home / History / Profile):** Login · Registrasi · Beranda
(banner + 4 kategori) · Daftar Paket (card, "Pilih Paket") · **Pilih Tanggal** · Pilih Bus (box
"Paket dipilih", bus card dengan foto, kapasitas, fasilitas, harga) · Form Booking
(Detail Pemilihan + Data Pemesan read-only dari profil + jumlah peserta + catatan) ·
Ringkasan Booking (kode, rincian harga, "Lanjut Pembayaran") · Pembayaran
(Transfer/QRIS/Cash, "Bayar" → upload bukti) · Booking Berhasil · Riwayat Booking ·
Detail Booking (status, pembayaran, invoice) · Profil.

**Admin Web (sidebar: Dashboard, Booking, Data Bus, Paket, Customer, Kalender,
Maintenance, Laporan, Profil, Logout):** Login · Dashboard (Total Booking, Customer, Armada,
Paket) · Kelola Booking (statistik, cari, tabel, detail + verifikasi bukti) · Data Bus ·
Paket · Customer · Kalender per bus · Maintenance · Laporan · Pengaturan info pembayaran ·
Profil Admin.

Setiap layar: loading, empty, error+retry, disabled/pending, success.

## 4. Matriks uji (20 TC laporan, Tabel 4.1)

| TC | Fitur | AC |
| -- | ----- | -- |
| 1 Registrasi | F-01 | 01.1 |
| 2 Login valid · 3 Login gagal | F-01 | 01.2 |
| 4 Pembatasan peran | F-01/NF-01 | 01.3 |
| 5 Tambah bus · 6 Ubah/nonaktifkan bus | F-02 | 02.1, 02.3 |
| 7 Kelola paket · 8 Kelola customer | F-02 | 02.2, 02.4 |
| 9 Pilih paket/tanggal/bus tersedia | F-03/04 | 03.1, 03.2 |
| 10 Booking valid + kunci atomik | F-03/04/NF-02 | 03.3 |
| 11 Cegah double booking | F-04/NF-02 | 03.4, 03.5 |
| 12 Harga + snapshot | F-05/NF-03 | 05.1–05.3 |
| 13 Upload bukti | F-06 | 06.2 |
| 14 Verifikasi setuju · 15 tolak | F-06/07/NF-05 | 06.3, 06.4 |
| 16 Transisi status + pembatalan | F-07/NF-05 | 07.1–07.5 |
| 17 Kalender · 18 Maintenance | F-08/09 | 08.1, 09.1–09.3 |
| 19 Invoice PDF · 20 Laporan | F-10 | 10.1, 10.2 |

## 5. Indeks keputusan

| DEC | Isi | Status |
| --- | --- | ------ |
| DEC-R01 | Rebuild terarah, server tepercaya untuk tulis kritis | Disetujui |
| DEC-R02 | Rumus harga paket×peserta + bus×hari, tanpa biaya tambahan | Disetujui |
| DEC-R03 | Persentase/aturan DP | **Diputuskan 14 Des 2026** — DP 30%, pelunasan paling lambat H-7 (BR-PAY-02, 09–11) |
| DEC-R04 | Tanggal dulu, lalu bus tersedia | Disetujui |
| DEC-R05 | Batas bayar Pending (`PAYMENT_DEADLINE_HOURS`) | **Terbuka (PO)** — default sementara 24 jam |
| DEC-R06 | Kebijakan refund pembatalan Lunas | **Diputuskan 14 Des 2026** — DP hangus bila customer tidak melunasi/membatalkan; bila PO yang membatalkan, dana dikembalikan manual di luar sistem (BR-PAY-12) |
| DEC-R07 | Durasi paket vs rentang tanggal | Asumsi: durasiHari = saran default tanggal pulang, rentang boleh diubah ≤ `MAX_RENTAL_DAYS` (14) |
