# 03 — System Architecture & Technical Design

## Mahendra Booking | Baseline Firebase + Gateway

| Atribut   | Keterangan                                                                                  |
| --------- | ------------------------------------------------------------------------------------------- |
| Versi     | 0.3.1 — menggantikan target PostgreSQL/Prisma 0.2.0                                         |
| Status    | Stack disetujui; fondasi Firebase Auth/Firestore terpasang dan terverifikasi (dev); desain fisik database dan fitur belum |
| Tanggal   | 9 Desember 2026                                                                             |
| Referensi | PRD 01 dan Business Rules 02 v0.3.1; roadmap 04                                             |

## 1. Stack yang dikunci

| Layer           | Target                                                                             | Boundary                                                                |
| --------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Customer        | Flutter/Dart, Dio, Riverpod, go_router                                             | Firebase client Auth; semua data bisnis melalui API                     |
| Admin           | React/Vite/TypeScript/Tailwind, React Router, TanStack Query, React Hook Form      | Firebase client Auth; bukan Admin SDK dalam browser                     |
| Backend         | Node LTS, Express/TypeScript, Zod, Firebase Admin SDK                              | Modular monolith, validasi, role/owner, transaction coordinator         |
| Identitas       | Firebase Authentication                                                            | Email/password dan reset; tidak ada Argon2/JWT-refresh custom paralel   |
| Database bisnis | Cloud Firestore                                                                    | Satu sumber utama booking, jadwal, harga snapshot, pembayaran dan audit |
| Gateway         | Midtrans Snap sandbox                                                              | Checkout DP/pelunasan, webhook/status server                            |
| File            | Adapter object storage privat                                                      | PDF/foto sesuai akses; provider dan retensi dikunci pada plan storage   |
| Test            | Vitest/Supertest, Firebase Emulator Suite, Rules testing, Flutter test, Playwright | Bukti staging Firestore dan sandbox tetap wajib                         |
| Tooling         | npm workspaces API/admin; Flutter terpisah                                         | Pin versi setelah pemeriksaan kompatibilitas dan approval install       |

PostgreSQL/Prisma/SQL migration, exclusion constraint, advisory lock dan Docker DB
bukan bagian target dan **sudah dihapus dari source** (roadmap §7 "Pensiun
PostgreSQL/Prisma"). SDK/config Firebase dan adapter API Firestore terpasang; lihat
[konfigurasi Firebase](features/foundation/firebase-configuration.md). Desain database
bisnis dan implementasi modul menunggu foundation 01; jangan mengaktifkan database
bisnis kedua. Realtime Database tidak menjadi database alternatif.
Firebase Storage/Cloud Messaging tidak otomatis wajib hanya karena Firebase dipilih.

## 2. Topologi

Flutter dan React login melalui Firebase Auth. ID token dikirim lewat HTTPS ke
Express. Express memverifikasi token/profil, memproses use case dan Firestore.
Express menghubungi Midtrans dari server; webhook provider kembali ke Express.
Job expiry/reconciliation berbagi domain service dan guard transaksi yang sama.
Firebase Rules menolak akses langsung client ke data bisnis pada baseline API-only.

Admin SDK melewati Firestore Rules: service authorization dan IAM tetap boundary
wajib. Firestore `(default)` dev: edition Standard, mode Native, lokasi
`asia-southeast2` (Jakarta, tidak dapat diubah). Backend ditempatkan dekat region
tersebut setelah hosting/biaya dipilih.
Tidak perlu microservices, Redis atau message broker pada baseline mikro ini.

## 3. Struktur dan modul

| Lokasi | Isi |
| --- | --- |
| `firebase.json`, `.firebaserc` | Konfigurasi CLI/emulator; default `demo-mahendra-booking`, alias `dev` = `mahendra-booking-dev` |
| `firestore.rules`, `firestore.indexes.json` | Rules deny-all client (aktif di cloud dev) dan index (kosong sampai foundation 01) |
| `apps/api/src` | app/server, config (`env.ts`: mode cloud/emulator), common, `db/client.ts` (Admin SDK Auth + Firestore), `integrations/` (midtrans, storage), `jobs/` (expiry, reconciliation), `modules/` (auth, customers, fleet, catalog, bookings, scheduling, payments, reports, security) |
| `apps/api/scripts`, `apps/api/tests` | Smoke emulator, probe tulis cloud, test API |
| `apps/admin-web/src` | app, api, `config/firebase.ts` (client Auth), `features/` (auth, dashboard, bookings, fleet, catalog, customers, schedule, payments, reports, settings), shared |
| `apps/customer-mobile/lib` | `firebase_options.dart`, `core/firebase/firebase_bootstrap.dart`, `core/api/`, `features/` (auth, home, profile, catalog, fleet, booking, payment, my_bookings) |
| `scripts/` | `use-node.ps1` (Node lokal), `start-firebase.ps1` (emulator di Windows) |

Folder modul/fitur saat ini hanya berisi README pemetaan menu PRD; kode dibuat per fase setelah spec disetujui. Jangan membuat service bisnis paralel customer/admin.

Modul M01–M12 mengikuti PRD. Controller menerjemahkan HTTP; service menentukan
use case, auth dan transaction boundary; repository khusus domain bila diperlukan.
Tidak import controller lintas modul atau membuat generic CRUD bypass invariant.

## 4. Kontrak data konseptual sebelum skenario database

Tidak menetapkan nama collection/path/index final pada tahap ini. Foundation 01
harus memetakan domain berikut ke collection/document dengan batas ukuran dan query:

- Identitas Firebase UID, profil bisnis, role/isActive terkontrol dan recovery provisioning.
- Bus/fasilitas/asset, kategori/paket, tarif harian dan biaya tambahan, policy versioned.
- Quote/version, booking/snapshot, hold/alokasi/blok jadwal, guard bersama per bus,
  booking history dan audit immutable.
- Invoice DP/BALANCE, attempt/ref unik, inbox event, receipt, allocation, refund,
  reconciliation dan idempotency record.
- Dataset/asOf ekspor dan metadata file privat. P1 outbox/GPS hanya setelah approval.

Firebase UID bukan UUID SQL. Internal domain ID opaque/deterministik sesuai skenario;
booking/invoice code bukan authorization. Instant Firestore Timestamp dengan DTO
ISO 8601 offset, kalender WIB. Uang IDR exact integer: representation penyimpanan
diputuskan foundation 01 (rentang safe integer versus string tervalidasi), API string
desimal. Jangan menyimpan JavaScript BigInt mentah ke Firestore atau memakai float saldo.
Snapshot dan references tervalidasi server; Firestore tidak menyediakan FK/check/unique
SQL. Unique/dedup dan orphan prevention harus didesain eksplisit dan diuji.

Kebijakan harga mengikuti BR-PRC-01–12: CALENDAR_WIB/end eksklusif, tarif bus/driver/BBM dan biaya PER_TRIP/PER_RENTAL_DAY. Quote server memuat busId, tariffId/version, jumlahHari, basis/rincian biaya, subtotal dan total; versi/snapshot divalidasi saat submit. Ini kontrak domain sebelum desain collection.

## 5. Transaksi anti double booking

### 5.1 Protokol konseptual

1. Server autentikasi owner, memvalidasi input/policy/quote di luar dan di dalam
   bagian yang relevan; tidak mempercayai harga/state/clock client.
2. Firestore Transaction membaca dokumen guard stabil per bus, master/policy terkini,
   booking/idempotency bila ada, serta seluruh slot yang relevan dengan interval.
3. Semua reads dilakukan sebelum writes. Setelah recheck eligibility/overlap/expiry,
   transaksi membuat atau memperbarui booking, snapshot, hold, invoice DP, history,
   audit, idempotency dan versi guard bersama.
4. Setiap writer yang memengaruhi availability membaca dan menulis guard bus yang
   sama: submit, maintenance, expiry, cancel, confirmation DP, start/complete,
   perubahan master yang memengaruhi eligibility.
5. Dua create ketika query jadwal kosong tetap bertabrakan pada guard yang sama.
   Sekadar query lalu insert ID booking berbeda tidak diterima sebagai pembuktian.
6. Transaksi dapat retry; callback tidak membuat charge/email/file atau efek jaringan.
   Reference dan dedup stabil; conflict/transient dibedakan, retry dibatasi.
7. Guard multi-bus (jika kelak disetujui) dibaca dalam urutan ID deterministik.
   Hindari satu array jadwal yang tumbuh tanpa batas; guard menyimpan kontrol versi,
   data interval disimpan sesuai skenario terpisah.

Firestore serializable transaction bukan constraint overlap SQL otomatis. Foundation 01
membuktikan desain guard, query/index, document/read limit dan concurrency mode/library
terpilih. Semua alokasi melalui API; Rules tidak menggantikan protokol server.

### 5.2 Waktu, expiry dan race

Waktu tepercaya server dan policy versioned dipakai untuk guard expiry. Read availability
mengabaikan hold expired; writer menyelesaikan stale state sebelum alokasi baru
secara atomik bila diperlukan. Job lambat tidak memperpanjang hak customer.
Guard timestamp/linearization final harus didefinisikan dan diuji, terutama callback
dekat deadline. Jangan mengasumsikan serverTimestamp yang baru diketahui setelah
commit dapat dipakai sebagai prediksi deadline di awal transaksi.
Jika dana sah tidak bisa diterapkan karena hold expired/released/cancel, persist receipt
dan reconciliation tanpa mengambil bus kembali. Completion tidak memotong buffer
historis atau membuka interval yang masih digunakan tanpa policy sah.

## 6. Kontrak HTTP

Base /api/v1. Route berikut adalah kontrak target, bukan endpoint existing:
| Area | Aksi |
| --- | --- |
| Auth | Bootstrap profil dari token Firebase, profil sendiri; login/reset via Firebase SDK |
| Catalog | Kategori/paket/bus publik sesuai auth dan availability periode |
| Booking | Quote harga, submit, list/detail owner, cancel sah, invoice PDF |
| Admin | Master, kalender bulanan, maintenance, monitoring booking/payment, start/complete, reconciliation |
| Payment | Checkout invoice DP/saldo, status/riwayat; POST /webhooks/midtrans |
| Report | Rekap booking/penerimaan dan export PDF/.xlsx, admin-only |
| Health | GET /health/live dan /health/ready |
| P1 | Outbox/notifications dan scoped tracking hanya setelah approval |

Semua route berada di bawah /api/v1 kecuali webhook URL ditetapkan eksplisit saat setup.
Detail path/DTO/OpenAPI final dibuat bersama fitur; jangan membuat endpoint placeholder.
Envelope data + meta.requestId; error.code/message/details aman.
HTTP: 400 malformed, 401 unauthenticated, 403 forbidden, 404 invisible/not found,
409 conflict/version/idempotency, 422 invalid input/policy, 429 rate limit, 503 dependency,
500 unknown. PRICE_CHANGED, RESOURCE_CHANGED, SCHEDULE_CONFLICT, POLICY_NOT_CONFIGURED,
HOLD_EXPIRED, INVOICE_NOT_PAYABLE dan PROVIDER_UNAVAILABLE stabil.
expectedVersion pada command state, Idempotency-Key pada submit/checkout/cancel/aksi kritis.
Pagination limit bounded, sort stabil termasuk tie-break ID, cursor untuk Firestore;
quote date/filter timezone dan report basis jelas. GET tidak melakukan expiry mutation.

## 7. Auth, Rules, IAM dan file

Firebase client SDK mengelola login/refresh/reset. API memverifikasi project/token,
expiry, disabled/revocation sesuai kebijakan keamanan serta profil role/isActive.
Tidak menerima uid/role tanpa token. Refresh/ID token tidak masuk log; tidak membuat
password_hash/auth_sessions sebagai sistem login kedua.
Provision ADMIN hanya server/operator; role bisnis terkontrol di profil UID.
Token valid tetapi profil belum tersedia hanya boleh melakukan bootstrap CUSTOMER
yang idempoten; tidak otomatis admin. Error reset tidak membocorkan akun.

API key client dibatasi per aplikasi (Android: package + SHA-1; web: HTTP referrer
localhost:5173/5174 dan domain Firebase); laptop/CI/keystore/domain baru wajib
didaftarkan sebelum dipakai. Baseline seluruh data bisnis API-only, Rules deny direct reads/writes termasuk
request client ber-claim admin. Emulator rules test membuktikan deny; API test
membuktikan authorized use case tetap bekerja. Admin SDK menggunakan IAM least privilege,
tidak dibundel ke mobile/browser dan bukan alasan melewati auth/ownership.
Jika direct read/listener diinginkan kelak, perlu review Rules, query dan ownership
terpisah sebelum aktif. Tidak ada rule allow read/write true pada project nyata.

File privat melalui endpoint/signed URL berumur terbatas dengan ownership. Foto
katalog yang sengaja publik dibedakan dari invoice/export. Storage provider/region,
retensi dan mekanisme upload ditentukan sebelum implementasi file. Manual proof OFF.

## 8. Gateway dan jobs

Reserve attempt dan merchantRef unik terlebih dahulu; commit; create Snap checkout
di luar transaksi; simpan hasil setelah recheck invoice/hold. Timeout memakai lookup
reference lama, tidak menerbitkan order baru tanpa keputusan. Provider expiry tidak
boleh memberikan ekspektasi bayar melampaui hold; metode yang tak bisa selaras diblokir
atau diproses sesuai prosedur reconciliation yang disetujui.

Webhook memverifikasi signature/status, merchant/environment/reference dan exact amount.
Kunci API dan signature verification dipisah sesuai dokumentasi/account Midtrans
terpilih; jangan mengasumsikan Server Key selalu sama dengan Signature Secret Key.
Client Key bersifat public-config, Server Key/signature secret server-only.
Persist event inbox dan dedup financial effect sebelum acknowledgment; proses retry
transient secara aman. Status pending/capture yang belum memenuhi syarat settlement
provider tidak boleh otomatis dianggap DP sah. Mapping status ditulis pada payment spec.

Expiry/reconciliation job server-side memakai service/guard sama. Tidak bergantung
pada TTL deletion sebagai penentu status bisnis. TTL untuk housekeeping bukan lifecycle
reservasi atau penghapusan fakta keuangan. P1 notifikasi hanya after commit.

## 9. Environment dan pengujian

Local: Node 24.12.0 (`.node-version`); API 4000, admin 5173, Flutter web 5174 (wajib,
mengikuti restriction API key), emulator Android ke host 10.0.2.2:4000. Emulator
project `demo-mahendra-booking`: Auth 9099, Firestore 8085, UI 4001. `env.ts` menolak
kombinasi cloud/emulator yang tidak aman; Flutter memakai app bernama terpisah untuk
emulator. Jangan memakai project production ketika emulator host hilang.
Dev = `mahendra-booking-dev` (paket Spark, tanpa backup terjadwal/PITR); staging/production
memakai project/credential terpisah dan keputusan backup (Blaze) sebelum data nyata.
Merchant sandbox dan callback HTTPS publik terkontrol diperlukan pada uji provider.

Env target disusun pada implementation plan: projectId, credential ADC server,
FIRESTORE_EMULATOR_HOST dan FIREBASE_AUTH_EMULATOR_HOST saat test, CORS/base URL,
Midtrans environment/server/signature secret, storage dan policy config.
Tidak menyalin credential private key ke repo/public env. SDK versions dipin setelah
kompatibilitas dengan Flutter/React/Node diperiksa; belum dipasang pada revisi dokumen.

Unit/service/API tests + Rules emulator + concurrency lintas proses + staging Firestore

- Midtrans sandbox + Android build/integration + admin e2e + validasi PDF/Excel.
  Evidence produk mengikuti AC-01–10 PRD; semua NOT_RUN untuk baseline 0.3.1.
  Tidak mewariskan PASS SQL/tooling lama menjadi PASS Firebase.

## 10. Adaptasi dan gate

RETAIN Express app factory, React/Flutter, workspace, tema, HTTP envelope dan tooling.
REFRACTOR adapter/env/health/auth foundation dan test ke Firebase — **selesai** untuk
fondasi (audit Auth Run 2, roadmap §7).
RETIRE Prisma schema/client/dependency, `DATABASE_URL` dan Compose DB — **selesai**
(roadmap §7 "Pensiun PostgreSQL/Prisma"); tidak ada database SQL yang pernah dibuat.
Rancangan collection Firestore ada di `features/foundation/database-design.md` (disetujui D1–D11).
Tidak ada deploy Rules/index atau migrasi data yang dijalankan dalam revisi ini.
Fondasi fisik database baru dimulai setelah review konsep/policy/blocker.

## 11. Referensi teknis

- [Firestore transaction dan retry](https://firebase.google.com/docs/firestore/manage-data/transactions)
- [Contention dan serializable isolation](https://firebase.google.com/docs/firestore/transaction-data-contention)
- [Rules dan Admin SDK bypass](https://firebase.google.com/docs/firestore/security/rules-conditions)
- [Verifikasi Firebase ID token](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [Revocation Firebase Auth](https://firebase.google.com/docs/auth/admin/manage-sessions)
- [Midtrans Snap backend](https://docs.midtrans.com/docs/snap-snap-integration-guide)
- [Midtrans access/signature keys](https://docs.midtrans.com/docs/access-keys)
