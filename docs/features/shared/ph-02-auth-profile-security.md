# PH-02 — Auth, Profil & Security (Backend)

| Atribut   | Keterangan                                                                                  |
| --------- | ------------------------------------------------------------------------------------------- |
| Fase      | PH-02 (backend-first; integrasi client menyusul setelah seluruh backend P0)                 |
| Modul     | M01 Auth, M02 Customer, M11 Security                                                        |
| Status    | **Disetujui (P1–P6 sesuai rekomendasi) dan diimplementasikan — backend PASS, integrasi client NOT_RUN** |
| Tanggal   | 10 Desember 2026                                                                            |
| Referensi | PRD §3, FR-M01-01–05, FR-M02-01–04, FR-M11-01–04; BR-ID-01–05, BR-SEC-01–05; arsitektur §6–7; `database-design.md` §5.1/5.17/5.18 |

## 1. Scope

**Termasuk:** verifikasi ID token Firebase di API, bootstrap profil CUSTOMER idempoten,
profil sendiri (lihat/ubah), daftar/cari/detail customer untuk admin, script provisioning
ADMIN, middleware role/aktif/ownership, audit log, redaksi log token, uji Security Rules.

**Tidak termasuk:** layar login/daftar/reset (Firebase SDK di client, fase integrasi),
booking milik customer di detail admin (ditambahkan di PH-04), nonaktifkan akun lewat UI
(lihat P6), notifikasi.

Login, logout, refresh token dan reset password **tetap di Firebase Auth** (BR-ID-01).
API tidak punya endpoint login/password.

## 2. Alur

```text
Client ── login Firebase SDK ──► Firebase Auth ──► ID token
Client ── Authorization: Bearer <ID token> ──► API
API: verifyIdToken(token, checkRevoked) → uid → users/{uid} → role & isActive → use case
```

1. **Daftar (CU-01):** client membuat akun di Firebase Auth, lalu memanggil
   `POST /auth/bootstrap` dengan nama + nomor HP. API membuat `users/{uid}` role
   `CUSTOMER`. Dipanggil ulang → profil yang sama dikembalikan (idempoten, BR-ID-03/04).
   Jika gagal di tengah, client cukup memanggil ulang; tidak ada sukses palsu.
2. **Login:** client login di Firebase, lalu `GET /me`. Profil belum ada →
   `403 PROFILE_NOT_PROVISIONED` (client mengarahkan ke bootstrap).
3. **Admin:** tidak bisa mendaftar lewat API. Operator menjalankan script provisioning
   untuk akun Firebase yang sudah ada (BR-ID-02).

## 3. Kontrak endpoint (base `/api/v1`)

Semua respons memakai envelope `data` + `meta.requestId`; error `error.code/message/details`.

| Method & path | Role | Request | Response `data` | Error utama |
| --- | --- | --- | --- | --- |
| `POST /auth/bootstrap` | Token valid, profil boleh belum ada | `{ name, phone, institution?, address? }` | `ProfileDto`, `201` bila baru dibuat, `200` bila sudah ada | 401, 403 `ACCOUNT_DISABLED`, 409 `ROLE_CONFLICT` (UID sudah ADMIN), 422 |
| `GET /me` | CUSTOMER/ADMIN aktif | — | `ProfileDto` | 401, 403 `PROFILE_NOT_PROVISIONED` / `ACCOUNT_DISABLED` |
| `PATCH /me` | CUSTOMER/ADMIN aktif | `{ expectedVersion, name?, phone?, institution?, address? }` | `ProfileDto` | 409 `VERSION_CONFLICT`, 422 (field di luar allowlist ditolak) |
| `GET /admin/customers` | ADMIN | Query `q?` (prefix nama/email atau nomor HP persis), `limit` (1–50, default 20), `cursor?` | `{ items: CustomerSummaryDto[] }`, `meta.nextCursor` | 401, 403, 422 |
| `GET /admin/customers/:uid` | ADMIN | — | `CustomerDetailDto` | 404 (UID tidak ada atau bukan CUSTOMER) |

DTO (tanggal ISO 8601 dengan offset, tanpa objek SDK):

```text
ProfileDto         { uid, role, isActive, name, email, phone, institution, address, version, createdAt, updatedAt }
CustomerSummaryDto { uid, name, email, phone, institution, isActive, createdAt }
CustomerDetailDto  = ProfileDto   // + ringkasan booking ditambahkan di PH-04
```

`email` selalu diambil dari token, bukan dari body. `role`, `isActive`, `uid` tidak dapat
dikirim client; field tak dikenal → 422.

## 4. Middleware dan aturan security

| Komponen | Perilaku |
| --- | --- |
| `authenticate` | Wajib header `Bearer`. `verifyIdToken(token, checkRevoked: true)` memeriksa signature, project, expiry, revocation dan akun disabled. Gagal → `401 UNAUTHENTICATED` dengan `details.reason` aman (`missing`, `invalid`, `expired`, `revoked`, `disabled`). Token tidak pernah di-log |
| `loadProfile` | Baca `users/{uid}`. Tidak ada → `403 PROFILE_NOT_PROVISIONED` (kecuali route bootstrap). `isActive=false` → `403 ACCOUNT_DISABLED` |
| `requireRole(...)` | Role dari profil Firestore, bukan dari body/claims (BR-ID-05). Salah role → `403 FORBIDDEN` |
| Ownership | `uid` selalu dari token. Customer tidak punya route yang menerima UID orang lain; route admin terpisah di `/admin/*` |
| Audit | `auditLogs` ditulis di transaksi yang sama untuk bootstrap, ubah profil dan provisioning admin. Isi `before/after` hanya field yang berubah, tanpa token |
| Log | Redaksi `req.headers.authorization` dan `*.token`; tidak mencatat body profil |
| Rate limit | Lihat keputusan P4 |
| Rules | Tetap deny-all; dibuktikan lewat uji emulator (P5) |

Provisioning admin: `apps/api/scripts/provision-admin.ts --email <email>`.
- Mencari akun Firebase Auth yang sudah ada berdasarkan email, lalu membuat/mengubah
  `users/{uid}` menjadi `ADMIN` aktif + audit log.
- Mode cloud wajib `CONFIRM_PROVISION_ADMIN=<projectId>`; tanpa itu script berhenti.
  Tidak membuat password atau akun baru.

## 5. File yang dibuat / diubah

| File | Isi |
| --- | --- |
| `src/modules/auth/auth.middleware.ts` | `authenticate`, `loadProfile`, `requireRole` |
| `src/modules/auth/auth.routes.ts`, `auth.controller.ts`, `auth.service.ts`, `auth.schemas.ts` | `POST /auth/bootstrap`, `GET/PATCH /me` |
| `src/modules/customers/customers.routes.ts`, `.controller.ts`, `.service.ts`, `.schemas.ts` | `GET /admin/customers`, `GET /admin/customers/:uid` |
| `src/modules/security/audit.ts` | Helper tulis audit di dalam transaksi |
| `src/modules/security/pagination.ts` | Cursor opaque (base64url `{lastValue, lastId}`), limit terbatas, sort stabil + tie-break ID |
| `src/common/errors.ts` | Kode baru: `PROFILE_NOT_PROVISIONED`, `ACCOUNT_DISABLED`, `ROLE_CONFLICT` |
| `src/common/logger.ts` | Path redaksi header/token |
| `src/server.ts` | Mendaftarkan router lewat `registerRoutes` |
| `scripts/provision-admin.ts` | Provisioning ADMIN terkontrol |
| `tests/emulator/auth.test.ts`, `customers.test.ts` | Uji API dengan token asli dari Auth emulator (REST `accounts:signUp`, tanpa dependency baru) |
| `tests/emulator/rules.test.ts` | Bila P5 disetujui |
| `firebase.json` / script npm | Suite emulator dijalankan dengan `--only auth,firestore` |
| `docs/api/ph-02-auth.http` | Koleksi request manual (VS Code REST Client) |

## 6. Uji dan acceptance

| ID | Uji |
| --- | --- |
| AC-M01-01 | Bootstrap membuat CUSTOMER; dipanggil 2× (juga paralel) → satu profil, satu audit; body berisi `role: "ADMIN"` → 422 |
| AC-M01-02 | Token valid → `/me` 200; tanpa token / token rusak / project lain → 401 |
| AC-M01-03 | Refresh token dicabut (`revokeRefreshTokens`) → 401 `revoked`; akun Firebase disabled → 401 `disabled` |
| AC-M01-05, AC-M11-01 | Customer memanggil `/admin/customers` → 403; profil `isActive=false` → 403 di semua route |
| AC-M02-01/02 | Ubah profil sendiri; allowlist; HP/nama invalid → 422; `expectedVersion` lama → 409 |
| AC-M02-03 | Admin cari prefix nama/email, HP persis, paginasi cursor stabil > 1 halaman, limit terbatas |
| AC-M11-02 | Field tak dikenal/`uid` di body ditolak; query `limit` di luar batas → 422 |
| AC-M11-04 | Audit tercatat untuk bootstrap, ubah profil, provisioning; tanpa token/PII berlebih |
| DB-AC-10 / AC-07 sebagian | (P5) Rules emulator menolak baca/tulis langsung client ke `users` dan collection bisnis, termasuk client dengan claim admin |
| — | Provisioning: email tidak ada → gagal aman; mode cloud tanpa konfirmasi → berhenti; dijalankan 2× → idempoten |

**NOT_RUN sampai fase integrasi:** login lewat UI Android/web (R2-23), alur reset password
di client, tampilan error di layar.

## 7. Keputusan (disetujui developer 10 Des 2026, semua sesuai rekomendasi)

| # | Keputusan | Rekomendasi |
| --- | --- | --- |
| P1 | Wajib verifikasi email sebelum bootstrap/booking? PRD tidak menyebut | Tidak diwajibkan di PH-02; ditanyakan ke PO, bisa diaktifkan nanti di middleware |
| P2 | Cek revocation di setiap request (`checkRevoked: true`) | **Ya.** Tambah satu lookup Auth per request, tapi akun yang dinonaktifkan/dicabut langsung tertolak |
| P3 | Pakai custom claims untuk role? | **Tidak.** Role hanya di `users/{uid}`; menghindari claim basi dan sinkronisasi ganda |
| P4 | Rate limit (429) | Tambah dependency runtime `express-rate-limit` (versi dipin) untuk `/auth/bootstrap` dan batas global, **atau** tunda ke fase hardening. Rekomendasi: tambahkan sekarang |
| P5 | Uji Security Rules emulator (R1 dari PH-01) | Tambah devDependency `@firebase/rules-unit-testing` (versi dipin) sekarang |
| P6 | Admin bisa menonaktifkan customer dari API? AD-06 hanya daftar/cari/detail | Tidak di P0; nonaktif lewat script operator bila perlu |

## 8. Catatan implementasi

- Search customer: `q` berawalan `+`/angka (≥ 7 karakter) → HP persis (dinormalisasi ke `+62…`);
  berisi `@` → prefix `emailLower`; selain itu prefix `nameLower`. Cursor mengikat mode + kata kunci;
  cursor dari query lain → 422. Index komposit baru: `users(role, emailLower)` dan `users(role, phone)`.
- Rate limit default per IP: 300 request / 15 menit untuk `/api/v1`, 20 untuk `/auth/bootstrap`.
  Di belakang reverse proxy, `trust proxy` wajib dikonfigurasi saat deploy.
- `PATCH /me` tanpa perubahan nilai mengembalikan profil apa adanya (versi tidak naik, tanpa audit).
- Provisioning: `npm run provision:admin -w @mahendra/api -- --email <email>`. Akun Firebase harus
  sudah ada; customer existing dipromosikan menjadi ADMIN (audit `before` mencatat role lama).
- Contoh request manual: `docs/api/ph-02-auth.http`.
