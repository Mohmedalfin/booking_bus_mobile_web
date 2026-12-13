# PH-06B — Penyelarasan Sistem dengan Laporan Jurnal

| Atribut   | Keterangan |
| --------- | ---------- |
| Fase      | PH-06B (setelah backend P0 PH-02–06, sebelum PH-07/08) |
| Status    | **Disetujui developer 13 Des 2026. 06B-1 (busDays) dan 06B-2 (pembayaran manual) selesai: backend PASS, integrasi client NOT_RUN. 06B-4 (klien) dan 06B-5 (black box 20/20 PASS, bukti di `evidence/ph-06b-5/`) selesai; 06B-3 ditunda ke akhir** |
| Alasan    | Laporan PP "Implementasi dan Pengembangan Sistem Informasi Booking Bus Pariwisata Multi-Platform" akan dipublikasi sebagai jurnal; sistem dan klaim laporan harus sama dan terbukti teruji |
| Referensi | Laporan F-01–F-10, NF-01–05, Tabel 4.1 (20 test case); DEC-15; BR-PAY-16/17/20–24; BR-SCH-01/03/08/09; arsitektur §5 |

## 1. Keputusan developer (13 Des 2026)

| Topik | Keputusan |
| ----- | --------- |
| Pembayaran | Jalur manual (F-06) ON; Midtrans OFF default lewat flag, kode dan uji sandbox dipertahankan |
| Hold saat bukti menunggu verifikasi | Tetap ditahan sampai batas tinjau `proofReviewGraceMinutes` (nilai produksi: PO) |
| Nominal | Harus sama persis dengan invoice; selisih ditolak dengan catatan |
| File bukti | JPG/PNG/PDF, maks. 5 MB |
| Web admin | Pindah ke Flutter Web (sesuai laporan); scaffold React tidak dihapus tanpa izin terpisah |
| Jadwal | Sistem mengikuti laporan: koleksi `busDays` per bus per hari |
| "Real-time" | Tidak dijawab developer; default: laporan memakai istilah "tersinkronisasi" (aturan Firestore tetap deny-all, akses lewat API) |

## 2. Urutan kerja dan gate

| Langkah | Isi | Status akhir yang dilaporkan |
| ------- | --- | ---------------------------- |
| 06B-1 | `busDays`: jadwal per hari menggantikan `fleetSlots` (guard per bus tetap) | **backend PASS (emulator 154/154)** |
| 06B-2 | Pembayaran manual + flag Midtrans OFF + `displayStatus` 4 tingkat | **backend PASS** (emulator Auth+Firestore; byte store in-memory, lihat `ph-06b-2-manual-payment.md`) |
| 06B-3 | App Check (verifikasi server) dan penjadwal expiry | BLOCKED sampai izin Console/deploy |
| 06B-4 | Klien: Flutter mobile dan Flutter Web admin terhadap API yang sama | uji klien |
| 06B-5 | Black box 20 test case pada klien, bukti/tangkapan layar asli untuk laporan | PASS/FAIL per kasus |
| 06B-6 | Rekening tujuan transfer (API + layar), layar admin katalog/tarif/kebijakan | backend emulator PASS; klien tes + black box (TC-30–35) |
| 06B-7 | UI customer tema gelap-emas (kategori → paket → bus), lupa kata sandi, ubah profil, unduh invoice; seed demo realistis | widget test 19 PASS; black box TC-01–44 PASS (suite G pada `seed:demo`) |

Setiap langkah: uji nyata, commit, push. Tidak ada klaim "100%" tanpa hasil uji yang tercatat.

## 3. Desain `busDays` (06B-1)

- Dokumen `busDays/{busId}_{YYYY-MM-DD}` (tanggal kalender WIB). Satu dokumen = satu bus pada satu hari,
  berisi `kind` (BOOKING/MAINTENANCE), `state` (HOLD/ALLOCATED/BLOCKED), `bookingId`, `holdExpiresAt`,
  `monthKey`, `reason`, `createdBy`.
- Hari yang diduduki = tanggal WIB yang tersentuh interval occupied `[start − buffer, end + buffer)`;
  selaras dengan penghitungan hari tarif CALENDAR_WIB (BR-PRC-02). Perjalanan yang tepat berakhir 00:00
  tidak menduduki tanggal berikutnya.
- Placement: transaksi membaca guard bus + semua dokumen hari lewat `getAll` (dokumen belum ada juga
  ikut dikunci transaksi), menolak bila ada hari bersiaga (HOLD belum kedaluwarsa, ALLOCATED, BLOCKED),
  lalu membuat/menimpa semua hari sekaligus dan menaikkan guard. Dua submit paralel pada hari yang sama
  berkontensi pada dokumen yang sama.
- Hold kedaluwarsa pada hari yang diminta: writer baru menyelesaikan booking stale lalu menimpa dokumen.
- Release (batal/kedaluwarsa/akhir maintenance) menghapus dokumen hari milik booking/blok itu saja
  (cek `bookingId`/kepemilikan). Histori tetap ada di audit dan riwayat booking (BR-SCH-09 direvisi).
- Kalender bulanan dan availability membaca `busDays` per `monthKey`/rentang hari (satu sumber, BR-SCH-10).
- Dipertahankan: `scheduleGuards` (kontensi per bus dan `activeTrip` untuk overrun BR-SCH-11).
- Konsekuensi bisnis (dicatat ke laporan): bus yang sudah dipakai pada suatu tanggal tidak dapat dipesan lagi
  pada tanggal yang sama walau jamnya tidak bertabrakan.
- Dampak kode: skema `fleetSlots` → `busDays`; `schedule-guard.ts`, `schedule.service.ts`, `lifecycle.ts`,
  `booking.service.ts`, penerapan DP di payments, seed, index, uji emulator jadwal/booking/payment.

## 4. Desain pembayaran manual (06B-2)

Alur: invoice DP/pelunasan OPEN → customer unggah bukti (multipart ke API; server memvalidasi tipe/ukuran
dan menulis ke Storage privat `payment-proofs/{bookingId}/{proofId}`) → `paymentProofs/{proofId}`
status PENDING_REVIEW → admin melihat daftar tinjauan → APPROVE atau REJECT(+catatan).

- APPROVE: satu transaksi = receipt (sumber MANUAL_TRANSFER) + alokasi invoice + invoice PAID + efek DP
  (booking CONFIRMED, hari `busDays` ALLOCATED, invoice saldo OPEN) atau pelunasan (paymentSummary PAID)
  + riwayat + audit. Logika ledger PH-05 dipakai ulang, bukan disalin.
- REJECT: status REJECTED + catatan + audit; customer melihat alasan dan dapat unggah ulang.
- Endpoint (rencana): customer `POST /bookings/:id/invoices/:kind/proofs` (multipart), `GET /bookings/:id/proofs`;
  admin `GET /admin/payment-proofs?status=`, `GET /admin/payment-proofs/:id/file`,
  `POST /admin/payment-proofs/:id/approve|reject` dengan `expectedVersion`.
- Flag: `PAYMENT_METHOD=manual|gateway` (default `manual`); jalur yang non-aktif menjawab 404/409 stabil.
- `displayStatus` pada DTO booking: Pending / DP Dibayar / Lunas / Selesai / Dibatalkan (BR-ST-11);
  status internal tidak berubah.
- Dependency baru: parser multipart `busboy` (+ `@types/busboy`). Uji memakai byte store in-memory; uji emulator Storage NOT_RUN.
- Uji wajib: unggah valid/tipe salah/terlalu besar, IDOR, double approve/race dua admin, nominal beda,
  reject lalu unggah ulang, hold dijaga saat PENDING_REVIEW dan lepas setelah grace, approve terlambat
  (rekonsiliasi), cancel vs approve, audit, privasi file.

## 4a. App Check dan penjadwal (06B-3, BLOCKED sampai izin)

- Server memverifikasi token App Check (`X-Firebase-AppCheck`) bila `APP_CHECK_ENFORCE=true`; registrasi
  memakai reCAPTCHA lewat provider App Check. Konfigurasi di Console = perubahan cloud, perlu izin.
- Expiry: Cloud Scheduler memanggil job `/admin/jobs/*` dengan identitas layanan; deploy perlu izin.

## 5. Klien (06B-4)

- Mobile: Flutter, layar sesuai laporan Gambar 4.1–4.10 terhadap kontrak API; alur pembayaran = unggah bukti.
- Admin: Flutter Web, layar sesuai Gambar 4.11–4.14 plus verifikasi pembayaran, kalender, maintenance, laporan.
- Client tidak menetapkan harga, status, atau peran (AGENTS §6).

## 6. Risiko

- 06B-1 menyentuh inti jadwal yang sudah teruji: wajib seluruh suite emulator hijau sebelum commit.
- Hari kalender lebih kasar daripada interval jam; tercatat sebagai batasan.
- Midtrans OFF default: bukti sandbox PH-05 tetap berlaku untuk jalur gateway, tetapi bukan jalur utama.
- Nilai grace tinjau produksi, TTL hold, dan buffer masih menunggu PO (tidak diisi nilai fiktif).

## 8. 06B-6 — rekening tujuan dan layar admin katalog/tarif/kebijakan (13 Des 2026)

Disetujui developer ("lanjut eksekusi") dengan opsi yang diusulkan: rekening sebagai pengaturan yang diedit admin.

- **API baru:** `GET/PUT /admin/payment-instructions` (`expectedVersion` null saat pertama, audit
  `paymentInstructions.update`) dan `GET /payment-instructions` (CUSTOMER). Dokumen `settings/paymentInstructions`
  (`bankName`, `accountNumber` angka/spasi/hubung, `accountHolder`, `note`, `version`). **Tanpa nilai bawaan:** `null`
  sampai admin mengisi; customer melihat "Rekening tujuan belum tersedia". Rules Firestore tetap deny-all.
- **Admin (Flutter Web):** menu *Katalog* (kategori, paket, detail paket dengan tarif per bus + biaya tambahan; tarif
  berversi lewat `expectedVersion`) dan *Pengaturan* (rekening, kebijakan aktif + "Buat versi baru" — versi lama
  immutable; `cancellationRule` diteruskan apa adanya sampai DEC-06).
- **Customer:** layar unggah bukti menampilkan rekening dari server.
- **Batas:** klien tidak menghitung harga/DP; semua angka dari server. Nilai kebijakan dan rekening produksi berasal dari PO.
  Belum ada: unggah foto paket, edit slug/kategori paket, nonaktifkan/hapus tarif selain `isActive`.
- **Bukti:** emulator API 171/171; tes widget admin dan customer; black box TC-30–35
  (`evidence/ph-06b-5/`).

## 9. 06B-7 — UI customer sesuai mock-up dan data demo (13 Des 2026)

- Alur: Beranda (kategori) → daftar paket → detail paket (biaya) → pilih bus → form → detail booking (banner "Booking terkirim", rekening, unduh invoice via share). Pesanan memiliki filter status; profil dapat diubah; lupa kata sandi memberi respons seragam.
- Data demo: `npm run seed:demo` (emulator saja, `demo-*`): 6 bus, 4 kategori, 12 paket, 46 tarif, kebijakan DP 30%. Angka bersifat DEMO, bukan kebijakan PO.
- Foto: aset bundel `asset:<nama>.jpg` (sumber pihak ketiga; ganti dengan foto armada berlisensi sebelum produksi). Storage nyata ditunda.
- Bukti: suite A–F pada seed uji (TC-01–35) dan suite G pada seed demo (TC-36–44) seluruhnya PASS.
- NOT_RUN: build Android, unduh invoice (share_plus) di black box, 06B-3 (App Check + Scheduler), staging/Midtrans sandbox nyata.

## 10. 06B-8 — metode pembayaran ganda (backend, 13 Des 2026)

- Sumber: laporan BAB IV (Gambar 4.7–4.9). QRIS dan Virtual Account di laporan berarti **tujuan bayar yang ditampilkan**; pembayaran tetap manual (unggah bukti + verifikasi admin, DEC-15).
- `settings/paymentInstructions` diperluas kompatibel: rekening utama tetap (`bankName/accountNumber/accountHolder`), ditambah `extraAccounts` (maks 4), `qris {imageKey,label}`, `cash {note}` (informasi saja, tanpa pencatatan tunai). Respons API menambah `accounts[]`, `qris`, `cash`.
- Harga tetap tarif harian × hari + biaya (BR-PRC-01); "harga per orang" pada mockup laporan tidak diikuti.
- Nomor rekening dan QRIS pada seed demo hanya ilustrasi.
- Verifikasi backend: `payment-instructions.test.ts` + suite emulator 172/172 PASS.
- Klien customer (selesai): form (Detail Pemilihan + Data Pemesan) → **Ringkasan Booking** ("Lanjut Pembayaran" membuat booking Pending + hold) → **Pembayaran** (nominal DP, Transfer Bank / QRIS / Cash; Cash informasi, tombol Bayar nonaktif) → unggah bukti → **Booking Berhasil** (kode booking). Detail pesanan menyediakan "Bayar DP/pelunasan". Tanpa metode terkonfigurasi, unggah bukti tetap bisa (perilaku lama).
- Klien admin: penyimpanan rekening utama meneruskan `extraAccounts/qris/cash` agar tidak terhapus; layar pengelolaan metode ganda NOT_RUN (belum dibuat).
- Uji: widget customer 20, admin 17, paket `dart test` 17 PASS; black box TC-01–45 PASS (suite G TC-42/43 baru: metode pembayaran dan Booking Berhasil).
- Aset `qris-demo.png` adalah QR ilustrasi, bukan QRIS PO.

## 11. 06B-9 — penyelarasan tampilan dengan mock-up developer (13 Des 2026)

- Daftar paket berbentuk kartu (foto atas, chip kategori dan tarif, lokasi, deskripsi, tombol "Pilih Paket"); Pilih Bus berfoto potret di kiri dengan tombol "Pilih Bus" di bawah info; "Form Booking" dengan kartu Detail Pemilihan dan kartu Data Pemesan (kontak dari profil, read-only).
- **Harga belum diubah**: kartu dan Pilih Bus menampilkan tarif bus "mulai ... /hari" (model sekarang: tarif harian × hari + biaya, BR-PRC-01/10).
- **Pending keputusan developer (DEC baru):** harga paket per orang × peserta di luar harga bus. Bertentangan dengan BR-PRC-01/08/10; membutuhkan perubahan BR, schema paket (`pricePerParticipant`), mesin harga, admin, seed dan tes. Belum dikerjakan.
- Uji: widget customer 20 PASS; black box TC-01–45 PASS.

