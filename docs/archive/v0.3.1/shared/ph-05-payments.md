# PH-05 — Pembayaran DP & Pelunasan via Midtrans Sandbox (Backend)

| Atribut   | Keterangan |
| --------- | ---------- |
| Fase      | PH-05 (backend-first) |
| Modul     | M07 Payments |
| Status    | **Diimplementasikan 10 Des 2026 — backend PASS (emulator + fake gateway), sandbox E2E PASS (refresh-status + webhook asli, 10 Des 2026), integrasi client NOT_RUN** |
| Referensi | BR-PAY-01–19, BR-CAN-02, BR-ST-02/09; D7; DEC-06/09; arsitektur §5.2, §8; `database-design.md` §5.12–5.16 |
| Environment | Midtrans **sandbox saja**. `env.ts` menolak key non-sandbox; production butuh approval terpisah (DEC-09) |

## 1. Alur

```text
booking AWAITING_DP (invoice DP OPEN, dueAt = holdExpiresAt)
 → POST checkout dp  : (A) tx reserve attempt + merchantRef  (B) Snap di luar tx  (C) tx simpan token setelah recheck
 → customer bayar di Snap (VA/QRIS/dll sesuai dashboard Midtrans)
 → POST /webhooks/midtrans : signature + merchant → inbox/dedup → Status API (sumber kebenaran) → apply (1 tx)
 → DP sah : receipt + invoice PAID + booking CONFIRMED + slot ALLOCATED + invoice BALANCE OPEN + histori + audit + guard
 → POST checkout balance → webhook → paymentSummary PAID (status booking tetap CONFIRMED; start oleh admin)
cabang: nominal beda / bayar setelah expired / setelah cancel / ref tak dikenal → receipt tanpa alokasi + reconciliationCase
```

Redirect/finish Snap hanya memicu `refresh-status`; tidak pernah dianggap bukti dana (BR-PAY-05).

## 2. Endpoint (base `/api/v1`)

| Method & path | Role | Catatan |
| --- | --- | --- |
| `POST /bookings/:id/invoices/:kind/checkout` | CUSTOMER | `kind` = `dp` \| `balance`; header `Idempotency-Key`. 201 attempt baru; 200 `meta.reused` bila token aktif dipakai ulang. Respons: `orderId`, `amount`, `status`, `snapToken`, `redirectUrl`, `expiresAt`, `snap{clientKey, environment}` |
| `POST /bookings/:id/invoices/:kind/refresh-status` | CUSTOMER | Tanya Status API untuk attempt terakhir, terapkan; `meta.outcome` |
| `GET /bookings/:id/payments` | CUSTOMER | `invoices`, `attempts` (token hanya saat PENDING), `receipts`; milik orang lain 404 |
| `POST /webhooks/midtrans` | Publik (signature) | Notification URL di dashboard Midtrans sandbox. Di depan rate limiter per IP |
| `GET /admin/bookings/:id/payments` | ADMIN | Sama seperti customer |
| `POST /admin/bookings/:id/invoices/:kind/refresh-status` | ADMIN | Verifikasi ulang dari Midtrans |
| `POST /admin/payments/attempts/:attemptId/refresh` | ADMIN | Hanya mencerminkan status Midtrans; **tidak ada** endpoint untuk memaksa sukses (BR-PAY-16) |
| `GET /admin/reconciliation-cases?status=OPEN\|RESOLVED&limit&cursor` | ADMIN | Terbaru dulu, cursor stabil |
| `POST /admin/reconciliation-cases/:caseId/resolve` | ADMIN | `{ expectedVersion, resolution }`; tidak memindahkan uang (refund = DEC-06) |
| `POST /admin/jobs/reconcile-payments` | ADMIN | `{ limit? }`; verifikasi ulang attempt PENDING (untuk scheduler/operator) |

Error stabil: `INVOICE_NOT_PAYABLE`, `HOLD_EXPIRED`, `PAYMENT_IN_PROGRESS` (409, baru),
`PROVIDER_UNAVAILABLE` (503; `details.reason = REJECTED` bila Midtrans menolak),
`IDEMPOTENCY_CONFLICT`. Webhook: signature salah 401, merchant lain 403, body tidak lengkap 422,
Status API tidak terjangkau 503 (Midtrans akan retry).

## 3. Aturan yang ditegakkan

| Aturan | Implementasi |
| --- | --- |
| Payable (BR-PAY-02) | Invoice milik owner, OPEN; DP: booking AWAITING_DP dan sisa hold ≥ 1 menit; BALANCE: booking CONFIRMED/IN_PROGRESS. Nominal dari invoice server |
| Attempt & ref (BR-PAY-03/04) | ID attempt = `merchantRef` = `{invoiceCode}-{n}` = Midtrans `order_id`, dibuat dengan `create()`. Snap dipanggil di luar transaksi; retry transaksi tidak membuat token kedua |
| Paralel checkout | Transaksi pada invoice yang sama berkontensi: hanya satu order Snap; lainnya reuse (200) atau 409 `PAYMENT_IN_PROGRESS` |
| Timeout Snap | Hasil UNKNOWN: attempt tetap RESERVED, checkout < 2 menit → 409; setelahnya attempt di-EXPIRED dan ref baru diterbitkan. Sukses terlambat pada ref lama tetap diterapkan menurut status invoice, jadi dana tidak hilang |
| Snap expiry (D7) | DP: berakhir pada `holdExpiresAt` (tidak melampaui hold). BALANCE: hingga `dueAt`, maksimum 24 jam per attempt |
| Webhook (BR-PAY-07/08) | SHA-512 `order_id+status_code+gross_amount+MIDTRANS_SIGNATURE_SECRET_KEY` (constant-time), cek `merchant_id`. Payload mentah, token dan key tidak disimpan/di-log |
| Inbox & dedup (BR-PAY-09/11) | `paymentEvents/{sha256(provider,env,order,trx,status,code)}` disimpan sebelum diproses; yang sudah `processedAt` → `DUPLICATE`. Receipt ID = `midtrans_sandbox_{transaction_id}` → efek uang tidak pernah ganda; sukses tidak pernah turun ke expire/failed |
| Sumber kebenaran | Status API Midtrans, bukan body notifikasi |
| Mapping status | `settlement` / `capture`+`fraud accept` → sukses; `capture` lain → CHALLENGE (tidak dihitung); `pending`/`authorize` → PENDING; `deny`/`cancel`/`failure` → FAILED; `expire` → EXPIRED; refund/chargeback → diabaikan sampai DEC-06 |
| Atomik (BR-PAY-10) | Receipt + alokasi + invoice PAID + attempt SUCCEEDED + booking CONFIRMED (histori v+1, PROVIDER) + slot ALLOCATED + invoice BALANCE + guard bus + audit dalam satu transaksi |
| D7 | DP sah bila `settlement_time` (WIB) < `holdExpiresAt` dan slot masih HOLD milik booking. Notifikasi yang datang terlambat untuk pembayaran tepat waktu tetap dikonfirmasi bila booking belum di-expire |
| Reconciliation (BR-PAY-12/15) | `AMOUNT_MISMATCH`, `DUPLICATE_CHARGE`, `LATE_PAYMENT`, `PAID_AFTER_CANCEL`, `UNKNOWN_REFERENCE`: receipt tanpa alokasi, `receivedVerified`/`unapplied` naik, `hasOpenReconciliation = true`. Booking terminal tidak dihidupkan, bus tidak direbut. Pembayaran terlambat pada hold yang belum di-sweep sekaligus mem-persist EXPIRED |
| Race cancel/expiry vs callback (BR-PAY-14) | Semua menulis dokumen booking yang sama dalam transaksi; satu menang. Diuji: CONFIRMED + cancel 409, atau CANCELLED + `PAID_AFTER_CANCEL` |
| Ledger (BR-PAY-18) | `paymentSummary` dihitung ulang oleh `ledger.ts`; identitas dicek schema. Fakta pembayaran tidak menaikkan versi booking (bukan perubahan status) |
| Resolve kasus | Optimistic lock `expectedVersion`; flag booking dibersihkan hanya bila tidak ada kasus OPEN lain |

## 4. Konfigurasi

`apps/api/.env` (lokal, gitignored; `.env.example` hanya placeholder):

| Variabel | Wajib | Catatan |
| --- | --- | --- |
| `MIDTRANS_ENV` | ya | Hanya `sandbox` |
| `MIDTRANS_MERCHANT_ID`, `MIDTRANS_SERVER_KEY`, `MIDTRANS_SIGNATURE_SECRET_KEY` | bersama | Server key harus prefix `SB-Mid-server-`. Kosong semua → endpoint pembayaran 503 |
| `MIDTRANS_CLIENT_KEY` | untuk client | Public config, dikirim di respons checkout |
| `PAYMENT_FINISH_REDIRECT_URL` | opsional | Redirect UX saja |

Dashboard sandbox: Payment Notification URL → `https://<tunnel>/api/v1/webhooks/midtrans`;
metode pembayaran diatur di dashboard (rekomendasi: VA + QRIS, kartu ditunda). Biaya gateway
ditanggung PO (asumsi rekomendasi; tidak memengaruhi nominal invoice).

## 5. Keputusan & risiko terbuka

- **Signature key:** dokumentasi Midtrans standar memakai Server Key untuk signature; arsitektur
  memisahkan `MIDTRANS_SIGNATURE_SECRET_KEY`. Jika uji sandbox E2E menolak notifikasi asli (401),
  isi `MIDTRANS_SIGNATURE_SECRET_KEY` dengan nilai Server Key — tanpa perubahan kode.
- Refund/chargeback, pembatalan setelah DP, dan penyelesaian dana unapplied menunggu DEC-06.
- Scheduler untuk `jobs/expire-holds` dan `jobs/reconcile-payments` belum diputuskan (deploy).
- Rekomendasi D7, biaya gateway PO, dan VA+QRIS dipakai karena belum ada keputusan eksplisit.
