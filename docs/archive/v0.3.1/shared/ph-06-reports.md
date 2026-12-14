# PH-06 — Invoice PDF, Rekap & Ekspor PDF/Excel, Dashboard Admin (Backend)

| Atribut     | Keterangan |
| ----------- | ---------- |
| Fase        | PH-06 (backend-first) |
| Modul       | M09 Reports & Dashboard |
| Status      | **Diimplementasikan 10 Des 2026 — backend PASS (emulator), integrasi client NOT_RUN** |
| Referensi   | BR-RPT-01–10, BR-PAY-18; arsitektur §8; `database-design.md` (bookings, invoices, paymentReceipts, refunds, reconciliationCases) |
| Dependency  | `pdfkit` 0.21.0, `exceljs` 4.4.0, dev `@types/pdfkit` 0.17.7 (disetujui developer 10 Des 2026) |
| Penyimpanan | File dibuat **on-demand** per request; tidak disimpan ke Storage |

## 1. Endpoint (base `/api/v1`)

| Method & path | Role | Catatan |
| --- | --- | --- |
| `GET /bookings/:bookingId/invoices/:kind/pdf` | CUSTOMER (owner) | `kind` = `dp` \| `balance`. Booking milik orang lain → 404; invoice belum terbit (mis. pelunasan sebelum DP) → 404 "Invoice belum tersedia" |
| `GET /admin/bookings/:bookingId/invoices/:kind/pdf` | ADMIN | Sama, tanpa batas ownership |
| `GET /admin/dashboard` | ADMIN | Ringkasan `asOf` (lihat §3) |
| `GET /admin/reports/bookings?from&to&status?` | ADMIN | Rekap booking JSON; basis `submittedAt` (tanggal WIB) |
| `GET /admin/reports/bookings/export?from&to&status?&format=pdf\|xlsx` | ADMIN | Ekspor dataset yang sama |
| `GET /admin/reports/receipts?from&to` | ADMIN | Rekap penerimaan; basis tanggal bayar/refund WIB |
| `GET /admin/reports/receipts/export?from&to&format=pdf\|xlsx` | ADMIN | Ekspor dataset yang sama |

Validasi: `from`/`to` = `YYYY-MM-DD` (tanggal kalender WIB valid), `to ≥ from`, rentang maks. 366 hari; query
tak dikenal ditolak (strict). Error 422 `VALIDATION_ERROR`; dataset > `REPORT_MAX_ROWS` (5000) → 422
`REPORT_TOO_LARGE` (baru) dengan anjuran mempersempit periode — **tidak pernah dipotong diam-diam** (BR-RPT-06).
Nominal di JSON berupa string desimal Rupiah (refund negatif `"-N"`), konsisten dengan kontrak PH-05.

Unduhan: `Content-Disposition: attachment; filename=...`, `Cache-Control: no-store, private`. Setiap ekspor
menulis audit `report.export` (jenis, format, filter, jumlah baris; tanpa PII).

## 2. Aturan implementasi

- **Snapshot konsisten (BR-RPT-10):** semua baca satu laporan/dashboard di satu transaksi read-only Firestore;
  `asOf`/`generatedAt` = waktu snapshot. Agregat memakai `count()`/`sum()` server-side di transaksi yang sama.
- **Satu model untuk dua format:** `TabularReport` (judul, basis, filter, kolom, baris, ringkasan, catatan) dirender
  ke PDF dan XLSX, sehingga angka dan baris identik (BR-RPT-06). XLSX: sheet `Data` (header beku, sel uang numerik
  `"Rp" #,##0`) + `Ringkasan` (metadata, filter, timezone Asia/Jakarta (WIB), jumlah baris, total).
- **Rekap booking (BR-RPT-01/02/05):** booking unik per periode submit; ringkasan per status dari cakupan yang
  sama (jumlah = total); status adalah state terkini, bukan rekonstruksi historis (dinyatakan di catatan).
  "Total nilai booking" diberi label *bukan penerimaan*; terbayar teralokasi dan sisa kewajiban dari
  `paymentSummary` (BR-PAY-18), tanpa join ganda.
- **Rekap penerimaan (BR-RPT-04/05):** receipt gateway terverifikasi unik (per `paidWibDate`) − refund `CONFIRMED`
  (per `refundedWibDate`). Kolom teralokasi vs belum teralokasi dipisah; belum teralokasi = kandidat rekonsiliasi.
- **Dashboard (BR-RPT-03):** booking per status + DP lewat batas yang belum diproses job; customer total vs aktif;
  armada total vs operasional (master), paket total vs terbit; pembayaran: diterima, refund, bersih, belum
  teralokasi, sisa kewajiban booking CONFIRMED/IN_PROGRESS, kasus rekonsiliasi OPEN. Ketersediaan bus per periode
  dihitung dari interval lewat endpoint PH-04 (`/admin/schedule`), bukan dari jumlah master.
- **Invoice PDF (BR-RPT-09):** isi dari snapshot booking/invoice (kode, pemesan, bus/periode, tarif×hari + biaya,
  total, DP, saldo, terbayar, sisa, status, waktu terbit). Status: BELUM DIBAYAR / LUNAS / KEDALUWARSA (hold DP
  lewat) / DIBATALKAN. Invoice belum lunas diberi catatan **bukan kuitansi**; pembayaran terverifikasi (referensi
  gateway) ditampilkan di bagian terpisah dan hanya receipt yang teralokasi ke invoice tersebut.
  Penerbit sementara "Mahendra Booking" — identitas badan usaha (alamat/NPWP) menunggu data PO.
- **Privasi & keamanan (BR-RPT-10):** PII minimum (nama + instansi; tanpa telepon/email). Teks XLSX yang diawali
  `= + - @ \t \r` diberi prefix `'` (formula injection). Tidak ada credential/token di file atau log.

## 3. Index baru (`firestore.indexes.json`, total 25)

`bookings (status, submittedWibDate)`, `bookings (status, holdExpiresAt)`, `refunds (status, refundedWibDate)`.
Hanya diuji di emulator; **belum di-deploy ke cloud** (butuh approval terpisah).

## 4. Risiko & batasan

- `npm audit`: `exceljs` membawa advisory transitif (`unzipper` zip-slip, `archiver`/`glob`, `uuid`) pada jalur
  baca/arsip. Backend hanya **menulis** XLSX dan tidak pernah mem-parse upload, jadi jalur rentan tidak terpakai.
  Pantau rilis `exceljs` berikutnya.
- Batas 5000 baris / 366 hari untuk respons sinkron; ekspor lebih besar perlu job terkontrol (belum dibuat).
- Font standar Helvetica (WinAnsi): cukup untuk teks Indonesia; karakter non-Latin pada nama akan tampil tidak
  sempurna di PDF.
- Grafik tren dan utilisasi adalah P1 (BR-RPT-07/08), belum dikerjakan.
