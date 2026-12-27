# 08 — Mode Hybrid: Firebase Cloud (Spark, gratis) + API di Laptop

Versi 1.0 · Desember 2026. Auth dan Firestore memakai project `mahendra-booking-dev` di cloud (**data permanen**), API tetap jalan di laptop. Tanpa kartu, tanpa Blaze. Kuota gratis Spark berlaku (cek halaman harga Firebase; bisa berubah).

## Batasan mode ini
- Laptop harus menyala dan API hidup saat dipakai.
- Bukti bayar disimpan di folder `apps/api/.proofs` di laptop (bukan Cloud Storage). Jangan hapus folder itu; tidak ikut commit.
- Tanpa Cloud Scheduler: kedaluwarsa dipicu timer di dalam API (`EXPIRE_JOB_INTERVAL_MINUTES`, §7); hanya berjalan selama API hidup.
- Klien: aplikasi web di laptop yang sama (`localhost`). HP butuh API yang dapat dijangkau (terowongan HTTPS atau jaringan sama) dan belum diuji di sini.
- Security Rules menolak seluruh akses klien langsung; semua lewat API (lihat 03 §Keamanan). App Check belum diimplementasi.
- Ini jalur demo/staging. Produksi: pindah ke Blaze + Cloud Run + Storage (R7 penuh).

## 1. Persiapan akun (sekali, di browser)
1. Firebase Console → project **mahendra-booking-dev** → **Build → Firestore Database → Create database**: edition Standard/Native, lokasi `asia-southeast2` (Jakarta) *(lokasi tidak bisa diubah kemudian)*, mode produksi.
2. **Build → Authentication → Get started → Sign-in method → Email/Password → Enable**.
3. **Authentication → Users → Add user**: buat akun admin (email + sandi kuat milik PO; jangan pakai akun uji). Catat emailnya.

## 2. Persiapan alat di laptop (sekali)
```powershell
npm ci
npm i -g firebase-tools          # atau pakai: npx firebase ...
npx firebase login
```
Pasang Google Cloud CLI (https://cloud.google.com/sdk/docs/install), lalu:
```powershell
gcloud auth application-default login
```
Ini login Google di browser dan menyimpan kredensial lokal milik akun Anda. **Tidak ada file kunci yang dibuat atau dibagikan.** Akun yang dipakai harus pemilik/editor project.

## 3. Konfigurasi API cloud
```powershell
Copy-Item apps\api\.env.cloud.example apps\api\.env.cloud
```
Isi `JOB_SECRET` (acak ≥ 16 karakter) bila ingin memakai job kedaluwarsa. File `.env.cloud` tidak dikomit.

## 4. Deploy Rules dan indeks (sekali, lalu tiap berubah)
```powershell
npx firebase deploy --only firestore --project mahendra-booking-dev
```
Ini menerapkan `firestore.rules` (akses klien ditolak) dan `firestore.indexes.json` (termasuk indeks `batasPelunasan`). Jangan deploy `storage` (tidak dipakai di mode ini). Indeks butuh beberapa menit sampai berstatus *Enabled* di Console.

## 5. Isi data awal dan jadikan admin
Data awal = bus + paket + info bayar demo (nama/tarif **belum asli PO**; ubah di panel admin atau di `apps/api/scripts/seed-demo.ts`). Seed cloud menolak jalan bila koleksi `buses` sudah berisi data.

```powershell
$env:DOTENV_CONFIG_PATH=".env.cloud"
$env:CONFIRM_SEED_CLOUD="mahendra-booking-dev"
npm run seed:demo -w @mahendra/api

$env:CONFIRM_PROVISION_ADMIN="mahendra-booking-dev"
npm run provision:admin -w @mahendra/api -- --email <email-admin-dari-langkah-1.3>
```
(`DOTENV_CONFIG_PATH` relatif terhadap `apps\api`.) Rekening/QRIS di seed fiktif: PO mengisi yang asli di menu Pengaturan admin.

## 6. Menjalankan (3 terminal, tanpa emulator)
**API (cloud):**
```powershell
$env:DOTENV_CONFIG_PATH=".env.cloud"
npm run dev -w @mahendra/api
```
Cek `http://localhost:4000/api/v1/health/ready` → `ready` (bila tidak: login ADC belum, atau Firestore belum dibuat).

**Admin (port 7002) dan Customer (port 7001)** — **tanpa** `USE_FIREBASE_EMULATOR`:
```powershell
cd apps\admin-flutter
flutter run -d web-server --web-hostname 127.0.0.1 --web-port 7002 --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1
```
```powershell
cd apps\customer-mobile
flutter run -d web-server --web-hostname 127.0.0.1 --web-port 7001 --dart-define=API_BASE_URL=http://127.0.0.1:4000/api/v1
```
Buka `http://localhost:7002` (admin, akun dari §1.3) dan `http://localhost:7001` (customer mendaftar sendiri; akun tersimpan permanen di Firebase Auth).

## 7. Job kedaluwarsa
Otomatis: `EXPIRE_JOB_INTERVAL_MINUTES=10` di `.env.cloud` (bawaan contoh) membuat API membatalkan booking `Pending`/`DP Dibayar` yang lewat batas tiap 10 menit, dan sekali saat API start. Isi `0` untuk mematikan. Tidak berjalan saat API mati.

Manual (opsional). Bila `JOB_SECRET` diisi di `.env.cloud` (API di-restart):
```powershell
Invoke-RestMethod -Method Post -Headers @{ "x-job-secret"="<JOB_SECRET>" } -Uri http://localhost:4000/api/v1/internal/jobs/expire-pending
```

## 8. Keamanan
- Jangan pernah mengomit `.env.cloud`, folder `.proofs`, atau file kunci service account. Mode ini sengaja memakai login ADC, bukan file kunci.
- Data di project ini nyata dan permanen: jangan jalankan tes emulator/black-box ke sana (tes memakai project `demo-*`).
- Akses emulator (`USE_FIREBASE_EMULATOR`) dan cloud tidak boleh dicampur dalam satu sesi: pilih satu.

## 9. Kembali ke emulator
Cukup jalankan seperti `07-perintah-menjalankan.md` (tanpa `DOTENV_CONFIG_PATH`; API memakai `apps/api/.env`).

## 10. Masalah umum
| Gejala | Penyebab / solusi |
|---|---|
| `ready` tidak muncul / "Firebase belum siap" | `gcloud auth application-default login` belum, atau Firestore belum dibuat (§1.1) |
| `The query requires an index` | Indeks belum *Enabled*; tunggu di Console → Firestore → Indexes |
| Seed ditolak "sudah berisi data" | Koleksi `buses` sudah terisi; pakai panel admin untuk mengubah |
| Seed ditolak "set CONFIRM_SEED_CLOUD" | Variabel konfirmasi belum diset di terminal yang sama |
| Login admin: akses ditolak | `provision:admin` belum dijalankan untuk email itu |
| Upload bukti 503 | `PROOF_LOCAL_DIR` kosong di `.env.cloud` |
