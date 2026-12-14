# PH-04 — Booking, Hold, Jadwal & Kalender (Backend)

| Atribut   | Keterangan |
| --------- | ---------- |
| Fase      | PH-04 (backend-first) |
| Modul     | M05 Booking, M06 Scheduling |
| Status    | **Diimplementasikan atas persetujuan konsep developer 10 Des 2026 — backend PASS, integrasi client NOT_RUN** |
| Referensi | FR-M05-01–09, FR-M06-01–04; BR-BKG-01–12, BR-ST-01–12, BR-SCH-01–11, BR-PAY-01, BR-CAN-02/03/07; D2/D4/D7; `database-design.md` §5.7–5.11, §6 |

## 1. Alur

```text
katalog → cek ketersediaan (indikatif) → quote (tidak disimpan) → submit (atomik: booking AWAITING_DP
+ slot HOLD + invoice DP + histori + audit + guard bus) → [PH-05: DP → CONFIRMED → pelunasan PAID]
→ admin start (IN_PROGRESS) → admin complete (COMPLETED)
cabang: hold lewat → EXPIRED (writer berikutnya / job) · cancel sebelum DP → CANCELLED
```

## 2. Endpoint (base `/api/v1`)

| Method & path | Role | Catatan |
| --- | --- | --- |
| `GET /buses/:busId/availability?start&end&participants?` | Publik | `{ available, reasons[], occupied }`; alasan `SCHEDULE_CONFLICT`, `CAPACITY_INSUFFICIENT`, `TOO_SOON`, `BUS_ON_OVERRUNNING_TRIP`. Tidak menampilkan identitas pemesan lain |
| `POST /bookings/quote` | CUSTOMER | `{ packageId, busId, tripStart, tripEnd, participants, selectedFeeIds? }` → rincian harga, DP, `expected` untuk submit |
| `POST /bookings` | CUSTOMER | Header `Idempotency-Key`; body quote + `pickup`, `destination`, `notes?`, `contact?`, `expected{total,tariffVersion,policyVersionId}` → 201 (replay 200, `meta.replayed`) |
| `GET /bookings?limit&cursor` | CUSTOMER | Milik sendiri, terbaru dulu |
| `GET /bookings/:id` | CUSTOMER | Detail + `history` + `invoices`; milik orang lain → 404 |
| `POST /bookings/:id/cancel` | CUSTOMER | `{ expectedVersion, reason }` |
| `GET /admin/bookings?status\|paymentStatus\|busId\|code&limit&cursor` | ADMIN | Maksimal satu filter per request |
| `GET /admin/bookings/:id` | ADMIN | Detail lengkap |
| `POST /admin/bookings/:id/cancel` | ADMIN | Sama dengan customer, source ADMIN |
| `POST /admin/bookings/:id/start` / `complete` | ADMIN | `{ expectedVersion }` |
| `GET /admin/schedule?month=YYYY-MM&busId?` | ADMIN | Satu entri per bus per tanggal (`busDays`) pada bulan itu; `display`: `HOLD`, `HOLD_EXPIRED`, `ALLOCATED`, `IN_PROGRESS`, `MAINTENANCE`, `COMPLETED` |
| `POST /admin/buses/:busId/maintenance` | ADMIN | `{ start, end, reason }`; respons `{ maintenanceId }` |
| `POST /admin/buses/:busId/maintenance/:maintenanceId/release` | ADMIN | `{ reason }` |
| `POST /admin/jobs/expire-holds` | ADMIN | `{ limit? }`; untuk scheduler/operator |

Waktu wajib ISO 8601 dengan offset; uang string rupiah. Detail booking memisahkan
`status` (lifecycle), `effectiveStatus` (tampilan; hold lewat tampil EXPIRED tanpa GET
memutasi data) dan `paymentSummary`.

## 3. Aturan yang ditegakkan

| Aturan | Implementasi |
| --- | --- |
| Tidak ada default policy | Tanpa policy aktif: quote/submit/availability → 422 `POLICY_NOT_CONFIGURED` |
| Waktu (BR-BKG-03) | Berangkat > sekarang + `minLeadTimeHours`; deadline hold (`now + holdMinutes`) tidak boleh melewati waktu berangkat |
| Recheck master (BR-MST-02/03) | Paket & kategori terpublikasi, bus terpublikasi ACTIVE, tarif aktif, kapasitas cukup. Gagal → 409 `RESOURCE_CHANGED` (`details.reason`) |
| Harga (BR-BKG-10) | Server menghitung ulang; beda total → 409 `PRICE_CHANGED`, beda versi tarif/policy → 409 `RESOURCE_CHANGED`, keduanya membawa `details.quote` baru |
| DP (BR-PRC-07) | PERCENT dibulatkan **ke bawah** ke `roundingUnit`; FIXED apa adanya; hasil harus 0 < DP < total, selain itu `POLICY_NOT_CONFIGURED` |
| Atomik (BR-BKG-06/11) | Satu transaksi: idempotency, guard bus, query overlap, booking, histori v1, slot HOLD, invoice DP (`dueAt = holdExpiresAt`), klaim kode booking, audit. Konflik → tidak ada yang tertulis |
| Anti double booking (BR-SCH-03) | Semua writer (submit, maintenance, cancel, expiry, start/complete) membaca dan menaikkan `scheduleGuards/{busId}` |
| Buffer (BR-SCH-01) | Interval occupied = trip ± buffer policy; batas bersentuhan tidak konflik |
| Expiry (BR-ST-03, BR-SCH-05) | Writer yang menemukan hold lewat di interval yang sama melepasnya (booking EXPIRED, slot RELEASED, invoice EXPIRED, histori SYSTEM). Job `expire-holds` memakai fungsi yang sama dan aman dijalankan ulang |
| Cancel (BR-ST-04, BR-CAN) | Hanya AWAITING_DP; CONFIRMED → 422 `POLICY_NOT_CONFIGURED` (DEC-06); status lain → 409 `INVALID_TRANSITION`; hold yang sudah lewat → di-expire lalu 409 `HOLD_EXPIRED`; cancel ulang yang sudah CANCELLED → 200 |
| Start/complete (BR-ST-06/07) | Start: CONFIRMED, `paymentSummary.status = PAID`, slot ALLOCATED, waktu ≥ awal occupied, bus tidak sedang trip lain; mengisi `guard.activeTrip`. Complete: IN_PROGRESS → COMPLETED, slot COMPLETED, `activeTrip` dikosongkan |
| Maintenance (BR-SCH-08/09) | Guard + overlap yang sama; tidak menimpa hold/alokasi; diakhiri dengan RELEASED, tidak dihapus |
| Ownership | Customer hanya booking miliknya (404 untuk milik orang lain); route admin terpisah |
| Histori (BR-ST-09) | ID histori = versi booking; retry tidak menggandakan |

## 4. Keputusan implementasi (mohon dikonfirmasi saat review)

| # | Keputusan | Alasan / risiko |
| --- | --- | --- |
| B1 | DP PERCENT dibulatkan ke bawah | Customer tidak ditagih melebihi persentase; arah pembulatan final tetap DEC-06 |
| B2 | Start perjalanan mewajibkan lunas (`PAID`) | BR-ST-06 "lunas sesuai policy"; bila PO mengizinkan berangkat sebelum lunas, ubah setelah DEC-06 |
| B3 | Start diizinkan sejak awal interval occupied (trip − buffer) | Kru bisa berangkat untuk persiapan; tidak bisa lebih awal |
| B4 | Cancel memakai `expectedVersion`, tanpa Idempotency-Key | Cancel ulang atas booking yang sudah CANCELLED mengembalikan 200, jadi retry aman |
| B5 | Job expiry dipicu lewat endpoint admin | Scheduler (Cloud Scheduler/cron) diputuskan saat deploy; proteksi utama tetap writer berikutnya + `effectiveStatus` |
| B6 | Kontak booking default dari profil, bisa diganti per booking | FR-M05-01; email selalu dari profil |

## 5. Uji dan acceptance

| ID | Bukti (emulator) |
| --- | --- |
| AC-M05-02 | Quote 2 hari + tol = Rp1.100.000, DP 30% = Rp330.000; lead time, interval, kapasitas, fee asing, bus tidak terpublikasi ditolak |
| AC-M05-02/05 | Submit atomik lengkap (booking, slot HOLD + buffer, invoice DP, histori, kode unik, audit, guard naik) |
| BR-BKG-07 | Replay key sama → booking sama (200); key sama payload beda → 409; tanpa key → 422 |
| BR-BKG-10 | Total dimanipulasi → `PRICE_CHANGED`; tarif berubah setelah quote → `RESOURCE_CHANGED`; tidak ada slot tertulis |
| AC-M06-03 | 5 submit paralel → tepat 1 sukses + 4 `SCHEDULE_CONFLICT`; submit vs maintenance paralel → tepat 1 sukses; batas buffer bersentuhan lolos |
| AC-M06-02 | Hold lewat tampil EXPIRED tanpa mutasi, lalu di-expire writer berikutnya; job sweep idempoten |
| AC-M05-09 | Cancel customer/admin, IDOR 404, versi usang 409, hold lewat → `HOLD_EXPIRED`, setelah DP → `POLICY_NOT_CONFIGURED` |
| AC-M05-03/06 | Ownership daftar/detail, filter admin, paginasi cursor |
| AC-M05-08 | Start terlalu awal ditolak, start → IN_PROGRESS + activeTrip, cancel saat jalan ditolak, complete → COMPLETED; belum lunas/belum CONFIRMED ditolak |
| AC-M06-01/04 | Availability + alasan tanpa data pemesan; maintenance tidak menimpa hold; kalender bulan (termasuk lintas bulan); release maintenance membuka jadwal |

Status CONFIRMED/PAID pada uji start/complete disiapkan langsung di emulator karena
pembayaran baru ada di PH-05. NOT_RUN: uji concurrency Firestore cloud (AC-03, perlu
approval), expiry vs callback dan cancel vs callback (PH-05), layar client.

> **Diperbarui 13 Des 2026 (DEC-15, PH-06B-1):** jadwal kini per tanggal WIB (`busDays`) menggantikan `fleetSlots` per interval; lihat `ph-06b-penyelarasan-laporan.md` §3 dan `database-design.md` §5.10. Booking menyimpan `occupied` dan `busDayIds` (bukan `slotId`).
