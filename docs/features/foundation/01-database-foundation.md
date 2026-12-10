# 01 — Database Foundation

## Mahendra Booking | Firestore — prasyarat skenario database

| Atribut     | Keterangan                                                                         |
| ----------- | ---------------------------------------------------------------------------------- |
| Document ID | MB-FS-FOUNDATION-01                                                                |
| Versi       | 0.3.1 — menggantikan desain SQL 0.2.0                                              |
| Status      | Konsep disinkronkan; rancangan fisik DISETUJUI di `database-design.md`; implementation plan BELUM DIBUAT |
| Fase        | PH-01                                                                              |
| Tanggal     | 9 Desember 2026                                                                    |
| Referensi   | Business Rules 02 dan Architecture 03 v0.3.1                                       |

## 1. Scope dan batas

Firestore adalah database utama transaksi; Firebase Auth adalah sumber identitas.
Tidak menggunakan PostgreSQL, Prisma, FK/check SQL, exclusion constraint atau advisory
lock sebagai target implementasi baru. Express server mengoordinasikan semua mutasi.
Dokumen ini menentukan kontrak/gate sebelum skenario database, bukan schema final,
nama collection/path/index final atau instruksi menjalankan migration.

Scaffold Prisma/PostgreSQL/Compose lama sudah dihapus dari source atas persetujuan
developer (roadmap §7 "Pensiun PostgreSQL/Prisma"); tidak ada database SQL yang pernah
dibuat. Firestore cloud dev terverifikasi kosong sebelum skema. Tidak menghapus
Firebase project atau data existing berdasarkan revisi ini.

## 2. Data dan keputusan wajib sebelum desain fisik

Identitas UID/profil, master/policy tarif, snapshot booking/quote, jadwal hold/alokasi/
maintenance, invoice/attempt/receipt/allocation, event dedup/reconciliation/refund,
audit/history/idempotency dan metadata export harus dipetakan satu kali.
Tidak perlu port SQL 25 tabel menjadi 25 collection. P1 dipisahkan.
Keputusan berikut wajib dijelaskan pada skenario:

- ID/reference dan uniqueness dokumen, termasuk request yang datang bersamaan.
- Otoritas role UID, bootstrap profil yang idempoten, tanpa menyimpan password.
- Interval/query/index untuk availability dan kalender bulanan, batas read/write.
- Dokumen guard per bus yang selalu dibaca/ditulis seluruh writer availability.
- Exact rupiah, Timestamp UTC, API uang string desimal dan konversi WIB.
- Histori/audit immutable, validasi relasi/orphan di service dan data versioning.
- Dedup event/receipt bahkan bila event key berbeda untuk provider transaction sama.
- Pending attempt tunggal secara transaksional, bukan partial index SQL.
- Paginasi/cursor dan strategi dataset ekspor konsisten untuk seluruh hasil filter.
- Transaction retries/limits, contention, deadline/expiry, cleanup dan overrun.
- Rules API-only, IAM Admin SDK, test isolation dan backup/restore/data cutover.

## 3. Skenario wajib

1. Dua booking baru pada bus/interval sama ketika belum ada slot: maksimal satu hold
   dan invoice aktif; pembuktian tidak cukup membaca hasil query kosong.
2. Bus berbeda atau interval bertemu tanpa buffer boleh dialokasikan; interval
   overlap/maintenance ditolak; buffer dan lintas WIB diuji.
3. Semua writer membaca/menulis guard per bus yang sama; callback konfirmasi,
   cancel, expiry, master eligibility dan maintenance tidak bypass.
4. Gagal setelah tahap validasi menghasilkan rollback tanpa artefak aktif parsial.
   Firestore transaction callback dapat retry; network/charge/file tidak di callback.
5. Hold expired diabaikan untuk read, diselesaikan konsisten saat write; job terlambat
   dan TTL tidak memberi hak ekstra atau menghapus fakta uang.
6. Payment sukses setelah expiry/release menyimpan dana untuk reconciliation tanpa
   menghidupkan booking; cancellation versus callback menghasilkan satu lifecycle sah.
7. Nilai uang/dedup/references tidak bergantung pada SQL features yang tidak tersedia.
8. Security Rules menolak semua akses langsung bisnis mobile/web; Admin SDK API
   tetap diuji role/ownership dan IAM secara terpisah.

## 4. Environment dan plan implementasi berikutnya

Inventaris project Firebase existing, region, akun berizin, Auth provider dan billing
tanpa menampilkan credential. Emulator dev/test memakai project demo/host eksplisit;
harness menolak fallback project production. Project staging dan merchant sandbox
terpisah dari production. Jangan menjalankan import/deploy rules/index tanpa target
project dan izin yang jelas. Backup/restore dan mapping UID wajib bila ada data real.

Plan harus menyebut file schema/validator/rules/index/emulator config yang akan dibuat,
SDK versions, query strategy, golden fixtures dan biaya/limits test. Tidak menyediakan
perintah siap eksekusi yang dapat menulis ke layanan nyata pada tahap konsep.
Fixture nominal tarif/DP/hold sintetis diberi label test, bukan kebijakan PO. Hitungan hari mengikuti CALENDAR_WIB dan contoh wajib BR §7.2; tidak membuat mode alternatif pada fixture baseline.

## 5. Acceptance criteria baru (semua NOT_RUN)

ID DB-AC dipertahankan; maknanya direvisi dari SQL ke Firestore, hasil lama tidak diwariskan.
| ID | Bukti minimum |
| --- | --- |
| DB-AC-01 | Setup ulang emulator dari config/rules/index/fixture versioned yang disetujui; physical model cocok kontrak |
| DB-AC-02 | Firestore adapter read/transaksi pada project target benar; tidak ada client Prisma aktif paralel |
| DB-AC-03 | Fixture/provision dua kali idempoten; UID/role valid dan tanpa credential nyata |
| DB-AC-04 | Invalid reference/amount/state/owner dan duplikat ditolak; histori terlindungi |
| DB-AC-05 | Overlap bus sama/maintenance ditolak; unit berbeda dan interval bersentuhan sah |
| DB-AC-06 | Dua proses/customer submit bersamaan termasuk query awal kosong: maksimal satu hold; ulang di staging Firestore |
| DB-AC-07 | Shared guard, retry/rollback/timeout dan writer maintenance/expiry/cancel/payment tidak bypass |
| DB-AC-08 | Dedup merchant/event/receipt/idempotency, pending attempt tunggal dan uang exact |
| DB-AC-09 | WIB/Timestamp, shape slot, buffer/expiry boundary dan late callback konsisten |
| DB-AC-10 | Test target guard, Rules direct access denied, IAM/credential isolation dan restore terisolasi bila relevan |
| DB-AC-11 | Review model/rules/index versioned berikutnya tidak menghilangkan guard/dedup atau membuka akses; tanpa destructive change |

Emulator bukan bukti perilaku production identik; uji contention staging nyata tetap
gate AC-03. Operasi sandbox provider diuji pada payment feature. Kelulusan schema
validator saja tidak membuktikan anti double booking atau keamanan.
