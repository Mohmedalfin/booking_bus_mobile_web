# 10 — Persiapan App Check (Tutorial Console)

Versi 1.0 · 27 Desember 2026. Memenuhi F-01 dan NF-01 laporan. Tampilan Console Google dapat berubah; bila label berbeda, cari menu yang setara. **Jangan kirim secret key, token, atau kunci apa pun di chat.**

## Gambaran
App Check memastikan permintaan ke API berasal dari aplikasi kita yang asli. Klien mengambil token dari provider (reCAPTCHA untuk web, Play Integrity atau debug untuk Android), lalu mengirimnya di header `X-Firebase-AppCheck`. API memverifikasi token itu.

Mode API (`APP_CHECK_MODE`): `off` (bawaan; juga dipakai di emulator) → `monitor` (hanya dicatat di log) → `enforce` (permintaan tanpa token sah ditolak). Naikkan bertahap, jangan langsung `enforce`.

## A. Yang perlu Anda siapkan
| # | Siapkan | Dipakai untuk |
|---|---|---|
| 1 | Akun Google pemilik project `mahendra-booking-dev` | Console |
| 2 | Domain web: `localhost` (uji) dan domain hosting nanti | reCAPTCHA |
| 3 | Keputusan distribusi Android: debug token (APK manual) atau Google Play | Provider Android |
| 4 | Persetujuan menambah paket Flutter `firebase_app_check` | Kode |

## B. Web (Admin dan Customer web): reCAPTCHA v3
1. Buka https://www.google.com/recaptcha/admin → **Create**.
2. Label bebas (mis. `mahendra-booking-dev`). Tipe: **reCAPTCHA v3** (score based).
3. Domain: `localhost` (tambahkan domain hosting bila ada). Kirim/simpan.
4. Catat dua kunci: **Site key** (publik, dipakai di aplikasi) dan **Secret key** (rahasia).
5. Firebase Console → project → **App Check** → tab **Apps** → pilih app web (Admin, lalu Customer web) → **reCAPTCHA** → tempel **Secret key** di Console (bukan di kode/chat) → **Save**.
6. Kirim ke saya hanya **Site key** (aman dibagikan). Saya taruh sebagai `--dart-define=APP_CHECK_SITE_KEY=...`.

## C. Android: debug token (APK manual) atau Play Integrity
**SHA-256 fingerprint** (untuk keduanya), di folder `apps/customer-mobile/android`:
```powershell
.\gradlew.bat signingReport
```
Salin nilai `SHA-256` pada varian `debug`. Alternatif tanpa Gradle:
```powershell
keytool -list -v -keystore $env:USERPROFILE\.android\debug.keystore -alias androiddebugkey -storepass android -keypass android
```
Daftarkan di **Project settings → Your apps → Customer Android → Add fingerprint**.

**Debug token (disarankan untuk demo):**
1. App Check → Apps → app Android → provider **Debug** (atau biarkan; token didaftarkan manual).
2. Jalankan app debug sekali; token acak dicetak di log (Android Studio Logcat, kata kunci `DebugAppCheckProvider` / "debug secret").
3. App Check → Apps → titik tiga app Android → **Manage debug tokens** → **Add** → tempel token itu.

**Play Integrity (penuh):** hanya bermakna bila APK didistribusikan lewat Google Play (uji internal/tertutup). Aktifkan **Play Integrity API** di Google Cloud dan pilih provider **Play Integrity** di App Check. Tidak perlu untuk demo APK manual.

## D. Debug token untuk web (pengembangan di localhost)
Bila tidak ingin bergantung pada reCAPTCHA saat uji lokal: jalankan app web dengan `--dart-define=APP_CHECK_DEBUG=true`. Token debug dicetak di konsol browser (F12); daftarkan di App Check → app web → **Manage debug tokens**.

## E. Pengaturan Console lainnya
- App Check → tab **APIs**: biarkan **Authentication** dan **Firestore** pada **Unenforced** (yang dijaga adalah API kita; Firestore sudah menolak akses klien lewat Rules).
- Pantau di tab **Metrics** setelah klien mulai mengirim token.

## F. Penyesuaian kode (SUDAH DIKERJAKAN, 27 Des 2026)
| Area | Perubahan |
|---|---|
| API | Env `APP_CHECK_MODE=off|monitor|enforce`; middleware memverifikasi `X-Firebase-AppCheck` lewat Admin SDK; penolakan = 403 `APP_CHECK_FAILED` (bukan 401, agar klien tidak mengira sesi habis); `/health` dan endpoint job (`x-job-secret`) dikecualikan; CORS memantulkan header yang diminta preflight sehingga `X-Firebase-AppCheck` lolos (diuji). Emulator wajib `off` |
| Paket Dart `mahendra_api` | `ApiClient` menerima pemasok token App Check dan menambah header di tiap permintaan |
| Customer dan Admin | `firebase_app_check` 0.5.3; aktif hanya bila `--dart-define=APP_CHECK=true` dan bukan emulator. Web: `APP_CHECK_SITE_KEY=<site key>` (reCAPTCHA v3) atau `APP_CHECK_DEBUG=true`. Android: Play Integrity, atau debug token bila `APP_CHECK_DEBUG=true`. Gagal aktivasi tidak mematikan aplikasi (tanpa token) |
| Tes | Verifikasi server: token sah / tidak ada / palsu pada tiap mode; klien: header terkirim |
| Konfigurasi | `.env.cloud.example`: `APP_CHECK_MODE=monitor`; panduan 08 dan 07 diperbarui |

## G0. Cara menjalankan klien dengan App Check
Tambahkan define ini ke perintah `flutter run` mode cloud (tanpa `USE_FIREBASE_EMULATOR`):
```bash
--dart-define=APP_CHECK=true --dart-define=APP_CHECK_SITE_KEY=<site key reCAPTCHA>
```
Debug token (web localhost atau Android uji): ganti site key dengan `--dart-define=APP_CHECK_DEBUG=true`, ambil token dari konsol browser/Logcat, daftarkan di App Check → Manage debug tokens. API cloud: `APP_CHECK_MODE=monitor` di `apps/api/.env.cloud` lalu restart.

## G. Urutan penerapan
1. Kode selesai dan diuji di emulator (mode `off`).
2. Anda menyelesaikan Bagian B dan C; kirim site key.
3. Jalankan API cloud dengan `APP_CHECK_MODE=monitor`, pakai aplikasi, lihat log: token terverifikasi.
4. Bila log menunjukkan token sah pada semua klien, ubah ke `enforce` dan uji ulang login serta booking.
5. Bila ada yang ditolak: kembalikan ke `monitor`, periksa domain site key atau debug token.

## H. Batas
- Provider reCAPTCHA dan Play Integrity nyata hanya dapat dibuktikan di perangkat dan Console Anda.
- Mode emulator tidak memakai App Check.
