# PH-06B-5 — Bukti black box klien (13 Des 2026)

Pengujian black box terhadap **klien Flutter nyata** (customer dan admin, mode debug di Chromium) yang memanggil
**API Express nyata** di atas **emulator Firebase Auth + Firestore** (project `demo-mahendra-booking`). Tidak ada mock
HTTP: pendaftaran, token, transaksi jadwal, unggah bukti dan verifikasi melewati kode produksi yang sama.

## Hasil

Ringkasan: **20/20 PASS**, 0 FAIL (run bersih pada lingkungan yang di-reset).

| ID | Klien | Skenario | Hasil | Catatan | Bukti |
| -- | ----- | -------- | ----- | ------- | ----- |
| TC-01 | Customer (mobile) | Registrasi customer + lengkapi profil, katalog tampil | **PASS** | — | [TC-01](shots/TC-01.png) |
| TC-02 | Customer (mobile) | Registrasi email yang sudah terdaftar ditolak | **PASS** | pesan: Email sudah terdaftar | [TC-02](shots/TC-02.png) |
| TC-03 | Customer (mobile) | Login dengan kata sandi salah ditolak | **PASS** | — | [TC-03](shots/TC-03.png) |
| TC-04 | Customer (mobile) | Login valid membuka beranda | **PASS** | — | [TC-04](shots/TC-04.png) |
| TC-05 | Customer (mobile) | Filter kategori & detail paket menampilkan armada | **PASS** | — | [TC-05](shots/TC-05.png) |
| TC-06 | Customer (mobile) | Form booking kosong ditolak validasi | **PASS** | — | [TC-06](shots/TC-06.png) |
| TC-07 | Customer (mobile) | Ringkasan harga sesuai tarif (Rp500.000, DP Rp150.000) | **PASS** | total Rp500.000; DP Rp150.000; pelunasan Rp350.000 | [TC-07](shots/TC-07.png) |
| TC-08 | Customer (mobile) | Ajukan pesanan → AWAITING_DP, bus ditahan | **PASS** | kode MB-261213-QB9J43 | [TC-08](shots/TC-08.png) |
| TC-09 | Customer (mobile) | Customer lain memesan bus & tanggal yang sama ditolak (konflik jadwal) | **PASS** | • Bus sudah terpakai pada tanggal tersebut.Cek ketersediaan & hitung harga  | [TC-09](shots/TC-09.png) |
| TC-10 | Customer (mobile) | Unggah bukti berkas palsu (teks berekstensi .jpg) ditolak | **PASS** | pesan: Hanya file JPG, PNG atau PDF yang diterima | [TC-10](shots/TC-10.png) |
| TC-11 | Customer (mobile) | Unggah bukti > 5 MB ditolak | **PASS** | pesan: Ukuran file maksimal 5 MB; tombol Kirim bukti nonaktif | [TC-11](shots/TC-11.png) |
| TC-12 | Customer (mobile) | Unggah bukti valid → menunggu verifikasi admin | **PASS** | status: menunggu verifikasi | [TC-12](shots/TC-12.png) |
| TC-13 | Admin (web) | Admin: login kata sandi salah ditolak | **PASS** | — | [TC-13](shots/TC-13.png) |
| TC-14 | Admin (web) | RBAC: akun customer tidak dapat masuk ke aplikasi admin | **PASS** | ditolak: Akses ditolak: akun ini bukan administrator.Keluar  | [TC-14](shots/TC-14.png) |
| TC-15 | Admin (web) | Admin: login valid menampilkan dashboard dengan angka sesuai data | **PASS** | Menunggu DP: 1; customer 2; armada 3/3 | [TC-15](shots/TC-15.png) |
| TC-16 | Admin (web) | Verifikasi bayar: bukti customer tampil lengkap dengan pratinjau gambar | **PASS** | MB-261213-QB9J43; pratinjau gambar tampil | [TC-16](shots/TC-16.png) |
| TC-17 | Admin (web) | Tolak bukti tanpa catatan diblokir (tidak ada request reject) | **PASS** | tidak ada request reject | [TC-17](shots/TC-17.png) |
| TC-18 | Admin (web) | Setujui dengan nominal berbeda dari invoice diblokir | **PASS** | nominal Rp100.000 ≠ Rp150.000; tidak ada request approve | [TC-18](shots/TC-18.png) |
| TC-19 | Admin (web) | Setujui bukti dengan nominal sama → DP terkonfirmasi | **PASS** | dashboard: Terkonfirmasi 1 | [TC-19](shots/TC-19.png) |
| TC-20 | Customer (mobile) | Customer melihat pesanan terkonfirmasi & DP terbayar setelah disetujui admin | **PASS** | Terbayar Rp150.000 · sisa Rp350.000 | [TC-20](shots/TC-20.png) |

Data mentah: [results.json](results.json). Tangkapan layar memuat banner merah bawaan "Running in emulator mode" —
itu bukti bahwa uji tidak menyentuh Firebase cloud.

## Temuan dari black box (tidak tertangkap tes bermock)

1. **Bug klien: path `GET /auth/me` salah.** API menyediakan `GET /me`. Tes widget memakai API palsu yang menjawab
   path yang sama-sama salah, sehingga lulus; pada API nyata setiap pengguna baru gagal dengan "Tidak dapat memuat profil".
   Diperbaiki di `packages/mahendra_api` (customer & admin) dan semua tes terkait.
2. **Gap tooling:** API emulator tanpa bucket menjawab 503 pada unggah bukti. `server.ts` kini memakai penyimpanan
   memori **hanya** bila `FIREBASE_MODE=emulator` dan bucket kosong (tidak pernah di mode cloud).
3. **UI minor (belum diperbaiki):** pada layar admin 1400 px, chip filter "Menunggu" di Verifikasi bayar terpotong
   menjadi dua baris ("Menunggu" → "Menungg/u").

## Cakupan dan batas klaim

- Daftar 20 kasus ini **disusun dari fitur F-01–F-10 yang sudah diimplementasikan**; tabel 4.1 laporan jurnal tidak
  ada di repository, sehingga **pemetaan satu-satu ke Tabel 4.1 belum dilakukan** (perlu daftar kasus dari penulis laporan).
- Klien diuji sebagai **Flutter Web mode debug di Chromium** (viewport 420×860 untuk customer, 1400×900 untuk admin).
  **Build Android / perangkat fisik: NOT_RUN.**
- Byte bukti pembayaran: penyimpanan memori proses (Storage emulator tidak dipakai); Cloud Storage nyata: NOT_RUN.
- Alur yang **belum** punya kasus black box: tolak bukti dengan catatan lalu unggah ulang, pelunasan, mulai/selesai
  perjalanan, kalender/maintenance, armada, rekonsiliasi, ekspor laporan, pembatalan oleh customer (semuanya
  tercakup tes widget/emulator API, bukan black box klien).
- Waktu "sekarang" dari jam sistem (13 Des 2026); tanggal perjalanan uji 22 Des 2026.

## Mengulang

```bash
tools/blackbox/setup.sh        # fixture bukti + bundel Firebase JS lokal (sandbox tanpa akses gstatic)
tools/blackbox/reset.sh        # emulator kosong -> seed -> admin uji -> API (memori penyimpanan bukti)
tools/blackbox/run-flutter.sh  # klien customer :7001 dan admin :7002 (tunggu kompilasi ±1 menit)
node tools/blackbox/suiteA.cjs && node tools/blackbox/suiteB.cjs && node tools/blackbox/suiteC.cjs
```
Akun admin uji `admin.uji@example.test` hanya ada di emulator lokal.
