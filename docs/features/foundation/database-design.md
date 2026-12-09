# Database Design — Mahendra Booking

> **SUPERSEDED (0.3.1).** Draft ini dibuat untuk baseline PostgreSQL/Prisma 0.2.0 yang
> sudah dipensiunkan. Tidak boleh dijalankan sebagai migration atau dipakai sebagai skema
> Firestore. Isi domain (entitas, invariant, status) hanya menjadi bahan referensi saat
> menyusun rancangan Firestore PH-01 di `01-database-foundation.md`.

| Atribut | Nilai |
|---|---|
| Document ID | MB-DB-DESIGN-01 |
| Versi | 0.2.0 — kandidat physical design |
| Tanggal | 9 Desember 2026 |
| Status | SUPERSEDED — referensi domain saja; tidak pernah di-approve atau dimigrasikan |
| Lokasi | `docs/database/database-design.md` |
| Scope | Single PO, charter bus, Customer Android dan Administrator Web |
| Baseline | PostgreSQL + Prisma + SQL migration; 25 tabel P0, 3 tabel P1 kondisional |
| Fase | PH-00 validasi; PH-01 implementasi foundation setelah approval |

## 1. Tujuan, sumber kebenaran dan batasan

Dokumen ini merinci desain konseptual, logis dan fisik database yang diusulkan pada `docs/03-system-architecture.md` §4–5, berdasarkan `docs/01-product-requirements.md` (M01–M12, FR/AC) dan `docs/02-business-rules.md` (BR, DEC). Dokumen **bukan** pengganti kebijakan bisnis dan bukan bukti kondisi database existing. `docs/features/foundation/00-project-initialization.md`, `01-database-foundation.md`, `02-backend-foundation.md` dan `AGENTS.md` mengatur urutan kerja, reuse-first, approval dan verifikasi.

Setelah review dan persetujuan, pindahkan kepemilikan detail skema/protokol transaksi dari arsitektur §4–5 ke dokumen ini; arsitektur dan foundation cukup merujuk ke sini. Perbarui referensi aktif, manifest, DEC terdampak dan catatan keputusan dalam satu perubahan yang disetujui. Sampai sinkronisasi dilakukan, perbedaan antara dokumen ini dan dokumen aktif adalah usulan, bukan izin coding. `schema.prisma` dan migration SQL versioned menjadi representasi fisik aktual setelah implementasi; perbedaan dengan desain diselesaikan sebelum perubahan berikutnya.

**In scope:** identity, katalog, pemesanan charter, penawaran, interval armada, DP/pelunasan, fakta dana, rekonsiliasi, audit; P1 notifikasi dan lokasi terakhir. **Out of scope:** seat inventory, tiket individual, multi-tenant, driver/payroll, accounting umum, tarif jarak otomatis, refund otomatis kompleks, GPS history, tabel kalender/saldo/dashboard duplikat. Multi-unit didukung oleh cardinality, tetapi UI dan aksi multi-unit ditutup sampai DEC-04 disetujui. Tidak ada asumsi bahwa repository atau Firebase existing kosong.

## 2. Keputusan arsitektur data

| Area | Desain baseline |
|---|---|
| Engine | PostgreSQL; satu database relasional per environment; versi dipin setelah PH-00 |
| Integrasi | Express adalah satu-satunya trusted writer aplikasi; Flutter/React melalui API |
| ORM | Prisma untuk query/migration; custom SQL untuk constraint yang tidak terwakili |
| Normalisasi | 3NF sebagai baseline; snapshot historis, status terkini dan agregat kontrak disimpan dengan invariant eksplisit |
| Identitas | UUID internal; kode bisnis unik terpisah; kode/UUID tidak menjadi bukti authorization |
| Uang | BIGINT integer IDR; tanpa Float; JSON API berupa string desimal; jumlah dan overflow divalidasi |
| Waktu | TIMESTAMPTZ(3), instan UTC; input/kalender Asia/Jakarta; interval setengah terbuka `[start,end)` |
| File | Object storage/volume terkontrol; hanya key/referensi di DB, bukan blob atau URL secret |
| Lifecycle | Transisi melalui aksi domain, bukan generic update status; histori append-only |
| Concurrency | Satu advisory transaction lock domain untuk MVP + exclusion constraint pada armada |
| Retensi | Soft deactivate/unpublish untuk master terkait transaksi; tidak menghapus histori finansial melalui CRUD; retensi dan pemulihan sesuai persetujuan |

### 2.1 Konvensi physical schema dan data dictionary

- Semua tabel memiliki `id UUID NOT NULL PRIMARY KEY DEFAULT gen_random_uuid()` dan `created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP`, kecuali dinyatakan berbeda. `updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP` hanya untuk tabel bertanda mutable; Prisma `@updatedAt` atau mekanisme SQL yang disetujui wajib konsisten untuk semua jalur tulis. Waktu bisnis eksplisit tidak digantikan oleh `created_at`.
- Notasi: `UUID → table` = FK ke `table.id`; `V(n)` = VARCHAR(n); `TS` = TIMESTAMPTZ(3); `IDR` = BIGINT; `INT` = INTEGER; `BOOL` = BOOLEAN; `JSON` = JSONB. `NN` = NOT NULL; `NULL` = nullable; `—` = tanpa default. Field FK default `ON DELETE RESTRICT ON UPDATE RESTRICT`; self-FK juga diperiksa agar tidak menunjuk diri. Jangan memakai cascade delete pada histori. ID immutable.
- Panjang string di bawah adalah usulan batas teknis (bukan kebijakan PO). Semua input string wajib dinormalisasi/trim sesuai domain; email normalized unik, kode/slug konsisten; field wajib bukan string kosong. FK/index komposit dan constraint khusus disimpan melalui migration. Uniqueness nullable mengikuti semantik PostgreSQL (beberapa NULL diperbolehkan).
- Semua `CHECK` berikut mengasumsikan kolom wajib NN; untuk field opsional buat kondisi NULL eksplisit. Constraint lintas row/tabel (jumlah dana, role, lifecycle, kapasitas) tidak diklaim selesai dengan CHECK; gunakan transaksi dan uji integrasi. Tipe ENUM menggunakan nama stabil; mapping Prisma PascalCase/camelCase ke snake_case melalui `@@map`/`@map`.
- `created_at` dan `updated_at` tidak termasuk jumlah tabel. Tabel internal `_prisma_migrations` tidak dihitung sebagai tabel domain. Index unik/PK tidak diduplikasi dengan index identik.

### 2.2 Enum dan status

| Enum | Nilai |
|---|---|
| `user_role` | CUSTOMER, ADMIN |
| `bus_operational_status` | ACTIVE, INACTIVE |
| `booking_status` | SUBMITTED, REVISION_REQUIRED, REJECTED, AWAITING_DP, CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED, EXPIRED |
| `fleet_slot_kind` | BOOKING, BLOCK |
| `fleet_slot_state` | HOLD, ALLOCATED, BLOCKED, RELEASED |
| `invoice_kind` | DP, BALANCE |
| `invoice_status` | OPEN, PAID, EXPIRED, VOID |
| `payment_attempt_status` | PENDING, SUCCEEDED, FAILED, EXPIRED |
| `payment_receipt_source` | GATEWAY, MANUAL |
| `refund_status` | REQUESTED, CONFIRMED, FAILED |
| `reconciliation_status` | OPEN, RESOLVED |
| `idempotency_state` | PROCESSING, COMPLETED (usulan teknis; rollback tidak menyisakan klaim permanen) |
| `notification_state` P1 | PENDING, PROCESSING, SENT, FAILED (usulan teknis; SENT bukan bukti dibaca) |

Tidak menambah REFUNDED pada status attempt; status refund diturunkan dari fakta refund. Status sumber event, provider, environment, channel dan reason_code adalah string allowlist tervalidasi; tidak membentuk role baru. `provider=midtrans`, `environment=sandbox` pada MVP; production memerlukan approval terpisah. Jangan default tarif/DP/TTL/biaya ke angka buatan.

## 3. Manifest tabel dan ownership

| Grup | Tabel | Jumlah | Prioritas / fase pemilik |
|---|---|---:|---|
| Identity | users, customer_profiles, auth_sessions, password_reset_tokens | 4 | P0 / PH-02 |
| Master | buses, bus_facilities, categories, travel_packages | 4 | P0 / PH-03 |
| Booking | bookings, booking_revisions, booking_request_buses, booking_offers, offer_lines, booking_status_histories | 6 | P0 / PH-04 |
| Scheduling | fleet_slots | 1 | P0 / PH-04 |
| Payment | invoices, payment_attempts, payment_events, payment_receipts, payment_allocations, payment_refunds, reconciliation_cases, obligation_adjustments | 8 | P0 / PH-04–05; tindakan manual/refund kondisional |
| Support | idempotency_keys, audit_logs | 2 | P0 / PH-01–08 |
| Notification | notification_outbox | 1 | P1 / PH-07 |
| Tracking | location_sessions, bus_locations | 2 | P1 / PH-07 |
| Total | 25 P0 + 3 P1 | 28 | P1 ditunda |

Tidak membuat tabel admins, roles, permissions, bus_types, seats, tickets, drivers, schedules, availability, maintenance_schedules, payment_balances, dashboard_statistics atau gps_history. Query kalender dan laporan membaca record domain aktual. Tidak menambah pivot atau tabel foto baru kecuali kebutuhan dan desain direview.

## 4. ERD logis lengkap (relasi utama dan administratif)

```mermaid
erDiagram
    USERS ||--o| CUSTOMER_PROFILES : has
    USERS ||--o{ AUTH_SESSIONS : owns
    AUTH_SESSIONS o|--o| AUTH_SESSIONS : replaces
    USERS ||--o{ PASSWORD_RESET_TOKENS : requests
    USERS ||--o{ BOOKINGS : submits
    USERS ||--o{ BOOKING_OFFERS : approves
    USERS o|--o{ BOOKING_STATUS_HISTORIES : acts
    USERS o|--o{ FLEET_SLOTS : creates
    CATEGORIES ||--o{ TRAVEL_PACKAGES : contains
    CATEGORIES ||--o{ BOOKING_REVISIONS : references
    TRAVEL_PACKAGES o|--o{ BOOKING_REVISIONS : references
    BUSES ||--o{ BUS_FACILITIES : has
    BOOKINGS ||--o{ BOOKING_REVISIONS : versions
    BOOKING_REVISIONS ||--o{ BOOKING_REQUEST_BUSES : requests
    BUSES ||--o{ BOOKING_REQUEST_BUSES : selected
    BOOKINGS ||--o| BOOKING_OFFERS : approved
    BOOKING_REVISIONS ||--o| BOOKING_OFFERS : approved_revision
    BOOKING_OFFERS ||--o{ OFFER_LINES : priced
    BOOKING_OFFERS o|--o{ FLEET_SLOTS : allocates
    BUSES ||--o{ FLEET_SLOTS : blocks
    BOOKINGS ||--o{ BOOKING_STATUS_HISTORIES : records
    BOOKING_OFFERS ||--o{ INVOICES : bills
    INVOICES ||--o{ PAYMENT_ATTEMPTS : checkout
    PAYMENT_ATTEMPTS o|--o{ PAYMENT_EVENTS : receives
    PAYMENT_ATTEMPTS o|--o| PAYMENT_RECEIPTS : proves
    INVOICES ||--o{ PAYMENT_RECEIPTS : receives
    PAYMENT_RECEIPTS ||--o{ PAYMENT_ALLOCATIONS : applies
    INVOICES ||--o{ PAYMENT_ALLOCATIONS : credited
    PAYMENT_RECEIPTS ||--o{ PAYMENT_REFUNDS : reverses
    PAYMENT_RECEIPTS o|--o{ RECONCILIATION_CASES : investigates
    PAYMENT_ATTEMPTS o|--o{ RECONCILIATION_CASES : investigates
    PAYMENT_EVENTS o|--o{ RECONCILIATION_CASES : investigates
    BOOKINGS ||--o{ OBLIGATION_ADJUSTMENTS : adjusts
    USERS o|--o{ PAYMENT_RECEIPTS : records
    USERS o|--o{ PAYMENT_ALLOCATIONS : applies
    USERS o|--o{ PAYMENT_REFUNDS : requests
    USERS o|--o{ RECONCILIATION_CASES : resolves
    USERS ||--o{ OBLIGATION_ADJUSTMENTS : authorizes
    USERS o|--o{ AUDIT_LOGS : acts
    USERS o|--o{ PAYMENT_REFUNDS : verifies
    USERS ||--o{ NOTIFICATION_OUTBOX : recipient_P1
    USERS ||--o{ LOCATION_SESSIONS : creates_P1
    FLEET_SLOTS ||--o{ LOCATION_SESSIONS : authorizes_P1
    FLEET_SLOTS ||--o| BUS_LOCATIONS : latest_P1
    LOCATION_SESSIONS ||--o| BUS_LOCATIONS : publishes_P1
    IDEMPOTENCY_KEYS {
        uuid id PK
        string actor_scope
        string action
        string key
    }
```

`o{` pada parent→child menunjukkan batas struktural, bukan izin membuat agregat kosong: booking SUBMITTED harus memiliki minimal satu revision dan satu unit yang diminta; offer wajib memiliki lines, slots dan DP invoice atomik. Baseline satu requested/final unit per booking; multi-unit hanya bila disetujui. FK composite mempertahankan konsistensi antar-agregat (§6); `audit_logs.resource_id` dan `idempotency_keys.result_ref` sengaja bukan FK polimorfik. `bus_locations` latest-only per slot; satu sesi terikat satu slot sehingga maksimal satu record latest per sesi, tidak semua sesi memiliki record. `payment_refunds.verified_by` nullable untuk hasil provider. Diagram tidak menyatakan setiap FK sebagai jalur akses publik.

## 5. Data dictionary fisik

Seluruh kolom domain berikut ditambah kolom umum §2.1. Tabel immutable tidak memiliki `updated_at` dan tidak dapat ditimpa melalui CRUD; tabel mutable hanya dapat diubah melalui allowlist/domain action. Ukuran, default, enum tambahan, dan penguatan FK di bawah adalah kandidat teknis yang wajib disetujui sebelum migration.

### 5.1 `users`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `name` | V(150) | NN / — | Nama pengguna |
| `email_normalized` | V(255) | NN / — | Email login trim dan lowercase sesuai kebijakan identitas |
| `password_hash` | TEXT | NN / — | Argon2id hash, tidak pernah diekspos |
| `phone` | V(20) | NULL / — | Kontak; validasi format, bukan identifier login default |
| `role` | user_role | NN / — | Registrasi publik selalu CUSTOMER; admin provisioning terkontrol |
| `is_active` | BOOL | NN / true | Menonaktifkan akun tanpa menghapus histori |

**Constraint dan index:** UNIQUE(email_normalized); CHECK email normalized/nonblank, name nonblank; IDX(role,is_active). Role tidak boleh diubah lewat profil; revoke session saat akun dinonaktifkan.

### 5.2 `customer_profiles`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `user_id` | UUID → users | NN / — | Akun customer |
| `institution` | V(200) | NULL / — | Nama instansi/rombongan bila relevan |
| `address` | TEXT | NULL / — | Alamat bila dibutuhkan |

**Constraint dan index:** UNIQUE(user_id); hanya role CUSTOMER melalui trusted service; nama/kontak tidak disalin dari users.

### 5.3 `auth_sessions`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `user_id` | UUID → users | NN / — | Pemilik sesi |
| `token_hash` | V(128) | NN / — | Hash refresh token opaque |
| `family_id` | UUID | NN / — | Kelompok rotasi refresh |
| `expires_at` | TS | NN / — | Expiry server |
| `revoked_at` | TS | NULL / — | Waktu pencabutan |
| `replaced_by_id` | UUID → auth_sessions | NULL / — | Token pengganti |

**Constraint dan index:** UNIQUE(token_hash), UNIQUE(replaced_by_id); CHECK expires_at > created_at, revoked_at null atau >= created_at, replaced_by_id <> id jika ada. IDX(user_id), IDX(family_id), IDX(expires_at). Rotasi atomik; successor harus user/family yang sama; reuse detection mencabut family, bukan menghidupkan token lama.

### 5.4 `password_reset_tokens`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `user_id` | UUID → users | NN / — | Pemilik akun |
| `token_hash` | V(128) | NN / — | Hash token reset |
| `expires_at` | TS | NN / — | Batas berlaku |
| `used_at` | TS | NULL / — | Waktu penggunaan |

**Constraint dan index:** UNIQUE(token_hash); CHECK expires_at > created_at, used_at null atau >= created_at; IDX(user_id,expires_at). Konsumsi sekali dalam transaksi; reset password revoke sesi; jangan log token.

### 5.5 `buses`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `code` | V(30) | NN / — | Kode unit stabil |
| `name` | V(150) | NN / — | Nama armada |
| `type` | V(100) | NN / — | Jenis/kelas armada |
| `plate_number` | V(20) | NULL / — | Usulan baru: nomor polisi normalized bila diketahui |
| `capacity` | INT | NN / — | Kapasitas penumpang |
| `operational_status` | bus_operational_status | NN / ACTIVE | Status kelayakan operasional |
| `is_published` | BOOL | NN / false | Publikasi eksplisit |
| `base_price` | IDR | NULL / — | Tarif referensi, bukan harga final |
| `price_unit` | V(50) | NULL / — | Satuan tarif sesuai DEC-03 |
| `image_key` | TEXT | NULL / — | Referensi foto |

**Constraint dan index:** UNIQUE(code), UNIQUE(plate_number) bila terisi; CHECK capacity > 0, base_price >= 0 jika ada, price/unit keduanya NULL atau keduanya terisi. IDX(operational_status,is_published). Update kapasitas/status yang memengaruhi booking melewati schedule guard. Tidak ada is_available.

### 5.6 `bus_facilities`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `bus_id` | UUID → buses | NN / — | Unit pemilik fasilitas |
| `name` | V(100) | NN / — | Nama fasilitas untuk katalog |

**Constraint dan index:** UNIQUE expression(bus_id, lower(btrim(name))) melalui SQL; CHECK nama nonblank. Index bus_id tercakup oleh unique expression. Tidak membuat master fasilitas terpisah. Penghapusan hanya detail katalog yang tak menjadi fakta transaksi; snapshot penawaran tidak terpengaruh.

### 5.7 `categories`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `name` | V(100) | NN / — | Nama kategori |
| `slug` | V(120) | NN / — | Slug normalized |
| `description` | TEXT | NULL / — | Deskripsi |
| `is_published` | BOOL | NN / false | Status publikasi |

**Constraint dan index:** UNIQUE(slug), IDX(is_published) jika dibutuhkan query. Nonaktif/unpublish tidak mengubah histori; paket baru tidak dapat dipilih jika kategori tidak terpublikasi.

### 5.8 `travel_packages`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `category_id` | UUID → categories | NN / — | Kategori induk |
| `name` | V(150) | NN / — | Nama paket |
| `slug` | V(180) | NN / — | Slug normalized |
| `description` | TEXT | NN / — | Deskripsi layanan |
| `destination` | TEXT | NN / — | Tujuan referensi |
| `base_price` | IDR | NN / — | Tarif katalog |
| `price_unit` | V(50) | NN / — | Satuan tarif disetujui |
| `image_key` | TEXT | NULL / — | Foto paket |
| `is_published` | BOOL | NN / false | Publikasi |

**Constraint dan index:** UNIQUE(slug), UNIQUE(id,category_id) untuk FK konsistensi revision; CHECK base_price >= 0 dan price_unit nonblank; IDX(category_id,is_published). Reparent paket yang sudah direferensikan revision ditolak oleh FK; buat paket baru/unpublish lama jika perlu (usulan teknis).

### 5.9 `bookings`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `code` | V(40) | NN / — | Kode booking unik publik |
| `customer_id` | UUID → users | NN / — | Owner customer |
| `status` | booking_status | NN / SUBMITTED | State terkini |
| `version` | INT | NN / 1 | Optimistic concurrency dan nomor histori status |
| `submitted_at` | TS | NN / — | Waktu submit awal, bukan waktu revisi terakhir |
| `actual_start` | TS | NULL / — | Waktu perjalanan benar-benar dimulai |
| `actual_end` | TS | NULL / — | Waktu selesai aktual |

**Constraint dan index:** UNIQUE(code); CHECK version >= 1, actual_end IS NULL OR (actual_start IS NOT NULL AND actual_end >= actual_start); state IN_PROGRESS/COMPLETED membutuhkan actual_start; COMPLETED membutuhkan actual_end; baseline actual fields hanya melalui start/complete. IDX(customer_id,submitted_at DESC,id DESC), IDX(status,submitted_at DESC,id DESC). Owner immutable; role CUSTOMER ditegakkan service.

### 5.10 `booking_revisions`

**Immutable / append-only** — tanpa `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `booking_id` | UUID → bookings | NN / — | Booking induk |
| `revision_no` | INT | NN / — | Nomor revisi mulai 1 |
| `category_id` | UUID → categories | NN / — | Kategori yang diminta |
| `package_id` | UUID → travel_packages | NULL / — | Paket wajib di baseline; NULL hanya jika DEC-02 mengizinkan custom |
| `trip_start` | TS | NN / — | Rencana keberangkatan |
| `trip_end` | TS | NN / — | Rencana selesai/pulang |
| `participant_count` | INT | NN / — | Jumlah peserta |
| `pickup` | TEXT | NN / — | Titik penjemputan |
| `destination` | TEXT | NN / — | Tujuan aktual |
| `notes` | TEXT | NULL / — | Catatan perjalanan |
| `customer_snapshot` | JSON | NN / — | Identitas/kontak saat pengajuan |
| `catalog_snapshot` | JSON | NN / — | Kategori dan paket saat pengajuan |

**Constraint dan index:** UNIQUE(booking_id,revision_no), UNIQUE(id,booking_id), composite FK(package_id,category_id)→travel_packages(id,category_id) MATCH SIMPLE; CHECK revision_no>0, trip_end>trip_start, participant_count>0. IDX(category_id), IDX(package_id,category_id). Latest revision berdasarkan revision_no; resubmit menambah row, tidak menimpa.

### 5.11 `booking_request_buses`

**Immutable / append-only** — tanpa `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `revision_id` | UUID → booking_revisions | NN / — | Versi pengajuan |
| `bus_id` | UUID → buses | NN / — | Unit yang diminta |
| `bus_snapshot` | JSON | NN / — | Kode, nama, kapasitas dan info referensi saat dipilih |

**Constraint dan index:** UNIQUE(revision_id,bus_id), IDX(bus_id); service wajib tepat satu unit untuk MVP, kapasitas cukup, unit operasional, publikasi sah. Tidak membuat hold, bukan jadwal final.

### 5.12 `booking_offers`

**Immutable / append-only** — tanpa `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `booking_id` | UUID → bookings | NN / — | Satu penawaran final per booking |
| `approved_revision_id` | UUID → booking_revisions | NN / — | Revisi yang disetujui |
| `approved_by` | UUID → users | NN / — | Admin pemberi persetujuan |
| `trip_start` | TS | NN / — | Periode final |
| `trip_end` | TS | NN / — | Periode final |
| `total` | IDR | NN / — | Nilai kontrak final |
| `dp_due` | IDR | NN / — | DP yang diwajibkan |
| `hold_expires_at` | TS | NN / — | Deadline DP/hold |
| `balance_due_at` | TS | NULL / — | Deadline pelunasan sesuai policy |
| `policy_version` | V(50) | NN / — | Versi konfigurasi kebijakan |
| `policy_snapshot` | JSON | NN / — | Kebijakan harga/DP/hold/buffer/deadline/cancel yang berlaku |
| `snapshot` | JSON | NN / — | Kontak, perjalanan, peserta dan unit final |

**Constraint dan index:** UNIQUE(booking_id); composite FK(approved_revision_id,booking_id)→booking_revisions(id,booking_id), IDX(approved_by); CHECK total>0, dp_due>0 AND dp_due<total, trip_end>trip_start, hold_expires_at>created_at. Hubungan deadline dengan keberangkatan/ pelunasan ditentukan DEC-05/06 sebelum coding. Offer immutable; tidak ada versi baru setelah approved dalam baseline.

### 5.13 `offer_lines`

**Immutable / append-only** — tanpa `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `offer_id` | UUID → booking_offers | NN / — | Penawaran |
| `description` | TEXT | NN / — | Komponen harga transparan |
| `price_unit` | V(50) | NN / — | Satuan sesuai policy |
| `unit_price` | IDR | NN / — | Harga satuan |
| `quantity` | INT | NN / — | Kuantitas bulat positif |
| `line_total` | IDR | NN / — | Subtotal exact |

**Constraint dan index:** CHECK unit_price>=0, quantity>0, line_total>=0, line_total = unit_price::numeric * quantity::numeric; IDX(offer_id). Total lines=offer.total diuji dan divalidasi dalam transaction. Tidak menerima total authoritative dari client; decimal quantity, promo atau diskon negatif perlu keputusan baru.

### 5.14 `booking_status_histories`

**Immutable / append-only** — tanpa `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `booking_id` | UUID → bookings | NN / — | Booking terkait |
| `from_status` | booking_status | NULL / — | NULL hanya untuk submit awal |
| `to_status` | booking_status | NN / — | Status hasil aksi |
| `actor_id` | UUID → users | NULL / — | Customer/admin; NULL untuk sistem/provider |
| `source` | V(50) | NN / — | CUSTOMER, ADMIN, SYSTEM, PROVIDER sesuai aksi |
| `reason` | TEXT | NULL / — | Wajib pada revisi/tolak/batal |
| `booking_version` | INT | NN / — | Versi hasil transisi |
| `correlation_id` | V(100) | NN / — | Request/event trace |

**Constraint dan index:** UNIQUE(booking_id,booking_version); CHECK booking_version>=1, from_status IS NULL iff booking_version=1, from_status berbeda dari to_status bila terisi. IDX(booking_id,created_at), IDX(actor_id). Simpan pada commit transisi, actor/source cocok dengan aksi; state machine di §8.

### 5.15 `fleet_slots`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `bus_id` | UUID → buses | NN / — | Unit yang diblokir |
| `offer_id` | UUID → booking_offers | NULL / — | Wajib untuk BOOKING, NULL untuk BLOCK |
| `kind` | fleet_slot_kind | NN / — | BOOKING atau BLOCK |
| `state` | fleet_slot_state | NN / — | HOLD/ALLOCATED/BLOCKED/RELEASED |
| `trip_start` | TS | NN / — | Periode perjalanan atau blok |
| `trip_end` | TS | NN / — | Akhir perjalanan atau blok |
| `occupied_start` | TS | NN / — | Awal efektif termasuk buffer |
| `occupied_end` | TS | NN / — | Akhir efektif termasuk buffer |
| `expires_at` | TS | NULL / — | Deadline hold; dipertahankan sebagai histori |
| `released_at` | TS | NULL / — | Waktu pelepasan |
| `reason` | TEXT | NULL / — | Alasan blok/pelepasan |
| `bus_snapshot` | JSON | NULL / — | Wajib untuk BOOKING |
| `created_by` | UUID → users | NULL / — | Admin/system sesuai aksi |

**Constraint dan index:** UNIQUE(offer_id,bus_id) untuk booking; CHECK interval dan shape §6; exclusion GiST (bus_id, occupied range) pada HOLD/ALLOCATED/BLOCKED. IDX(bus_id,occupied_start), IDX(state,expires_at), IDX(offer_id). Slot booking final sama periode offer + buffer snapshot, semua slot satu offer share expiry. BLOCK beralasan; RELEASED tidak menghapus row. Tidak mengurangi interval saat selesai awal tanpa kebijakan. Overrun diperiksa melalui booking IN_PROGRESS.

### 5.16 `invoices`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `offer_id` | UUID → booking_offers | NN / — | Kontrak sumber tagihan |
| `code` | V(40) | NN / — | Kode invoice unik |
| `kind` | invoice_kind | NN / — | DP/BALANCE |
| `amount` | IDR | NN / — | Nilai tagihan immutable |
| `status` | invoice_status | NN / OPEN | State kewajiban |
| `due_at` | TS | NULL / — | DP wajib sama hold expiry; BALANCE sesuai policy |
| `closed_at` | TS | NULL / — | Waktu PAID/EXPIRED/VOID |

**Constraint dan index:** UNIQUE(code), UNIQUE(offer_id,kind); CHECK amount>0; DP due_at wajib; OPEN iff closed_at NULL; IDX(status,due_at). DP amount=offer.dp_due; BALANCE amount=offer.total-offer.dp_due. Baseline usulan: invoice BALANCE diterbitkan atomik saat DP confirm; jika DEC-06 memilih waktu lain, sinkronkan sebelum coding. Tidak reissue invoice terminal tanpa desain baru.

### 5.17 `payment_attempts`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `invoice_id` | UUID → invoices | NN / — | Tagihan asal |
| `provider` | V(50) | NN / — | Midtrans baseline |
| `environment` | V(30) | NN / — | Sandbox/production namespace |
| `merchant_ref` | V(120) | NN / — | Order/merchant reference stabil |
| `provider_tx_ref` | V(120) | NULL / — | Transaction reference dari provider |
| `amount` | IDR | NN / — | Nominal checkout yang diminta |
| `currency` | CHAR(3) | NN / IDR | Mata uang |
| `status` | payment_attempt_status | NN / PENDING | Status attempt |
| `checkout_ref` | TEXT | NULL / — | Referensi checkout; jangan log token/URL sensitif |
| `expires_at` | TS | NULL / — | Expiry provider |
| `last_verified_at` | TS | NULL / — | Pemeriksaan provider terakhir |

**Constraint dan index:** UNIQUE(provider,environment,merchant_ref), UNIQUE(provider,environment,provider_tx_ref), UNIQUE(id,invoice_id); partial UNIQUE(invoice_id) WHERE status=PENDING. CHECK amount>0, currency=IDR; IDX(invoice_id,created_at), IDX(status,expires_at). Retry memakai referensi lama sampai hasil provider jelas; jangan membuat charge kedua karena timeout. EXPIRED/FAILED lokal dapat menjadi SUCCEEDED bila bukti dana sah datang; tidak menghidupkan booking terminal.

### 5.18 `payment_events`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `attempt_id` | UUID → payment_attempts | NULL / — | NULL untuk event tak dikenal |
| `provider` | V(50) | NN / — | Namespace provider |
| `environment` | V(30) | NN / — | Environment endpoint/event tervalidasi |
| `event_key` | V(180) | NN / — | ID/digest event stabil sesuai adapter |
| `verified` | BOOL | NN / false | Hasil verifikasi server |
| `event_type` | V(80) | NN / — | Jenis/status provider |
| `metadata` | JSON | NN / — | Metadata minimum/redacted |
| `received_at` | TS | NN / server now | Waktu diterima |
| `processed_at` | TS | NULL / — | Waktu selesai diproses |
| `outcome` | V(100) | NULL / — | Hasil pemrosesan |

**Constraint dan index:** UNIQUE(provider,environment,event_key), IDX(attempt_id), IDX(processed_at,received_at); key event yang gagal autentikasi tidak boleh menghalangi event sah (namespace digest termasuk kelas verifikasi atau simpan anomali aman terpisah dengan key distinct). Hanya metadata redacted; identitas payload immutable setelah dicatat, outcome/processing mutable. Event bukan bukti saldo.

### 5.19 `payment_receipts`

**Immutable / append-only** — tanpa `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `invoice_id` | UUID → invoices | NN / — | Invoice asal dana |
| `attempt_id` | UUID → payment_attempts | NULL / — | Wajib untuk GATEWAY, NULL untuk MANUAL |
| `source` | payment_receipt_source | NN / — | GATEWAY atau MANUAL |
| `external_ref` | V(160) | NN / — | Referensi dana terverifikasi |
| `namespace` | V(120) | NN / — | Provider + environment/merchant account atau manual namespace |
| `amount` | IDR | NN / — | Dana aktual terverifikasi, bukan selalu jumlah invoice |
| `currency` | CHAR(3) | NN / IDR | IDR pada baseline |
| `verified_at` | TS | NN / — | Waktu verifikasi server |
| `paid_at` | TS | NN / — | Waktu dana menurut bukti sah |
| `evidence_key` | TEXT | NULL / — | Bukti privat bila diperlukan |
| `recorded_by` | UUID → users | NULL / — | Wajib untuk manual |
| `manual_method` | V(50) | NULL / — | Usulan penegasan metode manual bila DEC-06 mengizinkan |

**Constraint dan index:** UNIQUE(namespace,external_ref), UNIQUE(attempt_id), UNIQUE(id,invoice_id); composite FK(attempt_id,invoice_id)→payment_attempts(id,invoice_id); CHECK amount>0, currency=IDR dan source shape §6; IDX(invoice_id), IDX(paid_at). Receipt gateway hanya jika dana sah dan dapat dihubungkan ke invoice; unknown tanpa referensi aman tetap event/case sampai identitas dapat diverifikasi. Mismatch IDR yang terverifikasi dicatat tanpa alokasi otomatis. Manual membutuhkan bukti, metode, aktor, referensi yang sah.

### 5.20 `payment_allocations`

**Immutable / append-only** — tanpa `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `receipt_id` | UUID → payment_receipts | NN / — | Fakta dana |
| `invoice_id` | UUID → invoices | NN / — | Invoice asal receipt untuk MVP |
| `amount` | IDR | NN / — | Dana yang diterapkan |
| `reference` | V(160) | NN / — | Referensi idempoten |
| `actor_id` | UUID → users | NULL / — | Admin/system |
| `applied_at` | TS | NN / — | Waktu penerapan |

**Constraint dan index:** UNIQUE(reference); composite FK(receipt_id,invoice_id)→payment_receipts(id,invoice_id); CHECK amount>0; IDX(receipt_id,invoice_id), IDX(invoice_id). MVP normal: bayar nominal penuh invoice, satu efek dana per kewajiban; tidak membagi receipt lintas invoice. Kumulatif alokasi tidak melebihi receipt maupun kewajiban sah; refund/reversal juga diperhitungkan dalam service lock.

### 5.21 `payment_refunds`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `receipt_id` | UUID → payment_receipts | NN / — | Receipt yang dikembalikan |
| `external_ref` | V(160) | NULL / — | Referensi refund terverifikasi |
| `namespace` | V(120) | NN / — | Namespace referensi refund |
| `amount` | IDR | NN / — | Nilai pengembalian |
| `applied_reversal_amount` | IDR | NN / 0 | Bagian yang membalik dana teralokasi |
| `status` | refund_status | NN / REQUESTED | State proses |
| `reason` | TEXT | NN / — | Alasan sesuai kebijakan |
| `requested_by` | UUID → users | NULL / — | Pemohon/admin/sistem sesuai kebijakan |
| `verified_at` | TS | NULL / — | Waktu verifikasi bukti |
| `refunded_at` | TS | NULL / — | Usulan baru: waktu dana kembali aktual untuk laporan |
| `evidence_key` | TEXT | NULL / — | Usulan baru: referensi bukti manual/provider privat |
| `verified_by` | UUID → users | NULL / — | Usulan baru: admin verifikator manual |

**Constraint dan index:** UNIQUE(namespace,external_ref) bila terisi; CHECK amount>0, reversal>=0 dan <=amount; CONFIRMED wajib external_ref, verified_at, refunded_at dan bukti yang sah (manual evidence_key dan verified_by wajib). IDX(receipt_id,status), IDX(refunded_at). Total refund confirmed<=receipt; reversal<=alokasi; unapplied refund tidak boleh melebihi dana unapplied. REQUESTED tidak mengurangi saldo. Setelah CONFIRMED fakta immutable; koreksi melalui event sah, bukan overwrite.

### 5.22 `reconciliation_cases`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `receipt_id` | UUID → payment_receipts | NULL / — | Fakta dana jika diketahui |
| `attempt_id` | UUID → payment_attempts | NULL / — | Attempt terkait jika diketahui |
| `event_id` | UUID → payment_events | NULL / — | Event terkait jika diketahui |
| `reason_code` | V(80) | NN / — | LATE_PAYMENT, AMOUNT_MISMATCH, DUPLICATE_CHARGE, UNKNOWN_REFERENCE dan lainnya yang disetujui |
| `status` | reconciliation_status | NN / OPEN | Status exception |
| `resolution` | TEXT | NULL / — | Keputusan berbukti |
| `resolved_by` | UUID → users | NULL / — | Admin penyelesai |
| `resolved_at` | TS | NULL / — | Waktu penyelesaian |

**Constraint dan index:** CHECK minimal satu referensi; RESOLVED membutuhkan resolution/resolved_by/resolved_at; OPEN belum memiliki resolved_at/resolved_by. IDX(status,created_at), IDX(receipt_id), IDX(attempt_id), IDX(event_id). Service memeriksa semua referensi konsisten dan dedup case OPEN per fakta/alasan di bawah lock. Close tidak boleh menghidupkan booking terminal.

### 5.23 `obligation_adjustments`

**Immutable / append-only** — tanpa `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `booking_id` | UUID → bookings | NN / — | Booking yang sudah memiliki offer |
| `amount_delta` | BIGINT signed | NN / — | Penambahan/pengurangan kewajiban sah |
| `reason` | TEXT | NN / — | Alasan sesuai policy |
| `policy_version` | V(50) | NN / — | Versi kebijakan |
| `actor_id` | UUID → users | NN / — | Admin berwenang |
| `reference` | V(160) | NN / — | Referensi unik |

**Constraint dan index:** UNIQUE(reference); CHECK amount_delta<>0, reason nonblank; IDX(booking_id,created_at), IDX(actor_id). Aggregate obligation tidak negatif; tidak membuat adjustment tanpa offer dan policy DEC-06. Penutupan invoice, kewajiban dan dana harus konsisten; perubahan jumlah tagihan bukan generic PATCH.

### 5.24 `idempotency_keys`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `actor_scope` | V(160) | NN / — | Server-derived actor/namespace |
| `action` | V(100) | NN / — | Nama aksi |
| `key` | V(128) | NN / — | Key request |
| `request_hash` | V(128) | NN / — | Digest canonical payload |
| `result_ref` | V(160) | NULL / — | Referensi hasil yang stabil |
| `state` | idempotency_state | NN / PROCESSING | Status pemrosesan |
| `expires_at` | TS | NN / — | Retensi key |

**Constraint dan index:** UNIQUE(actor_scope,action,key); CHECK expires_at>created_at, COMPLETED membutuhkan result_ref; IDX(expires_at). Same payload→hasil sama; payload beda→409. Mutasi dan hasil key disimpan atomik; crash/rollback tidak meninggalkan efek ganda. Checkout eksternal menggunakan merchant_ref persisten dan retry/reconcile; jangan menyimpan token atau raw payload sensitif di key.

### 5.25 `audit_logs`

**Immutable / append-only** — tanpa `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `actor_id` | UUID → users | NULL / — | Admin/customer; NULL untuk sistem/provider |
| `source` | V(50) | NN / — | Sumber aksi |
| `resource_type` | V(80) | NN / — | Domain resource |
| `resource_id` | UUID | NULL / — | ID resource; bukan FK polimorfik |
| `action` | V(100) | NN / — | Aksi kritis |
| `before` | JSON | NULL / — | Nilai sebelum, redacted |
| `after` | JSON | NULL / — | Nilai sesudah, redacted |
| `reason` | TEXT | NULL / — | Alasan keputusan |
| `correlation_id` | V(100) | NN / — | Request/event trace |

**Constraint dan index:** IDX(resource_type,resource_id,created_at), IDX(actor_id,created_at), IDX(correlation_id). Append-only; audit record dalam transaction yang sama dengan aksi. Jangan menyimpan password, token, secret, detail finansial sensitif atau data pribadi berlebihan.

### 5.26 `notification_outbox (P1)`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `event_key` | V(160) | NN / — | Event bisnis unik |
| `recipient_id` | UUID → users | NN / — | Penerima sah |
| `channel` | V(30) | NN / — | Satu kanal DEC-10 |
| `template_key` | V(100) | NN / — | Template yang disetujui |
| `payload` | JSON | NN / — | Payload minimum |
| `state` | notification_state | NN / PENDING | Status delivery |
| `attempts` | INT | NN / 0 | Percobaan kirim |
| `next_attempt_at` | TS | NULL / — | Jadwal retry |
| `provider_ref` | V(160) | NULL / — | Referensi delivery |
| `last_error` | TEXT | NULL / — | Error redacted |
| `claimed_until` | TS | NULL / — | Usulan teknis lease untuk recovery job crash |

**Constraint dan index:** UNIQUE(event_key,recipient_id,channel,template_key); CHECK attempts>=0; IDX(state,next_attempt_at), IDX(state,claimed_until), IDX(recipient_id). Outbox dibuat bersama commit event bisnis; pengiriman eksternal setelah commit, klaim atomik dan lease; retry terbatas. Provider timeout perlu verifikasi/deduplikasi bila didukung, bukan janji exactly-once delivery.

### 5.27 `location_sessions (P1)`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `fleet_slot_id` | UUID → fleet_slots | NN / — | Slot booking allocated |
| `token_hash` | V(128) | NN / — | Hash scoped token |
| `expires_at` | TS | NN / — | Batas sesi |
| `revoked_at` | TS | NULL / — | Pencabutan |
| `created_by` | UUID → users | NN / — | Admin |

**Constraint dan index:** UNIQUE(token_hash), UNIQUE(id,fleet_slot_id); CHECK expires_at>created_at; IDX(fleet_slot_id,expires_at). Hanya slot BOOKING ALLOCATED dengan booking IN_PROGRESS, satu sesi hidup per slot melalui lock/guard; revoke yang lama sebelum membuka sesi baru; sesi berakhir saat complete/cancel sesuai domain.

### 5.28 `bus_locations (P1)`

**Mutable terkontrol** — memiliki `updated_at`.

| Kolom | Tipe | Null / default | Keterangan |
|---|---|---|---|
| `location_session_id` | UUID → location_sessions | NN / — | Sesi pengirim sah |
| `fleet_slot_id` | UUID → fleet_slots | NN / — | Slot perjalanan yang sama |
| `latitude` | DECIMAL(9,6) | NN / — | Lintang [-90,90] |
| `longitude` | DECIMAL(9,6) | NN / — | Bujur [-180,180] |
| `observed_at` | TS | NN / — | Waktu posisi diobservasi |
| `received_at` | TS | NN / server now | Waktu diterima |
| `accuracy` | DECIMAL(10,2) | NULL / — | Akurasi meter nonnegatif |

**Constraint dan index:** UNIQUE(fleet_slot_id), composite FK(location_session_id,fleet_slot_id)→location_sessions(id,fleet_slot_id); CHECK koordinat dalam range dan accuracy>=0 jika ada. Update hanya bila sesi hidup, slot aktif, timestamp lebih baru dan toleransi DEC-11 sah; posisi lama tidak menimpa terbaru. Latest-only, bukan GPS history; akses customer hanya perjalanan aktif miliknya.

## 6. Constraint fisik, relasi komposit dan indexing

### 6.1 Constraint antar-agregat

| Child | Parent / key target | Tujuan |
|---|---|---|
| booking_revisions(package_id,category_id) | travel_packages(id,category_id) | Paket tidak berasal dari kategori lain; NULL hanya jika custom diizinkan |
| booking_offers(approved_revision_id,booking_id) | booking_revisions(id,booking_id) | Revisi disetujui milik booking yang sama |
| payment_receipts(attempt_id,invoice_id) | payment_attempts(id,invoice_id) | Receipt gateway tidak diarahkan ke tagihan lain |
| payment_allocations(receipt_id,invoice_id) | payment_receipts(id,invoice_id) | Dana hanya untuk invoice asal |
| bus_locations(location_session_id,fleet_slot_id) | location_sessions(id,fleet_slot_id) | Lokasi tidak berpindah ke slot lain (P1) |

Unique parent keys ditetapkan pada dictionary. FK menggunakan MATCH SIMPLE untuk nullable composite; tambahkan FK scalar parent yang wajib sesuai dictionary dan shape checks agar NULL tidak menjadi celah. Bila Prisma versi terpasang tidak mendukung mapping relasi yang berbagi kolom secara aman, pertahankan constraint komposit melalui SQL migration dan model scalar/relasi yang tervalidasi; jangan membuat dua FK kontradiktif atau menghapus constraint. Uji migrate/introspect dan drift.

### 6.2 SQL custom target (contoh DDL, bukan migration yang telah diuji)

Gunakan nama enum/tabel/kolom yang persis dihasilkan schema setelah review. Jalankan melalui migration versioned; cek izin extension, dukungan versi PostgreSQL, dan data lama. Jangan mengeksekusi SQL manual ke production.

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE fleet_slots ADD CONSTRAINT fleet_slots_valid_interval
  CHECK (trip_start < trip_end
    AND occupied_start <= trip_start
    AND occupied_end >= trip_end
    AND occupied_start < occupied_end);

ALTER TABLE fleet_slots ADD CONSTRAINT fleet_slots_valid_shape
  CHECK (
    ((kind = 'BOOKING' AND offer_id IS NOT NULL
       AND bus_snapshot IS NOT NULL AND expires_at IS NOT NULL
       AND state IN ('HOLD','ALLOCATED','RELEASED'))
     OR (kind = 'BLOCK' AND offer_id IS NULL
       AND expires_at IS NULL AND reason IS NOT NULL
       AND btrim(reason) <> '' AND state IN ('BLOCKED','RELEASED')))
    AND ((state = 'RELEASED' AND released_at IS NOT NULL)
         OR (state <> 'RELEASED' AND released_at IS NULL))
  );

ALTER TABLE fleet_slots ADD CONSTRAINT fleet_slots_no_overlap
  EXCLUDE USING gist (
    bus_id WITH =,
    tstzrange(occupied_start, occupied_end, '[)') WITH &&
  ) WHERE (state IN ('HOLD','ALLOCATED','BLOCKED'));

CREATE UNIQUE INDEX bus_facilities_name_normalized_unique
  ON bus_facilities (bus_id, lower(btrim(name)));

CREATE UNIQUE INDEX payment_attempt_one_pending
  ON payment_attempts (invoice_id) WHERE status = 'PENDING';

ALTER TABLE payment_receipts ADD CONSTRAINT payment_receipts_source_shape
  CHECK ((source = 'GATEWAY' AND attempt_id IS NOT NULL
          AND manual_method IS NULL)
      OR (source = 'MANUAL' AND attempt_id IS NULL
          AND recorded_by IS NOT NULL AND evidence_key IS NOT NULL
          AND manual_method IS NOT NULL AND btrim(manual_method) <> ''));

ALTER TABLE payment_refunds ADD CONSTRAINT payment_refunds_confirmed_shape
  CHECK (status <> 'CONFIRMED' OR
    (external_ref IS NOT NULL AND verified_at IS NOT NULL
      AND refunded_at IS NOT NULL));
```

Contoh hanya mencakup constraint yang paling penting; seluruh PK/FK/NN/unique/check pada §5 tetap wajib. Manual refund evidence dan verified_by diperiksa oleh service karena sumber bukti refund tidak selalu sama dengan sumber receipt. Jika dibutuhkan constraint sumber refund yang lebih tegas, review kolom refund source terlebih dahulu. `NOW()` tidak menjadi predicate exclusion; HOLD expired tetap memblokir secara fisik sampai dilepas melalui transaksi lifecycle. `23P01` dipetakan ke konflik jadwal; `23505` ke konflik unik yang relevan. Jangan mengembalikan detail SQL/secret ke client.

### 6.3 Index dan query contract

| Query | Basis index/akses | Catatan |
|---|---|---|
| Login | users.email_normalized UNIQUE | lookup exact, normalisasi konsisten |
| Riwayat customer | bookings(customer_id,submitted_at DESC,id DESC) | stable pagination |
| Daftar admin | bookings(status,submitted_at DESC,id DESC) | filter periode/status; tambah index submitted_at jika EXPLAIN membutuhkan |
| Latest revision | UNIQUE(booking_id,revision_no) | order revision_no DESC limit 1 |
| Availability | fleet_slots GiST + bus filter | range overlap; status hidup, expiry dan overrun |
| Cleanup hold | fleet_slots(state,expires_at) | ambil kandidat, proses per booking di bawah lock |
| Kalender | fleet_slots(bus_id,occupied_start) | overlap, bukan hanya start dalam periode |
| Tagihan | invoices(status,due_at) | OPEN, tenggat dan lifecycle |
| Gateway | payment_attempts unique merchant/provider refs | namespace provider/environment |
| Payment reports | payment_receipts(paid_at), payment_refunds(refunded_at) | arus kas berdasarkan waktu aktual; preaggregate agar join 1:N tidak menggandakan nominal |
| Exception | reconciliation_cases(status,created_at) | open queue admin |
| Audit | audit_logs(resource_type,resource_id,created_at) | histori resource, akses terbatas |

Tambahkan index FK yang sering di-join dan belum tercakup PK/unique/leading index; review query nyata menggunakan EXPLAIN pada dataset sintetis representatif. Tidak wajib memaksa index scan untuk tabel kecil. Tidak perlu sharding/partitioning/cache terdistribusi pada MVP.

## 7. Snapshot dan konsistensi historis

Snapshot JSONB bukan tempat menyembunyikan FK atau membuat database dokumen kedua. Field yang dipakai untuk join, range, agregasi, unique dan eligibility tetap kolom typed. Gunakan runtime schema (Zod) terpisah untuk tiap bentuk, validasi sebelum commit, `schemaVersion: 1`, dan decoder kompatibel untuk histori. Jumlah uang diserialisasi string rupiah; waktu ISO 8601 dengan offset/UTC. Tidak menyimpan token, password atau secret. Batas field dan ukuran mengikuti validation contract fitur.

| Snapshot | Minimum field usulan | Waktu pembentukan |
|---|---|---|
| booking_revisions.customer_snapshot | schemaVersion, name, email/contact, phone, institution jika relevan | setiap submit/resubmit |
| booking_revisions.catalog_snapshot | schemaVersion, category {id,name}, package {id,name,destination,basePrice,priceUnit} atau null jika custom sah | setiap submit/resubmit |
| booking_request_buses.bus_snapshot | schemaVersion, id, code, name, type, capacity, basePrice/priceUnit jika relevan | pemilihan unit pada revision |
| fleet_slots.bus_snapshot | schemaVersion, id, code, name, type, capacity, plateNumber bila perlu bagi admin | persetujuan final; exposure customer sesuai izin |
| booking_offers.snapshot | schemaVersion, customer, category/package, participantCount, pickup, destination, notes, unit reference + display snapshot | approval; final values eksplisit jika berbeda dari pengajuan |
| booking_offers.policy_snapshot | schemaVersion, policyVersion, priceUnits, dpMode, dpValue, roundingRule, holdDuration, bufferBefore/After, paymentDeadlines, departureRule, cancellation/refundPolicyRef + parameter yang berlaku | approval setelah keputusan sah |

Typed offer fields dan offer_lines adalah sumber harga/periode final; JSON bukan override. Snapshot final dan slot snapshot harus konsisten dengan offer, revision dan kapasitas yang diterima. Perubahan master (harga, profil, nama bus, paket) tidak mengubah snapshot lama. PII snapshot hanya yang diperlukan untuk pelayanan/histori; masking untuk akses selain owner/admin sah. Tidak mengisi snapshot kebijakan dengan dummy values pada production; fixture uji terisolasi diperbolehkan.

## 8. Lifecycle dan transaction protocol

### 8.1 State machine booking (BR-ST-01–15)

| Dari | Ke | Aksi / kondisi | Efek persisten |
|---|---|---|---|
| — | SUBMITTED | customer submit valid/idempoten | booking, revision, request buses, history |
| SUBMITTED | REVISION_REQUIRED | admin, alasan | status/version/history; tanpa hold |
| REVISION_REQUIRED | SUBMITTED | owner resubmit valid | revision baru, request buses, status/version/history |
| SUBMITTED | REJECTED | admin, alasan | terminal, history |
| SUBMITTED | AWAITING_DP | admin approval, policy valid, unit tersedia | offer, lines, HOLD, DP invoice, history dalam satu transaction |
| AWAITING_DP | CONFIRMED | DP sah, invoice aktif, semua hold hidup | receipt, allocation, invoice PAID, ALLOCATED, history; BALANCE sesuai policy |
| AWAITING_DP | EXPIRED | now >= expiry, belum confirmed | release seluruh hold, DP invoice EXPIRED, history |
| SUBMITTED/REVISION_REQUIRED | CANCELLED | aktor dan policy sah | history, tanpa hold |
| AWAITING_DP | CANCELLED | aktor/policy sah | release hold, tutup checkout/tagihan, history |
| CONFIRMED | CANCELLED | aktor/policy sah, belum berangkat | release allocation, tutup tagihan, penyesuaian/rekonsiliasi jika perlu |
| CONFIRMED | IN_PROGRESS | admin; waktu, alokasi, syarat bayar dan operasional sah | actual_start, history, eligibility GPS |
| IN_PROGRESS | COMPLETED | admin, perjalanan benar selesai | actual_end, history, revoke GPS; slot tetap memblokir sisa interval |

Semua transisi lain ditolak. REJECTED/CANCELLED/EXPIRED/COMPLETED terminal; pencatatan dana/refund yang sah tidak mengubah lifecycle terminal. Status invoice dan attempt berbeda dari booking. `bookings.version` bertambah untuk setiap transisi, history pada versi yang sama; expectedVersion dicek pada aksi admin/resubmit. Tidak menggunakan generic status PATCH. State shape dan owner dijaga pada server.

### 8.2 Lock strategy MVP

- Semua mutasi yang memengaruhi eligibility, slot, booking lifecycle, offer, invoice, attempt, receipt, allocation, refund, adjustment dan master terkait menggunakan **satu** transaction-scoped advisory lock dengan namespace/key yang dipin di config/migration design (baseline arsitektur: `pg_advisory_xact_lock(20261209,1)`). Ambil sebagai statement pertama sesudah BEGIN pada transaction client, isolation READ COMMITTED; semua writer termasuk expiry job dan webhook mengikuti aturan yang sama. No in-memory mutex. Auth session lock terpisah; jangan mengambil lock booking sambil memegang lock auth.
- Setelah advisory lock, baca ulang state dan waktu DB (`clock_timestamp()`), kemudian row lock bila diperlukan dalam urutan booking → slot/bus terurut → invoice → attempt/receipt. Semua query mutasi memakai client transaction, bukan Prisma root client. Jika beberapa booking terdampak, proses dalam urutan stabil. Tidak melakukan network call/storage upload di bawah lock.
- Retry terbatas hanya untuk aksi idempoten dan error transient yang diketahui; conflict bisnis bukan retry otomatis. Lock timeout menghasilkan rollback/error terkontrol. Ukur durasi lock dan beban sebelum optimasi; serialisasi write kritis cukup untuk baseline 10–12 bus, bukan klaim benchmark. Perubahan menjadi per-unit lock membutuhkan desain dan uji baru.
- Idempotency key dan efek internal disimpan bersama commit. Checkout yang membutuhkan provider menggunakan durable attempt/merchant_ref, external call setelah commit, lalu update dalam transaction baru. Jika timeout, reconcile sebelum membuat attempt lain. Provider event sah harus bisa diproses ulang setelah crash, tanpa menambah receipt ganda.

### 8.3 Approval, hold, expiry dan concurrency

```mermaid
flowchart TD
  A[Admin approve] --> B[Authorize and lock domain]
  B --> C[Re-read booking and expire stale holds]
  C --> D{Policy, capacity and interval valid?}
  D -- No --> R[Rollback / conflict]
  D -- Yes --> E[Insert offer and lines]
  E --> F[Insert HOLD slots]
  F --> G[Insert DP invoice]
  G --> H[Update booking + version + history + audit]
  H --> I[Commit all or nothing]
```

1. Customer submit tidak membuat slot atau invoice. Read availability menggunakan satu waktu server, filter bus aktif/publik sesuai konteks, kapasitas, slot hidup dan overrun. Interval `[start,end)`; `occupied_start=trip_start-buffer_before`, `occupied_end=trip_end+buffer_after`. Overlap iff `A.start < B.end AND B.start < A.end`. Nilai buffer DEC-05, bukan default resmi. Dua jadwal bersentuhan tanpa buffer tidak overlap. Interval lintas tanggal tetap satu range.
2. Approval mengambil lock, menyelesaikan lifecycle hold expired yang terdampak (booking, semua slot, invoice, histori), baca ulang revision/master dan policy; validasi unit distinct, kapasitas dan rentang. Jika ada IN_PROGRESS melampaui akhir interval pada unit, jangan alokasikan baru sampai diselesaikan; tandai konflik operasional terhadap booking berikut yang sudah dikonfirmasi, jangan auto cancel. Jika salah satu insert gagal, seluruh approval rollback termasuk cleanup di transaksi tersebut; job expiry akan mencoba lagi.
3. Hold expiry pada semua slot dan DP invoice harus sama dengan offer.hold_expires_at. `now >= expiry` tidak boleh membuat checkout/confirm baru; job berkala dan cleanup on-demand idempoten. Read boleh mengabaikan expired HOLD, write wajib membersihkannya secara sah sebelum insert. Jangan menghapus slot. Multi-unit (jika disetujui) all-or-nothing.
4. Deadline harus diputuskan DEC-05: baseline bisnis mensyaratkan hold sah saat komit; kandidat teknis adalah titik linearization pada guarded final mutation dengan `clock_timestamp()` sedekat mungkin ke commit, transaksi sangat singkat. **Ini bukan bukti literal commit-before-deadline.** Jika PO mensyaratkan pemeriksaan pada tahap commit, review deferred constraint trigger/guard dan semantik batas sebelum implementasi; receipt nyata yang gagal confirm harus dipersist ulang sebagai rekonsiliasi. Jangan diam-diam mengubah aturan deadline atau menggunakan waktu awal transaction/client/provider sebagai satu-satunya guard.
5. Maintenance/block menggunakan lock/exclusion yang sama. BLOCK yang overlap alokasi aktif ditolak; resolve booking melalui prosedur sah dulu. Admin tidak dapat menghapus histori atau menyingkat interval diam-diam. Overrun adalah guard operasional tambahan, bukan alasan menulis slot bentrok atau mengubah jadwal lain tanpa izin.

### 8.4 Payment verification dan penanganan dana

- Penerbitan DP atomik dengan approval. Kandidat penerbitan BALANCE saat confirm DP; tinjau DEC-06. Baseline total > DP > 0, DP dan BALANCE masing-masing satu invoice, pembayaran exact. Buy/full payment, free partial payments, reissue invoice dan transfer dana lintas booking tidak diaktifkan. Provider expiry tidak memberi janji pembayaran melampaui hold; jika tidak dapat diselaraskan, blok checkout atau gunakan prosedur yang disetujui.
- Buat attempt PENDING dengan merchant_ref stabil, nominal/currency dari invoice aktif dan owner. Jika existing attempt masih hidup/hasil tidak diketahui, reuse/reconcile; partial unique mencegah dua attempt PENDING. `checkout_ref` tidak boleh dipakai oleh owner lain atau ditulis di log. Callback redirect client bukan verifikasi.
- Verifikasi autentisitas provider, merchant account/environment, status, referensi, currency dan nominal di luar lock jika memerlukan network. Event invalid/unknown menyimpan metadata minimal dan tidak menambah dana; event authenticity gagal tidak boleh meracuni key event valid. Deduplikasi identitas event dan efek receipt; referensi transaksi provider unik pada namespace yang tepat. Satu receipt per attempt hanya jika kontrak provider mendukung satu settlement per attempt; jika ditemukan lebih dari satu charge nyata per attempt, jangan buang bukti, buka reconciliation case dan review cardinality/ledger sebelum mencatat efek lain.
- Setelah verifikasi, lock, baca ulang invoice/attempt/booking/slot dan waktu; catat receipt fakta dana sekali. Nominal cocok, IDR, invoice OPEN, hold hidup dan status AWAITING_DP → alokasi exact, PAID, ALLOCATED, CONFIRMED dan history/audit atomik. BALANCE paid tidak memulai perjalanan. Event lama gagal/pending tidak menurunkan attempt SUCCEEDED. EXPIRED/FAILED lokal boleh menerima bukti sukses terlambat tanpa membuka booking terminal.
- Dana nyata IDR yang diketahui invoice tetapi mismatch/duplicate charge/late payment/cancelled → receipt tanpa allocation, reconciliation case OPEN, tidak mengambil slot atau menghidupkan invoice/booking terminal. Unknown reference atau currency non-IDR tidak boleh dipaksakan ke invoice/amount IDR; simpan event/case dengan metadata bukti dan eskalasi sampai identitas/currency terselesaikan, jangan klaim dana teralokasi. Desain perlu direview jika provider dapat menghasilkan dana non-IDR yang harus masuk ledger. Jangan menghapus fakta yang telah diverifikasi.
- Refund manual/pencatatan bukti hanya bila DEC-06 menyetujui. REQUESTED/FAILED bukan refund sukses. Confirmed refund wajib bukti aktual, referensi unik, waktu aktual, verifikasi, nominal, reversal, aktor/source; hitung batas kumulatif di bawah lock. Cancellation dan refund berbeda; saldo kewajiban mengikuti policy sah, bukan asumsi DP hangus atau otomatis kembali penuh. Adjustment signed hanya untuk kebijakan yang disetujui; total kewajiban tidak negatif.
- Notifikasi P1: enqueue outbox bersama commit event bisnis; worker mengirim setelah commit. Kegagalan provider tidak rollback transaksi. GPS P1: revoke session saat complete dan deny access setelah terminal, posisi lama tidak menimpa terbaru.

## 9. Rekonsiliasi dan definisi laporan

Per booking/offer, hitung dengan query agregasi terpisah (hindari fan-out join antara receipts, allocations dan refunds):

```text
received_verified = SUM(receipts.amount)
refund_verified   = SUM(refunds.amount WHERE status = CONFIRMED)
net_receipts      = received_verified - refund_verified
applied_net       = SUM(allocations.amount) - SUM(confirmed refunds.applied_reversal_amount)
unapplied_net     = net_receipts - applied_net
obligation        = offer.total + SUM(approved obligation_adjustments.amount_delta)
outstanding       = max(0, obligation - applied_net)
```

Jumlah per receipt: total allocations <= receipt amount; confirmed refund <= receipt amount; confirmed reversals <= allocations; confirmed refunds yang berasal dari dana unapplied <= receipt amount - total allocations. Alokasi/reversal harus tetap menghasilkan applied_net dan unapplied_net nonnegatif. Jika melakukan refund dulu lalu alokasi, batas alokasi baru juga harus memperhitungkan dana yang sudah dikembalikan; jangan alokasikan dana yang sudah keluar. Semua aggregate guard di bawah lock yang sama. Untuk booking belum memiliki offer, kewajiban tidak terbentuk; jangan tampilkan piutang. Booking terminal yang policy kewajibannya belum diputuskan harus ditampilkan sebagai exception, bukan dipaksa lunas atau otomatis piutang. Jangan memakai max(0, ...) untuk menyembunyikan over-allocation; deteksi dan rekonsiliasi anomali.

Contoh **fixture sintetis**: offer Rp7.500.000, DP Rp2.250.000, balance Rp5.250.000. DP valid saat hold hidup → receipt dan allocation Rp2.250.000, saldo Rp5.250.000, CONFIRMED. DP identik setelah hold expired → receipt Rp2.250.000, allocation 0, unapplied Rp2.250.000, EXPIRED dan case OPEN. Kewajiban akhir/refund terminal menunggu policy. Callback duplikat tidak menambah receipt. Angka bukan tarif/DP perusahaan.

Laporan penerimaan menggunakan paid_at dan refunded_at pada interval laporan WIB `[start,end)`; filter booking memakai submitted_at jika label tren pengajuan; booking per status menggunakan status terkini; tagihan mengacu kewajiban sah. `net_receipts` bukan pendapatan teralokasi atau laba. Penerimaan, dana teralokasi, dana belum dialokasikan, refund, outstanding disajikan terpisah. Dashboard/kalender tidak memiliki tabel ringkasan yang diedit secara manual. P1 utilisasi bergantung definisi DEC-11/14 dan BR-RPT-08.

## 10. Security, lifecycle data, environment dan migration

- Backend memegang DATABASE_URL; client tidak memiliki credential atau akses database. Role migrator DDL terpisah dari runtime minimum privilege; no superuser runtime. Audit/financial immutable melalui privilege bila sesuai dan guard service, backup/restore teruji. Server auth role dan ownership diperiksa untuk setiap resource; FK sendiri tidak memastikan user role.
- `mahendra_booking_dev` dan `mahendra_booking_test` adalah nama usulan; port 5432 usulan; shadow DB Prisma terpisah jika diperlukan. Validasi explicit target/allowlist, jangan fallback test ke dev/production. Secret .env lokal, hanya placeholder di .env.example. Runtime version dan extension `btree_gist` diverifikasi PH-00.
- Sebelum migration, inventory repository existing (termasuk schema, migration history, Firebase dependency/config dan data); klasifikasikan RETAIN/REFACTOR/ADD/REBUILD. Jika sudah sesuai, jangan scaffold atau rewrite. Tidak melakukan reset, drop, overwrite, db push atau migrasi destructive tanpa persetujuan, backup dan uji restore. Jika data lama ada, buat mapping, validate counts, FK, nominal, waktu, identitas dan konflik interval dalam staging/backup terisolasi; cutover terpisah dengan izin. Jangan menjalankan dua database utama.
- Setelah approval, implementasi `apps/api/prisma/schema.prisma`, `prisma/migrations/`, `seed.ts` dan integration tests pada struktur existing yang disetujui. Urutan migration: identity → master → booking/slot/history → payment/support → SQL constraints (atau dalam migration pembentukan tabel sesuai dependency). FK komposit memerlukan unique parent key lebih dulu. 25 tabel P0; 3 P1 migration baru bila PH-07 disetujui. Jangan mengubah migration yang sudah applied; buat migration korektif versioned.
- Prisma mapping/CLI sesuai versi terpasang; gunakan migration SQL khusus untuk exclusion, partial/expression indexes dan check yang tidak dikelola Prisma. Review SQL diff sebelum apply; uji dari DB kosong dan upgrade DB test. `schema.prisma` bukan satu-satunya definisi constraint. Jangan menganggap introspection tidak menampilkan constraint berarti constraint boleh dihapus.
- Seed data sintetis idempoten dengan unique natural keys, admin test tanpa password nyata dalam repo; fixtures policy khusus test, bukan nilai resmi. Seed tidak menimpa record real. Data pelanggan nyata memerlukan izin. Retensi event/idempotency/session/PII/GPS ditetapkan sebelum production; jangan purge idempotency record yang masih terkait aksi provider tak selesai atau menghapus histori pembayaran.

## 11. Verification plan dan traceability

Seluruh status **NOT_RUN**. Foundation menguji bentuk skema/constraint/atomicity; pengujian bisnis end-to-end dilanjutkan di PH-02–08. Gunakan PostgreSQL nyata dengan minimal dua koneksi independen untuk concurrency; mock provider hanya untuk skenario terisolasi, acceptance gateway membutuhkan sandbox sah.

| ID | Skenario | Hasil wajib | Referensi |
|---|---|---|---|
| DB-AC-01 | Fresh migration + upgrade pada DB test | 25 tabel P0, semua constraint dan index hadir, P1 tidak ada | PH-01, AC-10 |
| DB-AC-02 | Seed dua kali dan koneksi Prisma | Tidak duplikat; dev/test terisolasi | PH-01, AC-09 |
| DB-AC-03 | Unique email, bus code/plate, slug, FK orphan, invalid quantity/amount | Ditolak sesuai constraint | M01–M04, BR-ID/MST |
| DB-AC-04 | Revisi/paket/offer dari agregat berbeda | FK komposit menolak cross-reference | BR-BKG-09–11 |
| DB-AC-05 | Pengajuan dan revisi; edit profil/tarif master | Tidak ada hold saat submit; snapshot historis tetap | FR-M05-01–06, BR-CORE-05 |
| DB-AC-06 | Dua approval paralel unit/range sama | Maksimal satu hold; loser tetap SUBMITTED, tidak ada orphan invoice/offer | AC-03, BR-SCH-03 |
| DB-AC-07 | Interval invalid, overlap, adjacent, lintas tanggal, buffer, block | Shape valid; overlap aktif ditolak; adjacent tanpa buffer sah | BR-SCH-01/08 |
| DB-AC-08 | Paksa failure setelah insert offer/slot | Rollback seluruh agregat termasuk history/key | BR-BKG-11, AC-04 |
| DB-AC-09 | Hold expired tanpa job; approval baru | Lifecycle lama expired/released atomik; constraint tetap berlaku | BR-SCH-04–06 |
| DB-AC-10 | DP webhook paralel dengan expiry/cancel; tepat batas waktu | Tidak ada double allocation/revival; receipt sah tetap tercatat | BR-PAY-11–15, DEC-05 |
| DB-AC-11 | Dua event sukses sama, dua event ID beda, retry checkout timeout | Satu efek receipt, tidak charge ganda; status sukses tidak mundur | FR-M07-03/04/06, AC-05 |
| DB-AC-12 | Callback palsu, nominal berbeda, unknown/currency mismatch | Invalid tidak mengubah dana; verified mismatch known IDR masuk case tanpa apply | BR-PAY-08–10 |
| DB-AC-13 | Receipt/attempt/invoice beda agregat, allocation berlebih | FK/guard menolak; total tidak negatif | BR-PAY-18 |
| DB-AC-14 | Refund diminta/gagal/duplikat/berlebih; reversal | Hanya verified confirmed mengurangi kas; kumulatif valid; terminal tetap terminal | BR-CAN-04–08 |
| DB-AC-15 | Pelunasan, cancellation dan adjustment sesuai policy | Saldo dan invoice konsisten; tidak auto start perjalanan | BR-ST-15, BR-PAY-13/18 |
| DB-AC-16 | Overrun, maintenance, kapasitas berkurang saat reservasi hidup | Alokasi baru tidak sah ditolak; existing conflict dieskalasi | BR-SCH-08–11, BR-MST-04 |
| DB-AC-17 | Akses lintas owner/role, revoke session, generic status edit | Ditolak; audit tidak membocorkan secret | AC-07, BR-SEC |
| DB-AC-18 | Rekap dengan beberapa receipts/refunds dan filter WIB | Tidak ada fan-out sum; sesuai fixture ledger | AC-08, BR-RPT |
| DB-AC-19 | Drift/migration berikutnya; backup/restore isolated | Exclusion/check/FK/index tetap ada; restore tervalidasi | PH-01/08, BR-SEC-07 |
| DB-AC-20 | P1 outbox retry/crash, stale GPS, session revoked, beda slot | Dedup event, kegagalan eksternal tidak rollback; GPS akses/koordinat sah | BR-NOT/GPS; P1 only |

Evidence: commit/revision, versi PostgreSQL/Prisma, target DB test (tanpa secret), migration status, inventory schema/constraints/index, test command + exit code dan ringkasan hasil, contoh conflict/rollback, blocker. NOT_RUN/BLOCKED tidak setara PASS. Jangan menyatakan production-ready dari migration sukses saja.

## 12. Keputusan terbuka dan perubahan desain yang diusulkan

| ID lama / area | Kandidat desain | Kondisi sebelum implementasi |
|---|---|---|
| DEC-01/04 | Charter, satu bus UI, model relasi multi-unit | PO mengonfirmasi scope; multi-unit aksi ditutup sampai disetujui |
| DEC-02 | Paket wajib baseline, nullable package_id untuk ekspansi | Jangan izinkan custom sebelum persetujuan; category/package composite FK |
| DEC-03 | Admin final offer, item harga integer | Satuan, formula, inklusi, quantity/rounding disetujui |
| DEC-05 | Range setengah terbuka, hold dan buffer snapshot, global lock | Nilai buffer/TTL/lead time, deadline semantics, maintenance/overrun procedure |
| DEC-06 | DP + BALANCE exact, manual/refund kondisional, no reissue | Persentase/nominal, tenggat, waktu terbit BALANCE, cancellation/adjustment/refund policy, syarat berangkat |
| DEC-07/08/13 | PostgreSQL + Prisma rebuild baseline | Audit existing, extension, SDK/hosting, backup, akses, retain/refactor decision |
| DEC-09 | Midtrans sandbox, satu settlement per attempt sebagai asumsi desain | Verifikasi kontrak provider, key/namespace, status mapping, expiry, actual amount, refund evidence |
| DEC-10/11 | Outbox + latest GPS | Kanal, template, device, tolerance, retensi, akses, lease/retry |
| DEC-12/14 | Functional MVP, P1 conditional | Scope/release disetujui; jangan menganggap produksi siap |

**Delta terhadap arsitektur 0.2.0 yang perlu disetujui (tidak menambah tabel):**

| Delta | Perubahan | Alasan / dampak |
|---|---|---|
| DD-01 | buses.plate_number nullable unique | Identifier operasional; cek data lama/normalisasi, jangan wajib jika tidak diketahui |
| DD-02 | Composite FK dan unique parent keys pada 5 relasi | Cegah cross-aggregate references; package reparent historis dibatasi; review Prisma mapping |
| DD-03 | payment_receipts.manual_method | Bukti metode pembayaran manual (aksi tetap kondisional) |
| DD-04 | payment_refunds.refunded_at, evidence_key, verified_by | Bedakan waktu kas dan waktu verifikasi, bukti refund; review role dan retensi |
| DD-05 | notification_outbox.claimed_until (P1) | Recovery klaim job crash tanpa menambah queue baru |
| DD-06 | Enum state idempotency/notifikasi, default publikasi false, timestamp precision dan batas string | Konsistensi teknis; cek kompatibilitas existing |
| DD-07 | Allocation ke invoice asal; BALANCE diterbitkan saat confirm sebagai kandidat | Menyederhanakan MVP; waktu invoice harus disetujui DEC-06 |
| DD-08 | Snapshot versioned dan refund aggregate guard; verifikasi event key tidak dapat diracuni | Integritas histori, data kas, dan callback |
| DD-09 | Deadline linearization dan provider settlement assumptions ditandai | Tidak mengklaim guard commit atau provider contract sudah dibuktikan; uji dan selesaikan DEC-05/09 |

Tidak menetapkan tanggal, angka DP, buffer, hold, refund atau tarif sebagai kebijakan PO. Jangan mengeksekusi delta tanpa approval. Jika existing berbeda tetapi layak, revisi mapping/desain setelah analisis dampak, bukan memaksa rebuild.

## 13. Exit gate dan instruksi coding agent

- [ ] PH-00 read-only inventory, lokasi repository/branch, existing schema/Firebase, access dan stack sudah diverifikasi; keputusan retain/refactor/rebuild disetujui.
- [ ] Developer review 28 tabel, physical columns, ERD, constraints, indexes, enum, snapshot, concurrency dan delta DD-01–09; client menyetujui scope dan kebijakan terkait. Blocker DEC dicatat; aksi yang belum memiliki policy sah tetap ditutup.
- [ ] Perbarui `03-system-architecture.md` §4–5 menjadi referensi desain ini, `01-database-foundation.md` manifest/ref dan `AGENTS.md` jika source-of-truth routing perlu disesuaikan. Dokumen terkait tidak boleh mendefinisikan skema ganda. Simpan versi lama sebagai arsip nonaktif.
- [ ] Implementation plan migration, kompatibilitas toolchain, database target, backup/restore (jika existing), test dan rollback disetujui sebelum write. Tidak mengerjakan menu pada fase foundation.
- [ ] Implementasikan skema/migration P0, seed dan tests sesuai foundation; catat bukti DB-AC yang dapat diuji pada PH-01, defer domain tests ke fase pemilik tanpa menandainya PASS. P1 ditunda.

Gunakan skill `karpathy-guidelines`, `supabase-postgres-best-practices`, `verification-before-completion` secara selektif; `caveman` hanya untuk komunikasi ringkas. Jangan load skill frontend pada database task. Baca bagian PRD/BR sesuai ID. Tidak mengarang tabel/kolom, melakukan migration destructive, menambah fitur, atau membuat salinan business logic tanpa persetujuan. Laporkan konflik dan blocker, bukan menyembunyikan dengan mock atau status palsu.

**Referensi aktif:** `docs/00-project-overview.md`, `01-product-requirements.md`, `02-business-rules.md`, `03-system-architecture.md`, `04-development-roadmap.md` versi 0.2.0; `docs/features/foundation/00-project-initialization.md`, `01-database-foundation.md`, `02-backend-foundation.md`; `AGENTS.md`. Rancangan ini memperdalam desain sebelumnya, belum mengubah file sumber lain, repository, schema Prisma, data atau migration aktual.
