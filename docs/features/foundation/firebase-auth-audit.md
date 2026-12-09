# Audit Firebase Authentication — Project Initialization

Tanggal: 9 Desember 2026 (Asia/Jakarta). Project cloud: `mahendra-booking-dev`.
Project emulator: `demo-mahendra-booking`. Scope terkait INIT-AC-03/06/07;
hasil ini bukan acceptance penuh PH-01 atau implementasi fitur Auth PH-02.

Audit selesai. Akses Auth cloud melalui ADC dan siklus Auth emulator lulus.
Acceptance isolasi seluruh client **belum lulus**: probe Android menemukan
perbedaan project native/default vs project emulator. Audit dependency juga belum bersih.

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
| AUTH-27 | Git diff/commit/history untuk audit kredensial             | NOT VERIFIED | Workspace belum repository Git. Tidak ada Git init, commit, atau pemeriksaan riwayat remote                                                                                |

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
