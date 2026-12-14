# 05 — Setup Lokal

Versi 1.0.0-draft · 14 Desember 2026. Hanya emulator; tidak menyentuh Firebase Cloud.

## Prasyarat
- Node 24 (nvm-windows di Windows), npm workspaces (`npm ci`).
- Java 17+ (Firebase emulator).
- Flutter 3.50.x (Android target; `web` untuk admin dan uji black-box).

## Menjalankan
1. `npm ci`
2. Emulator: `npx firebase emulators:start --only auth,firestore,storage --project demo-mahendra-booking`
3. API: `FIREBASE_MODE=emulator CORS_ORIGINS=<origin klien> npm run dev -w @mahendra/api`
4. Seed demo (hanya emulator): `npm run seed:demo -w @mahendra/api` (menolak project non `demo-*`)
5. Admin: `npm run provision:admin -- --email <email>`
6. Klien: `flutter run -d web-server` di `apps/customer-mobile` atau `apps/admin-flutter`

Data emulator bersifat lokal dan hilang saat dimatikan.

## Gerbang kualitas
`npm run lint && npm run typecheck && npm run build && npm run format:check && npm test`;
uji emulator: `npx firebase emulators:exec --only auth,firestore --project demo-mahendra-booking "npm run test:emulator -w @mahendra/api"`.

## Konfigurasi
Env ada di `apps/api/.env.example` (placeholder). Variabel baru rebuild: `PAYMENT_DEADLINE_HOURS`,
`MAX_RENTAL_DAYS`, `ENABLE_DP`. Variabel Midtrans tidak dipakai lagi. Jangan commit rahasia.

## Catatan
Perintah di atas mencerminkan setup 0.3.1 yang masih berlaku; akan diperbarui per fase R1+.
Panduan lengkap menjalankan (Windows/PowerShell): `docs/06-menjalankan-lokal.md`.
Arsip lama: `docs/archive/v0.3.1/`.
