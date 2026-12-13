# Customer Mobile

Aplikasi Flutter untuk customer Mahendra Booking.
Lokasi di monorepo: `apps/customer-mobile`.
Nama package Dart tetap `booking_bus_mobile`; nama folder memakai konvensi kebab-case
yang konsisten dengan `apps/admin-flutter`.

## Menjalankan di Windows

Dari root repository:

```powershell
cd apps/customer-mobile
C:\Users\LENOVO\flutter\bin\flutter.bat pub get
C:\Users\LENOVO\flutter\bin\flutter.bat run -d web-server --web-hostname=127.0.0.1 --web-port=5174 --no-pub
```

Buka http://127.0.0.1:5174 setelah server siap; biarkan terminal tetap terbuka.
Untuk Android, nyalakan emulator, lalu jalankan `flutter devices` dan
`flutter run -d <device-id>`. Path SDK pada contoh adalah instalasi lokal laptop;
gunakan perintah `flutter` jika PATH sudah menunjuk SDK yang benar.

## Konfigurasi API

`flutter run --dart-define=API_BASE_URL=http://10.0.2.2:4000/api/v1` (default emulator Android; web/desktop:
`http://127.0.0.1:4000/api/v1`). Mode emulator Firebase: `--dart-define=USE_FIREBASE_EMULATOR=true`.
Klien memakai paket bersama `packages/mahendra_api` dan tidak menetapkan harga, status, atau peran.

## Fitur (06B-4 tahap mobile)

Masuk/daftar + lengkapi profil, katalog paket, pilih armada, cek ketersediaan + kutipan server, ajukan pesanan
(Idempotency-Key), riwayat dan detail, unggah bukti transfer (JPG/PNG/PDF ≤ 5 MB), pembatalan, profil.
Uji: `flutter test` (10, API palsu via MockClient); `flutter analyze`.

## Struktur

- `lib/main.dart`: entry point dan layar awal saat ini.
- `lib/core/`: `firebase/` (bootstrap Auth) dan `api/` (klien HTTP, belum dibuat).
- `lib/features/`: satu folder per menu CU; lihat `lib/features/README.md`.
- `test/`: widget tests.
- `android/`, `ios/`, `web/`, `windows/`, `macos/`, `linux/`: runner bawaan Flutter.
- `pubspec.yaml` dan `pubspec.lock`: dependency Flutter/Dart.
- `.dart_tool/` dan `build/`: hasil generate lokal; tidak masuk version control.

`lib/core/firebase/firebase_bootstrap.dart` menyiapkan SDK Firebase saat startup;
`lib/firebase_options.dart` berisi konfigurasi publik Android dan customer web.
Login UI dan integrasi API bisnis belum diimplementasikan. Platform Firebase yang
dikonfigurasi saat ini hanya Android dan web.
Lihat [panduan Firebase](../../docs/features/foundation/firebase-configuration.md)
untuk mode emulator dan prasyarat Developer Mode Windows jika pub get meminta symlink.
Mobile memakai tooling Flutter, tidak masuk npm workspace. Dari root, npm lint
dan format hanya mengelola JavaScript/TypeScript; gunakan dart format/flutter analyze
untuk mobile.

## Verifikasi

```powershell
flutter analyze
flutter test
```

Kontrak API baru mengikuti [arsitektur](../../docs/03-system-architecture.md).
Emulator Android menggunakan host `10.0.2.2:4000`; base API adalah `/api/v1`.
Secret server tidak boleh ditambahkan ke aplikasi mobile.
