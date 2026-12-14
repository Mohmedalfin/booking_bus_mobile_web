# PH-06B-2 — Pembayaran manual (unggah bukti transfer)

| Item   | Nilai                                                                 |
| ------ | --------------------------------------------------------------------- |
| Rujukan | DEC-15, BR-PAY-16/17/20–24, BR-ST-11, laporan F-06                    |
| Status | Backend PASS; integrasi client NOT_RUN. Storage emulator/cloud NOT_RUN |

## Konfigurasi

| Env | Default | Arti |
| --- | --- | --- |
| `PAYMENT_METHOD` | `manual` | `gateway` mengaktifkan kembali Midtrans sandbox (PH-05). Jalur yang non-aktif menjawab 409 `PAYMENT_METHOD_DISABLED`. |
| `PROOF_STORAGE_BUCKET` | kosong | Bucket **privat**; kosong → unggah 503 `PROVIDER_UNAVAILABLE`. |
| `MANUAL_PROOF_GRACE_MINUTES` | `0` | Perpanjangan hold DP saat bukti diunggah (maks. sampai `now + grace`). Nilai produksi ditetapkan PO. |

## Alur dan aturan

1. Customer pemilik booking: `POST /bookings/:id/invoices/:kind/proofs` (multipart: `file`, `amount`, `senderName?`).
   Invoice harus OPEN; DP: booking AWAITING_DP dan hold ≥ 1 menit; saldo: CONFIRMED/IN_PROGRESS.
   `amount` harus sama persis dengan invoice (422 `PROOF_AMOUNT_MISMATCH`).
2. File: JPG/PNG/PDF, ≤ 5 MB. Tipe ditentukan dari magic bytes dan harus cocok dengan yang dideklarasikan
   (422 `UNSUPPORTED_FILE_TYPE`, 413 `FILE_TOO_LARGE`). SHA-256 disimpan. File ditulis sebelum transaksi dan dihapus bila transaksi gagal.
3. Satu bukti PENDING_REVIEW per invoice (409 `PROOF_ALREADY_PENDING`), maksimum 3 unggahan (409 `PROOF_LIMIT_REACHED`).
4. Admin: `GET /admin/payment-proofs?status=`, `GET /admin/payment-proofs/:id/file` (stream, `no-store`, `nosniff`,
   `attachment`; tanpa signed URL), `POST .../approve {expectedVersion, verifiedAmount}`,
   `POST .../reject {expectedVersion, note}` (catatan wajib).
5. Approve satu transaksi: receipt `manual_{proofId}` (`MANUAL_TRANSFER`) + invoice PAID + efek DP/pelunasan seperti gateway.
   Terlambat / batal / duplikat / kedaluwarsa → receipt tanpa alokasi + kasus rekonsiliasi; armada tidak diambil kembali
   dan booking terminal tidak dihidupkan. Approve ulang → 409 `PROOF_NOT_PENDING`; versi basi → 409.
6. Customer: `GET /bookings/:id/proofs` (milik sendiri, termasuk catatan penolakan; milik orang lain → 404).
7. DTO booking: `displayStatus` ∈ Pending / DP Dibayar / Lunas / Selesai / Dibatalkan / Kedaluwarsa; status internal tidak berubah.

## Uji (emulator Auth+Firestore, byte store in-memory)

`tests/emulator/manual-payments.test.ts` (12): flag gateway 409; unggah valid + privasi + IDOR; PNG/PDF diterima, tipe salah/spoof/oversize ditolak;
nominal harus sama + satu pending; approve DP lengkap + single-shot; race dua admin; nominal beda → reject → unggah ulang; batas 3 unggahan;
hold diperpanjang hanya sampai grace lalu lepas dan approve terlambat direkonsiliasi; cancel vs approve; pelunasan; daftar admin + RBAC.
Unit: `tests/unit/manual-payment.test.ts` (magic bytes, `displayStatus`).

## Batas dan risiko

- Cloud Storage nyata belum diuji; `storage.rules` deny-all (akses hanya lewat Admin SDK API). Deploy rules/bucket butuh izin.
- Verifikasi bukti dilakukan manusia (admin) terhadap mutasi bank; sistem tidak membuktikan keaslian gambar.
