# AGENTS.md — Mahendra Booking

Instruksi repository untuk AI coding agent. Berlaku pada seluruh project; instruksi folder yang lebih spesifik boleh memperinci, bukan melanggar kontrak global. Versi 0.3.1 — sinkron dengan konsep Firebase/gateway yang disetujui developer.

## 1. Mission & scope

Bangun functional MVP penyewaan bus charter satu PO: Customer Android dan Administrator Web dengan satu backend dan sumber data tepercaya. Unit reservasi adalah bus dalam interval waktu, bukan kursi. P0 wajib; P1 hanya jika P0 stabil dan disetujui. Jangan memperluas scope, menebak kebijakan PO, atau menganggap desain usulan sebagai implementasi existing.

## 2. Source of truth & context budget

| Sumber                                   | Baca ketika membutuhkan                                     |
| ---------------------------------------- | ----------------------------------------------------------- |
| `docs/00-project-overview.md`            | Tujuan, scope, aktor, batas MVP                             |
| `docs/01-product-requirements.md`        | Modul Mxx, FR/AC, menu CU/AD, prioritas dan DEC             |
| `docs/02-business-rules.md`              | BR, status, aturan domain, keputusan bisnis                 |
| `docs/03-system-architecture.md`         | Stack, schema/ERD, transaksi, API, security dan environment |
| `docs/04-development-roadmap.md`         | Fase PH-00–08, dependensi, approval, bukti dan DoD          |
| `docs/features/{shared,customer,admin}/` | Spesifikasi fitur yang sedang dikerjakan (dibuat per fase)  |

- Mulai dengan fase aktif, scope task, status Git dan referensi FR/BR/AC/DEC yang relevan. Baca bagian yang diperlukan beserta dependensi lintas modul; jangan load semua dokumen, skill, atau histori chat secara rutin. Untuk PH-00, review seluruh baseline master secara bertahap sebelum persetujuan.
- Inventaris file dengan `rg --files` / pencarian terarah, lalu baca range dan call sites yang relevan; gunakan alternatif setara bila tool tidak tersedia. Periksa implementasi existing sebelum membuat file, endpoint, komponen atau utility baru.
- Hindari membaca `node_modules`, generated code, build output, binary dan log penuh tanpa kebutuhan. Filter output dan ambil error pertama, stack trace relevan serta ringkasan test. Perluas pencarian jika bukti belum cukup; jangan memangkas bukti kritis untuk menghemat token.
- Gunakan skema/migration dan kontrak API aktual untuk fakta teknis existing, master docs aktif v0.3.1 untuk target. Arsip v0.1.0 bukan baseline paralel. Jika kontradiksi, spec belum tersedia, atau DEC belum disetujui, tandai blocker pada pekerjaan terkait; minta keputusan, jangan mengarang default.
- Pakai satu sumber untuk tiap kontrak domain; feature spec role hanya merujuk aturan bersama. Jangan mengulang seluruh isi PRD atau skill dalam plan, output, maupun dokumentasi fitur.

## 3. Skill routing — load on demand

Gunakan skill terpasang yang sesuai; cek nama/isi `SKILL.md` lokal sebelum pemakaian. Jangan download ulang, menjalankan script asing, atau load kelima skill sekaligus hanya karena tersedia.

| Skill                              | Trigger                                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------------------------- |
| `karpathy-guidelines`              | Perubahan kode: asumsi eksplisit, solusi sederhana, perubahan terarah, hasil terukur          |
| `caveman`                          | Komunikasi rutin dan ringkasan; tetap jelas untuk risiko, security, keputusan, dan bukti test |
| `frontend-design`                  | Implementasi/redesign atau review visual UI web/mobile sesuai relevansi                       |
| `supabase-postgres-best-practices` | Desain SQL, Prisma migration, query, index, constraint, locking dan concurrency PostgreSQL    |
| `verification-before-completion`   | Sebelum menyatakan bug fixed, task selesai atau fase siap direview                            |

Skill publik adalah panduan pendukung, bukan izin mengubah scope/stack/aturan bisnis. Jika skill bertentangan dengan kontrak project yang disetujui, ikuti kontrak tersebut; laporkan konflik. Jika skill tidak tersedia, laporkan dan terapkan standar project, jangan klaim telah menggunakannya.

## 4. Execution & approval gates

1. Identifikasi fase dan pekerjaan yang disetujui. PH-00 adalah pemeriksaan read-only existing dan keputusan retain/refactor/rebuild; tidak boleh langsung migration atau coding. Jangan menganggap Firebase kosong atau frontend-only tanpa bukti.
2. Review/buat feature spec fase aktif: scope, referensi FR/BR/DEC, flow, data, API/authorization, UI, validation/error dan AC. Shared contract didefinisikan sekali.
3. Ajukan implementation plan singkat: file/modul terdampak, perubahan schema/API, dependensi, risiko, acceptance/test. Tunggu approval eksplisit developer sebelum perubahan kode/migration. Approval untuk satu fase tidak otomatis mengizinkan fase berikutnya.
4. Eksekusi sesuai plan dengan urutan **backend-first** (keputusan developer 10 Des 2026): setiap modul diselesaikan di backend lengkap dengan kontrak API terdokumentasi dan uji API nyata (emulator Auth/Firestore, token asli); integrasi Admin Web dan Flutter dikerjakan setelah seluruh backend P0 selesai, terhadap kontrak yang sama. Status fase backend dilaporkan sebagai "backend PASS, integrasi client NOT_RUN" sampai klien teruji. Pekerjaan terbatas pada scope yang disetujui; bila perubahan material diperlukan, hentikan bagian terdampak dan ajukan revisi plan.
5. Audit diff, jalankan pengujian, catat bukti/status dan minta review developer. Commit setelah review/izin; jangan push/deploy/mengubah remote tanpa izin. Lanjut fase hanya setelah gate lulus dan persetujuan lanjut.

## 5. Engineering standards

- Ikuti arsitektur 03 yang disetujui. Baseline target disetujui: Flutter/Dart, React/Vite/TypeScript, Express/TypeScript, Firebase Authentication dan Cloud Firestore utama, Midtrans sandbox; modular monolith. SDK/config Firebase dan adapter API Firestore telah disiapkan; source Prisma/PostgreSQL tersisa sebagai legacy, bukan runtime aktif. Verifikasi versi dan struktur existing saat PH-00; jangan mengganti stack atau menambah dependency tanpa alasan dan approval yang sesuai.
- Backend: route/middleware → controller (HTTP) → service (use case dan transaksi) → repository bila diperlukan. Gunakan shared validation, error handler, auth dan API conventions. Jangan membuat repository generik atau business service berbeda untuk Customer/Admin.
- Gunakan nama deskriptif, typing yang tepat, fungsi terfokus, early return dan pemisahan concern. Hindari `any` tanpa alasan, magic values, dead code, duplikasi, abstraction prematur dan refactor di luar scope. Komentar menjelaskan alasan/invariant, bukan mengulang kode.
- Prioritaskan reuse existing component, widget, hook, service dan utility. Buat abstraction hanya untuk kebutuhan nyata; jaga kompatibilitas kontrak lama yang masih digunakan. Jangan hardcode URL, secret, nominal, role, status atau data transaksi. Gunakan konfigurasi/konstanta/schema domain yang sah.
- Periksa `git status` sebelum edit dan `git diff` sebelum review. Pertahankan perubahan user yang tidak terkait; jangan reset, force checkout, menghapus file atau melakukan formatting massal tanpa izin. Gunakan lockfile dan formatter/linter project.

## 6. UI/UX — avoid AI-slop

- Gunakan design system dan pola existing yang layak sebagai referensi. Admin mengutamakan tabel, form, filter, keterbacaan dan efisiensi operasional; mobile mengutamakan flow booking, navigasi jelas dan touch target yang nyaman.
- Utamakan hierarki informasi, typography, spacing, warna, icon dan komponen konsisten; hindari card bertumpuk, icon berbungkus tanpa fungsi, gradient/dekorasi berlebihan, whitespace mubazir, dan copy generik. Jangan redesign halaman lain di luar scope.
- Sediakan loading, empty, error, retry, disabled/pending dan success state yang relevan. Validasi form, aksesibilitas, fokus, kontras, responsive layout dan konsistensi status. Gunakan data backend; mock/fixture hanya pada dev/test atau prototype berlabel, bukan bukti integrasi.
- Client tidak menetapkan harga final, saldo, role, eligibility atau status transaksi. Cegah submit ganda di UI, namun server tetap wajib memvalidasi dan menjamin idempotensi.

## 7. Database, business integrity & security

- Kontrak data terpusat pada dokumen 03; skenario collection/query/index/rules dirancang dalam foundation 01. Review project/data existing sebelum perubahan. Firestore tidak memiliki FK/check/unique SQL otomatis; validasi referensi, dedup dan atomicity wajib pada service/transaksi. Jangan import/delete/reset/deploy Rules/index atau operasi production tanpa plan, approval dan backup/restore sesuai risiko.
- Booking, scheduling, invoice/payment dan ledger mengikuti BR dan protokol Firestore Transaction arsitektur §5. Semua writer membaca/menulis guard bersama per bus agar dua create saat query jadwal kosong tetap berkontensi. Jangan check-then-write atau mengandalkan in-memory lock/SQL exclusion. Submit menciptakan booking, snapshot harga, hold dan invoice DP atomik; expiry memakai waktu server tepercaya. HTTP gateway/file/email di luar callback transaksi yang dapat retry. Harga berasal dari tarif×hari+biaya, bukan approval penawaran admin.
- Verifikasi bukti pembayaran di server; redirect client bukan bukti sukses. Dedup callback/receipt, jaga saldo dan histori; pembayaran terlambat atau anomali direkonsiliasi tanpa mengambil kembali armada atau menghidupkan booking terminal. Jangan mengubah aturan DP/hold/refund tanpa DEC sah.
- Terapkan RBAC, ownership, input validation, parameterized queries, session lifecycle dan audit server-side; jangan log token, password, credential, PII atau payload sensitif. `.env.example` berisi placeholder; pisahkan dev/test/staging dari production. Midtrans sandbox saja sampai persetujuan live. Notifikasi P1 setelah commit; GPS P1 dengan consent dan sesi terbatas.

## 8. Testing & definition of done

- Jalankan lint, typecheck/analyze, unit test, integration dan build yang relevan. Gunakan test terarah dahulu, lalu regresi area terdampak dan gate fase; jangan menjalankan seluruh suite berulang tanpa kebutuhan. Jangan skip atau melemahkan test agar terlihat lulus.
- Uji jalur sukses dan negatif: validasi, ownership/RBAC, konflik status, persistensi dan UI states. Untuk scheduling/payment, wajib uji Firestore emulator terisolasi dan staging nyata, concurrent submit/maintenance, rollback, expiry, duplikat/out-of-order callback, late payment dan race cancel/payment sesuai AC. Mock tidak menggantikan bukti sandbox atau database nyata yang diwajibkan.
- Gunakan hasil terbaru dari perintah aktual setelah perubahan terakhir. Catat ID AC, perintah, environment dan hasil `PASS`, `FAIL`, `BLOCKED`, atau `NOT_RUN`. Jangan menyebut selesai jika gate belum lulus. Sebutkan blocker, limitasi, test yang tidak dijalankan dan alasannya; tidak memalsukan output.

## 9. Output & handover

Gunakan bahasa Indonesia yang ringkas dan teknis; identifier kode tetap mengikuti konvensi project. Hindari narasi setiap langkah, penyalinan diff panjang, dan klaim generik. Jangan memadatkan security warning atau keputusan material sampai ambigu. Pada akhir task, laporkan format berikut (isi hanya yang relevan):

- **Scope:** PH / FR / BR / AC, perubahan yang dikerjakan dan keputusan yang disetujui.
- **Changes:** file utama dan alasan; perubahan schema/API/dependency bila ada.
- **Verification:** perintah dan hasil nyata, termasuk test gagal/belum dijalankan.
- **Blockers / decisions:** konflik, asumsi, approval/DEC pending, risiko tersisa.
- **Next:** satu tindakan berikutnya dan status fase sesuai roadmap; commit SHA jika ada.

Simpan catatan fase singkat sesuai roadmap §7 dan update dokumen pemilik bila kontrak berubah dengan approval. Saat pergantian chat/fase, gunakan catatan tersebut sebagai handover; tidak perlu membawa seluruh histori. Dokumen ini bukan persetujuan coding, perubahan database, deployment, ataupun keputusan bisnis client.
