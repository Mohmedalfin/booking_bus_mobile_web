# Mahendra Booking

Target perancangan aktif: **Firebase Authentication + Cloud Firestore sebagai database
utama + Express API + Midtrans Snap sandbox**, dengan Flutter customer dan React admin.
Lihat [PRD 0.3.1](docs/01-product-requirements.md),
[business rules](docs/02-business-rules.md) dan
[arsitektur](docs/03-system-architecture.md).

## Status source dan rancangan

Konfigurasi Firebase admin web dan Flutter sudah terpasang dari app yang didaftarkan.
API menggunakan Firebase Admin/Firestore; emulator Auth/Firestore terisolasi tersedia.
Lihat [konfigurasi Firebase](docs/features/foundation/firebase-configuration.md).
Login UI, booking, pembayaran dan anti double booking belum diimplementasikan.
Compose DB, dependency dan schema Prisma yang masih ada merupakan artefak legacy.
Jangan mengaktifkannya sebagai database transaksi kedua untuk target baru.

| Aplikasi | Lokasi               | Target                                                          |
| -------- | -------------------- | --------------------------------------------------------------- |
| API      | apps/api             | Express/TypeScript/Zod + Firebase Admin                         |
| Admin    | apps/admin-web       | React/Vite/Tailwind + Firebase client Auth, data bisnis via API |
| Customer | apps/customer-mobile | Flutter + Firebase client Auth, data bisnis via API             |

npm workspace hanya API/admin. Nama package Dart dan identitas platform dipertahankan.

## Alur target

Quote harga server, submit atomik booking/hold/invoice DP, checkout gateway,
verifikasi backend, DP terbayar/booking dikonfirmasi, pelunasan, perjalanan dan selesai.
Harga tarif harian × jumlah hari + biaya tambahan. Status booking dan dana dipisah.
Kalender bulanan, invoice PDF serta laporan PDF/Excel wajib P0. Manual payment OFF.
CALENDAR_WIB dan komponen harga dikunci developer pada BR §7. Nominal tarif/fee aktual serta policy DP/hold/refund masih memerlukan data PO; fixture bukan tarif operasional.

## Toolchain existing

Node 24.12.0 pada .node-version. Node lokal terisolasi sudah tersedia pada laptop awal;
global Node dapat berbeda. Dari root repository, pada setiap terminal:

```powershell
. .\scripts\use-node.ps1
npm.cmd ci
```

Pada checkout baru, alternatif Node lokal:

```powershell
npm.cmd install --prefix .tooling/node --no-package-lock --no-audit --no-fund node@24.12.0
. .\scripts\use-node.ps1
```

Script aktivasi hanya mengubah PATH sesi dan membuat launcher lokal yang di-ignore,
bukan mengganti Node global. Jika PowerShell memblokir script lokal yang sudah direview,
gunakan Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass pada terminal tersebut.
Git belum diinisialisasi saat audit; jangan mengklaim branch/commit/diff tersedia.

Flutter laptop awal: C:\Users\LENOVO\flutter. SDK Android lokal:
C:\Users\LENOVO\AppData\Local\Android\Sdk. Di laptop lain gunakan SDK sendiri.
Panduan menjalankan shell Flutter: [README mobile](apps/customer-mobile/README.md).
Script dev existing: npm.cmd run dev:admin (5173), npm.cmd run dev:api (4000).
API lokal saat ini memilih cloud project mahendra-booking-dev. ADC lokal mengarah
ke private key di luar workspace; akses baca cloud dan readiness HTTP 200 sudah teruji.
Laptop/environment lain memerlukan kredensial server sendiri; client config tidak
memberikan akses Admin SDK. Untuk pengembangan tanpa kredensial cloud, gunakan emulator dan env sesuai
panduan konfigurasi Firebase. Emulator memakai demo-mahendra-booking.

## Quality checks source existing

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd test
npm.cmd run build
npm.cmd run firebase:verify
```

db:generate/db:validate hanya generator/validasi Prisma legacy; tidak diperlukan untuk
startup Firebase. firebase:verify menguji Auth, token Admin SDK, akses Admin Firestore
dan Rules deny-all pada emulator, tanpa menulis data cloud. Quality checks ini belum
membuktikan acceptance fitur bisnis Firebase 0.3.1.

Untuk mobile, dari apps/customer-mobile gunakan flutter analyze, flutter test dan
flutter build web; Android build/integration diuji terpisah.
API base /api/v1; emulator Android ke host 10.0.2.2:4000. Base URL/config hanya publik,
tanpa private Firebase credential atau gateway Server/Signature Secret Key.

## Berikutnya

Review policy harga/hari/DP/hold/refund pada Business Rules 02.
Susun [skenario dan plan database Firebase](docs/features/foundation/01-database-foundation.md)
serta [adaptasi backend](docs/features/foundation/02-backend-foundation.md) sebelum coding.
Project/emulator, SDK, env dan health sudah disiapkan. Plan database berikutnya mencakup
collection/query/index, Rules/guard transaksi dan authorization bisnis. Cleanup artefak
Prisma/Compose dikerjakan sesuai scope berikutnya. Jangan menimpa .env existing.
Provider file/export dan merchant sandbox/callback memerlukan konfigurasi sah.
Tidak ada deploy Firebase/rules, import data atau transaksi production dalam revisi dokumen.
[Roadmap](docs/04-development-roadmap.md) menyimpan keputusan, gate dan bukti historis.
