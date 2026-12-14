# PH-06B-5 / 5b / 6 — Bukti black box klien

Pengujian black box terhadap **klien Flutter nyata** (customer dan admin, mode debug di Chromium) yang memanggil
**API Express nyata** di atas **emulator Firebase Auth + Firestore** (project `demo-mahendra-booking`). Tidak ada mock
HTTP: pendaftaran, token, transaksi jadwal, unggah bukti, verifikasi dan siklus perjalanan melewati kode produksi yang sama.
Run bersih pada lingkungan yang di-reset (13 Des 2026).

## Hasil

Ringkasan: **35/35 PASS**, 0 FAIL.

| ID | Klien | Skenario | Hasil | Catatan | Bukti |
| -- | ----- | -------- | ----- | ------- | ----- |
| TC-01 | Customer (mobile) | Registrasi customer + lengkapi profil, katalog tampil | **PASS** | — | [TC-01](shots/TC-01.png) |
| TC-02 | Customer (mobile) | Registrasi email yang sudah terdaftar ditolak | **PASS** | pesan: Email sudah terdaftar | [TC-02](shots/TC-02.png) |
| TC-03 | Customer (mobile) | Login dengan kata sandi salah ditolak | **PASS** | — | [TC-03](shots/TC-03.png) |
| TC-04 | Customer (mobile) | Login valid membuka beranda | **PASS** | — | [TC-04](shots/TC-04.png) |
| TC-05 | Customer (mobile) | Filter kategori & detail paket menampilkan armada | **PASS** | — | [TC-05](shots/TC-05.png) |
| TC-06 | Customer (mobile) | Form booking kosong ditolak validasi | **PASS** | — | [TC-06](shots/TC-06.png) |
| TC-07 | Customer (mobile) | Ringkasan harga sesuai tarif (Rp500.000, DP Rp150.000) | **PASS** | total Rp500.000; DP Rp150.000; pelunasan Rp350.000 | [TC-07](shots/TC-07.png) |
| TC-08 | Customer (mobile) | Ajukan pesanan → AWAITING_DP, bus ditahan | **PASS** | kode MB-261213-025HF4 | [TC-08](shots/TC-08.png) |
| TC-09 | Customer (mobile) | Customer lain memesan bus & tanggal yang sama ditolak (konflik jadwal) | **PASS** | • Bus sudah terpakai pada tanggal tersebut.Cek ketersediaan & hitung harga  | [TC-09](shots/TC-09.png) |
| TC-10 | Customer (mobile) | Unggah bukti berkas palsu (teks berekstensi .jpg) ditolak | **PASS** | pesan: Hanya file JPG, PNG atau PDF yang diterima | [TC-10](shots/TC-10.png) |
| TC-11 | Customer (mobile) | Unggah bukti > 5 MB ditolak | **PASS** | pesan: Ukuran file maksimal 5 MB; tombol Kirim bukti nonaktif | [TC-11](shots/TC-11.png) |
| TC-12 | Customer (mobile) | Unggah bukti valid → menunggu verifikasi admin | **PASS** | status: menunggu verifikasi | [TC-12](shots/TC-12.png) |
| TC-13 | Admin (web) | Admin: login kata sandi salah ditolak | **PASS** | — | [TC-13](shots/TC-13.png) |
| TC-14 | Admin (web) | RBAC: akun customer tidak dapat masuk ke aplikasi admin | **PASS** | ditolak: Akses ditolak: akun ini bukan administrator.Keluar  | [TC-14](shots/TC-14.png) |
| TC-15 | Admin (web) | Admin: login valid menampilkan dashboard dengan angka sesuai data | **PASS** | Menunggu DP: 1; customer 2; armada 3/3 | [TC-15](shots/TC-15.png) |
| TC-16 | Admin (web) | Verifikasi bayar: bukti customer tampil lengkap dengan pratinjau gambar | **PASS** | MB-261213-025HF4; pratinjau gambar tampil | [TC-16](shots/TC-16.png) |
| TC-17 | Admin (web) | Tolak bukti tanpa catatan diblokir (tidak ada request reject) | **PASS** | tidak ada request reject | [TC-17](shots/TC-17.png) |
| TC-18 | Admin (web) | Setujui dengan nominal berbeda dari invoice diblokir | **PASS** | nominal Rp100.000 ≠ Rp150.000; tidak ada request approve | [TC-18](shots/TC-18.png) |
| TC-19 | Admin (web) | Setujui bukti dengan nominal sama → DP terkonfirmasi | **PASS** | dashboard: Terkonfirmasi 1 | [TC-19](shots/TC-19.png) |
| TC-20 | Customer (mobile) | Customer melihat pesanan terkonfirmasi & DP terbayar setelah disetujui admin | **PASS** | Terbayar Rp150.000 · sisa Rp350.000 | [TC-20](shots/TC-20.png) |
| TC-21 | Admin (web) | Admin menolak bukti dengan catatan; pesanan tetap menunggu DP | **PASS** | MB-261213-Y9NHYP ditolak dengan catatan | [TC-21](shots/TC-21.png) |
| TC-22 | Customer (mobile) | Customer melihat bukti ditolak + catatan, lalu dapat unggah ulang | **PASS** | catatan admin tampil; bukti kedua menunggu verifikasi | [TC-22](shots/TC-22.png) |
| TC-23 | Admin (web) | Admin menyetujui bukti kedua → pesanan 2 terkonfirmasi | **PASS** | dashboard: Terkonfirmasi 2 | [TC-23](shots/TC-23.png) |
| TC-24 | Customer + Admin | Pelunasan: customer unggah bukti, admin setujui → Terbayar penuh | **PASS** | Terbayar Rp500.000 · sisa Rp0 | [TC-24](shots/TC-24.png) |
| TC-25 | Customer (mobile) | Customer membatalkan pesanan → status Dibatalkan | **PASS** | MB-261213-4M0VY2 dibatalkan; alasan kosong ditahan dengan pesan validasi | [TC-25](shots/TC-25.png) |
| TC-26 | Customer (mobile) | Setelah dibatalkan, bus & tanggal yang sama dapat dipesan customer lain | **PASS** | Mahendra 02, 26 Des 2026 berhasil dipesan customer B | [TC-26](shots/TC-26.png) |
| TC-27 | Admin (web) | Mulai perjalanan ditolak bila pelunasan belum diterima (pesanan 2) | **PASS** | pesan: Pelunasan belum diterima; perjalanan belum dapat dimulai | [TC-27](shots/TC-27.png) |
| TC-28 | Admin (web) | Mulai perjalanan pada pesanan lunas → Berjalan | **PASS** | dashboard: Berjalan 1 | [TC-28](shots/TC-28.png) |
| TC-29 | Admin (web) | Selesaikan perjalanan → Selesai; customer melihat status Selesai | **PASS** | dashboard: Selesai 1; customer melihat pesanan selesai | [TC-29](shots/TC-29.png) |
| TC-30 | Customer (mobile) | Rekening belum diisi: customer diberi tahu di layar unggah bukti | **PASS** | — | [TC-30](shots/TC-30.png) |
| TC-31 | Admin (web) | Admin mengisi rekening tujuan (validasi wajib, lalu tersimpan) | **PASS** | tersimpan: Bank Uji Nasional · 1234 5678 90 | [TC-31](shots/TC-31.png) |
| TC-32 | Customer (mobile) | Customer melihat rekening tujuan yang diisi admin | **PASS** | — | [TC-32](shots/TC-32.png) |
| TC-33 | Admin (web) | Admin membuat kategori dan paket baru, mengatur tarif bus, lalu menerbitkan | **PASS** | paket Wisata Uji Bandungan terbit; tarif Rp450.000/hari + Tol Rp75.000 | [TC-33](shots/TC-33.png) |
| TC-34 | Customer (mobile) | Customer melihat paket baru dan harga mengikuti tarif admin | **PASS** | total Rp525.000 = 450.000 + 75.000; DP Rp157.000 | [TC-34](shots/TC-34.png) |
| TC-35 | Customer + Admin | Admin membuat versi kebijakan baru (DP 50%) → ringkasan customer berubah | **PASS** | DP Rp157.000 → Rp262.000 | [TC-35](shots/TC-35.png) |

Data mentah: [results.json](results.json). Tangkapan layar memuat banner merah bawaan "Running in emulator mode" —
bukti bahwa uji tidak menyentuh Firebase cloud.

## Temuan dari black box (tidak tertangkap tes bermock) — semuanya sudah diperbaiki

1. **Path salah `GET /auth/me`** (API: `GET /me`). Tes widget memakai API palsu dengan path yang sama-sama salah;
   pada API nyata setiap pengguna baru gagal "Tidak dapat memuat profil". Diperbaiki di paket bersama.
2. **Daftar "Pesanan saya" basi** setelah mengajukan pesanan: `IndexedStack` mempertahankan state tab sehingga
   pesanan baru tidak muncul sampai aplikasi dimuat ulang. Kini dimuat ulang tiap tab dibuka.
3. **Pembatalan customer dengan alasan kosong diam saja** (dialog tertutup tanpa pesan, controller dibuang terlalu dini).
   Kini dialog menahan dan menampilkan "Alasan pembatalan wajib diisi" (+ tes widget).
4. **Admin: penolakan mulai perjalanan hanya "Status pesanan tidak mengizinkan aksi ini."** Kini menampilkan alasan
   server (`Pelunasan belum diterima`, `Belum waktunya berangkat`, dst.) (+ tes unit).
5. **Admin: chip "Menunggu" terpotong dua baris** karena ikon centang; ikon dimatikan.
6. **Rekening tujuan transfer (06B-6):** layar unggah customer hanya menulis "diinformasikan admin PO". Kini rekening
   diisi admin (Pengaturan) dan ditampilkan; bila belum diisi customer diberi tahu. `SelectableText` tidak masuk ke
   pohon semantics (tidak terbaca pembaca layar) sehingga diganti `SelectionArea`.
7. **`AsyncView` crash pada data `null` yang sah** (`requireData`): layar Pengaturan admin gagal saat rekening belum diisi.
   Ditemukan tes widget saat membangun 06B-6; diperbaiki di kedua klien.
8. **Tooling:** API emulator tanpa bucket menjawab 503 pada unggah bukti; `server.ts` memakai penyimpanan memori hanya bila
   `FIREBASE_MODE=emulator` dan bucket kosong.

## Cakupan dan batas klaim

- Daftar kasus **disusun dari fitur F-01–F-10 yang sudah diimplementasikan**; Tabel 4.1 laporan jurnal tidak ada di
  repository, sehingga **pemetaan satu-satu ke Tabel 4.1 belum dilakukan** (perlu daftar kasus dari penulis laporan).
- TC-27–29 (mulai/selesai perjalanan) hanya bisa terjadi setelah waktu berangkat, sedangkan pemesanan butuh lead time
  24 jam. Jam **server** digeser +11 hari lewat `apps/api/scripts/blackbox-server.ts` (menolak berjalan di luar emulator);
  jam klien dan verifikasi token tetap nyata. Logika waktu produksi tidak diubah.
- Klien diuji sebagai **Flutter Web mode debug di Chromium** (420×860 customer, 1400×900 admin).
  **Build Android / perangkat fisik: NOT_RUN.**
- Byte bukti pembayaran: memori proses (Storage emulator tidak dipakai); Cloud Storage nyata: NOT_RUN.
- TC-30–35 (06B-6) memakai suite F: rekening, katalog/tarif, kebijakan; harga & DP selalu dihitung server (TC-34/35).
- Belum ada kasus black box untuk: kalender/maintenance, armada, rekonsiliasi, ekspor laporan, pembatalan oleh admin,
  kedaluwarsa hold, ubah tarif paket yang sudah ada, kategori/paket nonaktif (semuanya tercakup tes widget/emulator API, bukan black box klien).

## Mengulang

```bash
tools/blackbox/setup.sh      # fixture bukti + bundel Firebase JS lokal (sandbox tanpa akses gstatic)
tools/blackbox/run-all.sh    # reset -> klien -> suite A–D dan F -> API jam +11 hari -> suite E
python3 tools/blackbox/report.py   # menyalin hasil + tangkapan layar ke folder ini
```
Akun admin uji `admin.uji@example.test` hanya ada di emulator lokal.
