# Foundation setup — 9 Desember 2026

> **Status 0.3.1:** stack PostgreSQL/Prisma/Compose pada catatan ini sudah dihapus dari
> source (roadmap §7 "Pensiun PostgreSQL/Prisma"). Baca sebagai sejarah, bukan instruksi setup.
>
> Catatan historis persiapan awal. Hasil initialization terbaru, approval, status AC
> dan blocker tersedia pada [roadmap §7](04-development-roadmap.md#7-log-fase-dan-handover).

Permintaan developer pada sesi ini mengizinkan persiapan stack arsitektur 03
dan mengganti jalur admin aktif dengan React. Ini bukan persetujuan policy bisnis,
provider production, implementasi seluruh ERD atau eksekusi migrasi.

## Keputusan teknis lokal

- Modular monolith Express TypeScript di apps/api dan React SPA di apps/admin-web.
- npm workspaces dengan versi dependency langsung exact dan package-lock bersama.
- Prisma 7.10.1 + adapter-pg; ESM; generate client lokal; DATABASE_URL pada Prisma config.
- Target Node 24.11.1 LTS, TypeScript 5.9.3. Mesin ditemukan Node 20.20.0.
- Target project Node 24.11.1+, termasuk dependency transitif Prisma. Aktivasi runtime
  terisolasi dan launcher npm Windows ada pada scripts/use-node.ps1.
- PostgreSQL development dapat memakai instance Laragon atau Compose PostgreSQL 16.11;
  Docker daemon belum aktif saat audit. Belum menghubungkan atau membuat DB.
- Mobile dipindah ke apps/customer-mobile sesuai permintaan developer; seluruh aplikasi aktif berada di apps/.
  Nama package Dart booking_bus_mobile dipertahankan agar import dan identitas platform tetap konsisten.
- Seluruh isi admin Flutter lama sudah dihapus; entry point admin aktif hanya apps/admin-web.
  Pada audit initialization berikutnya, direktori legacy sudah tidak tersedia.
- Belum memilih storage/SMTP/Midtrans merchant. P1 false secara default.

## Batas implementasi

Foundation menyediakan HTTP app factory, health live/ready, request ID, error envelope,
body limit, CORS allowlist, Helmet, env validation untuk startup foundation, Prisma client,
graceful shutdown, admin shell dengan query koneksi API, build/typecheck/lint dan test HTTP.

Env auth/payment/email/storage adalah placeholder persiapan. Validasi modul spesifik
wajib ditambahkan sebelum modul diaktifkan. Tidak ada endpoint bisnis, auth guard,
Argon2/JWT implementation, migration, seed, default credentials atau koneksi gateway.
Schema saat ini hanya User/Role; ERD lengkap tidak diklaim selesai.

## Pekerjaan berikutnya

1. Gunakan Node target, aktifkan PostgreSQL development terpisah dan verifikasi readiness.
2. Setujui feature spec auth, storage dan SMTP uji; siapkan schema identitas lengkap,
   provisioning admin, auth/session/RBAC dan uji negatif.
3. Review model transaksi, policy DEC-02–06 dan SQL constraint sebelum migrasi.
4. Implementasi master, booking/scheduling, payment sandbox dan laporan sesuai urutan dependensi.
5. Pasang Dio, Riverpod dan go_router bersama fondasi navigasi/state mobile.
6. Database integration/concurrency tests, Playwright, Flutter integration tests dan CI
   ditambahkan ketika use case dan kontraknya tersedia. Semua AC bisnis tetap NOT_RUN.

## Hasil verifikasi foundation

- Node 24.11.1 lokal terisolasi tersedia; Node global tidak diganti.
- Prisma validate/generate, typecheck, build API/admin, lint dan 4 test HTTP lulus.
- Smoke API hasil build: live HTTP 200; readiness HTTP 503 tanpa PostgreSQL.
- Audit awal ditindaklanjuti: Prisma 7.10.1, React Router 7.18.7, Vite 7.3.8, Zod 4.6.7, Vitest 4.1.12 dan typescript-eslint 8.75.0.
- Override Effect 3.22.1 dalam major 3 memperbaiki GHSA-7589-6fvf-x4pw pada dependency Prisma config. Generate/validate diuji setelah override; review ulang saat upgrade Prisma.
- Effect 3.22.1 juga dipin sebagai devDependency root agar patch terpasang eksplisit pada npm workspace. Dependency telah dipasang bersih; build dan test diulang. npm ls dapat menandai requirement upstream Prisma yang exact sebagai invalid; gunakan audit dan pemeriksaan build/config yang dicatat, lalu review override ketika Prisma merilis patch upstream.
- Audit npm terakhir melaporkan 0 advisory (9 Desember 2026). Ini hasil scan dependency, bukan sertifikasi keamanan aplikasi.

