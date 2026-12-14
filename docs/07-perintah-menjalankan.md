# 07 — Perintah Menjalankan Project (Ringkas)

Hanya perintah. Penjelasan lengkap dan pemecahan masalah: `06-menjalankan-lokal.md`.
Semua perintah di **PowerShell**, dari folder utama proyek (`booking_bus_baru`). Mode emulator, tanpa Firebase Cloud.

## A. Pertama kali membuka project (sekali saja)

```powershell
npm ci
Copy-Item apps\api\.env.example apps\api\.env
cd apps\customer-mobile; flutter pub get; cd ..\..
cd apps\admin-flutter; flutter pub get; cd ..\..
```

## B. Setiap kali ingin menjalankan

Gunakan terminal terpisah. Urutan wajib: 1 → 2 → 3 → 4/5.

### Terminal 1 — Emulator (biarkan terbuka)

```powershell
npx firebase emulators:start --only auth,firestore --project demo-mahendra-booking
```

Tunggu "All emulators ready".

### Terminal 2 — Seed data + akun admin (sekali setiap emulator baru menyala, lalu tutup)

```powershell
Invoke-RestMethod -Method Post -ContentType "application/json" -Uri "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x" -Body '{"email":"admin.uji@example.test","password":"UjiAdmin#2026"}' | Out-Null
npm run seed:demo -w @mahendra/api
npm run provision:admin -w @mahendra/api -- --email admin.uji@example.test
```

### Terminal 3 — API (biarkan terbuka)

```powershell
npm run dev -w @mahendra/api
```

Cek: `http://localhost:4000/api/v1/health/ready` → `ready`.

### Terminal 4 — Aplikasi Customer (biarkan terbuka)

```powershell
cd apps\customer-mobile
flutter run -d web-server --web-hostname 127.0.0.1 --web-port 7001 --dart-define=USE_FIREBASE_EMULATOR=true --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1
```

Buka `http://localhost:7001`.

### Terminal 5 — Aplikasi Admin (biarkan terbuka)

```powershell
cd apps\admin-flutter
flutter run -d web-server --web-hostname 127.0.0.1 --web-port 7002 --dart-define=USE_FIREBASE_EMULATOR=true --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1
```

Buka `http://localhost:7002`. Login: `admin.uji@example.test` / `UjiAdmin#2026`. Customer mendaftar sendiri di `:7001`.

## C. Mematikan / port bentrok

Ctrl+C di tiap terminal. Bila ada proses lama yang masih memegang port (error `port taken` / `errno 10048`):

```powershell
Get-NetTCPConnection -LocalPort 9099,8085,4001,4400,4500,4000,7001,7002 -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalPort, OwningProcess, @{n='Proses';e={(Get-Process -Id $_.OwningProcess).ProcessName}}
Stop-Process -Id <PID> -Force
```

Matikan hanya proses `node`/`java`/`dart` milik project ini. Emulator dimatikan = data hilang → ulangi Terminal 2 lalu restart API.

## D. Tes (opsional)

```powershell
npm run typecheck; npm run lint; npm run format:check
npx firebase emulators:exec --only auth,firestore --project demo-mahendra-booking "npm run test:emulator -w @mahendra/api"
cd apps\customer-mobile; flutter test; cd ..\admin-flutter; flutter test
```
