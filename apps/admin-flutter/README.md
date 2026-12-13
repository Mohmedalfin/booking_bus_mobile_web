# mahendra_admin — Admin Web (Flutter Web)

Klien Administrator PO untuk Mahendra Booking (PH-06B-4). Memakai paket bersama
`packages/mahendra_api`; semua harga, status, dan role ditetapkan server.

## Cakupan
Dashboard, verifikasi bukti pembayaran (nominal harus sama persis dengan invoice),
pesanan (mulai/selesai perjalanan, batalkan, expire hold), kalender & maintenance,
armada, rekonsiliasi, dan ekspor laporan.

Belum ada: admin katalog/tarif/kebijakan.

## Menjalankan
```bash
flutter run -d chrome --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1
```
`--dart-define=USE_FIREBASE_EMULATOR=true` memakai emulator Auth lokal.

## Verifikasi
```bash
flutter analyze && flutter test && flutter build web --no-pub
```
Status: analyze/test/build web PASS; uji browser/perangkat nyata NOT_RUN.
