# 04 — Development Roadmap

| Atribut | Keterangan                                                                  |
| ------- | --------------------------------------------------------------------------- |
| Versi   | 0.3.1                                                                       |
| Tanggal | 9 Desember 2026                                                             |
| Status  | Konfigurasi SDK/adapter Firebase dimulai; database dan fitur bisnis belum diimplementasikan |

## 1. Baseline dan persetujuan

Persetujuan developer pada sesi ini: menggabungkan booking terbaru dengan payment
gateway, Firestore sebagai database utama dan Firebase Auth, lalu menyelaraskan
PRD/rules/arsitektur sebelum skenario database. Ini menggantikan keputusan stack
PostgreSQL/Prisma sebelumnya untuk target. Tidak mengizinkan perubahan source,
penghapusan dependency/data, deployment rules atau penggunaan production credentials.
Persetujuan lanjutan developer mencakup konfigurasi Firebase dari app web/Android yang
telah didaftarkan sebelum merancang database; scope dan bukti dicatat di bawah.

## 2. Mapping

apps/api (Express), apps/admin-web (React), apps/customer-mobile (Flutter) tetap.
Adapter runtime API kini Firebase Admin/Firestore; SDK Auth admin web/Flutter terpasang.
Artefak Prisma/Compose masih legacy. Nama collection/index/rules bisnis diputuskan pada
skenario/plan foundation 01; versi SDK konfigurasi awal tercatat pada panduan Firebase.
Data existing/cloud project/merchant belum diaudit. Jangan menyimpulkan kosong.

## 3. Fase dan gate

| Fase         | Pekerjaan                                                                    | Gate                                                               |
| ------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| PH-00 revisi | Kunci konsep/FR/BR/teknologi dan tandai legacy                               | Review konsistensi 0.3.1; policy terbuka tercatat                  |
| PH-01        | Skenario data Firebase, adapter/config/rules/emulator dan backend foundation | Plan DB/BE disetujui; DB-AC/BE-AC target baru                      |
| PH-02        | Firebase Auth/profil/role/ownership                                          | Uji token, disabled/revoked, bootstrap dan IDOR                    |
| PH-03        | Master bus/paket/tarif/biaya dan policy                                      | Rule harga/day count sah dan katalog konsisten                     |
| PH-04        | Quote/submit/hold/kalender bulanan                                           | Concurrency termasuk query kosong dan maintenance; expiry/cancel   |
| PH-05        | DP/pelunasan Midtrans sandbox                                                | Signature/status/dedup/late payment/timeout dan reconciliation     |
| PH-06        | Invoice PDF, ekspor PDF/Excel, dashboard dan integrasi P0                    | Dataset/filter/total/privasi, Android/admin terhadap API yang sama |
| PH-07        | Notifikasi/GPS/grafik P1                                                     | Hanya setelah approval dan P0 stabil                               |
| PH-08        | Regression/restore/handover/release                                          | Semua AC P0 lulus; production approval terpisah                    |

Tidak ada tanggal release baru yang diasumsikan. Rencana 14 hari versi lama harus
direbaseline bersama akses/merchant dan effort adaptasi.

## 4. Keputusan dan blocker

DEC-08 target Firebase Auth/Firestore/Express disetujui. DEC-14 enam prioritas P0
disesuaikan gateway; manual OFF. DEC-03 revisi 0.3.1 mengunci CALENDAR_WIB, tarif bus/driver/BBM, biaya PER_TRIP/PER_RENTAL_DAY dan snapshot berdasarkan delegasi developer. Nominal tarif/fee dan cakupan rute/paket aktual tetap diisi dari data PO. DEC-05 hold saat submit disetujui tetapi TTL/buffer/lead time belum.
DEC-06 gateway DP+pelunasan disetujui tetapi besaran/deadline/cancel/refund belum.
DEC-09 sandbox dipilih, akun/metode/key/callback belum terbukti. DEC-07/13 data/proyek
existing, Git/remote dan akses cloud UNVERIFIED. Tidak ada bukti persetujuan kebijakan PO.

## 5. Plan berikutnya dan rollback

Sebelum coding: inventory pemakaian Prisma/Compose/env, audit akses Firebase tanpa
credential dump, petakan skenario data/query/Rules/guard/dedup, pilih SDK versions,
susun adaptasi adapter/env/auth/tests dan removal legacy dengan backup/rollback.
Rencanakan Rules deploy/index/import terpisah dengan target project eksplisit.
Snapshot dokumen 0.2.0 disimpan sebelum revisi di .tooling/design-baseline-backup-\*;
Git tidak tersedia, review menggunakan comparison/hash, tanpa commit/push.
Source/config/runtime tidak diubah oleh revisi dokumentasi.

## 6. Acceptance dan bukti

Semua INIT/DB/BE/AC produk Firebase baru NOT_RUN. Hasil initialization 0.2.0 tidak
membuktikan schema Firestore, Rules, auth, gateway atau concurrency baru.
Audit dokumen mencakup 69 FR existing tetap ada, tambahan ekspor/invoice, consistency
flow submit-hold, uang/status, no PostgreSQL target, no custom auth paralel, link
internal dan perubahan terbatas dokumen. Pemeriksaan dokumen bukan uji runtime.

## 7. Log fase dan handover

### Revisi konsep 0.3.1

- Target diselaraskan ke Overview/PRD/Rules/Architecture 0.3.1 dan foundation 00–02.
- Formula server tarif×hari+biaya, hold pada submit, gateway DP/saldo, status terpisah,
  kalender bulanan, PDF/Excel/invoice P0, Auth/Rules/IAM dipertahankan sebagai kontrak.
- Kode/dependency/Compose/Prisma masih legacy; tidak dihapus atau dimigrasikan.
- Verifikasi dokumen PASS: 69 FR lama dipertahankan, total menjadi 71 dengan FR-M09-06/07;
  INIT-AC (8), DB-AC (11) dan BE-AC (11) tetap dapat ditelusuri dengan kontrak baru.
- Pemeriksaan tautan lokal dan fence Markdown PASS; Prettier check pada 10 dokumen
  yang direvisi PASS. Pemeriksaan konsistensi meninjau target database, auth, submit/hold,
  gateway, harga, status, laporan dan penandaan bagian historis.
- Perintah aktual: node .tooling/verify-concept-docs.mjs dan Prettier --check pada
  README, AGENTS, master 00–04 dan foundation 00–02. Script audit lokal dan snapshot
  tersedia di .tooling; Git tidak tersedia sehingga tidak ada commit/diff Git.
- package.json dan package-lock.json cocok dengan snapshot initialization awal;
  tidak ada perubahan runtime, install SDK, skema aktif, Rules deploy atau akses DB.
- Uji aplikasi, concurrency Firebase dan gateway tidak dijalankan karena perubahan
  hanya dokumen; seluruh hasil fitur 0.3.1 tetap NOT_RUN. Policy PO tetap open.
- Next: review konsep/parameter, lalu skenario dan implementation plan foundation 01.

### Revisi harga 0.3.1

Developer menyerahkan rekomendasi mesin harga kepada agent. BR-PRC-09–12 dan contoh
wajib ditambahkan: kalender WIB/end eksklusif, basis biaya, cakupan tarif dan
konsistensi bus/quote/snapshot. Perubahan hanya dokumen. Policy DP/hold/refund terpisah.
Verifikasi PASS: node .tooling/verify-pricing-policy.mjs memeriksa lima contoh hari
kalender WIB dan total fixture pada BR §7.2; ini uji contoh dokumen, bukan mesin
harga aplikasi. node .tooling/verify-concept-docs.mjs memastikan 71 FR, ID AC,
tautan lokal, fence Markdown dan manifest runtime tetap konsisten. Prettier check
pada dokumen yang direvisi PASS. Tidak ada uji runtime fitur harga karena kode
fiturnya belum diimplementasikan.

### Bukti historis initialization 0.2.0 (bukan acceptance Firebase baru)

### Initialization — discovery

Root: D:/laragon/www/booking_bus. Git status/branch/HEAD gagal karena tidak ada
repository Git; diff dan SHA tidak tersedia. Tidak menjalankan git init.

| Area        | Bukti aktual                                  | Kondisi dan keputusan                                                   | Tindakan                                                      |
| ----------- | --------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| Workspace   | package.json, package-lock.json v3            | RETAIN; dependency manifest API/admin cocok dengan lock                 | Uji npm ci                                                    |
| Toolchain   | .node-version, binary Node lokal              | Node global 20.20.0; lokal 24.11.1; launcher yang dirujuk README hilang | ADD launcher tanpa mengganti Node global                      |
| API         | app.ts/server.ts/env.ts/db/client.ts          | PARTIAL foundation; health/middleware/config tersedia; RETAIN           | Startup/test/build; BE lengkap tetap spec 02                  |
| Admin       | main.tsx/App.tsx/api/client.ts/vite.config.ts | PARTIAL foundation; query live tersedia; RETAIN                         | Build dan smoke proxy                                         |
| Mobile      | pubspec.yaml/lib/main.dart/test               | PARTIAL foundation; layar awal saja; RETAIN                             | Analyze/test/build web; Dio/Riverpod/router belum aktif       |
| Android     | android/local.properties                      | REFRACTOR; sdk.dir masih path Mac                                       | Ganti path SDK lokal; app ID dipertahankan                    |
| Database    | prisma/schema.prisma, Compose                 | PARTIAL; User/Role saja; migration/seed tidak ada                       | DB live dan skema P0 pada spec 01                             |
| Firebase    | manifests, source aktif, config filenames     | ABSENT pada source yang diperiksa; eksternal UNVERIFIED                 | Tidak menambah/menghapus layanan Firebase                     |
| Environment | root/API/admin env examples                   | RETAIN; .env aktual belum ada saat discovery                            | Setup aman terdokumentasi; tidak isi kredensial layanan palsu |
| Roadmap     | docs/04-development-roadmap.md                | ADD; file sebelumnya tidak tersedia                                     | Roadmap minimal ini                                           |

Inventaris fitur dari source aktif (bukan sertifikasi service remote):

| Modul   | Status         | Area CU/AD dan bukti                                                          |
| ------- | -------------- | ----------------------------------------------------------------------------- |
| M01/M02 | ABSENT         | CU-01/03, AD-01/06/11: belum ada auth/profile; model User saja                |
| M03/M04 | ABSENT         | CU-02/04/05, AD-04/05: belum ada katalog/master                               |
| M05/M06 | ABSENT         | CU-06/07/09, AD-03/07: belum ada booking/scheduling                           |
| M07     | ABSENT         | CU-08, AD-08: belum ada invoice/gateway                                       |
| M08     | ABSENT, P1 off | CU-10: adapter/outbox belum ada                                               |
| M09     | ABSENT         | AD-02/09: shell admin bukan dashboard transaksi                               |
| M10     | ABSENT, P1 off | CU-11, AD-10: tracking belum ada                                              |
| M11     | PARTIAL        | Helmet/CORS/body limit/error/request ID tersedia; auth/audit domain belum ada |
| M12     | PARTIAL        | Layar awal Flutter dan test; belum integrasi API/customer flow                |

### Initialization — verification (9 Desember 2026)

Environment aktual: Windows/PowerShell, Node 24.11.1 lokal, npm 11.11.0,
Flutter 3.50.2/Dart 3.14.2, JDK 21.0.9, Android SDK lokal Windows.
Binary psql 14.5 ditemukan; ini bukan bukti server DB aktif atau versi DB Compose.
Port yang didokumentasikan: API 4000, admin 5173, web preview mobile 8080, DB 5432.

| Perintah/check aktual                                                       | Status  | Bukti/limitasi                                                                      |
| --------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------- |
| Dot-source scripts/use-node.ps1 dua kali; node --version; npm.cmd --version | PASS    | Node 24.11.1/npm 11.11.0; PATH tidak berubah pada aktivasi kedua                    |
| npm.cmd ci --no-audit --no-fund                                             | PASS    | 483 paket terpasang dari lockfile; tanpa mengubah manifest/versi dependency         |
| npm.cmd run db:generate                                                     | PASS    | Prisma Client 7.10.1 digenerate; tidak menjalankan migration                        |
| npm.cmd run db:validate                                                     | PASS    | Schema User/Role valid; bukan bukti ERD lengkap atau DB live                        |
| npm.cmd run lint                                                            | PASS    | ESLint exit 0                                                                       |
| npm.cmd run typecheck                                                       | PASS    | API/admin tsc exit 0                                                                |
| npm.cmd test                                                                | PASS    | 1 file, 4 test HTTP; dependency DB diinjeksi                                        |
| npm.cmd run build                                                           | PASS    | API TypeScript dan Vite admin berhasil                                              |
| npm.cmd run format:check                                                    | PASS    | Semua file yang tercakup sesuai Prettier                                            |
| Flutter analyze dari apps/customer-mobile                                   | PASS    | No issues found                                                                     |
| Flutter test dari apps/customer-mobile                                      | PASS    | 1 widget test lulus                                                                 |
| Flutter build web --no-pub                                                  | PASS    | build/web terbentuk; bukan bukti APK Android                                        |
| Smoke API hasil build                                                       | PASS    | /api/v1/health/live HTTP 200, status ok                                             |
| Smoke unready                                                               | PASS    | /api/v1/health/ready HTTP 503 saat URL probe loopback port 1 sengaja tidak tersedia |
| Smoke admin dev server dan /api proxy                                       | PASS    | HTML admin HTTP 200; proxy /api/v1/health/live HTTP 200, status ok                  |
| DB aktual/migration/seed/integration/concurrency                            | NOT_RUN | Scope foundation 01; belum ada DB development/test tervalidasi                      |
| Android APK/emulator flow                                                   | NOT_RUN | SDK path diperbaiki; build/flow Android memerlukan gate client tersendiri           |
| Git diff/commit/branch                                                      | BLOCKED | Git belum diinisialisasi; snapshot file dan hash dipakai untuk review lokal         |

Smoke memakai proses API/Vite sementara, dihentikan setelah uji. URL probe DB bukan
kredensial layanan aktif dan tidak ditulis ke .env. Tidak ada database yang dibuat,
dimigrasikan, di-reset atau diberi seed. Tidak ada remote/provider yang diaktifkan.
Tidak ada UI baru atau dependency/state/router mobile tambahan.

Catatan tooling: npm ci mengeluarkan peringatan deprecation ESLint 9.39.1.
Dependency dipertahankan sesuai plan; upgrade ESLint adalah pekerjaan terpisah,
bukan alasan mengklaim lint/test gagal atau keamanan produksi terjamin.

### Status INIT acceptance criteria

| ID         | Status  | Kesimpulan scope initialization                                                                |
| ---------- | ------- | ---------------------------------------------------------------------------------------------- |
| INIT-AC-01 | PASS    | Root, Git absent, manifest, entry point dan akses lokal terinventarisasi                       |
| INIT-AC-02 | PASS    | Matriks reuse/gap tersedia; tidak scaffold ulang                                               |
| INIT-AC-03 | PARTIAL | Stack/path lokal disetujui; akses/data Firebase dan database eksternal masih UNVERIFIED        |
| INIT-AC-04 | PASS    | Plan, risiko, snapshot rollback dan approval developer tercatat                                |
| INIT-AC-05 | PASS    | Struktur/apps dan package identity dipertahankan; perubahan sesuai plan                        |
| INIT-AC-06 | PARTIAL | Install/toolchain/lockfile teruji; isolasi DB dev/test dan env database menunggu foundation 01 |
| INIT-AC-07 | PARTIAL | Startup/API/proxy/build web terbukti; readiness DB nyata dan Android belum diuji               |
| INIT-AC-08 | PASS    | README aktual, evidence dan limitasi tercatat; diff Git tidak tersedia dan tidak diklaim       |

### Handover

Plan initialization yang disetujui sudah diimplementasikan dan siap review developer.
Full PH-01 dan AC produk belum dinyatakan PASS. Langkah berikutnya adalah implementation
plan foundation 01 untuk DB development/test, schema P0, constraint dan migrasi yang
direview; jangan langsung menjalankan migration berdasarkan catatan initialization ini.
Backend foundation 02 menyusul sesuai dependensinya. Git init belum disetujui.

### Konfigurasi awal Firebase — 9 Desember 2026

**Approval/scope:** developer meminta konfigurasi sistem dari app web dan Android
yang sudah didaftarkan, sebelum rancangan database. Sumber aktual adalah root
arsitek_dir.md (dua config web) dan google-services.json. Link backup arsitek_dir.md
hanya berisi pohon direktori lama; file sumber tetap dipertahankan. Project ID,
sender ID dan Android package divalidasi konsisten: mahendra-booking-dev dan
com.example.booking_bus_mobile.

**Perubahan:** Firebase Admin 14.6.0 pada API; Firebase Web 13.4.0 pada admin;
Flutter Core 5.2.0/Auth 7.1.0 pada mobile. Admin dan customer web memakai app ID
berbeda sesuai pendaftaran. Adapter runtime API menjadi Firestore dengan readiness
read-only dan env mode cloud/emulator eksplisit. Build API tidak menjalankan Prisma.
Artefak Prisma/Compose belum dihapus dan tidak menjadi database runtime kedua.
Node lokal disesuaikan menjadi 24.12.0 sesuai dependency; Node global tidak diubah.
Android memakai plugin Google Services, wrapper Gradle 9.3.1 bin dan AGP 9.1.1
sesuai minimum Flutter terpasang. Tidak ada bypass validasi dependency Android.

**Isolasi:** CLI default demo-mahendra-booking, Auth 9099, Firestore 8085,
UI 4001 pada loopback. Rules lokal deny-all, index kosong; tidak dideploy ke cloud.
Env menolak emulator tanpa demo project/host lokal dan menolak test menuju cloud.
Smoke membuat/menghapus hanya user Auth sintetis lokal, memverifikasi ID token
dengan adapter API aktual, memeriksa readiness/read Firestore Admin tanpa menulis
dokumen, lalu membuktikan client terautentikasi tetap ditolak Rules.

**Bukti verifikasi:**

| Pemeriksaan | Status | Hasil/batas |
| --- | --- | --- |
| npm install/ci dan lockfile | PASS | Instalasi bersih teruji; satu percobaan awal ECONNRESET pulih pada retry |
| npm run lint / typecheck / test / build | PASS | API/admin terkompilasi; 9 test pada 2 file lulus |
| npm run format:check | PASS | File apps/README sesuai Prettier |
| npm run firebase:verify | PASS | Auth/token, adapter API readiness/read, dan Rules deny-all pada emulator |
| Flutter analyze --no-pub | PASS | No issues found |
| Flutter test --no-pub | PASS | 1 widget test |
| Flutter build web --no-pub | PASS | build/web terbentuk; tidak membuktikan runtime Android |
| Flutter build apk --debug --no-pub | BLOCKED | Minimum Gradle/AGP diperbaiki; worker menunggu sdkmanager --install ndk;28.2.13676358. Metadata/compiler NDK belum tersedia. Pemeriksaan dihentikan, exit 1; APK belum terbentuk |
| npm audit --omit=dev | FAIL | 4 affected entries high dari bundled gRPC 1.9.16 SDK Firestore client; override tidak mengganti bundle dan dikembalikan |
| Koneksi Firestore cloud API | BLOCKED | Kredensial server ADC belum tersedia; client config tidak memberi akses Admin SDK |
| Login UI/cloud dan deploy cloud Rules | NOT_RUN | Di luar scope konfigurasi SDK/emulator; tidak ada deploy |
| Business DB/booking/payment/concurrency | NOT_RUN | Belum dirancang/diimplementasikan; bukan cakupan konfigurasi |
| Git diff/commit | BLOCKED | Workspace belum repository Git; tidak ada commit dibuat |

Windows pub add mengunduh paket tetapi melaporkan kebutuhan Developer Mode untuk
symlink plugin. Analyze/test/web build berhasil; pengaturan Windows tidak diubah.
Snapshot sebelum konfigurasi ada di .tooling/firebase-setup-backup-db3a0492.
Panduan env, kredensial dan emulator ada di
[firebase-configuration.md](features/foundation/firebase-configuration.md).

**Handover:** fondasi SDK/emulator dapat dipakai untuk merancang collection/query/
index/guard transaksi berikutnya. Full PH-01, akses cloud, fitur login dan acceptance
bisnis belum dinyatakan PASS. Draft SQL database-design.md belum dikonversi atau
dijalankan. Jangan menjalankan migration SQL atau deploy Rules dari catatan ini.

### Lanjutan Service Account / ADC — 9 Desember 2026

**Approval:** developer menyediakan mahendra-dev-server.json hasil Generate new
private key dan meminta melanjutkan tahap Service Account/ADC. Scope terbatas pada
penyimpanan kredensial lokal, env server dan verifikasi akses cloud read-only.

**Perubahan:** file divalidasi bertipe service_account, project mahendra-booking-dev
dan private key RSA valid, tanpa menampilkan key/token. File dipindahkan keluar
workspace ke C:\Users\LENOVO\secrets\mahendra-dev-server.json dan ACL dibatasi pada
user Windows saat ini serta SYSTEM. apps/api/.env menunjuk path file melalui
GOOGLE_APPLICATION_CREDENTIALS; private key tidak disalin ke env/client. Nama file
upload ditambahkan ke .gitignore. Tidak ada perubahan source runtime/dependency,
IAM, Rules/index, schema, atau data cloud.

| Pemeriksaan | Status | Bukti |
| --- | --- | --- |
| Validasi project/type/RSA dan relokasi file | PASS | Hash file sebelum/sesudah relokasi cocok; ACL dibatasi |
| Adapter API membaca Firestore cloud dengan ADC | PASS | Read-only _health/readiness selesai; tidak membuat dokumen |
| HTTP readiness API aktual ke cloud | PASS | /api/v1/health/ready HTTP 200, data.status ready; server loopback sementara ditutup setelah uji |
| Cloud writes / login UI / business acceptance | NOT_RUN | Di luar scope; tidak dibuktikan oleh read-only readiness |
| Git diff/commit | BLOCKED | Git belum diinisialisasi; tidak ada commit |

Verifikasi dijalankan dari apps/api dengan Node 24.12.0 dan tsx melalui script
lokal .tooling/verify-cloud-adc.mjs (exit 0); tidak mencetak credential atau token.
Catatan ini menggantikan blocker ADC pada konfigurasi awal di atas. Blocker NDK
Android dan hasil audit dependency tidak berubah. Tahap berikutnya tetap rancangan
collection/query/index/transaction bisnis, bukan langsung menjalankan draft SQL.

### Verifikasi Firestore Database / Rules cloud — 9 Desember 2026

**Approval:** developer memberikan Rules v2 dengan allow read, write: if false
dan meminta melanjutkan setup Firestore Database. Target eksplisit tetap project
mahendra-booking-dev, database (default); bukan database/emulator baru.

**Hasil:** getFirestoreRuleset melalui ADC menunjukkan Rules aktif sudah sama
dengan firestore.rules / policy developer (komentar dan whitespace diabaikan).
Ruleset 4973aa71-388f-4e17-b5c5-87e2805f7b69 telah aktif; publish ulang tidak diperlukan.
Source dan metadata Rules aktif disimpan pada
.tooling/firestore-rules-backup-420e32b2-f0d7-4a46-9b23-f33b6bec369e/before.json.
Tidak ada perubahan Rules/index/IAM, credential, dependency maupun data cloud.

| Pemeriksaan | Status | Bukti |
| --- | --- | --- |
| Inspect Rules cloud aktif dan snapshot | PASS | Policy cocok dengan deny-all lokal dan policy developer |
| Client tanpa login membaca Firestore cloud | PASS | permission-denied; tidak mencetak data |
| Admin adapter cloud dan HTTP readiness | PASS | Read Firestore selesai; /api/v1/health/ready HTTP 200, ready |
| npm run firebase:verify | PASS | Auth/token emulator, read Admin, penolakan read client terautentikasi; exit 0 |
| Cloud write / cloud user creation / business schema | NOT_RUN | Tidak diperlukan untuk setup policy; tidak ada operasi tulis cloud |

Script verifikasi lokal: .tooling/inspect-cloud-rules.mjs,
.tooling/verify-cloud-client-rules.mjs dan .tooling/verify-cloud-adc.mjs.
Pemeriksaan memakai Node lokal 24.12.0. Rules cloud dan ADC kini tervalidasi untuk
scope setup ini; full business authorization/concurrency/production acceptance
tetap belum diuji. Selanjutnya rancangan collection, field, query/index dan guard
transaksi sesuai PRD/BR, tanpa memakai draft SQL sebagai migration Firestore.

### Audit Firebase Authentication / Project Initialization — 9 Desember 2026

**Approval/scope:** developer meminta audit SDK API/React/Flutter, identitas app,
Auth cloud ADC/provider/domain, isolasi, smoke Auth emulator lengkap, Rules untuk
client login dan kebocoran kredensial. Cloud read-only; tidak boleh membuat akun
cloud, mengubah provider/Rules/schema atau mengimplementasikan login/register.

Laporan per pemeriksaan AUTH-01–27, bukti, batas dan rekomendasi ada di
[firebase-auth-audit.md](features/foundation/firebase-auth-audit.md). Status audit
memakai PASS, FAIL, NOT VERIFIED sesuai permintaan developer.

| Area | Status | Hasil aktual |
| --- | --- | --- |
| SDK/config dan App ID cloud terdaftar | PASS | API Admin 14.6.0, React Firebase 13.4.0, Flutter Core 5.2.0/Auth 7.1.0; metadata 2 web + 1 Android cocok |
| Akses Auth cloud Admin SDK + ADC | PASS | Lookup UID acak non-existing: 0 users, 1 notFound; bukan sekadar readiness Firestore |
| Email/Password dan Authorized Domains | PASS | enabled/passwordRequired true; domains localhost, mahendra-booking-dev.firebaseapp.com, mahendra-booking-dev.web.app |
| Guard API dan React cloud/emulator | PASS | 8 konfigurasi tidak aman ditolak; React SSR cloud/demo benar dan production menolak emulator; cloud Admin menolak unsigned token |
| Isolasi Flutter Android pada native default app existing | FAIL | Probe SDK aktual + mock native: expected demo-mahendra-booking, actual mahendra-booking-dev; exit 1. Belum uji perangkat |
| Smoke user lifecycle emulator | PASS | Create acak, sign-out/sign-in Email/Password, verify token UID/aud/iss, delete dan getUser=user-not-found; exit 0 |
| Rules client terautentikasi | PASS | Emulator menolak read permission-denied; source Rules cloud aktif cocok deny-all; bukan uji sesi terautentikasi cloud |
| Cloud authenticated client/login/token bertanda tangan | NOT VERIFIED | Tidak membuat/login user cloud; tidak ada ID token user cloud digunakan |
| Browser/Android runtime Auth | NOT VERIFIED | React SSR dan Flutter analyze/widget/build web saja; NDK masih belum siap, APK/perangkat tidak diuji |
| Pemindaian private key/client secret dan ACL ADC | PASS | Tidak ditemukan pada file yang tercakup; ADC di luar workspace, ACL user saat ini + SYSTEM; bukan audit semua media/riwayat |
| npm audit runtime | FAIL | 4 affected entries high dari bundled gRPC Firestore client; 0 critical; tidak ada upgrade/fix dependency |
| Gate kode/build | PASS | Lint/typecheck, 9 test API, build API/admin, Flutter analyze, 1 widget test, build web dan format smoke lulus |
| Git/history | NOT VERIFIED | Git belum diinisialisasi; tidak ada commit atau scan riwayat remote |

Perubahan hanya docs, probe audit lokal .tooling dan perluasan
apps/api/scripts/firebase-smoke.ts untuk login eksplisit/token claims/cleanup proof.
Source runtime/dependency/env/Rules/schema/cloud tidak diubah. Tidak ada akun/data
cloud ditulis. Emulator ditutup setelah smoke. Percobaan cloud client read pertama
terkendala jaringan; satu retry menghasilkan permission-denied sesuai Rules.

**Handover:** audit selesai dengan temuan terbuka. Jangan menandai seluruh INIT-AC-06/07
atau PH-01 PASS. Rencanakan perbaikan app/project isolation Flutter Android, ulangi
probe dan integration test setelah disetujui; review dependency upstream sebelum
acceptance produksi. Rancangan database tidak menghapus kebutuhan perbaikan ini.

### Case 05 — Android NDK Configuration — 9 Desember 2026

**Approval/scope:** developer melaporkan NDK 28.2.13676358 terpasang manual dan
meminta validasi source.properties/Clang/ndkVersion/toolchain, doctor, pub get,
build APK debug dan artefak. Tidak meng-upgrade/downgrade dependency, tidak mengubah
config yang sudah sesuai, dan tidak mengubah keamanan Windows secara otomatis.

Laporan rinci: [android-ndk-configuration.md](features/foundation/android-ndk-configuration.md).

| Pemeriksaan | Status | Bukti aktual |
| --- | --- | --- |
| NDK source.properties | PASS | Revision/BaseRevision 28.2.13676358, r28c pada SDK path yang diberikan |
| Clang | PASS | clang.exe ada; Android Clang 19.0.1 berjalan |
| Project ndkVersion | PASS | flutter.ndkVersion = 28.2.13676358 pada SDK Flutter terpasang |
| Kompatibilitas minimum toolchain | PASS | Flutter 3.50.2/Dart 3.14.2, Gradle 9.3.1, AGP 9.1.1, Java 21.0.9; warning future support dicatat, tidak di-upgrade |
| flutter doctor -v dieksekusi | PASS | Exit 0; SDK Android dikenali |
| Doctor bebas issue | FAIL | 3 kategori: PATH SDK Flutter lama, sebagian license Android, Visual Studio Windows desktop tidak ada |
| flutter pub get | PASS | Exit 0, Got dependencies; pubspec.yaml/lock hash tidak berubah |
| flutter build apk --debug --no-pub standar | FAIL | Exit 1, 428.0 detik; firebase_core:compileDebugKotlin gagal menutup incremental cache, different roots C:/Pub cache vs D:/project |
| Build diagnostik incremental Kotlin nonaktif | PASS | GRADLE_OPTS sementara -Dorg.gradle.project.kotlin.incremental=false; exit 0, 104.6 detik; property proses dipulihkan, tidak ada config file diubah |
| APK diagnostik/integritas/package | PASS | APK baru 145259189 bytes/138.53 MiB; manifest/DEX/libflutter.so; aapt package com.example.booking_bus_mobile, minSdk24/target36 |
| Config/dependency dipertahankan | PASS | 7 file config/manifes/lock sama dengan baseline; tidak mengubah keamanan Windows atau menerima lisensi interaktif otomatis |

Gradle memasang SDK Platform 36 rev2 dan 34 rev3 otomatis berdasarkan konfigurasi
existing, dengan lisensi yang sudah diterima. Tidak ada compileSdk/dependency version
di source diubah. Log/exit code/hash/artifact metadata tersimpan pada
.tooling/case05-android-ndk/. APK belum dipasang atau dijalankan pada perangkat.

**Handover:** blocker instalasi NDK terselesaikan. Build standar belum PASS;
workaround proses diagnostik sudah teruji, perbaikan permanen cache lintas drive
belum diterapkan. Status ini tidak menutup temuan isolasi Firebase Auth Android,
audit dependency atau acceptance runtime/full PH-01. Langkah berikutnya penanganan
cache Kotlin secara terarah dan review environment doctor, dengan versi existing.

### Re-audit Firebase Authentication (Run 2) — 9 Desember 2026

**Approval/scope:** developer meminta audit dan verifikasi Firebase Auth untuk
Project Initialization setelah konfigurasi Console/ADC/Firestore/Rules/provider
diselesaikan manual. Cloud read-only; tidak membuat akun cloud, mengubah Rules/provider,
mengimplementasikan login/register atau schema. Laporan rinci:
[firebase-auth-audit.md — Run 2](features/foundation/firebase-auth-audit.md).

**Environment:** sesi cloud Linux (bukan laptop developer), Git aktif, Node 24.12.0,
Java 21, Flutter 3.47.9 (developer 3.50.2). **Tanpa ADC**, tanpa Android SDK/perangkat.

| Area | Lingkup | Status | Hasil aktual |
| --- | --- | --- | --- |
| Gate lint/typecheck/test/build API+admin | Lokal | PASS | Exit 0; 9 test API |
| Flutter analyze/test/build web | Lokal | PASS | No issues, 1 test, build/web; bukan runtime perangkat |
| SDK + project/App ID konsisten | Lokal + cloud publik | PASS | Semua file client → mahendra-booking-dev/889505810063; 3 API key terkonfirmasi milik project |
| Bootstrap React cloud/emulator/production guard | Lokal | PASS | Cloud tanpa emulator; emulator demo + 127.0.0.1:9099; production menolak emulator |
| Auth cloud via Admin SDK + ADC | Cloud ADC | NOT VERIFIED | Tidak ada ADC di environment ini; PASS Run 1 bersifat historis |
| Email/Password provider | Cloud publik | PASS (indikasi) | Sign-in email acak → INVALID_LOGIN_CREDENTIALS (provider aktif), tanpa akun/token |
| Authorized Domains | Cloud publik | PASS | localhost, mahendra-booking-dev.firebaseapp.com, mahendra-booking-dev.web.app |
| Isolasi env API | Lokal | PASS | 8 kombinasi tidak aman ditolak |
| Isolasi Flutter Android emulator | Lokal (mock native) | FAIL | Expected demo-mahendra-booking, actual mahendra-booking-dev; temuan Run 1 tereproduksi |
| Smoke Auth emulator (create/login/verify/delete) | Emulator | PASS | firebase-smoke.ts exit 0 |
| Rules client login/tanpa login | Emulator | PASS | read/list/write/delete/create profil role semuanya permission-denied |
| Rules cloud client tanpa auth | Cloud publik | PASS | REST 403 PERMISSION_DENIED |
| Rules cloud client login / ruleset aktif | Cloud | NOT VERIFIED | Tanpa token user cloud dan ADC |
| API cloud tanpa ADC → readiness 503 | Lokal cloud-mode | FAIL | Proses API crash (exit 1) pada /health/ready |
| Token unsigned ditolak mode cloud | Lokal | PASS | auth/argument-error |
| Kredensial di Git (seluruh history) dan bundle | Repo | PASS | Tidak ada private key/secret server; file sensitif tidak pernah di-commit |
| API key client tanpa restriction pada repo public | Cloud publik | FAIL (hardening) | Ketiga key diterima tanpa referrer/package; SHA-1 Android belum terdaftar |
| npm audit runtime | Lokal | FAIL | 4 high gRPC via Firestore client SDK |
| Cleartext di manifest main | Lokal | FAIL (sebelum produksi) | Belum dipindah ke debug |
| Login runtime browser/Android, token cloud bertanda tangan | Cloud/perangkat | NOT VERIFIED | Di luar environment dan scope |

Tidak ada perubahan source, dependency, lockfile, env, Rules, provider atau data cloud.
Perubahan hanya dokumen ini, firebase-auth-audit.md (Run 2) dan catatan R2-18 di
firebase-configuration.md. Probe audit berada di `.tooling/` (gitignored).

**Handover:** INIT-AC-03/06/07 tetap PARTIAL; PH-01 belum PASS. Temuan terbuka yang
memblokir PH-02: isolasi Flutter Android (R2-12) dan crash readiness tanpa ADC (R2-18).
Hardening API key (R2-20) dilakukan developer di Console. Langkah berikutnya: plan
perbaikan R2-12 dan R2-18 untuk disetujui, lalu ulangi probe; verifikasi ulang
Auth cloud via ADC dari laptop developer.

### Case 05 lanjutan — build APK standar PASS — 9 Desember 2026

**Approval/scope:** developer menjalankan langkah manual perbaikan build Android di laptop
setelah audit Run 2; developer meminta project Flutter tidak dibuat ulang setelah penjelasan.

| Pemeriksaan | Status | Bukti aktual (laptop developer) |
| --- | --- | --- |
| Pub cache satu drive dengan project | PASS | `PUB_CACHE=D:\laragon\pub-cache` (setx user); `D:\pub-cache` ditolak Access denied di root drive |
| Windows Developer Mode (symlink plugin) | PASS | Diaktifkan developer; `pub get` tanpa peringatan symlink |
| Build APK debug standar | FAIL → PASS | Hanya pindah cache: masih `Could not close incremental caches` di `firebase_core:compileDebugKotlin`. Setelah `kotlin.incremental=false` di `android/gradle.properties`: `flutter build apk --debug` → `✓ Built build\app\outputs\flutter-apk\app-debug.apk` (59,7 s) |
| Peringatan versi toolchain | Tercatat | Gradle 9.3.1 (<9.5.0), AGP 9.1.1 (<9.3.1), Kotlin 2.4.10 (<2.4.20) akan segera tidak didukung Flutter; belum di-upgrade |

**Perubahan repo:** satu baris `kotlin.incremental=false` di
`apps/customer-mobile/android/gradle.properties` (build sedikit lebih lambat, menghindari
cache incremental Kotlin yang gagal ditutup di Windows). Tidak ada perubahan dependency/versi.
APK belum dipasang/dijalankan di perangkat; temuan isolasi Auth Android (R2-12) tidak berubah.
Langkah berikutnya: pembatasan API key + SHA-1 (R2-20), lalu verifikasi ADC dari laptop.

### R2-20 — pembatasan API key client — 9 Desember 2026

**Approval/scope:** developer melakukan perubahan di Firebase/Google Cloud Console sesuai
langkah yang diberikan. API restrictions bawaan Firebase (25 API) tidak diubah.

| Pemeriksaan | Status | Bukti aktual |
| --- | --- | --- |
| Fingerprint debug terdaftar di app Android Firebase | PASS (laporan developer) | SHA-1 `C9:76:B8:…:25:5A` dan SHA-256 debug keystore laptop developer |
| Key Android: Application restriction Android apps | PASS | Identity Toolkit tanpa header → `PERMISSION_DENIED`; package benar + SHA-1 salah → ditolak; package + SHA-1 debug benar → diterima |
| Key web (dipakai admin dan customer web): Websites | PASS | Tanpa referrer dan referrer `evil.example` → `PERMISSION_DENIED`; `http://localhost:5173/` dan `http://localhost:5174/` → diterima |

Referrer terdaftar: `http://localhost/*`, `http://localhost:5173/*`, `http://127.0.0.1:5173/*`,
`http://localhost:5174/*`, `https://mahendra-booking-dev.firebaseapp.com/*`,
`https://mahendra-booking-dev.web.app/*`. Google Cloud menolak wildcard port, sehingga
Flutter web customer wajib dijalankan dengan `--web-port 5174`. Laptop/CI lain, keystore
release, domain hosting admin dan penggantian package `com.example.*` wajib ditambahkan
ke restriction sebelum dipakai. Login runtime pada perangkat belum diuji (R2-23).
R2-20 berubah dari FAIL menjadi PASS; temuan lain Run 2 tidak berubah.

### Langkah 3 — verifikasi ulang cloud via ADC (laptop developer) — 9 Desember 2026

**Scope:** developer menjalankan script read-only Run 1 di laptop dengan ADC
(`GOOGLE_APPLICATION_CREDENTIALS` di luar workspace, Node 24.12.0 via `scripts/use-node.ps1`).
Tidak ada akun, Rules, provider, IAM atau data cloud yang dibuat/diubah.

| ID | Pemeriksaan | Status | Bukti aktual |
| --- | --- | --- | --- |
| R2-07 | App ID terdaftar dan config cloud vs lokal | PASS | `CLOUD_REGISTERED_APP_IDS` dan `CLOUD_GENERATED_APP_CONFIG_MATCHES_LOCAL`: 2 web + 1 Android, package cocok, nilai key tidak dicetak |
| R2-08 | Auth cloud via Admin SDK + ADC | PASS | `CLOUD_AUTH_ADMIN_ADC`: getUsers UID acak → usersReturned 0, notFound 1, mutations 0 |
| R2-09 | Provider Email/Password | PASS (langsung) | `emailEnabled true`, `passwordRequired true` (menguatkan indikasi Run 2) |
| R2-10 | Authorized Domains | PASS | localhost, mahendra-booking-dev.firebaseapp.com, mahendra-booking-dev.web.app; 127.0.0.1 tidak terdaftar |
| R2-16 | Rules cloud aktif | PASS (source) | Ruleset 4973aa71-388f-4e17-b5c5-87e2805f7b69, 1 file, cocok deny-all lokal. Sesi client login cloud tetap tidak diuji |
| R2-17 | Cloud menolak token unsigned (dengan ADC) | PASS | `auth/argument-error` |
| — | HTTP readiness API cloud | PASS | `GET /api/v1/health/ready` → `data.status = ready`; server dihentikan setelah uji |

Status Run 2 kini: R2-07/08/16 tidak lagi NOT VERIFIED. Temuan terbuka: R2-12 (isolasi
Flutter Android), R2-18 (crash readiness tanpa ADC), R2-21 (npm audit), R2-22 (cleartext);
R2-23 (login runtime perangkat/browser, token user cloud) NOT VERIFIED sampai PH-02.
Langkah berikutnya: plan perbaikan R2-12, R2-18 dan cleartext untuk disetujui developer.

### Perbaikan R2-12, R2-18, R2-22 dan keputusan R2-21 — 9 Desember 2026

**Approval/scope:** developer menyetujui langkah 4–6 dari rencana perbaikan audit Run 2 dan
pencatatan `npm audit` sebagai risiko diterima. Tidak ada perubahan Rules, provider, schema,
data cloud, atau versi dependency runtime.

**Perubahan:**

- R2-12 — `lib/firebase_options.dart`: `projectId` web/android selalu cloud; `emulator`
  memakai opsi yang sama dengan project `demo-mahendra-booking`. `firebase_bootstrap.dart`:
  mode emulator memakai app bernama `mahendra-emulator` (tidak tertukar dengan native default
  app dari google-services.json), early return dihapus, `projectId` runtime di-assert, dan
  fungsi mengembalikan `FirebaseAuth` untuk app yang benar. **Kode login PH-02 wajib memakai
  instance ini, bukan `FirebaseAuth.instance`.** Test `test/firebase_bootstrap_test.dart`;
  dev dependency `firebase_core_platform_interface: 8.2.0` (sudah transitive di lock, hanya
  jenis dependensinya berubah).
- R2-18 — `apps/api/src/db/client.ts`: readiness mode cloud mengambil access token ADC
  sebelum menyentuh Firestore; `server.ts`: peringatan startup bila Firebase belum siap dan
  handler `unhandledRejection` (log fatal + shutdown terkontrol, exit code 1). Test
  `apps/api/tests/firebase-client.test.ts` (kredensial tidak ada → gagal lokal, tanpa network).
- R2-22 — `usesCleartextTraffic` dipindah dari manifest `main` ke manifest `debug`.
- R2-21 — **risiko diterima sementara**: `firebase@13.4.0` (terbaru saat ini) masih memakai
  `@grpc/grpc-js ~1.9`; bundle admin hasil build tidak memuat gRPC (browser tidak memakainya);
  kode rentan hanya berjalan di Node untuk smoke test lokal. Ditinjau ulang setiap rilis SDK
  Firebase dan wajib diputuskan ulang sebelum acceptance produksi.

| Pemeriksaan | Environment | Status | Bukti |
| --- | --- | --- | --- |
| Test bootstrap Flutter (cloud + emulator dengan native default cloud) | Linux, Flutter 3.47.9 | PASS | 3 test lulus; mutation (emulator memakai app default) → gagal `uses project mahendra-booking-dev, expected demo-mahendra-booking` |
| Flutter format/analyze/build web | Linux | PASS | 0 perubahan format, no issues, build/web |
| Test readiness tanpa ADC | Linux, Node 24.12.0 | PASS | 10 test API lulus; mutation (tanpa cek token) → test gagal |
| Server API asli mode cloud tanpa ADC | Linux | PASS | `/health/ready` 503 dua kali, server tetap hidup, `/health/live` 200, SIGTERM exit 0, log peringatan ADC |
| lint/typecheck/build/format:check | Linux | PASS | exit 0 |
| Smoke emulator `firebase-smoke.ts` | Linux | PASS (1 flaky) | 3/3 PASS berturut-turut; 1 run sebelumnya gagal `Firebase readiness timed out` (batas 3 s existing, saat emulator cold start setelah build). Kode lama 2/2 PASS; sampel kecil |
| Probe Rules/env emulator | Linux | PASS | 8 env tidak aman ditolak, 7 akses client `permission-denied` |
| Build APK + manifest merge debug/release | Laptop | NOT_RUN | Android SDK tidak ada di environment ini; developer perlu `flutter build apk --debug` dan `--release` |
| Login Android/emulator di perangkat | Laptop | NOT_RUN | Belum ada UI login (PH-02) |

**Catatan:** `pubspec.lock` hanya berubah satu baris (`transitive` → `"direct dev"`);
perubahan lock lain dari Flutter 3.47.9 di environment ini dikembalikan. Developer perlu
`flutter pub get` di laptop (Flutter 3.50.2) dan memastikan lock tidak berubah lagi.
Timeout readiness 3 s dapat flaky saat emulator cold start; belum diubah karena di luar scope.

### Pre-flight Firestore sebelum skema — 9 Desember 2026

**Scope:** memastikan Firebase siap sebelum implementasi skema PH-01. Pemeriksaan cloud
dilakukan developer di Console (read-only); uji write/transaksi hanya di emulator.

| Pemeriksaan | Lingkup | Status | Bukti |
| --- | --- | --- | --- |
| Database (default): edition/mode/lokasi | Cloud Console | PASS | Standard, Firestore Native, `asia-southeast2` (Jakarta), dibuat 9 Des 2026; enkripsi Google-managed. Lokasi tidak dapat diubah |
| Data existing | Cloud Console | PASS | Tab Data kosong ("ready to go"); tidak ada migrasi data lama |
| Paket billing | Cloud Console | Tercatat | Spark (no-cost). Kuota harian ±50k read / 20k write / 1 GiB |
| Backup terjadwal / PITR | Cloud Console | Tidak aktif (risiko diterima untuk dev) | Scheduled backups Disabled; membutuhkan Blaze. Wajib diputuskan sebelum staging/produksi dengan data nyata |
| Admin write, transaksi paralel, create bersaing, batch delete | Emulator | PASS | `.tooling/admin-write-probe.ts`: 20 transaksi paralel → counter 20; 2 create bersaing → 1 pemenang; cleanup kosong |
| Admin write di cloud | Cloud (laptop, ADC) | PASS | Disetujui developer. `apps/api/scripts/firestore-cloud-write-probe.ts`: create, readBack, transaction, deletedAndGone semua PASS pada `_health/write-probe-cd663149-…`; dokumen dihapus |

**Kesimpulan:** Auth, keamanan client, lokasi dan kondisi database siap untuk dev.
Sisa sebelum menyatakan Firebase siap penuh: sinkronisasi perbaikan R2-12/R2-18/R2-22 ke
laptop (push GitHub 403) dan, bila disetujui, satu uji write+delete cloud.

### Verifikasi laptop setelah sinkronisasi — 9 Desember 2026

Branch `claude/charming-feynman-2vwigx` (HEAD 2056ddf) di-clone developer ke folder baru;
`.env` API/admin, `.tooling` dan google-services.json disalin dari folder lama.

| Pemeriksaan | Environment | Status | Bukti |
| --- | --- | --- | --- |
| `flutter pub get` | Laptop, Flutter 3.50.2 | PASS | `pubspec.lock` tidak berubah (lock minimal edit valid) |
| `flutter test` | Laptop | PASS | 3 test (termasuk isolasi emulator R2-12) |
| `flutter build apk --debug` (manifest debug/main terpisah) | Laptop | PASS | `✓ Built app-debug.apk`, 48,7 s |
| google-services.json baru dari Console | Laptop | Isi identik | `git diff` kosong; hanya beda akhir baris CRLF/LF, termasuk 7 file plugin registrant hasil generate |

Belum diuji: `flutter build apk --release`, menjalankan APK/login di perangkat (PH-02).

### Status kesiapan Firebase untuk PH-01 — 9 Desember 2026

Firebase Auth dan Cloud Firestore project `mahendra-booking-dev` **siap untuk development
skema PH-01**: Auth cloud/emulator, API key terbatas, Rules deny-all, database Native di
`asia-southeast2` kosong, Admin SDK read/write/transaksi cloud dan emulator terbukti, isolasi
cloud/emulator API/React/Flutter teruji, build APK debug PASS di laptop.

Risiko diterima/tertunda (bukan blocker dev): tanpa backup terjadwal/PITR (Spark), npm audit
gRPC (R2-21), smoke emulator kadang timeout 3 s saat cold start, login runtime perangkat/browser
(PH-02), build release dan package `com.example.*` sebelum rilis. Ini bukan acceptance PH-01;
skema, collection, index, Rules bisnis dan guard transaksi masih harus dirancang dan disetujui.

### Pensiun PostgreSQL/Prisma dan rapikan konfigurasi Firebase — 9 Desember 2026

**Approval/scope:** developer meminta struktur dirapikan sesuai stack Firebase dan
arsitektur 03 disesuaikan. Tidak ada database SQL yang pernah dibuat (Compose belum
pernah dijalankan; Firestore dev kosong), sehingga tidak ada data yang dimigrasi/dihapus.

**Dihapus:** `compose.yaml`, root `.env.example` (hanya POSTGRES_PASSWORD),
`apps/api/prisma/`, `apps/api/prisma.config.ts`, dependency `@prisma/client`,
`@prisma/adapter-pg`, `prisma`, `pg`, `@types/pg`, pin/override `effect` (hanya untuk
patch config Prisma), script `db:generate`/`db:validate`, redaksi log `DATABASE_URL`,
ignore `src/generated`. Duplikat root `google-services.json` dan snippet Console
`arsitek_dir.md` dihapus; config admin web dipindah ke `firebase-configuration.md`.
Semua file tetap ada di riwayat Git.

**Dokumen:** arsitektur 03 (status, §1, §2 region, §3 struktur aktual, §7 restriction
API key, §9 environment, §10 RETIRE selesai), README, overview 00, foundation 00/01/02,
05 (catatan historis), `database-design.md` ditandai SUPERSEDED (referensi domain saja).

| Pemeriksaan | Status | Bukti |
| --- | --- | --- |
| `npm ci` dari lockfile baru | PASS | 114 paket Prisma/pg terhapus; `pg` tersisa hanya transitif dev `firebase-tools` |
| lint / typecheck / test / build / format:check | PASS | 10 test API |
| Smoke emulator | PASS | 6/6 |
| API hasil build start (emulator) | PASS | `/health/live` 200 |
| `npm audit --omit=dev` | Tidak berubah | 4 high gRPC (R2-21, risiko diterima) |
| Referensi Prisma/DATABASE_URL/Compose di apps/config | PASS | `git grep` kosong |

Catatan: `AGENTS.md` §3 masih menyebut Prisma pada trigger skill
`supabase-postgres-best-practices`; tidak diubah karena kontrak developer.
Laptop perlu `npm ci` ulang setelah pull.

### Penyiapan struktur folder apps — 9 Desember 2026

- API `src/modules/` dipecah per modul PRD (auth, customers, fleet, catalog, bookings, scheduling, payments, reports, security), masing-masing README berisi modul M dan fase; README jobs/integrations dibersihkan dari konteks advisory lock PostgreSQL.
- Admin `src/features/` per menu AD dan mobile `lib/features/` per menu CU serta `lib/core/api/`, hanya README; belum ada kode bisnis, endpoint, dependency atau schema baru.
- Port web mobile di README/dokumen disamakan ke 5174 (restriksi referrer key web). Arsitektur §3 diperbarui.

### PH-01 — Draft rancangan collection Firestore — 10 Desember 2026

- `docs/features/foundation/database-design.md` ditulis ulang dari draft SQL 0.2.0 menjadi rancangan Firestore 0.3.1-draft.2: 20 collection P0 + 3 collection GPS P1 (belum aktif), data dictionary, guard `scheduleGuards/{busId}`, operasi transaksi, index komposit dan keputusan D1–D8.
- Status: rancangan dan keputusan D1–D11 DISETUJUI developer (10 Des 2026). Belum ada collection, index, Rules, kode atau data yang dibuat. DEC-05/06/11 tetap blocker nilai policy; GPS P1 tidak aktif.

### PH-01 — Implementasi fondasi data Firestore — 10 Desember 2026

**Scope:** plan `01-implementation-plan.md` disetujui developer. Helper uang/WIB/interval, `AppError` + handler,
collection & ID deterministik, schema Zod 20 collection P0, helper transaksi (retry terbatas, unique key,
idempotency), primitive guard jadwal per bus, `firestore.indexes.json` (15 index P0), seed emulator TEST.
Tanpa endpoint bisnis, auth, Midtrans, UI, GPS, dependency baru, atau perubahan Firebase cloud.

| Perintah (container Linux, Node 24.12.0, firebase-tools 15.38.1) | Hasil |
| --- | --- |
| `npm ci`, `npm run lint`, `npm run typecheck`, `npm run build`, `npm run format:check` | PASS |
| `npm test` (unit + HTTP, tanpa emulator) | PASS 56/56 |
| Suite emulator `npm run test:emulator -w @mahendra/api` via `emulators:exec --only firestore` | PASS 14/14, diulang 5/5 setelah timeout suite 60 s (sebelumnya 1 dari 3 run timeout 5 s, hasil tidak salah) |
| Smoke emulator lama (`firebase-smoke.ts`) | PASS 6/6 |
| CLI seed ke emulator / ke target cloud | PASS / ditolak (exit 1, tanpa tulis) |
| API hasil build `/api/v1/health/live` | 200 |

| AC | Status | Bukti |
| --- | --- | --- |
| DB-AC-01, DB-AC-03 | PASS (emulator) | Seed dua kali identik; menolak project non-demo |
| DB-AC-04 | PASS | Schema menolak uang float/negatif/overflow, enum asing, field liar; unique key paralel → 1 `DUPLICATE_KEY` |
| DB-AC-05 | PASS (emulator) | Overlap ditolak; interval bersentuhan & bus berbeda diterima; lintas bulan |
| DB-AC-06 | PASS emulator; **cloud NOT_RUN** | 10 HOLD paralel saat jadwal kosong → 1 sukses, 9 `SCHEDULE_CONFLICT`, guard v2 |
| DB-AC-07 | PASS (emulator) | Maintenance vs HOLD paralel → 1 menang; HOLD kedaluwarsa tidak memblokir; rollback total |
| DB-AC-08 | PASS (emulator) | Idempotency replay/409, 5 retry paralel → 1 efek; 3 event receipt sama → 1 receipt |
| DB-AC-09 | PASS | 5 fixture BR §7.2, offset ekuivalen, akhir bulan/tahun, `monthKeys` |
| DB-AC-10 | NOT_RUN | Uji Rules emulator ditunda ke PH-02 (R1) |
| BE-AC-05/06/08 | PASS | 409/422/503 stabil, Zod → 422, error tak dikenal tersembunyi, uang string |

**Blockers / next:** uji concurrency di Firestore cloud dev (AC-03) butuh approval terpisah dan dijalankan di
laptop; index belum di-deploy ke cloud. DEC-05/06/11 tetap pending. PH-01 siap review developer.

### Keputusan urutan kerja backend-first — 10 Desember 2026

Developer memutuskan seluruh backend P0 (PH-02 s/d PH-06) dikerjakan lebih dahulu, kemudian integrasi Admin Web
dan Flutter terhadap kontrak API yang sama. `AGENTS.md` langkah 4 disesuaikan. Mitigasi: kontrak endpoint/DTO/error
per modul terdokumentasi, uji API memakai token asli Auth emulator, koleksi request `.http` untuk uji manual, dan
review kebutuhan layar CU/AD per modul. AC yang butuh client (R2-23 login perangkat, checkout Snap, AC-06, AC-09)
tetap NOT_RUN sampai fase integrasi; status fase backend dilaporkan "backend PASS, integrasi client NOT_RUN".

### PH-02 — Auth, profil & security (backend) — 10 Desember 2026

**Scope:** M01/M02/M11 sesuai `docs/features/shared/ph-02-auth-profile-security.md`, keputusan P1–P6 disetujui.
Endpoint `POST /api/v1/auth/bootstrap`, `GET/PATCH /api/v1/me`, `GET /api/v1/admin/customers[/:uid]`;
middleware `authenticate` (checkRevoked), `requireProfile`, `requireRole`; audit transaksional; rate limit;
script `provision-admin.ts`; 2 index komposit `users`. Dependency baru (dipin): `express-rate-limit` 8.7.5,
dev `@firebase/rules-unit-testing` 6.0.0 + peer `firebase` 13.4.0.

| Bukti (container, Node 24.12.0) | Hasil |
| --- | --- |
| `npm run lint`, `typecheck`, `build`, `format:check` | PASS |
| `npm test` (tanpa emulator) | PASS 56/56 |
| Suite emulator `emulators:exec --only auth,firestore` | PASS 58/58 (PH-01 14 + PH-02 44), diulang 3/3 |
| Server `dist` + emulator via HTTP: tanpa token 401, sebelum bootstrap 403, bootstrap 201, `/me` 200, customer ke admin 403; token tidak muncul di log | PASS |
| Smoke `firebase-smoke.ts` | PASS 6/6 |

AC-M01-01/02/03/05, AC-M02-01/02/03, AC-M11-01/02/04, provisioning dan DB-AC-10 (emulator, deny-all termasuk
client ber-claim admin): PASS di emulator. **Status: backend PASS, integrasi client NOT_RUN** (R2-23 login
perangkat, reset password dan tampilan error di client). Tidak ada deploy Rules/index ke cloud dan tidak ada
penulisan ke Firestore cloud. P1: developer memutuskan verifikasi email tidak diwajibkan (10 Des 2026).

### PH-03 — Armada, katalog, tarif & policy (backend) — 10 Desember 2026

**Scope:** M03/M04 + versi policy booking sesuai `docs/features/shared/ph-03-fleet-catalog.md`, atas instruksi
developer. Endpoint publik `/categories`, `/packages[/:id]`, `/buses[/:id]`; admin `/admin/buses`,
`/admin/categories`, `/admin/packages`, tarif `PUT /admin/packages/:id/tariffs/:busId` (+ histori versi),
`/admin/booking-policy`. Mesin harga `calculateTripPrice` (BR-PRC-01/09/11). Router admin disatukan (token
diverifikasi sekali per request). 5 index komposit baru (total 22). Tanpa dependency baru.

| Bukti (container, Node 24.12.0) | Hasil |
| --- | --- |
| `npm run lint`, `typecheck`, `build`, `format:check` | PASS |
| `npm test` (tanpa emulator) | PASS 65/65 (termasuk 9 uji mesin harga, fixture BR §7.2) |
| Suite emulator `--only auth,firestore` (file dijalankan serial) | PASS 85/85 (PH-03 +27), diulang 4/4 |
| Server `dist` + seed emulator via HTTP: katalog publik 200, detail paket 3 opsi bus, admin tanpa token 401 | PASS |

AC-M03-01/03/04/05, AC-M04-01/02/03/04, fixture harga BR §7.2 dan AC-02 (akses negatif master): PASS di emulator.
**Status: backend PASS, integrasi client NOT_RUN.** Belum: upload foto (keputusan storage), deploy index ke
cloud, nilai policy PO (DEC-05/06). Keputusan implementasi K1–K5 diterima developer (10 Des 2026).

### PH-04 — Booking, hold, jadwal & kalender (backend) — 10 Desember 2026

**Scope:** M05/M06 sesuai `docs/features/shared/ph-04-booking-scheduling.md` (konsep disetujui developer).
Quote stateless, submit atomik (booking AWAITING_DP + slot HOLD + invoice DP + histori + audit + idempotency +
guard bus), expiry oleh writer berikutnya dan job, cancel sebelum DP, start/complete perjalanan, availability
publik, kalender admin bulanan, maintenance. Tanpa dependency dan index baru (index PH-01 mencukupi).

| Bukti (container, Node 24.12.0) | Hasil |
| --- | --- |
| `npm run lint`, `typecheck`, `build`, `format:check` | PASS |
| `npm test` (tanpa emulator) | PASS 69/69 (termasuk 4 uji DP) |
| Suite emulator `--only auth,firestore` | PASS 110/110 (PH-04 +25), diulang 3/3 |
| Server `dist` + seed via HTTP: availability 200 dengan policy seed, `/bookings` dan `/admin/schedule` tanpa token 401 | PASS |

AC-M05-02/03/05/06/08/09 dan AC-M06-01/02/03/04 (emulator): PASS. **Status: backend PASS, integrasi client
NOT_RUN.** Belum: uji concurrency cloud (AC-03, perlu approval), race expiry/cancel vs callback (PH-05),
scheduler job expiry (keputusan deploy). Keputusan implementasi B1–B6 menunggu konfirmasi review.

### PH-05 — Pembayaran DP & pelunasan Midtrans sandbox (backend) — 10 Desember 2026

**Scope:** M07 sesuai `docs/features/shared/ph-05-payments.md`. Checkout Snap 3 langkah (reserve attempt +
merchantRef → Snap di luar transaksi → simpan token setelah recheck), webhook bersignature dengan inbox/dedup dan
Status API sebagai sumber kebenaran, konfirmasi DP atomik (booking CONFIRMED + slot ALLOCATED + invoice BALANCE +
guard), pelunasan → PAID, reconciliation (`AMOUNT_MISMATCH`, `DUPLICATE_CHARGE`, `LATE_PAYMENT`,
`PAID_AFTER_CANCEL`, `UNKNOWN_REFERENCE`), refresh status customer/admin, job reconcile. Tanpa dependency baru
(`fetch` bawaan Node); index PH-01 mencukupi. Schema: `paymentAttempts.redirectUrl` (nullable). Error baru
`PAYMENT_IN_PROGRESS` (409). Auth chain CUSTOMER `/bookings` dipindah ke `routes.ts` (dipakai booking + payments).

| Bukti (container, Node 24.12.0) | Hasil |
| --- | --- |
| `npm run lint`, `typecheck`, `build`, `format:check` | PASS |
| `npm test` (tanpa emulator) | PASS 94/94 (PH-05 +25: mapping status, signature, parsing, ledger, kontrak HTTP Snap/Status) |
| Suite emulator `--only auth,firestore`, gateway palsu + key uji | PASS 135/135 (PH-05 +25), diulang 3/3 |
| Server `dist`: tanpa key → webhook 503 + warning; key palsu → signature salah 401; route customer/admin tanpa token 401; key tidak muncul di log | PASS |

AC-M07 (emulator): checkout/reuse/paralel, hold lewat, Snap timeout/reject, webhook palsu/merchant lain, dedup &
out-of-order, Status API down → 503 lalu retry, DP → CONFIRMED → BALANCE → PAID, nominal salah, D7 (settle tepat
waktu, notifikasi terlambat), late payment, race cancel vs DP (3 putaran), resolve kasus: PASS.
**Status: backend PASS, sandbox E2E NOT_RUN, integrasi client NOT_RUN.** Belum: uji sandbox nyata lewat tunnel di
laptop developer (key hanya di `.env` lokal), refund/chargeback & cancel setelah DP (DEC-06), scheduler job.
Rekomendasi D7, biaya gateway ditanggung PO, dan VA+QRIS (kartu ditunda) dipakai karena belum ada keputusan eksplisit.

**PH-05 — uji Midtrans sandbox nyata (laptop developer, 10 Des 2026).** API lokal mode emulator (Auth/Firestore
`demo-mahendra-booking`, seed TEST) + key sandbox di `.env` lokal. Booking `MB-261210-5VBB92` (total 1.100.000):
checkout DP → Snap sandbox → bayar BCA VA di simulator → `refresh-status` = `DP_CONFIRMED` (booking CONFIRMED,
DP_PAID, invoice DP PAID, BALANCE 770.000 OPEN) → checkout pelunasan → bayar → `BALANCE_PAID` (PAID, sisa 0): **PASS**.
Juga teramati benar: submit kedua pada bus/periode sama → `SCHEDULE_CONFLICT`; akun lain → 404 (ownership).
Jalur webhook asli: booking `MB-261210-VKF0GC`, Notification URL → quick tunnel cloudflared → `/api/v1/webhooks/midtrans`; setelah bayar di simulator booking CONFIRMED/DP_PAID tanpa `refresh-status` (signature + Status API lolos): **PASS**. PH-05: backend PASS, sandbox E2E PASS, integrasi client NOT_RUN.

### PH-06 — Invoice PDF, rekap & ekspor PDF/Excel, dashboard admin (backend) — 10 Desember 2026

**Scope:** M09 sesuai `docs/features/shared/ph-06-reports.md`. Invoice PDF owner/admin (status, bukan kuitansi bila
belum lunas, receipt terpisah), dashboard admin, rekap booking dan penerimaan (JSON + ekspor PDF/XLSX dari satu
model), snapshot read-only konsisten, batas eksplisit `REPORT_TOO_LARGE` (422, baru), audit `report.export`,
netralisasi formula Excel, PII minimum. Dependency baru (disetujui): `pdfkit`, `exceljs`, dev `@types/pdfkit`.
File on-demand tanpa Storage. Index baru 3 (total 25), belum di-deploy ke cloud.

| Bukti (container, Node 24.12.0) | Hasil |
| --- | --- |
| `npm run lint`, `typecheck`, `build`, `format:check` | PASS |
| `npm test` (tanpa emulator) | PASS 110/110 (PH-06 +16: format Rupiah, formula, model invoice, PDF valid/pagination, XLSX roundtrip) |
| Suite emulator `--only auth,firestore`, gateway palsu + webhook bersignature | PASS 152/152 (PH-06 +17), diulang 4/4 |
| Render visual PDF invoice & laporan (PNG, diperiksa manual) | PASS |

AC-M09 (emulator): delta dashboard sesuai fixture (lunas, DP saja, menunggu DP, batal, nominal salah), rekap booking
jumlah = total per status dan filter status, rekap penerimaan = receipt − refund dengan teralokasi/belum teralokasi
terpisah, validasi periode 422, dataset melebihi batas 422, XLSX (jumlah baris, total, header, nama ber-formula
dinetralkan, filename), PDF + audit, admin-only, invoice PDF owner/admin 200, customer lain 404, pelunasan sebelum
DP 404: PASS. **Status: backend PASS, integrasi client NOT_RUN.** Belum: identitas penerbit invoice (data PO),
deploy index cloud (approval), ekspor besar via job, P1 grafik/utilisasi. Seluruh backend P0 (PH-02–PH-06) selesai;
tahap berikutnya integrasi Admin Web + Flutter terhadap kontrak yang sama.

### PH-06B — Penyelarasan dengan laporan jurnal — rencana disetujui 13 Desember 2026

Developer memutuskan sistem mengikuti laporan jurnal (DEC-15): pembayaran manual ON dan Midtrans OFF default,
jadwal `busDays`, web admin Flutter Web. Rencana, desain, dan gate ada di
`docs/features/shared/ph-06b-penyelarasan-laporan.md`. Urutan: 06B-1 busDays → 06B-2 pembayaran manual →
06B-3 App Check/penjadwal (butuh izin cloud) → 06B-4 klien → 06B-5 black box. **Status: rencana disetujui;
06B-1, 06B-2, 06B-4 dan 06B-5 selesai (lihat bawah); 06B-3 ditunda ke akhir (butuh izin cloud).**

**PH-06B-4/5 — klien Flutter dan black box (13 Des 2026).** Customer mobile (`apps/customer-mobile`) dan Admin Flutter Web
(`apps/admin-flutter`) memakai paket bersama `packages/mahendra_api`. Gate: analyze, tes widget (10+10), `dart test` 13,
build web PASS. Black box 20 kasus pada klien nyata + API nyata + emulator Auth/Firestore: **20/20 PASS**, lalu diperluas (06B-5b) menjadi **29/29 PASS**
(tolak+unggah ulang, pelunasan, pembatalan+pelepasan armada, mulai/selesai perjalanan; `docs/features/shared/evidence/ph-06b-5/`, perkakas `tools/blackbox/`). Menemukan bug klien `/auth/me` → `/me` (lolos
tes bermock) yang sudah diperbaiki, bersama 4 temuan lain (daftar pesanan basi, alasan batal kosong, pesan transisi admin, chip terpotong). Batas: Flutter Web mode debug di Chromium; build Android/perangkat fisik, Storage
nyata dan pemetaan ke Tabel 4.1 laporan **NOT_RUN**. Belum ada layar admin katalog/tarif/kebijakan.

**PH-06B-6 — rekening dan layar admin katalog/tarif/kebijakan (13 Des 2026).** `settings/paymentInstructions` + API
admin/customer (tanpa nilai bawaan), layar admin Katalog dan Pengaturan, rekening tampil di layar unggah customer.
Emulator API 171/171; tes widget kedua klien; black box TC-30–35 PASS (total 35). Batas: nilai produksi dari PO;
unggah foto paket dan layar rekonsiliasi lanjutan belum ada; build Android/perangkat fisik NOT_RUN.

**PH-06B-1 — jadwal `busDays` (13 Des 2026).** Koleksi `busDays/{busId}_{YYYY-MM-DD}` + `maintenance` menggantikan
`fleetSlots`; `scheduleGuards` dipertahankan (kontensi per bus dan `activeTrip`). Booking menyimpan `occupied` dan
`busDayIds` (bukan `slotId`); expiry/cancel menghapus hari milik booking; selesai perjalanan menandai hari ≤ hari ini
`COMPLETED` dan menghapus sisanya; sweep expiry kini membaca `bookings` (status, holdExpiresAt). Respons
maintenance memakai `maintenanceId`; kalender `/admin/schedule` satu entri per bus per tanggal. 3 index `fleetSlots`
dihapus (total 22), tidak ada index baru. Batas teknis 60 hari per penempatan.

| Bukti (container, Node 24.12.0) | Hasil |
| --- | --- |
| `npm run lint`, `typecheck`, `build`, `format:check` | PASS |
| `npm test` (tanpa emulator) | PASS 111/111 (skema busDays/maintenance, aturan blokir) |
| Suite emulator `--only auth,firestore` | PASS 154/154, diulang 3/3 (10 submit paralel → 1 menang; maintenance vs HOLD; hold kedaluwarsa ditimpa; lintas bulan; batas 60 hari; semua modul booking/payment/laporan) |

Konsekuensi bisnis: satu bus hanya untuk satu booking per tanggal WIB (sesuai laporan). Belum: uji cloud, 06B-2 dst.

**PH-06B-2 — pembayaran manual (13 Des 2026).** Detail: `docs/features/shared/ph-06b-2-manual-payment.md`. Env
`PAYMENT_METHOD=manual|gateway` (default `manual`; jalur gateway menjawab 409 `PAYMENT_METHOD_DISABLED`). Customer
unggah bukti (JPG/PNG/PDF ≤ 5 MB, tipe dari magic bytes) ke bucket privat lewat API; admin approve/reject. Approve memakai
aturan keputusan yang sama dengan receipt gateway (receipt `MANUAL_TRANSFER`, rekonsiliasi untuk terlambat/batal/duplikat).
Nominal harus sama persis dengan invoice. Hold diperpanjang hanya sampai `MANUAL_PROOF_GRACE_MINUTES` (default 0 sampai PO
menetapkan). `displayStatus` ditambahkan ke DTO booking. Index baru: `paymentProofs(status, submittedAt desc)` (total 23, belum
di-deploy). `storage.rules` deny-all dan emulator Storage di `firebase.json` belum dipakai/di-deploy.

| Bukti (container, Node 24.12.0) | Hasil |
| --- | --- |
| lint, typecheck, build, format:check | PASS |
| `npm test` (tanpa emulator) | PASS 115/115 |
| Suite emulator `--only auth,firestore` | PASS 166/166, diulang 3/3 (termasuk `manual-payments` 12 skenario; uji PH-05 gateway dengan `method: "gateway"`) |
| Uji emulator Storage nyata, cloud, klien | NOT_RUN |

