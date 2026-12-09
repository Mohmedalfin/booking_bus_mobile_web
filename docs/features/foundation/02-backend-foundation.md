# 02 — Backend Foundation

## Mahendra Booking | Express, Firebase Admin dan Gateway Adapter

| Atribut     | Keterangan                                                                                      |
| ----------- | ----------------------------------------------------------------------------------------------- |
| Document ID | MB-FS-FOUNDATION-02                                                                             |
| Versi       | 0.3.1                                                                                           |
| Status      | Target disinkronkan; adaptasi source Firebase belum diimplementasikan; semua BE-AC baru NOT_RUN |
| Tanggal     | 9 Desember 2026                                                                                 |
| Prasyarat   | Review konsep master 0.3.1 dan skenario/plan foundation 01                                      |
| Berikutnya  | PH-02 authentication feature, lalu master/booking/scheduling/payment                            |

## 1. Reuse dan scope

Pertahankan Express app factory/server, TypeScript, envelope/error/requestId,
React/Flutter shell dan workspace. Adaptasikan env/db/health/tests ke Firestore;
jangan scaffold API baru. File Prisma, DATABASE_URL, Compose dan dependency pg/Prisma
sudah dihapus setelah inventory dan approval (roadmap §7 "Pensiun PostgreSQL/Prisma").
Foundation tidak mengimplementasikan fitur login/booking/payment/CRUD fiktif.

## 2. Konfigurasi dan lifecycle

Load env tervalidasi sebelum listen. Project Firebase expected, ADC server, emulator
hosts pada test, port/base URL/CORS, environment dan feature flags terkontrol.
Credential Admin SDK/private key/Server Key/signature secret tidak masuk VITE\_\*,
Dart define publik, log atau repo. Secret gateway/storage mendatang boleh kosong
selama fitur/route off; fitur wajib gagal tertutup jika config belum sah.

Bootstrap memeriksa target Firebase dan dependency Firestore yang relevan secara
bounded/read-only, bukan membuat dokumen probe tanpa izin. Emulator harness menolak
project production dan host kosong. Readiness bukan bukti business data/schema siap.
Graceful shutdown menandai not ready, drain request, stop jobs, release resources bounded.
Tidak ada Prisma connect/disconnect sebagai target baru. Dev/staging/production terpisah.

## 3. HTTP contract

API /api/v1, UTF-8 JSON, CORS explicit, Helmet, body limit, validation allowlist,
request ID aman, structured log redact dan error middleware terpusat.
Health live/ready read-only, no-store, metadata minimal; 200/503.
Pola data/meta.requestId dan error.code/message/details mengikuti architecture 03.
Malformed 400, input 422, auth 401/403/404, state/idempotency/overlap 409,
rate limit 429, dependency 503, unknown 500; tidak leak stack/provider/credential.
Firestore contention/transient bukan selalu SCHEDULE_CONFLICT: retry bounded lalu
map sesuai context; hanya domain check sah menghasilkan overlap conflict.
Cursor pagination stabil dengan tie-break ID, query/index allowlist. Amount API
string desimal exact dan tanggal ISO8601; jangan expose objek SDK atau credential.

## 4. Auth wiring dan security

Client login/reset melalui Firebase Auth. Middleware target memverifikasi ID token
(project/signature/expiry, disabled/revocation sesuai policy), profil role/isActive,
ownership lalu schema/use case. Server owner UID bukan body.
Auth/authorization lengkap PH-02; tidak membuat JWT/refresh/password provider paralel.
Admin provision terkontrol dan bootstrap profil CUSTOMER idempoten.

Firestore Admin SDK bypass Rules: IAM dan authorization service tetap wajib.
Business data API-only, Rules deny direct client. Security Rules emulator test dan
API RBAC test berbeda; salah satu lulus tidak menggantikan lainnya.
File adapter memberi akses privat owner/admin; signed URL expire dan tidak publik permanen.

## 5. Firestore service dan gateway boundary

Reuse satu app/adapter Firebase per proses sesuai env, transaction helper domain dari
foundation 01, guard bus konsisten dan semua reads sebelum writes. Tidak menyalin
helper lock SQL atau membuat in-memory mutex sebagai proteksi lintas instance.
Transaction callback boleh retry: dilarang network/charge/email/file-generation di dalamnya.

Midtrans adapter memiliki createCheckout/getStatus/verifyEvent sesuai feature spec.
Reserve ref stabil pada data, commit, baru provider call; hasil diverifikasi dan disimpan
setelah guard ulang. Webhook durable/idempoten dengan signature secret sesuai provider
terpilih. Redirect client hanya refresh. Gateway sandbox, manual payment OFF.
Foundation hanya menyiapkan boundary/config/test kontrak; sandbox payment actual PH-05.

## 6. Document/report boundary

Quote, submit, kalender bulanan dan PDF/Excel/invoice adalah fitur P0 yang akan
menggunakan domain service/data sama. Export dataset asOf/consistent, filter jelas,
pagination bukan truncation, privasi dan injection protection. Tidak mengeluarkan invoice
berstatus paid tanpa receipt applied. Tidak menambahkan generator PDF/Excel sebelum
feature plan/dependency review; scope foundation ini tidak membuat laporan dummy.

## 7. Acceptance (semua NOT_RUN pada target 0.3.1)

ID BE-AC dipertahankan dengan kontrak baru; run historis 0.2.0 bukan bukti Firestore.
| ID | Bukti |
| --- | --- |
| BE-AC-01 | Checkout/install/build/start reproducible dengan versi SDK dipin, typecheck/lint/format |
| BE-AC-02 | Invalid config/emulator target/secret hilang saat fitur aktif ditolak aman; P1 off |
| BE-AC-03 | createApp/Supertest, live 200, envelope dan request ID konsisten |
| BE-AC-04 | Ready Firestore sehat/gagal/draining 200/503 bounded, tanpa mutasi probe atau leak |
| BE-AC-05 | Malformed/schema/unknown/error async 400/422/404/500, tidak sukses palsu |
| BE-AC-06 | Domain overlap/dedup 409, transient retry bounded, dependency 503 dan rollback Firestore |
| BE-AC-07 | CORS/body limit/log redaction/secret public-env negatif |
| BE-AC-08 | Exact uang, Timestamp DTO, cursor/filter invalid/stable pagination |
| BE-AC-09 | Startup/shutdown bounded, satu app/adapter, tidak ada handle/job liar |
| BE-AC-10 | Web dan Android success/error smoke terhadap API/Firebase project yang sama |
| BE-AC-11 | Source/diff review: hanya foundation, tidak Prisma paralel/auth/payment palsu atau bypass guard/Rules |

Evidence implementasi dicatat pada roadmap §7 setelah plan disetujui. Tidak menjalankan
deploy/production atau perubahan database berdasarkan spesifikasi konsep ini.
