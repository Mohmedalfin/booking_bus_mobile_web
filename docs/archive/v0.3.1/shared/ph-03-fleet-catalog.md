# PH-03 — Armada, Katalog, Tarif & Policy (Backend)

| Atribut   | Keterangan |
| --------- | ---------- |
| Fase      | PH-03 (backend-first) |
| Modul     | M03 Fleet, M04 Catalog; policy booking (AD-11) sebagai master untuk PH-04 |
| Status    | **Diimplementasikan atas instruksi developer 10 Des 2026 — backend PASS, integrasi client NOT_RUN** |
| Referensi | FR-M03-01–05, FR-M04-01–04; BR-MST-01–06, BR-PRC-01–12; DEC-02/03/05/06; `database-design.md` §5.2–5.6, §5.19 |

## 1. Scope

Admin mengelola bus, kategori, paket, tarif per pasangan paket–bus (dengan biaya tambahan)
dan versi policy booking. Customer melihat katalog publik. Mesin harga (`calculateTripPrice`)
dibuat dan diuji di sini; endpoint quote/submit memakainya di PH-04.

Di luar scope: upload/serving foto (provider storage belum diputuskan, arsitektur §7),
cek ketersediaan jadwal (PH-04), nilai policy PO (DEC-05/06 tetap pending; admin yang mengisi).

## 2. Endpoint (base `/api/v1`)

Envelope sama dengan PH-02. Uang selalu string desimal rupiah (`"500000"`), tanggal ISO.

### Publik (tanpa login, terkena rate limit global)

| Method & path | Hasil |
| --- | --- |
| `GET /categories` | Kategori `isPublished`, urut `sortOrder`, `name` |
| `GET /packages?categoryId&q` | Paket terpublikasi di kategori terpublikasi; `q` = cari nama (mengandung, case-insensitive) |
| `GET /packages/:packageId` | Detail paket + `category` + `busOptions[]` = bus terpublikasi & ACTIVE yang punya tarif aktif, urut tarif termurah |
| `GET /buses` | Bus terpublikasi & ACTIVE |
| `GET /buses/:busId` | Detail bus; 404 bila tidak terlihat. Tanpa `plateNumber`/status internal |

### Admin (token + profil ADMIN aktif)

| Method & path | Body / catatan |
| --- | --- |
| `GET /admin/buses?status` | Semua bus (termasuk draft/INACTIVE) |
| `POST /admin/buses` | `{ code, name, type, capacity, plateNumber?, facilities?, photos?, operationalStatus?, isPublished? }` → 201. Default ACTIVE, belum publish |
| `GET /admin/buses/:busId` | |
| `PATCH /admin/buses/:busId` | `{ expectedVersion, …field }`. Tidak ada DELETE (BR-MST-06); "hapus" = INACTIVE / unpublish |
| `GET/POST /admin/categories`, `GET/PATCH /admin/categories/:categoryId` | `{ name, slug, description?, isPublished?, sortOrder? }` |
| `GET /admin/packages?categoryId`, `POST /admin/packages`, `GET/PATCH /admin/packages/:packageId` | `{ categoryId, name, slug, description, routeScope, inclusions?, photo?, isPublished? }` |
| `GET /admin/packages/:packageId/tariffs` | Tarif paket + ringkasan bus |
| `PUT /admin/packages/:packageId/tariffs/:busId` | `{ expectedVersion: null\|n, dailyRate, fees[{feeId,name,amount,basis,mandatory}], isActive }` → 201 baru / 200 ubah |
| `GET /admin/packages/:packageId/tariffs/:busId/versions` | Histori harga immutable |
| `GET /admin/booking-policy` | `{ active, history }`; `active: null` = belum dikonfigurasi |
| `POST /admin/booking-policy/versions` | `{ expectedActivePolicyVersionId, note, holdMinutes, bufferBeforeMinutes, bufferAfterMinutes, minLeadTimeHours, dpRule, balanceDueRule, cancellationRule }` → versi baru + pointer aktif |

## 3. Aturan yang ditegakkan

| Aturan | Implementasi |
| --- | --- |
| Kode bus, plat, slug unik (BR-MST-01) | `uniqueKeys` dibuat di transaksi yang sama; ganti nilai = hapus klaim lama + buat baru. Kode/plat dinormalisasi huruf besar → duplikat beda huruf tetap 409 `DUPLICATE_KEY` |
| Perubahan kelayakan bus (BR-MST-04) | Ubah `capacity`, `operationalStatus`, `isPublished` menaikkan `scheduleGuards/{busId}.version` sehingga submit paralel (PH-04) wajib retry. Bus baru dibuat bersama guard-nya |
| Edit konkuren | `expectedVersion` → 409 `VERSION_CONFLICT` + `currentVersion` |
| Tarif satu per paket–bus (BR-PRC-08) | ID `{packageId}_{busId}`; setiap perubahan menulis `tariffs/{id}/versions/{n}` immutable (FR-M04-04) |
| Label "mulai dari" | `packages.startingDailyRate` = tarif aktif termurah, dihitung ulang di transaksi tarif (tanpa menaikkan versi paket). Tidak memperhitungkan status bus; detail paket menampilkan opsi yang benar-benar bisa dipesan |
| Kategori paket terkunci setelah dipesan | Pindah kategori ditolak 409 `RESOURCE_CHANGED` bila ada booking merujuk paket |
| Policy versioned | `policyVersions` immutable + pointer `settings/bookingPolicy`; tanpa default di kode; `dayCountingMode` dikunci `CALENDAR_WIB` |
| Audit | Semua mutasi admin menulis `auditLogs` di transaksi yang sama, hanya field yang berubah (array foto diringkas jumlahnya) |
| Validasi | Body strict (field asing 422); uang wajib string angka bulat; tarif harian > 0; biaya ≥ 0, `feeId` unik, basis `PER_TRIP`/`PER_RENTAL_DAY` |

Mesin harga (`src/modules/catalog/pricing.ts`), sesuai BR §7.1:
`subtotalBus = dailyRate × dayCount`, biaya `amount × (PER_TRIP ? 1 : dayCount)`, biaya
mandatory selalu ditagih, opsional hanya bila dipilih, `feeId` tak dikenal 422, tarif
nonaktif `POLICY_NOT_CONFIGURED`, overflow `INVALID_AMOUNT`. Output memenuhi invariant
`pricingSnapshotSchema` (DP ditambahkan PH-04 dari policy).

## 4. Keputusan implementasi (mohon dikonfirmasi saat review)

| # | Keputusan | Alasan |
| --- | --- | --- |
| K1 | Katalog publik bisa dibaca tanpa login | Calon customer melihat paket sebelum daftar (CU-02/04/05); data yang dikirim hanya data publik |
| K2 | Daftar katalog tanpa paginasi, maksimal 500 item | Satu PO, jumlah bus/paket kecil; menyederhanakan client |
| K3 | Pencarian paket publik dilakukan di memori (substring nama) | Firestore tanpa full-text; volume kecil |
| K4 | Foto hanya disimpan sebagai `storageKey` | Upload/signed URL menunggu keputusan storage (arsitektur §7) |
| K5 | Admin bisa memasukkan policy booking lewat API | Nilai tetap dari PO (DEC-05/06); tanpa policy aktif quote PH-04 → `POLICY_NOT_CONFIGURED` |

## 5. Uji dan acceptance

| ID | Bukti |
| --- | --- |
| AC-M03-01/03 | Create bus + guard + klaim kode + audit; duplikat kode/plat 409; 4 create paralel kode sama → tepat 1 sukses; update versi, swap kode, guard naik hanya untuk field kelayakan |
| AC-M03-04 | Bus draft/INACTIVE tidak tampil di `/buses`, detail 404, plat tidak bocor |
| AC-M03-05 | Tidak ada endpoint hapus; audit menyimpan before/after |
| AC-M04-01/02 | Kategori/paket slug unik, publikasi; paket dengan kategori tak ada 422; tarif versi 1→2, stale 409, nilai uang invalid 422 |
| AC-M04-03 | Paket di kategori draft tersembunyi; detail paket hanya bus yang bisa dipesan |
| AC-M04-04 | Versi tarif lama tetap utuh setelah harga diubah; booking memakai snapshot (PH-04) |
| BR §7.2 | 5 fixture harga + batas bulan/tahun, offset ekuivalen, fee opsional/nol, tampering fee, interval invalid, overflow |
| AC-02 (sebagian) | Customer 403 di route admin; tanpa token 401 |

NOT_RUN: layar admin/customer (fase integrasi), upload foto, deploy index ke cloud.
