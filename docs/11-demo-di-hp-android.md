# 11 — Demo Customer di HP Android

Versi 1.0 · 27 Desember 2026. Konteks: mode hybrid Spark (doc 08): API tetap jalan di laptop, Auth dan Firestore di Firebase Cloud. HP hanya menjalankan aplikasi Customer. **Status: langkah-langkah ini belum diuji pada perangkat nyata (build Android NOT_RUN di lingkungan pengembangan).**

## Pilih jalur
| Jalur | Cocok untuk | Syarat |
|---|---|---|
| **A. USB + `adb reverse`** (disarankan) | Demo di meja, HP tersambung kabel | Debugging USB aktif; tidak perlu WiFi |
| **B. WiFi lokal + APK debug** | HP dipasang tanpa kabel, laptop dan HP satu jaringan | Jaringan tidak memblokir antarperangkat |
| **C. Tunnel HTTPS + APK release** | HP di jaringan lain / dibagikan ke penguji | Akun/tool tunnel (mis. cloudflared), laptop tetap menyala |

Catatan penting: APK **release** melarang HTTP biasa (cleartext hanya diizinkan di build debug/profile). Karena itu jalur A dan B memakai build **debug**; jalur C boleh release karena alamatnya HTTPS.

## Persiapan sekali (di laptop)
1. Android Studio atau Android SDK terpasang (`flutter doctor` tanpa tanda silang pada Android toolchain).
2. HP: Pengaturan → Tentang ponsel → ketuk Nomor build 7× → Opsi pengembang → aktifkan **Debugging USB**.
3. `git pull --no-rebase`, lalu `flutter pub get` di `apps/customer-mobile`.
4. API cloud berjalan (doc 08): `apps/api` dengan `DOTENV_CONFIG_PATH=.env.cloud`, dan `http://127.0.0.1:4000/api/v1/health/ready` menjawab ok. Biarkan `APP_CHECK_MODE=off`.
5. Aplikasi Android sudah terdaftar di Firebase (`com.example.booking_bus_mobile`, `google-services.json` ada); jangan menyalakan `USE_FIREBASE_EMULATOR`.

## Jalur A — USB (paling sederhana)
```bash
adb devices
```
HP harus muncul sebagai `device` (izinkan dialog di HP). Lalu:
```bash
adb reverse tcp:4000 tcp:4000
```
```bash
cd apps/customer-mobile
flutter run --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1
```
`127.0.0.1` di HP kini diteruskan ke laptop. Ulangi `adb reverse` setiap kabel dicabut-pasang.

## Jalur B — WiFi lokal
1. Cari IP laptop: `ipconfig` → IPv4 Adapter WiFi (mis. `192.168.1.20`).
2. Izinkan port 4000 di Windows Firewall (PowerShell Administrator, sekali):
```powershell
New-NetFirewallRule -DisplayName "Mahendra API 4000" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow
```
3. Uji dari browser HP: `http://192.168.1.20:4000/api/v1/health/live` harus menampilkan `status: ok`. Bila gagal: jaringan memblokir antarperangkat (WiFi kampus/publik) — pakai hotspot HP atau hotspot laptop.
4. Bangun dan pasang APK debug:
```bash
cd apps/customer-mobile
flutter build apk --debug --dart-define=API_BASE_URL=http://192.168.1.20:4000/api/v1
```
Berkas: `apps/customer-mobile/build/app/outputs/flutter-apk/app-debug.apk`. Kirim ke HP (kabel, Drive, atau `adb install -r <berkas>`), izinkan "instal dari sumber tidak dikenal".
5. Bila IP laptop berubah (jaringan lain), bangun ulang APK dengan IP baru.

## Jalur C — HTTPS tunnel + APK release
1. Pasang cloudflared lalu jalankan `cloudflared tunnel --url http://127.0.0.1:4000`; salin alamat `https://....trycloudflare.com`.
2. Bangun release memakai alamat itu:
```bash
cd apps/customer-mobile
flutter build apk --release --dart-define=API_BASE_URL=https://<alamat-tunnel>/api/v1
```
3. Alamat tunnel gratis berubah tiap dijalankan; bangun ulang APK bila berganti. Build release memakai kunci debug (cukup untuk demo, bukan untuk Google Play).

## Hari demo — daftar periksa
- [ ] Laptop menyala, tidak tidur, dan terhubung internet (Auth dan Firestore ada di cloud).
- [ ] `nvm use 24.12.0`; API cloud jalan; `ready` menjawab ok.
- [ ] Uji dari HP: daftar akun customer baru, pilih paket, booking, unggah bukti.
- [ ] Admin Web di laptop (`:7002`) siap menyetujui pembayaran; layar customer menyegarkan diri dalam ±15 dtk.
- [ ] Siapkan 1 akun customer cadangan dan data seed utuh (jangan jalankan seed ulang).
- [ ] Bukti pembayaran disimpan di disk laptop (`apps/api/.proofs`); ini data demo.

## Batas dan risiko
- Tanpa laptop menyala, aplikasi tidak bisa memuat data. Untuk akses mandiri sepanjang waktu, API perlu di-host (Cloud Run; butuh paket Blaze) — keputusan terpisah.
- `applicationId` masih `com.example.booking_bus_mobile`: cukup untuk demo, harus diganti sebelum rilis Play Store.
- APK debug lebih besar dan lebih lambat dari release; wajar untuk demo.
- Jangan membagikan APK debug di luar penguji tepercaya; ia terhubung ke project `mahendra-booking-dev`.
