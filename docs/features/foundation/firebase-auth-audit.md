# Audit Firebase Authentication — Project Initialization

Tanggal: 9 Desember 2026 (Asia/Jakarta). Project cloud: `mahendra-booking-dev`.
Project emulator: `demo-mahendra-booking`. Scope terkait INIT-AC-03/06/07;
hasil ini bukan acceptance penuh PH-01 atau implementasi fitur Auth PH-02.

Audit selesai. Akses Auth cloud melalui ADC dan siklus Auth emulator lulus.
Acceptance isolasi seluruh client **belum lulus**: probe Android menemukan
perbedaan project native/default vs project emulator. Audit dependency juga belum bersih.

Dokumen ini memuat dua putaran audit: **Run 2** (sesi cloud Linux, terbaru) di bawah,
lalu **Run 1** (laptop Windows developer, dengan ADC) sebagai bukti historis.
Hasil Run 1 yang memerlukan ADC tidak diulang pada Run 2 dan tetap berlaku sebagai
bukti historis per tanggalnya, bukan bukti ulang.

## Run 2 — re-audit sesi cloud Linux (9 Desember 2026)

**Environment:** container Linux Claude Code (bukan laptop developer), Git branch
`claude/charming-feynman-2vwigx`, Node 24.12.0 (paket npm `node@24.12.0` di luar repo;
Node sistem 22 tidak dipakai), Java 21.0.13, firebase-tools 15.38.1 dari lockfile,
Flutter 3.47.9/Dart 3.13.7 (versi developer 3.50.2/3.14.2; tidak tersedia identik).
**Tidak ada ADC/service account** di environment ini, `gcloud` tanpa akun. Android
SDK/perangkat tidak tersedia. Repository GitHub berstatus **public**.

**Batas cloud:** hanya permintaan publik read-only tanpa kredensial: Identity Toolkit
`GET /v1/projects?key=` (config publik), Firestore REST GET tanpa auth, dan satu
percobaan `accounts:signInWithPassword` dengan email acak `@example.invalid` yang
pasti tidak ada (tidak membuat akun, tidak menghasilkan token). Tidak ada akun cloud,
Rules, provider, IAM, index, schema atau data yang dibuat/diubah. User uji hanya di emulator.

### Hasil Run 2

| ID | Pemeriksaan | Lingkup | Status | Bukti teknis / kendala |
| --- | --- | --- | --- | --- |
| R2-01 | Gate kode API/admin | Lokal | PASS | `npm run lint`, `typecheck` (API+admin), `test` (9 test, 2 file), `build` (API tsc + Vite) exit 0 |
| R2-02 | SDK Auth backend | Lokal | PASS | `firebase-admin@14.6.0`; `getAuth(app)` dipakai smoke emulator dan probe cloud-mode |
| R2-03 | SDK/bootstrap React Admin | Lokal | PASS | Firebase 13.4.0; modul `src/config/firebase.ts` via Vite SSR: cloud → `mahendra-booking-dev`, App ID `…web:4eb11eb9…`, tanpa emulator; emulator → `demo-mahendra-booking`, `127.0.0.1:9099`; mode production + emulator ditolak |
| R2-04 | SDK/config Flutter | Lokal | PASS | Core 5.2.0/Auth 7.1.0; `flutter analyze` no issues, `flutter test` 1 PASS, `flutter build web` berhasil (Flutter 3.47.9). Bukan uji login/perangkat |
| R2-05 | Project/App ID konsisten antar file | Lokal | PASS | `google-services.json` (root = android/app, identik), `firebase_options.dart`, `arsitek_dir.md`: project `mahendra-booking-dev`/`889505810063`, Android `…android:d41bf318…` package `com.example.booking_bus_mobile`, web customer `…web:fefbef74…`, admin `…web:4eb11eb9…`. `.env` admin lokal developer tidak tersedia di sini |
| R2-06 | API key milik project yang benar | Cloud publik | PASS | Ketiga key (admin web, customer web, Android) pada `GET /v1/projects` mengembalikan projectNumber `889505810063` |
| R2-07 | Metadata app terdaftar (Management API) | Cloud ADC | NOT VERIFIED → PASS (laptop developer) | Lihat roadmap §7 "Langkah 3": registered app IDs dan config cloud cocok |
| R2-08 | Akses Auth cloud via Admin SDK + ADC | Cloud ADC | NOT VERIFIED → PASS (laptop developer) | Lihat roadmap §7 "Langkah 3": getUsers UID acak → 0 users, 1 notFound, 0 mutations |
| R2-09 | Provider Email/Password | Cloud publik (tidak langsung) | PASS (indikasi) | `signInWithPassword` email acak → `INVALID_LOGIN_CREDENTIALS`, bukan `PASSWORD_LOGIN_DISABLED`/`OPERATION_NOT_ALLOWED`; tidak ada token. Respons ini juga mengindikasikan email enumeration protection aktif. Konfigurasi admin (`passwordRequired`) tidak dibaca ulang |
| R2-10 | Authorized Domains | Cloud publik | PASS | `localhost`, `mahendra-booking-dev.firebaseapp.com`, `mahendra-booking-dev.web.app`; `127.0.0.1` tidak terdaftar (sama dengan Run 1) |
| R2-11 | Isolasi env API (8 kombinasi tidak aman) | Lokal | PASS | `parseEnv` menolak: cloud+host Auth emulator, cloud+host Firestore emulator, cloud+demo ID, test→cloud, emulator+project nyata, emulator production, host emulator eksternal, host tidak lengkap |
| R2-12 | Isolasi Flutter Android (native default app) | Lokal, mock native | **FAIL → PASS setelah perbaikan kode** (roadmap §7 "Perbaikan R2-12…"); perangkat belum diuji | Probe SDK aktual + native default app dari `google-services.json`, `USE_FIREBASE_EMULATOR=true`: expected `demo-mahendra-booking`, actual `mahendra-booking-dev`, exit 1. Mereproduksi AUTH-12 Run 1. Belum diuji di perangkat |
| R2-13 | Smoke Auth emulator lengkap | Emulator | PASS | `firebase emulators:exec … firebase-smoke.ts`: create user sintetis, sign-out/sign-in Email/Password, `verifyIdToken` uid/aud/iss demo, read Admin tanpa membuat dokumen, read client login ditolak, `deleteUser` + `getUser` → `auth/user-not-found`; exit 0 |
| R2-14 | Rules: matriks akses client | Emulator | PASS | Tanpa login read/write, dengan login read/list/create `users/{uid}` (role admin)/write `bookings`/delete → semua `permission-denied`; Admin memastikan dokumen tidak terbentuk; user dihapus |
| R2-15 | Rules cloud: client tanpa auth | Cloud publik | PASS | Firestore REST GET dokumen dan list collection tanpa token → HTTP 403 `PERMISSION_DENIED` |
| R2-16 | Rules cloud: client login / source Rules aktif | Cloud | Source Rules: PASS (laptop developer); client login cloud: NOT VERIFIED | Ruleset 4973aa71… cocok deny-all; tanpa token user cloud |
| R2-17 | Backend mode cloud menolak token unsigned | Lokal, cloud-mode | PASS | `verifyIdToken` token `alg=none` (aud cloud maupun aud demo) → `auth/argument-error`; tanpa jaringan ke akun |
| R2-18 | API mode cloud tanpa/invalid ADC → readiness 503 | Lokal, cloud-mode | **FAIL → PASS setelah perbaikan kode** (roadmap §7 "Perbaikan R2-12…") | `src/server.ts` asli: `/health/live` 200, lalu `GET /health/ready` membuat **proses exit 1** (unhandled rejection `Could not load the default credentials` dari klien Firestore/google-gax), bukan 503. Pada probe tanpa server crash, timeout 3 s menghasilkan 503 tetapi tetap ada unhandled rejection. Unit test health memakai `checkDatabase` palsu sehingga tidak menangkap ini |
| R2-19 | Pemindaian kredensial Git | Repo + seluruh history | PASS | `git grep` semua revisi: tidak ada PEM private key, `private_key`/`client_email`, client secret, token, server key Midtrans; tidak ada file `.env`/service account/keystore/`.tooling` pernah di-commit; `.gitignore` mencakupnya. Bundle `admin-web/dist` dan `customer-mobile/build/web` tanpa pola secret |
| R2-20 | Eksposur API key client | Repo public + cloud publik | **FAIL (hardening) → PASS setelah perbaikan** (lihat roadmap §7 "R2-20") | Key Firebase client (bukan secret server) ada di 4 file tracked pada repo **public**. Ketiga key diterima dari curl tanpa referrer/package Android → **tanpa application restriction**. `oauth_client` kosong di `google-services.json` (SHA-1 belum terdaftar) |
| R2-21 | Audit dependency runtime | Lokal | FAIL — risiko diterima sementara (roadmap §7) | `npm audit --omit=dev`: 4 high (`@grpc/grpc-js` via `@firebase/firestore`, `-compat`, `firebase`), 0 critical; tidak ada fix diterapkan |
| R2-22 | Cleartext HTTP Android | Lokal | FAIL → diperbaiki (manifest debug saja); merge APK belum diuji | `android:usesCleartextTraffic="true"` di `src/main/AndroidManifest.xml`, bukan hanya `src/debug` |
| R2-23 | Runtime login browser/Android, token user cloud bertanda tangan | Cloud/perangkat | NOT VERIFIED | Tidak ada login cloud, browser runtime atau perangkat Android di environment ini |

Ringkasan: **emulator** (R2-13/14) lulus penuh; **cloud** hanya terbukti untuk
pemeriksaan publik tanpa kredensial (R2-06/09/10/15). Akses Auth cloud via Admin SDK +
ADC **tidak diverifikasi ulang** pada Run 2.

### Rekomendasi Run 2

1. **R2-12 (prioritas tinggi, sebelum PH-02):** saat emulator, inisialisasi app Firebase
   bernama terpisah dengan opsi demo (atau flavor Android dengan `google-services.json`
   demo), pakai `FirebaseAuth.instanceFor(app:)`, hapus early return
   `firebase_bootstrap.dart:8`, dan assert `projectId` runtime sesuai mode. Jadikan probe
   ini test permanen.
2. **R2-18 (prioritas tinggi):** validasi credential cloud saat startup (mis. ambil access
   token dari `applicationDefault()` sebelum `listen`, gagal cepat dengan pesan jelas) dan
   pasang handler `unhandledRejection` yang mencatat lalu shutdown terkontrol. Tambah
   test integrasi cloud-mode tanpa ADC yang mengharapkan 503/exit terkontrol.
3. **R2-20:** di Google Cloud Console → Credentials, batasi key Android (package +
   SHA-1) dan key web (HTTP referrer), batasi API yang diizinkan (Identity Toolkit, Token
   Service, Firestore sesuai kebutuhan); pertimbangkan App Check. Ini perubahan Console oleh
   developer, bukan rotasi secret. Daftarkan SHA-1 debug/release.
4. R2-21/22 tetap seperti R2/catatan Run 1: review upgrade SDK upstream; pindahkan
   cleartext ke manifest debug.
5. Jadikan matriks Rules R2-14 bagian dari `firebase-smoke.ts` agar dapat diulang;
   probe Run 2 saat ini ada di `.tooling/` (gitignored) dan tidak ikut repository.
6. Ulangi R2-07/08/16 di laptop developer dengan ADC, dan R2-23 setelah login PH-02.

### Perintah Run 2

```bash
# root, Node 24.12.0
npm ci && npm run lint && npm run typecheck && npm test && npm run build
node node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --project demo-mahendra-booking \
  --only auth,firestore 'node --import tsx apps/api/scripts/firebase-smoke.ts'
node node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --project demo-mahendra-booking \
  --only auth,firestore 'node --import tsx .tooling/auth-audit-linux-probe.ts'
node .tooling/auth-audit-react-linux.mjs cloud|emulator|prod-guard
(cd apps/api && node --import tsx ../../.tooling/auth-audit-cloud-noadc.ts)
npm audit --omit=dev --json
# apps/customer-mobile
flutter analyze --no-pub && flutter test --no-pub && flutter build web --no-pub
flutter test --no-pub .tooling/firebase_native_isolation_audit_test.dart --dart-define=USE_FIREBASE_EMULATOR=true
```

`npm run firebase:verify` tidak dipakai karena berbasis PowerShell; perintah emulator
di atas setara dengan isinya. `flutter pub get` dengan Flutter 3.47.9 mengubah
`pubspec.lock` dan registrant macOS/Windows; perubahan itu dikembalikan via
`git checkout` sehingga tidak ada perubahan source. Emulator dihentikan setelah tiap run.

## Run 1 — audit awal (laptop Windows developer)

Pembaruan sesudah audit: [Case 05](android-ndk-configuration.md) membuktikan NDK sudah
terpasang dan APK diagnostik dapat dibangun. Catatan NDK belum lengkap di tabel ini
adalah kondisi saat audit Auth dilakukan. Runtime Auth/perangkat dan temuan isolasi
Android tetap belum terselesaikan; kompilasi APK tidak mengubah status pengujian Auth.

## Batas dan arti status

- **PASS**: pemeriksaan spesifik dijalankan dan hasilnya sesuai harapan.
- **FAIL**: ditemukan ketidaksesuaian yang direproduksi atau gate audit dependency gagal.
- **NOT VERIFIED**: tidak dijalankan atau bukti runtime tidak tersedia; bukan klaim berhasil/gagal.

Cloud hanya diperiksa secara read-only: lookup UID acak yang tidak ada, pembacaan
konfigurasi Auth, metadata app terdaftar, source Rules aktif, dan pembacaan client
tanpa login. Lookup Admin SDK adalah operasi baca meskipun transport API memakai
accounts:lookup. Tidak ada akun cloud dibuat/dihapus/login, provider/domain/Rules/IAM
diubah, deploy dijalankan, atau schema/data bisnis ditulis. Token negatif dibuat
lokal di memori, bukan token user cloud. User uji hanya dibuat/dihapus di emulator.

Perubahan repository terbatas pada smoke test dan dokumentasi. Source aplikasi,
dependency/lockfile dan konfigurasi cloud tetap dipertahankan.

## Identitas dan SDK

| Komponen                 | Identitas aktual                                               | Bukti                                                                                                  |
| ------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Backend API              | Project `mahendra-booking-dev`; tidak memerlukan client App ID | Firebase Admin 14.6.0; `applicationDefault()` dan `getAuth(app)` pada adapter aktual                   |
| React Admin Web          | `1:889505810063:web:4eb11eb9d2cc73819bd2fa`                    | Firebase Web 13.4.0; env lokal, bootstrap aktual via Vite SSR dan metadata Firebase Management API     |
| Flutter Customer web     | `1:889505810063:web:fefbef74901c07f69bd2fa`                    | Firebase Core 5.2.0/Auth 7.1.0; FirebaseOptions dan metadata app cloud                                 |
| Flutter Customer Android | `1:889505810063:android:d41bf31816c0ef099bd2fa`                | Package `com.example.booking_bus_mobile`; FirebaseOptions, google-services.json dan metadata app cloud |

Semua cloud config menunjuk project yang sama dan sender ID `889505810063`.
App ID web Admin dan Customer berbeda sesuai app terdaftar. API key publik web/
Android dibandingkan tanpa mencetak nilainya; konfigurasi lokal konsisten.
Config App ID yang benar tidak membuktikan login UI atau runtime Android berfungsi.

## Hasil pengujian

| ID      | Pemeriksaan                                                | Status       | Bukti teknis / kendala                                                                                                                                                     |
| ------- | ---------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AUTH-01 | SDK Auth Backend API                                       | PASS         | `firebase-admin@14.6.0`, adapter `getAuth(app)` terpakai dalam cloud lookup dan verifikasi token emulator                                                                  |
| AUTH-02 | SDK/bootstrap React Admin                                  | PASS         | Firebase 13.4.0; modul config aktual dimuat lewat Vite SSR; `auth.app.options.projectId` dan App ID cocok; build Vite berhasil                                             |
| AUTH-03 | SDK/config Flutter                                         | PASS         | Core 5.2.0/Auth 7.1.0; analyze tanpa issue, 1 widget test, build web berhasil; bukan uji login/runtime perangkat                                                           |
| AUTH-04 | Project/App ID terhadap pendaftaran cloud                  | PASS         | GET metadata dua web app dan satu Android app cocok, termasuk package Android                                                                                              |
| AUTH-05 | Public client config lokal vs config resmi app cloud       | PASS         | GET config 2 web + 1 Android: project/API key cocok dengan env/FirebaseOptions/google-services, authDomain admin cocok; nilai key tidak dicetak                            |
| AUTH-06 | Akses Auth cloud melalui Admin SDK + ADC                   | PASS         | `getUsers` pada UID audit acak: `usersReturned=0`, `notFound=1`; request selesai dengan izin Auth cloud, bukan hanya Firestore                                             |
| AUTH-07 | Provider Email/Password cloud                              | PASS         | GET project config: `signIn.email.enabled=true`, `passwordRequired=true`; provider tidak diubah                                                                            |
| AUTH-08 | Authorized Domains cloud                                   | PASS         | GET config mengembalikan `localhost`, `mahendra-booking-dev.firebaseapp.com`, `mahendra-booking-dev.web.app`                                                               |
| AUTH-09 | Domain `127.0.0.1` untuk redirect/link                     | NOT VERIFIED | Tidak ada dalam daftar; tidak menjalankan alur redirect/link. Ini bukan bukti bahwa Email/Password biasa gagal                                                             |
| AUTH-10 | Isolasi env API                                            | PASS         | 8 kombinasi tidak aman ditolak parseEnv; cloud+host emulator, test ke cloud, demo di cloud, real project di emulator, prod emulator, host eksternal dan host tidak lengkap |
| AUTH-11 | React cloud/emulator dan guard production                  | PASS         | Bootstrap SSR cloud: project nyata, `emulatorConfig=null`; emulator: project demo, host 127.0.0.1:9099; NODE_ENV production+emulator ditolak sebelum Auth dibuat           |
| AUTH-12 | Project emulator saat native Android default app telah ada | FAIL         | Probe dengan SDK Flutter aktual dan mock native default: diharapkan `demo-mahendra-booking`, aktual `mahendra-booking-dev`; exit 1. Bukan uji perangkat nyata              |
| AUTH-13 | Backend cloud menolak token unsigned                       | PASS         | Token lokal `alg=none` dengan audience/issuer cloud ditolak `auth/argument-error`; tidak ada token/akun cloud dibuat                                                       |
| AUTH-14 | Pembuatan user sintetis emulator                           | PASS         | Email/password acak; project/host di-assert sebelum create; CLI menunjuk demo project                                                                                      |
| AUTH-15 | Login Email/Password emulator                              | PASS         | Setelah create, `signOut` lalu `signInWithEmailAndPassword`; UID hasil login sama                                                                                          |
| AUTH-16 | Verifikasi ID token emulator lewat Admin SDK               | PASS         | `verifyIdToken` dan assertion UID, audience `demo-mahendra-booking`, issuer project demo                                                                                   |
| AUTH-17 | Penghapusan dan konfirmasi cleanup emulator                | PASS         | `deleteUser(uid)` dalam finally, lalu `getUser(uid)` mengembalikan `auth/user-not-found`                                                                                   |
| AUTH-18 | Firestore Rules untuk client terautentikasi di emulator    | PASS         | Setelah login, `getDoc(_health/readiness)` ditolak `permission-denied`; Admin read tetap berhasil                                                                          |
| AUTH-19 | Rules cloud aktif sama dengan deny-all lokal               | PASS         | Ruleset `4973aa71-388f-4e17-b5c5-87e2805f7b69`, satu source file; source cocok setelah komentar/whitespace diabaikan; tidak ada deploy                                     |
| AUTH-20 | Firestore client cloud tanpa autentikasi                   | PASS         | Read ditolak `permission-denied` pada retry; percobaan pertama gagal jaringan/backend tidak merespons dalam 10 detik, bukan bukti Rules salah                              |
| AUTH-21 | Firestore client cloud dengan user terautentikasi          | NOT VERIFIED | Tidak ada ID token user cloud digunakan; jaminan policy berasal dari source cloud deny-all dan uji client terautentikasi pada emulator, bukan pengujian sesi cloud         |
| AUTH-22 | Login cloud dan verifikasi ID token cloud bertanda tangan  | NOT VERIFIED | Tidak ada login/account cloud atau token user cloud disediakan; sukses emulator/lookup cloud tidak membuktikan jalur ini                                                   |
| AUTH-23 | Runtime browser React/Flutter dan Android Auth             | NOT VERIFIED | React probe berjalan SSR, Flutter hanya analyze/widget/build web. NDK 28.2.13676358 belum lengkap; APK/perangkat dan browser login tidak diuji                             |
| AUTH-24 | Private key/credential client dan penyimpanan ADC          | PASS         | Scan pola PEM privat, env client dan artefak yang tercakup tidak menemukan private key; ADC di luar workspace, ACL tanpa inheritance hanya user Windows saat ini + SYSTEM  |
| AUTH-25 | Audit dependency runtime                                   | FAIL         | `npm audit --omit=dev`: 4 entri high, 0 critical, terkait gRPC 1.9.16 bawaan Firestore client; tidak melakukan audit fix/upgrade                                           |
| AUTH-26 | Gate kode dan build yang relevan                           | PASS         | ESLint, typecheck API/admin, 9 test API pada 2 file, build API/admin, format smoke test; Flutter analyze/test/build web lulus                                              |
| AUTH-27 | Git diff/commit/history untuk audit kredensial             | NOT VERIFIED | Workspace belum repository Git saat Run 1. Kini digantikan Run 2 R2-19 (PASS)                                                                                |

## Temuan dan rekomendasi

### R1 — isolasi project Flutter Android perlu diperbaiki

`lib/firebase_options.dart` meminta project demo lewat dart-define, tetapi
google-services.json native tetap berisi project cloud. SDK Core platform interface
8.2.0 pada method_channel_firebase.dart:126–138 dapat mengembalikan native default
app yang sudah ada berdasarkan kesamaan apiKey/databaseURL/storageBucket tanpa
memeriksa projectId. Probe menggunakan native default app mock dan SDK aktual,
bukan mengganti implementasi Firebase.initializeApp dengan mock yang selalu lolos.

Hasil probe: expected `demo-mahendra-booking`, actual `mahendra-booking-dev`.
Jika kondisi ini terjadi di perangkat, audience/project Auth emulator dapat berbeda
dari backend demo sehingga verifikasi token gagal. Ini **bukan bukti adanya penulisan
ke cloud**; endpoint emulator masih bisa dipakai dengan namespace project yang salah.

Tambahan: `firebase_bootstrap.dart:8` langsung return jika Firebase.apps tidak kosong,
sehingga pemeriksaan mode dan pengaitan Auth emulator dapat terlewati saat bootstrap
dipanggil setelah suatu app diinisialisasi. Jalur ini belum diuji pada perangkat.

Rekomendasi: pilih app yang eksplisit per environment (native flavor config demo
atau named FirebaseApp dengan FirebaseAuth.instanceFor), validasi project runtime,
dan pastikan pengaitan emulator tetap dieksekusi untuk app terpilih. Setelah perubahan
disetujui, ulangi probe serta integration test Android. Audit ini tidak mengubah source runtime.

### R2 — dependency belum lolos gate keamanan

Empat entri high berasal dari `@grpc/grpc-js` <1.13.6, termasuk efek pada
`@firebase/firestore`, `@firebase/firestore-compat`, dan `firebase`. Ini bukan empat
kerentanan Firebase Auth yang berbeda. Bundle React saat ini memakai Auth saja;
Firestore client dipakai untuk smoke Rules. Tidak ada exploit dijalankan.

Rekomendasi: evaluasi perbaikan upstream SDK yang kompatibel dan ulangi audit/test.
Jangan menjalankan downgrade/major change otomatis dari saran audit. Override lama
tidak mengganti bundled copy; tidak diterapkan ulang pada audit ini.

### Catatan konfigurasi lain

- `android:usesCleartextTraffic="true"` berada pada main manifest, sehingga izin
  HTTP tidak dibatasi ke debug. Pisahkan izin emulator ke debug sebelum acceptance
  produksi. Ini bukan bukti request Firebase Auth cloud aktual menggunakan HTTP.
- Gunakan origin `localhost` yang sudah terdaftar untuk alur lokal yang memerlukan
  Authorized Domains. `127.0.0.1` belum terdaftar; kebutuhan penambahannya ditinjau
  sesuai flow redirect/email-link nantinya, tanpa perubahan Console pada audit ini.
- Scan kredensial mencari pola private PEM dan secret server pada env client serta
  memeriksa ACL ADC. Scan mencakup source/env/log/build/backup tooling lokal yang
  terinventarisasi, mengecualikan node_modules, cache SDK, generated Prisma dan file
  agent. Tidak membuktikan tidak pernah ada kebocoran di disk terhapus, riwayat Git,
  chat, remote, binary, atau layanan lain. Firebase client API keys adalah config publik.
- Emulator menerima token unsigned secara sengaja; hasil AUTH-16 tidak membuktikan
  validasi signature/revocation token cloud. AUTH-13 menguji penolakan unsigned pada
  mode cloud secara terpisah.

## Perintah dan artefak bukti

Dari root, aktifkan Node lokal 24.12.0 dengan scripts/use-node.ps1. Perintah berikut
telah dijalankan; file .tooling adalah probe lokal yang di-ignore, bukan fitur aplikasi.

```powershell
# Cwd apps/api; seluruh akses cloud read-only
node --import tsx ../../.tooling/auth-audit-cloud.mjs
node --import tsx ../../.tooling/inspect-cloud-rules.mjs

# Cwd root; bootstrap React aktual, tanpa login
node .tooling/auth-audit-react.mjs cloud
node .tooling/auth-audit-react.mjs emulator
node .tooling/auth-audit-react.mjs emulator --production-guard
node --import tsx .tooling/auth-audit-local.mjs
node .tooling/verify-cloud-client-rules.mjs
npm.cmd run firebase:verify
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd audit --omit=dev --json

# Cwd apps/customer-mobile; SDK C:\Users\LENOVO\flutter\bin\flutter.bat
flutter analyze --no-pub
flutter test --no-pub
flutter build web --no-pub
flutter test --no-pub .tooling/firebase_native_isolation_audit_test.dart --dart-define=USE_FIREBASE_EMULATOR=true
```

Perintah probe terakhir menghasilkan FAIL yang dijelaskan pada R1. Test widget
normal tetap 1 PASS dan tidak mencakup bootstrap Firebase. Probe SSR awal sempat
mengeluarkan warning dependency scan ketika server audit ditutup; dependency scan
dimatikan hanya pada probe, dan rerun cloud/emulator/production guard lulus. Aktivasi
Node paralel sempat menemukan launcher npm terkunci; rerun berurutan berhasil.

Artefak lokal tanpa key/token/user cloud: .tooling/auth-audit-cloud-results.json,
.tooling/auth-audit-local-results.json, .tooling/auth-audit-dependencies.json dan
.tooling/cloud-rules-inspection.json. Source smoke permanen:
[firebase-smoke.ts](../../../apps/api/scripts/firebase-smoke.ts).

## Referensi teknis

- [Firebase Auth Emulator: project dan unsigned tokens](https://firebase.google.com/docs/emulator-suite/connect_auth).
- [Read-only Identity Platform getConfig](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/projects/getConfig).
- [Config: email provider dan authorizedDomains](https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/Config).
- [Firebase Management App metadata](https://firebase.google.com/docs/reference/firebase-management/rest/v1beta1/projects.webApps/get).

Langkah berikutnya: rencana perbaikan isolasi Flutter Android dan dependency,
lalu uji runtime terkait. Rancangan database dapat dikerjakan terpisah; jangan
menyatakan semua acceptance Project Initialization lulus dari hasil audit ini.
