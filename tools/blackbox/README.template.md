# PH-06B-5 / 5b / 6 — Bukti black box klien

Pengujian black box terhadap **klien Flutter nyata** (customer dan admin, mode debug di Chromium) yang memanggil
**API Express nyata** di atas **emulator Firebase Auth + Firestore** (project `demo-mahendra-booking`). Tidak ada mock
HTTP: pendaftaran, token, transaksi jadwal, unggah bukti, verifikasi dan siklus perjalanan melewati kode produksi yang sama.
Run bersih pada lingkungan yang di-reset (13 Des 2026).

## Hasil

Ringkasan: {{SUMMARY}}.

| ID | Klien | Skenario | Hasil | Catatan | Bukti |
| -- | ----- | -------- | ----- | ------- | ----- |
{{ROWS}}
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
