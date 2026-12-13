# Database Design — Mahendra Booking (Cloud Firestore)

| Atribut     | Nilai                                                                                              |
| ----------- | -------------------------------------------------------------------------------------------------- |
| Document ID | MB-DB-DESIGN-01                                                                                    |
| Versi       | 0.3.1-draft.2 — + rancangan GPS/tracking P1; menggantikan draft PostgreSQL/Prisma 0.2.0 (riwayat Git `5b6ea10`) |
| Status      | **DISETUJUI developer (D1–D11, 10 Des 2026).** Nilai policy DEC-05/06/11 masih pending. Belum ada collection, index atau kode yang dibuat |
| Fase        | PH-01 (foundation 01)                                                                              |
| Tanggal     | 10 Desember 2026                                                                                   |
| Referensi   | PRD 01, Business Rules 02, Architecture 03 §4–8, `01-database-foundation.md`                       |

## 1. Prinsip desain

Firestore tidak memiliki tabel, foreign key, unique constraint atau exclusion constraint.
Padanan "tabel" adalah **collection**; satu baris adalah **document**. Integritas dijaga
oleh service Express di dalam Firestore Transaction (Admin SDK), bukan oleh database.

| Prinsip | Penerapan |
| --- | --- |
| Satu writer tepercaya | Hanya API (Admin SDK) yang membaca/menulis data bisnis. Rules tetap deny-all untuk client |
| Embed bila dibaca bersama dan terbatas | Snapshot harga/bus/kontak/policy di dalam `bookings`, bukan tabel offer/lines terpisah |
| Collection terpisah bila diquery lintas parent atau tumbuh | `busDays`, `maintenance`, `invoices`, `paymentReceipts`, `auditLogs` top-level agar bisa difilter global |
| Uniqueness lewat ID dokumen | ID deterministik (`{bookingId}_DP`, `midtrans_sandbox_{txId}`) atau dokumen `uniqueKeys/*` yang dibuat dalam transaksi yang sama |
| Guard per bus | Semua writer jadwal membaca dan menulis `scheduleGuards/{busId}` sehingga dua submit paralel selalu berkontensi (BR-SCH-03) |
| Histori append-only | `bookings/{id}/history`, `auditLogs`, `paymentReceipts`, `paymentEvents` tidak di-update/hapus lewat CRUD |
| Tanpa counter global | Dashboard memakai `count()`/`sum()` aggregation query, bukan dokumen counter yang menjadi hotspot |

Pengurangan dari draft SQL 28 tabel: `auth_sessions`, `password_reset_tokens` dan `password_hash`
hilang (dikelola Firebase Auth); `booking_revisions`, `booking_request_buses`, `booking_offers`,
`offer_lines` hilang karena workflow penawaran admin tidak aktif (BR-BKG-12) dan snapshot
di-embed; `payment_allocations` di-embed dalam receipt; `bus_facilities` menjadi array.

## 2. Konvensi tipe dan penamaan

| Konvensi | Aturan |
| --- | --- |
| Nama | Collection camelCase jamak (`busDays`); field camelCase; enum UPPER_SNAKE |
| `id` | Auto-ID Firestore kecuali tertulis deterministik. ID tidak pernah menjadi bukti authorization |
| `idr` | Rupiah sebagai **Firestore integer** (int64). Server memvalidasi `0 ≤ x ≤ 999_999_999_999` (jauh di bawah `Number.MAX_SAFE_INTEGER`), tanpa float. API mengirim string desimal (`"1100000"`) |
| `timestamp` | Firestore Timestamp (instan UTC). Tampilan dan perhitungan hari memakai `Asia/Jakarta` |
| `wibDate` / `wibMonth` | String turunan `YYYY-MM-DD` / `YYYY-MM` WIB, disimpan untuk query kalender |
| `ref:<collection>` | String ID dokumen lain. Server memvalidasi keberadaan dan status di transaksi |
| Field umum | Setiap dokumen mutable punya `createdAt`, `updatedAt` (server time) dan `version` (int, naik setiap mutasi; dipakai `expectedVersion`) |
| `schemaVersion` | Int pada setiap snapshot map, mulai `1`, untuk decoder kompatibel |
| Kosong vs nol | Biaya yang tidak berlaku ditulis `0` eksplisit; field hilang dianggap data tidak lengkap → `POLICY_NOT_CONFIGURED` |

## 3. Manifest collection

| # | Collection | Pengganti tabel SQL | Mutabilitas | Modul / fase |
| --- | --- | --- | --- | --- |
| 1 | `users/{uid}` | users + customer_profiles | Mutable terkontrol | M01/M02 · PH-02 |
| 2 | `buses/{busId}` | buses + bus_facilities | Mutable terkontrol | M03 · PH-03 |
| 3 | `categories/{categoryId}` | categories | Mutable terkontrol | M04 · PH-03 |
| 4 | `packages/{packageId}` | travel_packages | Mutable terkontrol | M04 · PH-03 |
| 5 | `tariffs/{packageId}_{busId}` | (baru) tarif + biaya tambahan | Mutable, versioned | M04 · PH-03 |
| 5a | `tariffs/{id}/versions/{version}` | (baru) histori tarif | Immutable | M04 · PH-03 |
| 6 | `policyVersions/{policyVersionId}` | policy_snapshot | Immutable | M05–M07 · PH-03/04 |
| 7 | `settings/bookingPolicy` | (baru) pointer policy aktif | Mutable terkontrol | M11 · PH-03/04 |
| 8 | `bookings/{bookingId}` | bookings + revisions + offers + offer_lines | Mutable lewat command | M05 · PH-04 |
| 8a | `bookings/{id}/history/{version}` | booking_status_histories | Immutable | M05 · PH-04 |
| 9 | `scheduleGuards/{busId}` | advisory lock | Mutable (setiap writer jadwal) | M06 · PH-04 |
| 10 | `busDays/{busId}_{date}` + `maintenance/{id}` | bus_days, maintenance | Mutable lewat command | M06 · PH-04/06B |
| 11 | `invoices/{bookingId}_{kind}` | invoices | Mutable lewat command | M07 · PH-04/05 |
| 12 | `paymentAttempts/{merchantRef}` | payment_attempts | Mutable lewat command | M07 · PH-05 |
| 13 | `paymentEvents/{eventKey}` | payment_events | Identitas immutable, outcome mutable | M07 · PH-05 |
| 14 | `paymentReceipts/{receiptId}` | payment_receipts + payment_allocations | Immutable (kecuali reversal ringkas) | M07 · PH-05 |
| 15 | `refunds/{refundId}` | payment_refunds | Mutable lewat command | M07 · menunggu DEC-06 |
| 16 | `reconciliationCases/{caseId}` | reconciliation_cases | Mutable lewat command | M07 · PH-05 |
| 17 | `idempotencyKeys/{keyHash}` | idempotency_keys | Mutable, TTL housekeeping | M11 · PH-02+ |
| 18 | `auditLogs/{auditId}` | audit_logs | Immutable | M11 · PH-02+ |
| 19 | `uniqueKeys/{kind}_{value}` | UNIQUE constraint | Create/delete dalam transaksi pemilik | M11 · PH-03+ |
| 20 | `exports/{exportId}` | (baru) metadata ekspor privat | Mutable lewat job | M09 · PH-06 |
| 21 | `locationSessions/{sessionId}` | location_sessions | Mutable lewat command | M10 · **P1** · PH-07, nilai menunggu DEC-11 |
| 22 | `busLocations/{bookingId}` | bus_locations | Latest-only, ditimpa posisi lebih baru | M10 · **P1** · PH-07 |
| 23 | `settings/trackingPolicy` | (baru) parameter tracking | Mutable terkontrol | M10 · **P1** · DEC-11 |
| P1 | `notificationOutbox` | notification_outbox | — | Ditunda sampai DEC-10 |

Collection 21–23 dirancang sekarang agar struktur final, tetapi **tidak dibuat atau
diaktifkan** sebelum P0 stabil dan DEC-11 disetujui (FR-M12-05).

`obligation_adjustments` tidak dibuat sampai DEC-06 (kebijakan pembatalan setelah DP)
disetujui; jika dibutuhkan akan menjadi `bookings/{id}/adjustments/{reference}`.

## 4. Diagram relasi

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : "customerUid"
    CATEGORIES ||--o{ PACKAGES : "categoryId"
    PACKAGES ||--o{ TARIFFS : "packageId"
    BUSES ||--o{ TARIFFS : "busId"
    TARIFFS ||--o{ TARIFF_VERSIONS : "versions"
    BUSES ||--|| SCHEDULE_GUARDS : "busId (guard)"
    BUSES ||--o{ FLEET_SLOTS : "busId"
    BOOKINGS ||--o| FLEET_SLOTS : "bookingId (kind BOOKING)"
    BOOKINGS ||--o{ HISTORY : "history"
    BOOKINGS ||--o{ INVOICES : "DP, BALANCE"
    POLICY_VERSIONS ||--o{ BOOKINGS : "snapshot policyVersionId"
    INVOICES ||--o{ PAYMENT_ATTEMPTS : "invoiceId"
    PAYMENT_ATTEMPTS ||--o{ PAYMENT_EVENTS : "merchantRef"
    PAYMENT_ATTEMPTS ||--o| PAYMENT_RECEIPTS : "attemptId"
    PAYMENT_RECEIPTS ||--o{ REFUNDS : "receiptId"
    PAYMENT_RECEIPTS o|--o{ RECONCILIATION_CASES : "receiptId"
    USERS o|--o{ AUDIT_LOGS : "actorUid"
    BOOKINGS ||--o{ LOCATION_SESSIONS : "bookingId (P1)"
    LOCATION_SESSIONS ||--o| BUS_LOCATIONS : "sessionId (P1)"
    BOOKINGS ||--o| BUS_LOCATIONS : "bookingId = doc ID (P1)"
```

## 5. Data dictionary

### 5.1 `users/{uid}` — profil bisnis (M01/M02)

ID dokumen = Firebase Auth UID. Satu dokumen untuk CUSTOMER dan ADMIN.

| Field | Tipe | Wajib | Keterangan |
| --- | --- | --- | --- |
| `role` | enum `CUSTOMER`/`ADMIN` | Ya | Hanya server yang menulis. Bootstrap publik selalu `CUSTOMER`; `ADMIN` lewat script provisioning operator (BR-ID-02) |
| `isActive` | bool | Ya | `false` menolak semua request API tanpa menghapus histori |
| `name` | string ≤150 | Ya | Trim, tidak kosong |
| `email` | string | Ya | Mirror dari token Firebase saat bootstrap/login; bukan bukti identitas |
| `phone` | string ≤20 | Customer: ya | Format E.164 / 08xx dinormalisasi |
| `institution` | string ≤200 | Tidak | Instansi/rombongan |
| `address` | string ≤500 | Tidak | Alamat |
| `nameLower`, `emailLower` | string | Ya | Untuk pencarian prefix admin (AD-06); Firestore tidak punya full-text search |
| `createdAt`, `updatedAt`, `version` | — | Ya | Field umum |

Tidak ada password, refresh token atau sesi. Customer hanya boleh mengubah allowlist
`name`, `phone`, `institution`, `address`. Bootstrap idempoten: `create` jika belum ada,
jika sudah ada kembalikan dokumen apa adanya (BR-ID-03/04).

### 5.2 `buses/{busId}` — armada (M03)

| Field | Tipe | Wajib | Keterangan |
| --- | --- | --- | --- |
| `code` | string ≤30 | Ya | Unik via `uniqueKeys/busCode_{CODE}` |
| `name` | string ≤150 | Ya | Nama armada |
| `type` | string ≤100 | Ya | Kelas (mis. Big Bus, Medium) |
| `plateNumber` | string ≤20 | Tidak | Unik via `uniqueKeys/busPlate_{PLATE}` bila diisi; tidak tampil ke customer |
| `capacity` | int > 0 | Ya | Kapasitas penumpang |
| `facilities` | array string (≤30 item) | Ya | Mis. `["AC","Toilet","Karaoke"]`; unik case-insensitive |
| `photos` | array map `{storageKey, caption, order}` (≤10) | Ya (boleh kosong) | Referensi object storage, bukan URL publik permanen |
| `operationalStatus` | enum `ACTIVE`/`INACTIVE` | Ya | INACTIVE tidak menerima booking baru |
| `isPublished` | bool | Ya | Tampil di katalog customer |
| `createdAt`, `updatedAt`, `version` | — | Ya | |

Tidak dihapus fisik setelah dirujuk booking/tarif (BR-MST-06). Perubahan `capacity`,
`operationalStatus`, `isPublished` ditulis bersama `scheduleGuards/{busId}` (BR-MST-04).
Maintenance bukan status bus; maintenance adalah record `maintenance` dengan hari `busDays` kind `MAINTENANCE`.

### 5.3 `categories/{categoryId}` (M04)

| Field | Tipe | Wajib | Keterangan |
| --- | --- | --- | --- |
| `name` | string ≤100 | Ya | Study tour, ziarah, city tour, dll |
| `slug` | string ≤120 | Ya | Unik via `uniqueKeys/categorySlug_{slug}` |
| `description` | string | Tidak | |
| `isPublished` | bool | Ya | |
| `sortOrder` | int | Ya | Urutan tampil beranda |
| `createdAt`, `updatedAt`, `version` | — | Ya | |

### 5.4 `packages/{packageId}` (M04)

| Field | Tipe | Wajib | Keterangan |
| --- | --- | --- | --- |
| `categoryId` | ref:categories | Ya | Kategori induk; tidak boleh dipindah setelah dirujuk booking |
| `name` | string ≤150 | Ya | |
| `slug` | string ≤180 | Ya | Unik via `uniqueKeys/packageSlug_{slug}` |
| `description` | string | Ya | |
| `routeScope` | string | Ya | Cakupan rute/tujuan yang termasuk tarif (BR-PRC-10) |
| `inclusions` | array string | Ya | Mis. `["Driver","BBM","Kru standar"]` |
| `photo` | map `{storageKey, caption}` | Tidak | |
| `startingDailyRate` | idr | Tidak | Turunan tarif termurah aktif untuk label "mulai dari …/bus/hari"; diperbarui server saat tarif berubah |
| `isPublished` | bool | Ya | |
| `createdAt`, `updatedAt`, `version` | — | Ya | |

### 5.5 `tariffs/{packageId}_{busId}` — tarif harian + biaya tambahan (M04)

ID deterministik menjamin maksimal satu tarif per pasangan paket–bus (BR-PRC-08).
Bus hanya dapat dipesan pada paket yang memiliki tarif `isActive` untuknya.

| Field | Tipe | Wajib | Keterangan |
| --- | --- | --- | --- |
| `packageId` | ref:packages | Ya | |
| `busId` | ref:buses | Ya | |
| `dailyRate` | idr > 0 | Ya | Tarif per bus per hari kalender WIB, termasuk driver/kru/BBM sesuai `routeScope` |
| `fees` | array map (≤20) | Ya (boleh kosong) | Lihat tabel bawah |
| `isActive` | bool | Ya | |
| `version` | int | Ya | Naik setiap perubahan harga/fee; dirujuk quote dan snapshot |
| `createdAt`, `updatedAt` | — | Ya | |

Item `fees[]`:

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `feeId` | string | Stabil di dalam tarif (mis. `toll`) |
| `name` | string | Mis. "Tol", "Parkir", "Konsumsi kru" |
| `amount` | idr ≥ 0 | Nominal per basis |
| `basis` | enum `PER_TRIP`/`PER_RENTAL_DAY` | PER_TRIP × 1, PER_RENTAL_DAY × jumlahHari |
| `mandatory` | bool | `true` selalu ditagih; `false` dipilih customer |

Setiap perubahan menulis salinan immutable ke `tariffs/{id}/versions/{version}` dalam
transaksi yang sama, sehingga audit harga lama tetap ada. Booking tidak bergantung pada
subcollection ini karena nilai harga sudah di-snapshot.

### 5.6 `policyVersions/{policyVersionId}` dan `settings/bookingPolicy` (DEC-05/06)

`policyVersions` immutable. Mengubah policy = membuat dokumen baru lalu memindahkan
pointer `settings/bookingPolicy.activePolicyVersionId` dalam satu transaksi.

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `holdMinutes` | int > 0 | Durasi hold sejak submit — **nilai menunggu DEC-05** |
| `bufferBeforeMinutes`, `bufferAfterMinutes` | int ≥ 0 | Buffer occupied — **DEC-05** |
| `minLeadTimeHours` | int ≥ 0 | Jarak minimal submit ke keberangkatan — **DEC-05** |
| `dpRule` | map `{type: FIXED/PERCENT, value, rounding}` | **DEC-06**; validasi `0 < dp < total` |
| `balanceDueRule` | map `{hoursBeforeDeparture}` | Deadline pelunasan — **DEC-06** |
| `cancellationRule` | map | Hak batal setelah DP, biaya, refund — **DEC-06** |
| `dayCountingMode` | `CALENDAR_WIB` | Dikunci BR-PRC-09 |
| `createdBy`, `createdAt`, `note` | — | Audit |

Selama pointer belum ada atau field wajib kosong, quote/submit gagal dengan
`POLICY_NOT_CONFIGURED`. Tidak ada nilai default di kode.

### 5.7 `bookings/{bookingId}` — booking + snapshot (M05)

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `code` | string | Mis. `MB-261210-7KQ4XZ` (tanggal WIB + 6 karakter acak Crockford). Unik via `uniqueKeys/bookingCode_{code}` |
| `customerUid` | ref:users | Dari token, immutable |
| `status` | enum | `AWAITING_DP`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `EXPIRED` (BR-ST) |
| `version` | int | Naik setiap transisi; = ID dokumen history terakhir |
| `submittedAt` | timestamp | Basis laporan (BR-RPT-01) |
| `submittedWibDate` | wibDate | Filter laporan per hari WIB |
| `trip` | map `{start, end}` timestamp | Interval `[start,end)` yang dipesan |
| `participants` | int > 0 | ≤ `bus.capacity` |
| `pickup`, `destination` | string | Wajib |
| `notes` | string | Opsional |
| `busId` | ref:buses | Disalin di top-level untuk query |
| `occupied` | map `{start, end}` | Interval occupied (trip ± buffer); kunci `busDays` diturunkan darinya |
| `busDayIds` | array | ID `busDays` hold/alokasi milik booking |
| `holdExpiresAt` | timestamp | Deadline DP; sama dengan slot dan invoice DP |
| `balanceDueAt` | timestamp | Deadline pelunasan dari policy; null bila policy tidak menetapkan |
| `contactSnapshot` | map | `{schemaVersion, name, phone, email, institution}` saat submit |
| `catalogSnapshot` | map | `{schemaVersion, categoryId, categoryName, packageId, packageName, routeScope, inclusions}` |
| `busSnapshot` | map | `{schemaVersion, busId, code, name, type, capacity, facilities, photoKey}` |
| `pricingSnapshot` | map | Lihat bawah |
| `policySnapshot` | map | Salinan nilai `policyVersions/*` yang dipakai + `policyVersionId` |
| `paymentSummary` | map | Lihat bawah; diturunkan server, tidak editable |
| `actualStart`, `actualEnd` | timestamp | Diisi aksi admin start/complete |
| `cancellation` | map | `{byUid, source, reason, at}` saat CANCELLED |
| `tracking` | map / null | P1: `{activeSessionId}`; menjamin maksimal satu sesi lokasi hidup per booking. Tidak ditulis setiap kirim lokasi |
| `createdAt`, `updatedAt` | — | |

`pricingSnapshot` (BR-PRC-03, rumus BR §7.1):

```text
{ schemaVersion: 1,
  tariffId, tariffVersion, dailyRate, dayCount, dayCountingMode: "CALENDAR_WIB",
  lines: [ { kind: "BUS", label, unitAmount, quantity, lineTotal },
           { kind: "FEE", feeId, label, basis, unitAmount, quantity, lineTotal } ],
  subtotalBus, feesTotal, total, dpAmount, balanceAmount }
```

Invariant yang divalidasi sebelum commit: `subtotalBus = dailyRate × dayCount`,
`lineTotal = unitAmount × quantity`, `total = Σ lineTotal`, `0 < dpAmount < total`,
`balanceAmount = total − dpAmount`.

`paymentSummary` (BR-ST-10, BR-PAY-18):

```text
{ status: "UNPAID" | "DP_PAID" | "PAID",
  obligation, receivedVerified, refundVerified, appliedNet, outstanding, unapplied,
  hasOpenReconciliation: bool }
```

Diperbarui di transaksi yang sama dengan setiap receipt/refund/case. Dokumen booking
tetap kecil (± 5–10 KB), jauh di bawah batas 1 MiB.

### 5.8 `bookings/{id}/history/{version}` — histori status (immutable)

ID = nomor versi (string, mis. `"1"`, `"2"`), sehingga retry transaksi tidak bisa
menggandakan histori (BR-ST-09).

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `fromStatus` | enum / null | null hanya untuk versi 1 |
| `toStatus` | enum | |
| `actorUid` | string / null | null untuk SYSTEM/PROVIDER |
| `source` | enum `CUSTOMER`/`ADMIN`/`SYSTEM`/`PROVIDER` | |
| `reason` | string | Wajib untuk cancel |
| `correlationId` | string | Request ID atau event key |
| `at` | timestamp | |

### 5.9 `scheduleGuards/{busId}` — guard per bus (M06, arsitektur §5)

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `busId` | ref:buses | Sama dengan ID dokumen |
| `version` | int | Ditulis +1 oleh **setiap** writer jadwal: submit, expiry, cancel, konfirmasi DP, start, complete, maintenance, perubahan eligibility bus |
| `activeTrip` | map / null | `{bookingId, startedAt, plannedOccupiedEnd}` saat IN_PROGRESS; selama terisi dan sudah melewati `plannedOccupiedEnd` (overrun), alokasi baru yang mulai sebelum trip selesai ditolak (BR-SCH-11) |
| `updatedAt`, `lastCorrelationId` | — | Diagnostik |

Guard tidak menyimpan daftar interval (menghindari array tumbuh tanpa batas). Dokumen
dibuat bersama bus. Karena semua writer menulis dokumen yang sama, Firestore memaksa
transaksi konkuren pada bus yang sama berurutan atau retry — termasuk saat query jadwal
kosong.

### 5.10 `busDays/{busId}_{YYYY-MM-DD}` — jadwal per bus per hari (M06, DEC-15)

Satu dokumen = satu bus pada satu tanggal kalender WIB. ID deterministik adalah kunci anti
double booking: dua transaksi yang membutuhkan hari yang sama membaca dan menulis dokumen
yang sama, sehingga Firestore memaksa salah satunya retry (dokumen yang belum ada pun ikut
dikunci oleh transaksi).

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `busId` | ref:buses | |
| `date` | wibDate | Tanggal WIB yang diduduki |
| `monthKey` | wibMonth | `date` bulan WIB, untuk kalender bulanan |
| `kind` | enum `BOOKING`/`MAINTENANCE` | |
| `state` | enum | `HOLD`, `ALLOCATED`, `BLOCKED`, `COMPLETED` |
| `bookingId` | ref:bookings / null | Wajib untuk BOOKING |
| `maintenanceId` | ref:maintenance / null | Wajib untuk MAINTENANCE |
| `holdExpiresAt` | timestamp / null | Wajib dan hanya untuk `HOLD` |
| `reason` | string | Alasan maintenance |
| `createdBy` | string | UID pembuat |
| `createdAt`, `updatedAt`, `version` | — | |

Hari yang diduduki = tanggal WIB yang tersentuh interval occupied `[start − buffer, end + buffer)`
(BR-SCH-01). Perjalanan yang berakhir tepat 00:00 tidak menduduki tanggal berikutnya.
Batas teknis `MAX_BUS_DAYS = 60` hari per penempatan (menjaga satu transaksi jauh di bawah
batas tulis Firestore).

State yang **memblokir**: `HOLD` (selama `holdExpiresAt > now`), `ALLOCATED`, `BLOCKED`.
`COMPLETED` adalah riwayat dan tidak memblokir; writer berikutnya boleh menimpanya.

Siklus: `HOLD → ALLOCATED` (DP sah) · `HOLD → (dihapus)` (expiry/cancel) ·
`ALLOCATED → COMPLETED` (perjalanan selesai; hari setelah tanggal selesai dihapus agar bus
bebas) · `BLOCKED → (dihapus)` (maintenance diakhiri). Histori ada di riwayat booking,
record `maintenance`, dan audit log.

### 5.10a `maintenance/{maintenanceId}` — periode maintenance (M06)

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `busId` | ref:buses | |
| `period` | map `{start, end}` | Periode asli |
| `dayIds` | array | ID `busDays` yang diblokir |
| `reason` | string | |
| `status` | enum `ACTIVE`/`ENDED` | Tidak pernah dihapus (BR-SCH-09) |
| `endedAt`, `endedBy`, `endReason` | — | Saat `ENDED` |
| `createdBy`, `createdAt`, `updatedAt`, `version` | — | |

### 5.11 `invoices/{bookingId}_{kind}` — tagihan (M07)

ID deterministik menjamin satu invoice per jenis per booking (BR-PAY-01).

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `bookingId`, `customerUid` | ref | Owner disalin untuk cek akses cepat |
| `code` | string | `INV-{bookingCode}-DP` / `-BAL`; unik karena kode booking unik |
| `kind` | enum `DP`/`BALANCE` | |
| `amount` | idr > 0 | Dari `pricingSnapshot.dpAmount` / `balanceAmount` |
| `status` | enum `OPEN`/`PAID`/`EXPIRED`/`VOID` | |
| `dueAt` | timestamp | DP = `holdExpiresAt`; BALANCE = `balanceDueAt` |
| `attemptCount` | int | Penomoran `merchantRef` |
| `activeAttemptId` | ref:paymentAttempts / null | Menjamin maksimal satu attempt PENDING (pengganti partial unique index) |
| `paidAt`, `closedAt` | timestamp | |
| `createdAt`, `updatedAt`, `version` | — | |

Invoice DP dibuat saat submit. Invoice BALANCE dibuat atomik saat DP terkonfirmasi
(usulan; final mengikuti DEC-06).

### 5.12 `paymentAttempts/{merchantRef}` — checkout Midtrans (M07)

ID = `merchantRef` = `order_id` Midtrans, format `{invoiceCode}-{attemptNo}` (mis.
`INV-MB-261210-7KQ4XZ-DP-1`). Unik secara konstruksi.

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `invoiceId`, `bookingId`, `customerUid` | ref | |
| `provider` | `midtrans` | |
| `environment` | `sandbox` | Production butuh approval terpisah |
| `amount`, `currency` | idr, `IDR` | Ditetapkan backend dari invoice |
| `status` | enum | `RESERVED` (dibuat sebelum memanggil Midtrans), `PENDING`, `SUCCEEDED`, `FAILED`, `EXPIRED` |
| `providerTransactionId` | string / null | Dari Midtrans setelah transaksi dibuat |
| `snapToken` | string / null | Disimpan agar retry tidak membuat token kedua; tidak pernah di-log |
| `providerExpiresAt` | timestamp | Tidak boleh melampaui `invoice.dueAt` |
| `lastProviderStatus`, `lastVerifiedAt` | — | Hasil cek status terakhir |
| `createdAt`, `updatedAt`, `version` | — | |

### 5.13 `paymentEvents/{eventKey}` — inbox webhook (M07)

`eventKey` = SHA-256 dari `provider|environment|order_id|transaction_id|transaction_status|status_code`.
Notifikasi ulang yang identik menjadi no-op; notifikasi berbeda tetap tercatat.

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `merchantRef` | string / null | null jika referensi tidak dikenal |
| `verified` | bool | Hasil verifikasi signature + cek status API |
| `transactionStatus`, `fraudStatus`, `grossAmount`, `paymentType` | — | Metadata minimum, tanpa data kartu/PII |
| `receivedAt`, `processedAt` | timestamp | |
| `outcome` | string | `APPLIED`, `DUPLICATE`, `IGNORED_STATUS`, `RECONCILIATION`, `REJECTED_SIGNATURE`, … |

Event dengan signature invalid disimpan dengan key berawalan `invalid_` agar tidak
menghalangi event sah yang ber-key sama.

### 5.14 `paymentReceipts/{receiptId}` — fakta dana + alokasi (M07)

ID = `midtrans_{environment}_{providerTransactionId}`. Event berbeda untuk transaksi
provider yang sama tidak dapat membuat receipt kedua (DB-AC-08).

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `attemptId`, `invoiceId`, `bookingId`, `customerUid` | ref | |
| `source` | `GATEWAY` | MANUAL tidak aktif (BR-PAY-17) |
| `amount`, `currency` | idr, `IDR` | Dana aktual terverifikasi |
| `paidAt`, `paidWibDate` | timestamp, wibDate | Basis laporan penerimaan (BR-RPT-04) |
| `verifiedAt` | timestamp | |
| `allocation` | map / null | `{invoiceId, amount, appliedAt}`; null jika dana tidak dapat diterapkan (terlambat, mismatch) → wajib ada reconciliation case |
| `reversedAmount` | idr | Total reversal oleh refund confirmed; satu-satunya field yang boleh naik |
| `createdAt` | — | |

### 5.15 `refunds/{refundId}` — menunggu DEC-06

`receiptId`, `amount`, `appliedReversalAmount`, `status` (`REQUESTED`/`CONFIRMED`/`FAILED`),
`reason`, `externalRef`, `requestedBy`, `verifiedBy`, `refundedAt`, `refundedWibDate`.
Invariant: Σ refund confirmed ≤ receipt.amount. Struktur disiapkan; alur aktif setelah DEC-06.

### 5.16 `reconciliationCases/{caseId}` (M07)

ID = `{reasonCode}_{referenceKey}` (mis. `LATE_PAYMENT_midtrans_sandbox_abc123`) sehingga
satu fakta tidak menghasilkan case terbuka ganda.

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `reasonCode` | enum | `LATE_PAYMENT`, `AMOUNT_MISMATCH`, `DUPLICATE_CHARGE`, `UNKNOWN_REFERENCE`, `PAID_AFTER_CANCEL` |
| `bookingId`, `receiptId`, `attemptId`, `eventKey` | ref / null | Minimal satu terisi |
| `status` | enum `OPEN`/`RESOLVED` | |
| `resolution`, `resolvedBy`, `resolvedAt` | — | Wajib saat RESOLVED; tidak menghidupkan booking terminal |
| `createdAt`, `updatedAt`, `version` | — | |

### 5.17 `idempotencyKeys/{keyHash}` (M11)

ID = SHA-256 dari `uid|action|Idempotency-Key`.

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `action` | string | `booking.submit`, `payment.checkout`, `booking.cancel`, … |
| `requestHash` | string | Digest payload kanonik; beda payload → 409 |
| `state` | `COMPLETED` | Ditulis di transaksi yang sama dengan efeknya, jadi rollback tidak meninggalkan klaim |
| `resultRef` | string | Mis. `bookings/abc` |
| `expiresAt` | timestamp | Kebijakan TTL Firestore untuk housekeeping (bukan status bisnis) |

### 5.18 `auditLogs/{auditId}` (M11, immutable)

`actorUid`, `source`, `resourceType`, `resourceId`, `action`, `before`/`after` (redacted,
tanpa token/PII berlebih), `reason`, `correlationId`, `at`. Ditulis di transaksi yang sama
dengan aksi kritis (BR-SEC-03).

### 5.19 `uniqueKeys/{kind}_{value}` (M11)

Dokumen penanda keunikan: `{ownerPath, createdAt}`. Dibuat dengan `create()` dalam
transaksi yang sama dengan dokumen pemiliknya; jika sudah ada → 409. Saat nilai unik
diganti (mis. kode bus), penanda lama dihapus dan yang baru dibuat dalam satu transaksi.
Kind: `busCode`, `busPlate`, `categorySlug`, `packageSlug`, `bookingCode`.

### 5.20 `exports/{exportId}` (M09)

`type` (`BOOKINGS`/`RECEIPTS`), `format` (`PDF`/`XLSX`), `filters`, `asOf` (readTime),
`timezone: "Asia/Jakarta"`, `status` (`PENDING`/`READY`/`FAILED`), `recordCount`,
`totalAmount`, `storageKey`, `requestedBy`, `expiresAt`. File di storage privat, diunduh
lewat signed URL berumur pendek.

### 5.21 `locationSessions/{sessionId}` — sesi pengirim lokasi (M10, P1)

Satu sesi = izin satu perangkat pengirim (HP kru/driver) mengirim lokasi untuk satu
perjalanan IN_PROGRESS (BR-GPS-01–07). Pengirim memakai token sesi, bukan akun admin.

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `bookingId`, `busId` | ref | Perjalanan dan unit yang dilacak |
| `customerUid` | ref:users | Disalin untuk cek akses customer |
| `status` | enum `ACTIVE`/`ENDED`/`REVOKED`/`EXPIRED` | Hanya `ACTIVE` yang boleh menerima lokasi |
| `tokenHash` | string | SHA-256 token sender; token mentah hanya ditampilkan sekali saat sesi dibuat, tidak disimpan/di-log |
| `deviceLabel` | string ≤100 | Mis. "HP Driver Bus 01" |
| `createdBy` | ref:users | Admin pembuat sesi |
| `startedAt`, `expiresAt` | timestamp | `expiresAt` dari `settings/trackingPolicy.sessionMaxHours` |
| `endedAt`, `endReason` | — | `TRIP_COMPLETED`, `REVOKED_BY_ADMIN`, `EXPIRED`, `TRIP_CANCELLED` |
| `createdAt`, `updatedAt`, `version` | — | |

Membuat sesi baru untuk booking yang sudah punya sesi `ACTIVE` mencabut sesi lama dalam
transaksi yang sama. Sesi diakhiri otomatis di transaksi complete trip (BR-ST-07).

### 5.22 `busLocations/{bookingId}` — posisi terakhir (M10, P1)

ID = `bookingId`: satu dokumen per perjalanan, **latest-only**, bukan riwayat GPS.

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `sessionId`, `busId`, `customerUid` | ref | |
| `position` | Firestore GeoPoint | Lintang −90..90, bujur −180..180, angka finite |
| `accuracyMeters` | number ≥ 0 / null | Dari perangkat |
| `headingDegrees`, `speedKmh` | number / null | Opsional |
| `observedAt` | timestamp | Waktu perangkat mengambil posisi; ditolak jika lebih tua dari yang tersimpan atau lebih maju dari waktu server + toleransi |
| `receivedAt` | timestamp | Waktu server menerima |
| `active` | bool | `false` setelah sesi berakhir |

Status tampilan dihitung saat dibaca: **tidak ada data** (dokumen belum ada), **basi**
(`now − observedAt > staleAfterSeconds`), atau **terkini**. Customer hanya membaca
dokumen booking miliknya yang IN_PROGRESS; admin membaca perjalanan aktif.
Batas tulis Firestore ±1 kali/detik per dokumen aman karena interval kirim ≥ beberapa detik.

### 5.23 `settings/trackingPolicy` (M10, P1 — DEC-11)

| Field | Tipe | Keterangan |
| --- | --- | --- |
| `enabled` | bool | Sama dengan feature flag `FEATURE_GPS`; default `false` |
| `sendIntervalSeconds` | int | Interval kirim perangkat — **DEC-11** |
| `staleAfterSeconds` | int | Batas data dianggap basi — **DEC-11** |
| `sessionMaxHours` | int | Umur maksimal token sesi — **DEC-11** |
| `clockSkewSeconds` | int | Toleransi `observedAt` di depan waktu server |
| `retentionDays` | int | Lama `busLocations` disimpan setelah perjalanan selesai — **DEC-11** |

## 6. Operasi transaksi utama

Setiap baris adalah satu Firestore Transaction. Semua read sebelum write; panggilan
jaringan (Midtrans, email, file) tidak pernah di dalam callback transaksi.

| Command | Read | Write |
| --- | --- | --- |
| Submit booking (BR-ST-01) | idempotencyKey, user, `settings/bookingPolicy` + policyVersion, bus, package, category, tariff, **guard**, dokumen `busDays` untuk setiap tanggal occupied (`getAll`) | booking (+`busDayIds`, `occupied`), history/1, busDays HOLD, invoice DP, uniqueKey bookingCode, idempotencyKey, auditLog, **guard.version+1**; hari HOLD kedaluwarsa yang ditemukan → booking pemiliknya EXPIRED dan hari ditimpa |
| Reserve checkout | idempotencyKey, booking, invoice, guard | attempt `RESERVED`, invoice.activeAttemptId & attemptCount, idempotencyKey |
| Simpan hasil Snap (transaksi kedua setelah call Midtrans) | attempt, invoice | attempt `PENDING` + snapToken |
| Webhook sukses DP (BR-ST-02) | event, attempt, invoice, booking, busDays, **guard** | event, receipt (+allocation), invoice PAID, invoice BALANCE baru, busDays ALLOCATED, booking CONFIRMED + paymentSummary, history, audit, **guard** |
| Webhook terlambat / mismatch | event, attempt, invoice, booking | event, receipt (`allocation: null`), reconciliationCase, booking.paymentSummary |
| Expiry (job atau writer lain) | booking, busDays, invoice, **guard** | booking EXPIRED, busDays dihapus, invoice EXPIRED, history, **guard** |
| Cancel (BR-ST-04/05) | idempotencyKey, booking, busDays, invoices, **guard** | booking CANCELLED, busDays dihapus, invoice VOID, history, audit, **guard** |
| Start / complete trip | booking, busDays, **guard** | booking IN_PROGRESS/COMPLETED, busDays (COMPLETED; hari setelahnya dihapus), guard.activeTrip, history, audit |
| Buat / akhiri maintenance | bus, **guard**, busDays tanggal terkait | maintenance ACTIVE/ENDED, busDays BLOCKED/dihapus, audit, **guard** |
| Ubah eligibility bus | bus, **guard** | bus, audit, **guard** |
| P1 · Buat sesi lokasi (admin) | trackingPolicy, booking (wajib IN_PROGRESS), sesi aktif lama | locationSession ACTIVE, sesi lama REVOKED, booking.tracking, audit |
| P1 · Kirim lokasi (token sender) | locationSession (by tokenHash), busLocations/{bookingId} | busLocations bila sesi ACTIVE, belum expired dan `observedAt` lebih baru |
| P1 · Complete / cancel trip | (bagian dari transaksi complete) | locationSession ENDED, busLocations.active=false, booking.tracking=null |

Pengecekan konflik di dalam transaksi tidak memakai query, melainkan `getAll` atas ID
deterministik `busDays/{busId}_{date}` untuk setiap tanggal occupied, ditambah dokumen guard.
Hari `HOLD` dengan `holdExpiresAt <= now` dianggap bebas dan ditimpa oleh writer yang sama
(booking pemiliknya ikut di-EXPIRED dalam transaksi itu). Konsekuensi bisnis: satu bus hanya
untuk satu booking per tanggal WIB, walau jam tidak bertabrakan.

**Keputusan terbuka (DEC-05):** pembayaran DP yang sudah settle di Midtrans sebelum
`holdExpiresAt` tetapi webhook-nya tiba setelah deadline. Usulan: konfirmasi sah bila
`settlement_time` provider < `holdExpiresAt` **dan** semua hari masih `HOLD` milik booking itu;
jika hari sudah dilepas → reconciliation tanpa merebut bus.

## 7. Index komposit

Index single-field dibuat otomatis oleh Firestore. Index komposit yang direncanakan
untuk `firestore.indexes.json`:

| Collection | Field | Untuk |
| --- | --- | --- |
| `bookings` | `customerUid` ↑, `submittedAt` ↓ | CU-09 Booking Saya |
| `bookings` | `status` ↑, `submittedAt` ↓ | AD-03 filter status |
| `bookings` | `paymentSummary.status` ↑, `submittedAt` ↓ | AD-03/AD-08 Pending/DP/Lunas |
| `bookings` | `busId` ↑, `trip.start` ↓ | Riwayat per bus |
| `invoices` | `status` ↑, `dueAt` ↑ | Tagihan jatuh tempo |
| `paymentAttempts` | `status` ↑, `providerExpiresAt` ↑ | Job cek status pending |
| `paymentReceipts` | `bookingId` ↑, `paidAt` ↓ | Riwayat pembayaran booking |
| `reconciliationCases` | `status` ↑, `createdAt` ↓ | Antrian exception admin |
| `users` | `role` ↑, `nameLower` ↑ | AD-06 cari customer |
| `users` | `role` ↑, `emailLower` ↑ | AD-06 cari prefix email (PH-02) |
| `users` | `role` ↑, `phone` ↑ | AD-06 cari HP persis (PH-02) |
| `buses` | `operationalStatus` ↑, `code` ↑ | AD-04 filter status (PH-03) |
| `categories` | `sortOrder` ↑, `name` ↑ | AD-05 daftar kategori (PH-03) |
| `categories` | `isPublished` ↑, `sortOrder` ↑, `name` ↑ | CU-02/04 kategori publik (PH-03) |
| `packages` | `categoryId` ↑, `name` ↑ | AD-05 filter kategori (PH-03) |
| `packages` | `isPublished` ↑, `name` ↑ | CU-04 paket publik (PH-03) |
| `buses` | `isPublished` ↑, `operationalStatus` ↑, `code` ↑ | Katalog armada |
| `packages` | `categoryId` ↑, `isPublished` ↑, `name` ↑ | Katalog paket |
| `auditLogs` | `resourceType` ↑, `resourceId` ↑, `at` ↓ | Histori resource |
| `locationSessions` | `tokenHash` ↑, `status` ↑ | P1 · validasi token sender |
| `locationSessions` | `status` ↑, `expiresAt` ↑ | P1 · job expire sesi |

Paginasi memakai cursor `startAfter` dengan tie-break `__name__`. Laporan penerimaan
memakai range `paidAt` (single-field). Ekspor membaca dalam read-only transaction dengan
`readTime` tetap sehingga seluruh halaman konsisten pada satu `asOf` (BR-RPT-10).

## 8. Security Rules

Tetap **deny-all** untuk semua path (sudah aktif di cloud dev). Seluruh akses client
lewat API; tidak ada rule `allow` baru pada baseline ini.

## 9. Keputusan desain (disetujui developer 10 Desember 2026)

| # | Keputusan | Rekomendasi |
| --- | --- | --- |
| D1 | Granularitas tarif | Per pasangan paket–bus (`tariffs/{packageId}_{busId}`) |
| D2 | Quote disimpan atau tidak | **Tidak disimpan** (stateless). Client mengirim ulang input + `expectedTotal`, `tariffVersion`, `policyVersionId`; server menghitung ulang dan mengembalikan `PRICE_CHANGED`/`RESOURCE_CHANGED` bila berbeda |
| D3 | Representasi uang | Firestore integer dengan batas validasi; API string desimal |
| D4 | Kode booking | Tanggal WIB + 6 karakter acak + `uniqueKeys`, tanpa counter global |
| D5 | Pencarian customer admin | Prefix `nameLower`/`emailLower` + exact phone; full-text di luar MVP |
| D6 | Invoice BALANCE | Dibuat saat DP terkonfirmasi |
| D7 | DP settle sebelum deadline, webhook terlambat | Lihat §6; butuh keputusan PO (DEC-05) |
| D8 | Nilai hold, buffer, lead time, DP, pelunasan, cancel/refund | Tetap blocker DEC-05/06; schema siap, nilai diisi lewat `policyVersions` |
| D9 | GPS: siapa pengirim lokasi | HP kru/driver dengan token sesi dari admin (tanpa akun Firebase); aplikasi pengirim/foreground mode ditentukan DEC-11 |
| D10 | GPS: riwayat | Latest-only per perjalanan, tanpa jejak rute; dihapus setelah `retentionDays` |
| D11 | Titik jemput/tujuan | Tetap teks bebas (PRD tidak meminta pemilih peta); koordinat jemput = perubahan scope terpisah |

## 10. Langkah berikutnya setelah disetujui

1. Implementation plan PH-01: schema Zod per collection, helper `idr`/WIB, repository
   guard + slot, `firestore.indexes.json`, fixture sintetis berlabel test.
2. Uji emulator: DB-AC-05/06/07 (overlap, dua submit paralel saat jadwal kosong,
   writer lain tidak bypass guard), DB-AC-08 (dedup receipt/event/idempotency).
3. Ulangi uji concurrency di Firestore cloud dev (AC-03) sebelum PH-04 dinyatakan lulus.
