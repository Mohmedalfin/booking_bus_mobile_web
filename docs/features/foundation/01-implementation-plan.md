# 01 — Implementation Plan: Firestore Data Foundation

| Atribut   | Keterangan                                                                  |
| --------- | --------------------------------------------------------------------------- |
| Fase      | PH-01                                                                       |
| Status    | **Disetujui 10 Des 2026 dan DIIMPLEMENTASI** (bukti di roadmap §7). R1 ditunda ke PH-02 |
| Tanggal   | 10 Desember 2026                                                            |
| Dasar     | `database-design.md` (disetujui D1–D11), `01-database-foundation.md`, `02-backend-foundation.md` |

## 1. Tujuan dan batas

Menyiapkan fondasi data di `apps/api` yang akan dipakai fitur PH-02–PH-05: tipe dan
validasi dokumen, helper uang/WIB, helper transaksi, primitive guard jadwal per bus,
index, data seed emulator dan bukti uji DB-AC.

**Tidak termasuk:** endpoint bisnis, middleware auth (PH-02), CRUD master (PH-03),
quote/submit (PH-04), Midtrans (PH-05), UI, collection GPS P1, deploy Rules/index ke
cloud, dan nilai policy PO (DEC-05/06 tetap pending).

## 2. File yang dibuat / diubah

| File | Isi |
| --- | --- |
| `apps/api/src/common/money.ts` | Tipe `Idr` (integer), validasi rentang `0..999_999_999_999`, `multiplyIdr`, `sumIdr` dengan cek overflow, konversi ke/dari string API |
| `apps/api/src/common/wib-time.ts` | Offset tetap +07:00 (WIB tanpa DST, tanpa dependency baru): `toWibDate`, `wibMonthKeys([start,end))`, `countCalendarWibDays` (BR-PRC-09) |
| `apps/api/src/common/errors.ts` | `AppError` + kode stabil arsitektur §6 (`SCHEDULE_CONFLICT`, `POLICY_NOT_CONFIGURED`, `IDEMPOTENCY_CONFLICT`, `DUPLICATE_KEY`, `DEPENDENCY_UNAVAILABLE`, …) dan mapping HTTP |
| `apps/api/src/app.ts` | Error handler memakai `AppError`; Zod error → 422. Kontrak lama tetap (envelope, requestId, 400/413/404/500) |
| `apps/api/src/db/collections.ts` | Konstanta nama collection + builder ID deterministik (`invoiceId`, `tariffId`, `receiptId`, `uniqueKeyId`, `idempotencyKeyId`, `paymentEventKey`) |
| `apps/api/src/db/schemas/*.ts` | Schema Zod per collection P0 (§5 design): identity, catalog, policy, booking, scheduling, payment, support |
| `apps/api/src/db/transaction.ts` | `runDomainTransaction` (batas percobaan, mapping contention/timeout → 503, bukan `SCHEDULE_CONFLICT`), `claimUniqueKey`, `releaseUniqueKey`, `checkIdempotency`/`recordIdempotency` |
| `apps/api/src/modules/scheduling/interval.ts` | `occupiedInterval(trip, buffer)`, `overlaps([a,b),[c,d))`, `isSlotBlocking(slot, now)` |
| `apps/api/src/modules/scheduling/schedule-guard.ts` | Primitive di dalam transaksi: `readScheduleGuard`, `findOverlappingSlots` (query §6), `prepareSlotPlacement` (tolak konflik, laporkan HOLD kedaluwarsa sebagai `staleHolds`), `bumpScheduleGuard`. Pelepasan HOLD kedaluwarsa beserta booking/invoice-nya dikerjakan use case expiry PH-04 agar lifecycle tidak terpotong |
| `firestore.indexes.json` | Index komposit P0 dari design §7 (GPS P1 belum) |
| `apps/api/scripts/seed-emulator.ts` | Seed sintetis berlabel `TEST`: policy contoh, 3 bus + guard, kategori, paket, tarif. **Menolak jalan** jika project bukan `demo-*` atau bukan mode emulator |
| `apps/api/tests/unit/*.test.ts` | Uji money, WIB/day count, interval, ID builder, schema |
| `apps/api/tests/emulator/*.test.ts` | Uji guard/concurrency/dedup terhadap Firestore emulator |
| `apps/api/package.json`, root `package.json` | Script `test:unit`, `test:emulator` (`firebase emulators:exec --only firestore`), `seed:emulator` |
| `docs/04-development-roadmap.md` §7 | Catatan bukti setelah implementasi |

Tidak ada dependency baru, kecuali opsi R1 di §6.

## 3. Uji dan acceptance

| ID | Uji | Lingkungan |
| --- | --- | --- |
| DB-AC-01 | Emulator dari nol + seed dua kali menghasilkan data identik (idempoten) | Emulator |
| DB-AC-03 | Seed/provision ulang tidak menggandakan dokumen; menolak project non-demo | Emulator |
| DB-AC-04 | Schema menolak uang negatif/float/overflow, status/enum asing, ref kosong; `claimUniqueKey` kedua → `DUPLICATE_KEY` | Unit + emulator |
| DB-AC-05 | Overlap bus sama ditolak; bus berbeda dan interval bersentuhan `[a,b)[b,c)` diterima; buffer dihitung sekali | Unit + emulator |
| DB-AC-06 | **10 transaksi paralel** membuat HOLD pada bus/interval sama saat jadwal kosong → tepat 1 berhasil, 9 `SCHEDULE_CONFLICT`, tanpa slot parsial | Emulator (cloud dev menyusul, §5) |
| DB-AC-07 | Maintenance vs HOLD paralel → tepat satu menang; HOLD expired dilepas oleh writer berikut; error di tengah transaksi → rollback total | Emulator |
| DB-AC-08 | Idempotency: payload sama → hasil sama, payload beda → 409; receipt dengan ID transaksi provider sama hanya tercipta sekali; event key identik no-op | Emulator |
| DB-AC-09 | Contoh wajib BR §7.2 (5 kasus hari WIB), akhir bulan/tahun, `monthKeys` lintas bulan | Unit |
| BE-AC-05/06/08 | Error 422/409/503 stabil, uang sebagai string desimal di DTO | Unit (Supertest) |

Regresi wajib setelah implementasi: `npm ci`, lint, typecheck, test unit, test emulator,
build, format:check, smoke emulator yang sudah ada.

## 4. Urutan kerja

1. Helper `money`, `wib-time`, `interval` + unit test (tanpa Firestore).
2. `errors.ts` dan penyesuaian handler `app.ts` + test HTTP.
3. `collections.ts` dan schema Zod per collection.
4. `transaction.ts`, `schedule-guard.ts` + test emulator DB-AC-05–08.
5. `firestore.indexes.json`, seed emulator, script npm.
6. Regresi penuh, catatan roadmap, review developer, commit setelah izin.

## 5. Uji concurrency di cloud dev (langkah terpisah)

AC-03/DB-AC-06 mewajibkan bukti di Firestore nyata. Setelah emulator lulus, saya ajukan
script probe terpisah (pola sama dengan write probe: wajib mode cloud dan
`CONFIRM_CLOUD_CONCURRENCY_PROBE=<projectId>`, collection `_probe_*`, dihapus setelah
selesai). Dijalankan di laptop Anda **hanya setelah approval terpisah**.

## 6. Risiko dan keputusan kecil

| # | Hal | Usulan |
| --- | --- | --- |
| R1 | Uji Security Rules emulator (DB-AC-10) butuh devDependency `@firebase/rules-unit-testing` | Tambahkan sekarang (versi dipin, dev-only) **atau** tunda ke PH-02; mohon pilih |
| R2 | Emulator tidak memaksa index komposit dan perilaku lock bisa berbeda dari cloud | Index diverifikasi saat uji cloud (§5); deploy index ke cloud dev perlu approval sendiri |
| R3 | Nilai policy belum ada | Seed memakai angka contoh berlabel `TEST` hanya di emulator; kode tidak punya default |
| R4 | Uji paralel bisa flaky karena retry transaksi | Batas percobaan eksplisit, assert hasil akhir (jumlah HOLD), bukan urutan |
| R5 | Rollback | Semua perubahan di branch; tidak ada data cloud yang diubah. Revert commit cukup |

## 7. Catatan implementasi

- R1 (uji Security Rules emulator) ditunda ke PH-02; tidak ada dependency baru.
- `createApp` mendapat opsi `registerRoutes` agar router modul PH-02+ terpasang sebelum handler 404.
- Suite emulator memakai `testTimeout` 60 detik: transaksi yang berebut di emulator butuh ±3–4,5 detik
  per uji karena retry/backoff. Batas default 5 detik sempat membuat 1 dari 3 run timeout tanpa hasil salah.
- Cara menjalankan: Windows `npm.cmd run firebase:test-data`; seed manual saat emulator jalan
  `npm.cmd run seed:emulator -w @mahendra/api` (menolak project non-`demo-*`).
