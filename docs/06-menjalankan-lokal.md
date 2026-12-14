# 06 — Panduan Menjalankan Sistem (Mode Emulator)

Versi 1.0 · 14 Desember 2026. Berlaku untuk seluruh sistem **di laptop lokal dengan Firebase Emulator**: API, aplikasi Customer, dan aplikasi Admin. Tidak menyentuh Firebase Cloud dan tidak butuh akun cloud atau kunci rahasia.

> Data emulator disimpan di memori dan **hilang saat emulator dimatikan**. Ini disengaja. Setiap kali mulai, data demo dibuat ulang lewat seed.

## 1. Komponen dan port

| Komponen | Port | Keterangan |
|---|---|---|
| Auth emulator | 9099 | Login/registrasi, akun palsu lokal |
| Firestore emulator | 8085 | Database lokal |
| Emulator UI | 4001 | Melihat data/akun di browser: `http://127.0.0.1:4001` |
| API (Express) | 4000 | Satu-satunya pintu data; klien tidak menulis Firestore langsung |
| Customer Flutter (web) | 7001 | Untuk uji di browser |
| Admin Flutter (web) | 7002 | Panel admin |

Alur: `Customer / Admin → API (4000) → Firestore emulator`. Login memakai Auth emulator.

## 2. Prasyarat (sekali saja)

| Alat | Versi | Cek |
|---|---|---|
| Node.js | 24.12 atau lebih baru | `node -v` |
| Java (untuk emulator Firestore) | 17+ | `java -version` |
| Flutter | 3.50.x (Dart ^3.12) | `flutter --version` |
| Chrome | terbaru | — |
| Android Studio + emulator Android | opsional, hanya untuk app Customer di Android | — |

Windows: gunakan PowerShell. Perintah di bawah ditulis untuk PowerShell; di Linux/macOS sama kecuali bagian variabel lingkungan (ditandai).

## 3. Instalasi (sekali saja)

```powershell
git clone https://github.com/Mohmedalfin/booking_bus_mobile_web.git
cd booking_bus_mobile_web
git checkout claude/charming-feynman-2vwigx
npm ci
cd apps\customer-mobile; flutter pub get; cd ..\..
cd apps\admin-flutter;   flutter pub get; cd ..\..
```

Konfigurasi API memakai variabel lingkungan (contoh di `apps/api/.env.example`, hanya placeholder). Untuk emulator, nilai default di bawah sudah cukup; tidak perlu membuat file `.env`.

## 3b. Git Bash / Linux / macOS (alternatif PowerShell) dan file `.env`

Perintah `$env:X="y"` hanya jalan di **PowerShell**. Di **Git Bash** (prompt `MINGW64`), Linux, dan macOS, cara termudah yang berlaku untuk semua terminal: salin file contoh menjadi `.env` (sudah berisi nilai emulator yang benar, dibaca otomatis oleh API dan skrip seed). File `.env` tidak ikut commit.

```bash
cp apps/api/.env.example apps/api/.env
```

Setelah itu **tidak perlu** mengatur variabel lingkungan satu per satu; di Terminal 2 dan 3 cukup menjalankan perintah `npm` saja. Akun admin di Git Bash dibuat dengan curl:

```bash
curl -s -X POST "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x" \
  -H "content-type: application/json" \
  -d '{"email":"admin.uji@example.test","password":"UjiAdmin#2026"}'
npm run seed:demo -w @mahendra/api
npm run provision:admin -w @mahendra/api -- --email admin.uji@example.test
```

Tulis perintah persis (jangan ada karakter tambahan di akhir email, mis. `~`) dan jangan menempel teks dengan `[200~` di depannya.

## 4. Menjalankan (4 terminal)

### Terminal 1 — Emulator

```powershell
npx firebase emulators:start --project demo-mahendra-booking --only auth,firestore
```

Tunggu sampai muncul "All emulators ready". Biarkan terbuka. Project **harus** berawalan `demo-`; API menolak mode emulator selain itu.

### Terminal 2 — Seed data demo dan akun admin (sekali setiap emulator baru dinyalakan)

Daftarkan akun admin di Auth emulator, lalu isi data demo dan jadikan akun itu ADMIN:

```powershell
$env:NODE_ENV="development"; $env:FIREBASE_MODE="emulator"
$env:FIREBASE_PROJECT_ID="demo-mahendra-booking"
$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8085"
$env:FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099"

Invoke-RestMethod -Method Post -ContentType "application/json" `
  -Uri "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x" `
  -Body '{"email":"admin.uji@example.test","password":"UjiAdmin#2026"}' | Out-Null

npm run seed:demo -w @mahendra/api
npm run provision:admin -w @mahendra/api -- --email admin.uji@example.test
```

Seed membuat 4 kategori tetap, paket wisata, armada/bus, tarif, dan info pembayaran **fiktif** (rekening/QRIS demo). Seed menolak project non-`demo-*`. Foto di `assets/photos` adalah foto pihak ketiga untuk demo; ganti dengan foto milik sendiri/berlisensi di produksi.

Akun admin lokal: `admin.uji@example.test` / `UjiAdmin#2026` (hanya ada di emulator). Customer **mendaftar sendiri** dari aplikasi.

(Linux/macOS: ganti `$env:X="y"` dengan `export X=y`, dan curl untuk signUp.)

### Terminal 3 — API

Pakai variabel lingkungan yang sama seperti terminal 2, tambah CORS dan port:

```powershell
$env:NODE_ENV="development"; $env:FIREBASE_MODE="emulator"
$env:FIREBASE_PROJECT_ID="demo-mahendra-booking"
$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8085"
$env:FIREBASE_AUTH_EMULATOR_HOST="127.0.0.1:9099"
$env:PORT="4000"
$env:CORS_ORIGINS="http://localhost:7001,http://127.0.0.1:7001,http://localhost:7002,http://127.0.0.1:7002"
npm run dev -w @mahendra/api
```

Cek: buka `http://localhost:4000/api/v1/health/ready` → harus menjawab `ready`.

Opsional (parameter bisnis, default sudah sesuai keputusan):

| Variabel | Default | Arti |
|---|---|---|
| `ENABLE_DP` | `true` | Aktifkan skema DP |
| `DP_PERCENT` | `30` | Persen DP dari total |
| `FULL_PAYMENT_LEAD_DAYS` | `7` | Pelunasan paling lambat H-7 |
| `PAYMENT_DEADLINE_HOURS` | `24` | Batas bayar (DEC-R05, sementara) |
| `MAX_RENTAL_DAYS` | `14` | Maks. hari sewa |
| `JOB_SECRET` | kosong | Rahasia endpoint job kedaluwarsa (min. 16 karakter); kosong = job nonaktif |
| `PROOF_STORAGE_BUCKET` | kosong | Di emulator bukti bayar disimpan di memori proses API (hilang saat API restart) |

### Terminal 4 — Aplikasi

Aplikasi Flutter harus dibangun dengan `--dart-define` agar memakai emulator.

**Admin (web, port 7002):**

```powershell
cd apps\admin-flutter
flutter run -d web-server --web-hostname 127.0.0.1 --web-port 7002 `
  --dart-define=USE_FIREBASE_EMULATOR=true `
  --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1
```

**Customer (web untuk uji cepat, port 7001):** jalankan di terminal tambahan

```powershell
cd apps\customer-mobile
flutter run -d web-server --web-hostname 127.0.0.1 --web-port 7001 `
  --dart-define=USE_FIREBASE_EMULATOR=true `
  --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1
```

Lalu buka `http://localhost:7001` (Customer) dan `http://localhost:7002` (Admin) di **Chrome biasa**. `web-server` tidak membuka Chrome sendiri, jadi Anda bebas memilih profil/browser. Jangan memakai `-d chrome` bila muncul `SocketException errno 1225` (masalah debug-port Chrome di Windows).

**Customer di emulator Android** (target produksi):

```powershell
cd apps\customer-mobile
flutter run -d emulator-5554 `
  --dart-define=USE_FIREBASE_EMULATOR=true
```

Default `API_BASE_URL` = `http://10.0.2.2:4000/api/v1` (alias host dari emulator Android) dan host emulator Auth otomatis `10.0.2.2`. Untuk **HP fisik** di jaringan Wi-Fi yang sama: `--dart-define=API_BASE_URL=http://<IP-LAPTOP>:4000/api/v1 --dart-define=FIREBASE_EMULATOR_HOST=<IP-LAPTOP>`, dan tambahkan origin tersebut ke `CORS_ORIGINS` bila memakai web. Firewall Windows harus mengizinkan port 4000 dan 9099 masuk.

**Alternatif bila `flutter run` bermasalah (build statis, profile):**

```powershell
cd apps\customer-mobile
flutter build web --profile --dart-define=USE_FIREBASE_EMULATOR=true --dart-define=API_BASE_URL=http://localhost:4000/api/v1
cd build\web; python -m http.server 7001 --bind localhost
```

Build **release tidak boleh memakai emulator** (sengaja ditolak). Untuk release dibutuhkan konfigurasi Firebase cloud (fase R7).

## 5. Skenario uji manual (alur lengkap)

1. **Customer**: buka `:7001` → Daftar akun baru (email bebas, mis. `budi@example.test`) → Masuk.
2. Pilih kategori → paket → **Pilih Tanggal** (mulai ≥ 8 hari dari hari ini agar DP ditawarkan; kurang dari itu hanya bayar penuh) → pilih bus → isi Form Booking (jumlah peserta, dll.) → Ringkasan → Konfirmasi.
3. **Pembayaran**: pilih "Bayar DP" (30%) atau "Bayar Lunas", pilih metode (Transfer/QRIS), unggah bukti (JPG/PNG/PDF ≤ 5 MB).
4. **Admin**: buka `:7002` → masuk `admin.uji@example.test` → menu Pembayaran → buka bukti → **Setujui**. DP → status `DP Dibayar` (bus tetap terkunci); lunas → `Lunas`.
5. **Customer**: Riwayat → detail booking → muncul batas pelunasan → "Bayar pelunasan" → unggah bukti → admin setujui → `Lunas`.
6. **Admin**: setelah tanggal pulang lewat, tandai **Selesai**. Admin juga dapat **Batalkan** (alasan wajib; bila sudah ada pembayaran, ada konfirmasi bahwa dana dikembalikan manual).
7. Laporan/ekspor dan invoice PDF tersedia di menu admin/detail booking.

Aturan ringkas: DP 30% dihitung server; pelunasan paling lambat akhir hari H-7 (WIB); customer tidak bisa membatalkan setelah DP; DP hangus bila tidak dilunasi; pembatalan oleh PO → dana dikembalikan manual (lihat `02-business-rules.md` BR-PAY-09–12).

## 6. Kedaluwarsa otomatis (job)

Booking `Pending` yang lewat batas bayar, dan `DP Dibayar` yang lewat batas pelunasan, dibatalkan oleh job — **tidak otomatis saat halaman dibuka**. Di lokal, jalankan manual (API harus dijalankan dengan `JOB_SECRET` ≥ 16 karakter):

```powershell
$env:JOB_SECRET="rahasia-lokal-minimal-16"   # set sebelum menjalankan API (terminal 3)
Invoke-RestMethod -Method Post -Headers @{ "x-job-secret"="rahasia-lokal-minimal-16" } `
  -Uri http://localhost:4000/api/v1/internal/jobs/expire-pending
```

Di cloud, ini dijadwalkan lewat Cloud Scheduler (fase R7).

## 7. Menjalankan tes

```powershell
npm run typecheck; npm run lint; npm run format:check      # kualitas kode
npm test                                                    # unit API
npx firebase emulators:exec --only auth,firestore --project demo-mahendra-booking "npm run test:emulator -w @mahendra/api"   # tes integrasi (69 tes)
cd apps\customer-mobile; flutter analyze; flutter test      # 14 tes
cd ..\admin-flutter;     flutter analyze; flutter test      # 8 tes
cd ..\..\packages\mahendra_api; dart analyze; dart test     # 13 tes
```

`flutter analyze` menampilkan beberapa info `material.dart is deprecated`; itu bawaan dan tidak mengganggu. Jangan menjalankan `dart fix --apply`.

**Uji black-box (Playwright, bash/WSL/Linux)** — di folder `tools/blackbox`: `./reset.sh` (restart emulator, seed, admin, API), `./run-flutter.sh` (klien di 7001/7002), lalu `node customer.cjs` (TC-C01–C08) dan `node admin.cjs` (TC-A01–A14). Jalankan `./reset.sh` sebelum tiap suite.

## 8. Mematikan dan mengulang dari nol

Tekan `Ctrl+C` di setiap terminal. Menyalakan ulang emulator = data kosong; ulangi langkah Terminal 2 (seed + admin). Bila port masih terpakai, matikan proses lama (`Get-Process node,java` lalu `Stop-Process`), jangan mematikan proses yang bukan milik proyek ini.

## 9. Masalah umum

| Gejala | Penyebab / solusi |
|---|---|
| "Konfigurasi Firebase belum dapat dimuat" | Lupa `--dart-define=USE_FIREBASE_EMULATOR=true`, atau build `--release` (tidak boleh emulator) |
| Pilihan paket kosong | Seed belum dijalankan setelah emulator dinyalakan ulang (Terminal 2) |
| Login admin: "akses ditolak" | `provision:admin` belum dijalankan setelah akun dibuat |
| Customer web gagal memanggil API / CORS | Origin klien belum ada di `CORS_ORIGINS`; pakai `localhost` atau `127.0.0.1` konsisten dengan yang tercantum |
| Profil customer gagal dimuat setelah emulator restart | Browser masih menyimpan sesi, tetapi akun Auth/profil emulator sudah hilang. Respons `GET /me` 401 mengeluarkan sesi dan kembali ke login; daftar ulang akun lokal dan lengkapi profil. Akun admin harus dibuat dan diprovision ulang. Error koneksi tetap menyediakan `Coba lagi` dan `Keluar`. |
| API menolak start: "Emulator requires a demo project…" | `FIREBASE_PROJECT_ID` bukan `demo-*`, atau `NODE_ENV=production` |
| `SocketException errno 1225` | Gunakan `-d web-server` (bukan `-d chrome`) atau build statis |
| Bukti bayar hilang setelah API restart | Normal di emulator (disimpan di memori); unggah ulang |
| Android emulator tidak tembus ke API | Gunakan `10.0.2.2`, bukan `localhost`; API harus dengar di port 4000 |
| `java` tidak ditemukan saat emulator start | Pasang JDK 17+ dan buka terminal baru |

## 10. Yang belum ada (butuh fase R6/R7)

- Build APK Android dan uji E2E 20 test case (R6).
- Firebase Cloud staging, deploy Security Rules/indeks (termasuk indeks `batasPelunasan`), Cloud Storage untuk bukti dan foto, Cloud Scheduler untuk job kedaluwarsa, dan konfigurasi release (R7). Semuanya perlu persetujuan terpisah.
- Midtrans/payment gateway tidak dipakai; verifikasi bukti dilakukan admin secara manual.
