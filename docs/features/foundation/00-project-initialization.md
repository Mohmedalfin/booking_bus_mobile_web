# 00 — Project Initialization

## Mahendra Booking | Foundation Specification

| Atribut     | Keterangan                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------- |
| Document ID | MB-FS-FOUNDATION-00                                                                         |
| Versi       | 0.3.1                                                                                       |
| Status      | Target Firebase disinkronkan; initialization tooling 0.2.0 historis; integrasi baru NOT_RUN |
| Fase        | PH-00 discovery dan PH-01 setup berizin                                                     |
| Tanggal     | 9 Desember 2026                                                                             |
| Berikutnya  | 01-database-foundation.md dan 02-backend-foundation.md                                      |

## 1. Scope dan approval

Developer menyetujui revisi konsep Firebase Auth + Firestore utama + Midtrans gateway
sebelum skenario database. Revisi ini mengubah dokumen, bukan source/dependency/config aktif.
Initialization tidak mengimplementasikan CRUD/auth/booking/payment atau menambah modul kosong.
Stack dan flow baru dimiliki master docs 00–03 v0.3.1; policy numerik PO tetap pending.

## 2. Discovery reuse-first

Periksa AGENTS, Git status/branch/HEAD, manifests/lockfile, entry points, toolchain,
source Firebase/import/config filenames, env variable names, port, database/provider
dan data existing tanpa menampilkan secrets. Bukti lokal tidak membuktikan service
Firebase eksternal kosong. Tidak install, generate, build, write database atau deploy
saat discovery read-only. Missing access = UNVERIFIED.
Root/source aktual mengikuti apps/api, apps/admin-web, apps/customer-mobile.
Tidak menjalankan scaffold/generator baru atau rename demi ilustrasi.

## 3. Keputusan per area

| Area                                 | Keputusan                       | Tindakan setelah plan disetujui                                           |
| ------------------------------------ | ------------------------------- | ------------------------------------------------------------------------- |
| npm/Flutter workspaces dan app shell | RETAIN                          | Pakai manifest/lockfile dan entry points existing                         |
| API business storage                 | REFRACTOR                       | Prisma lama ke Firestore melalui adapter/domain service; tidak DB paralel |
| Authentication                       | ADD/REFRACTOR                   | Firebase Auth client/Admin; tanpa auth/password custom                    |
| Test/config/rules                    | ADD/REFRACTOR                   | Emulator terisolasi, target project guard dan deny direct business access |
| Source/data existing                 | UNVERIFIED untuk layanan remote | Audit akses/data, backup dan keputusan sebelum menghapus/import           |
| UI fitur bisnis                      | ABSENT pada audit awal          | Implementasi per feature spec, bukan initialization                       |
| Tooling hasil 0.2.0                  | RETAIN bila kompatibel          | Bukti run baru diperlukan setelah perubahan dependency                    |

## 4. Plan setup

Ajukan file/dependency/version terdampak, risiko, rollback, data/API change dan test,
lalu approval developer sebelum coding. Jangan menimpa .env/platform config/aset user.
Git init, perubahan runtime global, import/deploy Firebase/rules dan production
memerlukan izin sesuai scope. Kode Prisma/Compose legacy sudah dihapus
dengan approval terpisah (roadmap §7 "Pensiun PostgreSQL/Prisma").

Firebase Admin SDK server-only, public Firebase client config tidak memuat private
credential. API 4000, Vite 5173, mobile web 5174 (wajib, sesuai restriksi referrer key web).
Test memakai emulator project khusus dan tidak boleh fallback production.
Versi SDK Firebase belum dipilih; pin setelah compatibility review, bukan latest otomatis.
Dio/Riverpod/go_router satu pola aktif ketika fondasi client diimplementasikan.

## 5. Verifikasi dan acceptance

| ID         | Gate  | Bukti                                                                                   |
| ---------- | ----- | --------------------------------------------------------------------------------------- |
| INIT-AC-01 | PH-00 | Root/Git/manifest/app/data akses terinventarisasi, perubahan user terlindungi           |
| INIT-AC-02 | PH-00 | Matriks RETAIN/REFRACTOR/ADD/UNVERIFIED dan tindakan minimum                            |
| INIT-AC-03 | PH-00 | Firebase project/data existing dipetakan; stack baru disetujui, akses tidak diasumsikan |
| INIT-AC-04 | PH-00 | Plan setup/path/versi/risiko/rollback dan approval tercatat                             |
| INIT-AC-05 | PH-01 | Tidak scaffold/DB/provider paralel; perubahan sesuai plan                               |
| INIT-AC-06 | PH-01 | Manifest/lockfile kompatibel, env dev/test/staging terpisah, credential tidak bocor     |
| INIT-AC-07 | PH-01 | Startup API/admin/mobile dan health Firebase yang relevan dibuktikan                    |
| INIT-AC-08 | PH-01 | README, lint/typecheck/analyze/test/build dan limitasi/diff terverifikasi               |

Hasil initialization 0.2.0 pada roadmap §7 tetap historis. Firebase-specific INIT,
DB/BE/client gates baru belum PASS. Skenario collection/index/security rules dan
migration/cutover disusun pada foundation 01; dokumen ini tidak menetapkannya.
