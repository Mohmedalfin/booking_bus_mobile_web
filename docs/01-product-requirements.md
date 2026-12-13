# 01 — Product Requirements Document

## Mahendra Booking | Konsep Firebase dan Payment Gateway

| Atribut   | Keterangan                                                                                 |
| --------- | ------------------------------------------------------------------------------------------ |
| Versi     | 0.3.1 — pengganti baseline 0.2.0                                                           |
| Status    | Konsep dan scope teknis disetujui developer; policy PO pending; implementasi fitur NOT_RUN |
| Tanggal   | 9 Desember 2026                                                                            |
| Referensi | Overview 00, Business Rules 02, Architecture 03, Roadmap 04                                |
| Aktor     | CUSTOMER pada Flutter Android; ADMIN pada React web                                        |

## 1. Keputusan produk

Charter satu PO, satu bus per booking UI P0. Firestore menjadi satu-satunya sumber
data bisnis; Firebase Auth mengelola identitas. Express melakukan validasi dan mutasi
kritis. Midtrans Snap sandbox mengelola DP dan pelunasan. PostgreSQL/Prisma bukan
target baru; scaffold existing belum diadaptasi dan tidak membuktikan integrasi Firebase.

Booking baru langsung memperoleh hold dan invoice DP melalui transaksi server.
Harga dihitung server dari tarif harian, jumlah hari dan biaya tambahan. Tidak ada
approval penawaran/revisi admin sebelum checkout. Data yang telah di-submit tidak
diedit diam-diam; perubahan kebutuhan memakai pembatalan sah dan booking baru.
Pembayaran manual/upload bukti OFF; admin memonitor dan merekonsiliasi exception.

## 2. Modul dan prioritas

M01 auth, M02 customer, M03 fleet, M04 catalog, M05 booking, M06 scheduling,
M07 payment, M11 security dan M12 integrasi mobile adalah P0.
M09 rekap/ekspor PDF/Excel dan invoice PDF adalah P0; grafik/utilisasi lanjutan P1.
M08 notifikasi satu kanal dan M10 GPS foreground P1, tetap conditional.
Enam kebutuhan penelitian dipenuhi dengan gateway menggantikan verifikasi transfer
manual rutin. Tidak ada pembayaran production atau cakupan multi-PO/per-kursi.

## 3. Otorisasi

| Resource/aksi          | Customer                                     | Admin                                          | Lapisan tepercaya                                 |
| ---------------------- | -------------------------------------------- | ---------------------------------------------- | ------------------------------------------------- |
| Registrasi/login/reset | Firebase Auth                                | Firebase Auth; akun diprovision                | Firebase Auth + profil UID terkontrol             |
| Profil                 | Milik sendiri, field allowlist               | Profil sendiri dan lookup customer sesuai izin | API                                               |
| Master aktif           | Baca katalog                                 | CRUD dan nonaktif/publikasi                    | API + schedule guard saat memengaruhi eligibility |
| Quote/submit           | Milik sendiri                                | Monitoring                                     | API menentukan harga/hold/invoice                 |
| Kalender               | Hasil availability tanpa PII orang lain      | Kalender bulanan seluruh bus dan maintenance   | API, sumber jadwal tunggal                        |
| Pembayaran             | Checkout invoice sendiri, status/invoice PDF | Monitoring dan reconciliation                  | Hanya gateway terverifikasi membuat dana sukses   |
| Laporan global/ekspor  | Tidak diizinkan                              | PDF/Excel sesuai filter                        | API, dataset konsisten                            |
| Role/audit             | Tidak dapat menulis role/audit               | Tidak ada generic edit role atau histori       | Provisioning/service terkontrol                   |
| Firestore langsung     | Ditolak pada data bisnis                     | Ditolak pada data bisnis                       | Admin SDK dengan IAM dan authorization sendiri    |
| Lokasi P1              | Booking aktif milik sendiri                  | Perjalanan aktif dan sesi sah                  | API/scoped sender                                 |

Route guard frontend bukan boundary keamanan. Owner UID berasal dari ID token
yang telah diverifikasi; body/URL bukan bukti ownership. Firebase Security Rules
dan API guards diuji terpisah karena Admin SDK melewati Rules.

## 4. Area customer dan admin

### 4.1 Customer

Navigasi: Beranda, Booking Saya, Profil. Pembayaran dan invoice dari detail booking.
| ID | Area | Layar/aksi inti | Modul | Prioritas |
| --- | --- | --- | --- | --- |
| CU-01 | Akun | Login, daftar, lupa password, logout | M01 | P0 |
| CU-02 | Beranda | Kategori, paket aktif, akses pencarian/booking, ringkasan layanan | M04 | P0 |
| CU-03 | Profil | Lihat/ubah nama, kontak, instansi, alamat | M02 | P0 |
| CU-04 | Kategori & Paket | Daftar/detail kategori, paket, tarif dasar, deskripsi | M04 | P0 |
| CU-05 | Armada | Daftar/detail bus, kapasitas, fasilitas, foto, hasil cek jadwal | M03/M06 | P0 |
| CU-06 | Form Booking | Kontak, kategori/paket, periode, penjemputan, tujuan, peserta, unit dan catatan | M05/M06 | P0 |
| CU-07 | Ringkasan & Pengajuan | Review input, estimasi bila ada, kirim, harga server, kode booking, hold dan invoice DP | M05 | P0 |
| CU-08 | Pembayaran | Detail tagihan, DP/pelunasan, checkout gateway DP/pelunasan, invoice PDF dan riwayat | M07 | P0 |
| CU-09 | Booking Saya | Daftar/detail, status, riwayat, invoice dan pembatalan sesuai kebijakan | M05/M07 | P0 |
| CU-10 | Notifikasi | Informasi status booking, pembayaran, jadwal; akses pesan terkait jika tersedia | M08 | P1 |
| CU-11 | Tracking | Peta unit teralokasi, timestamp dan status kesegaran | M10 | P1 |

### 4.2 Admin

| ID    | Menu              | Subfitur                                                                                                            | Modul            | Prioritas              |
| ----- | ----------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------- |
| AD-01 | Login             | Autentikasi admin, logout                                                                                           | M01              | P0                     |
| AD-02 | Dashboard         | Total booking, customer, armada operasional, paket, ringkasan pembayaran                                            | M09              | P0; grafik P1          |
| AD-03 | Booking           | Daftar, pencarian/filter status, detail, monitoring Pending/DP/Lunas, histori, exception, perjalanan dan pembatalan | M05/M06          | P0                     |
| AD-04 | Armada            | Daftar/detail, tambah, edit, fasilitas, kapasitas, foto, status/nonaktif                                            | M03              | P0                     |
| AD-05 | Kategori & Paket  | CRUD, kategori paket, tarif dasar, publikasi/nonaktif                                                               | M04              | P0                     |
| AD-06 | Customer          | Daftar, pencarian, detail profil dan booking terkait                                                                | M02              | P0                     |
| AD-07 | Jadwal Armada     | Kalender bulanan per bus, hold, alokasi, tersedia dan maintenance                                                   | M06              | P0                     |
| AD-08 | Pembayaran        | Tagihan, transaksi, status DP/lunas, saldo, rekonsiliasi, tanpa override sukses gateway; manual OFF                 | M07              | P0                     |
| AD-09 | Laporan           | Rekap booking/penerimaan, ekspor PDF/Excel; grafik/utilisasi lanjutan P1                                            | M09              | P0 rekap / P1 lanjutan |
| AD-10 | Tracking          | Peta perjalanan aktif, timestamp, sesi lokasi terbatas                                                              | M10              | P1                     |
| AD-11 | Profil/Pengaturan | Profil admin; kebijakan yang diizinkan dan sudah disetujui                                                          | M01/M11, M05–M07 | P0 dasar               |

Kalender harus memiliki navigasi bulan dan filter bus/status; list alternatif
menjaga aksesibilitas. Invoice PDF tersedia pada booking milik owner/admin.
Status Pending, DP Dibayar, Lunas, Selesai dan Dibatalkan ditampilkan sebagai
ringkasan, tetapi detail membedakan lifecycle booking dan payment summary.

## 5. Functional requirements dan traceability

ID FR/AC existing dipertahankan untuk traceability; deskripsi yang berubah adalah
revisi kontrak, bukan klaim kompatibilitas perilaku 0.2.0.
| ID | Prioritas | Kebutuhan | ID uji |
| --- | --- | --- | --- |
| FR-M01-01 | P0 | Registrasi CUSTOMER melalui Firebase Auth dan provisioning profil idempoten; role publik tidak dapat dipilih | AC-M01-01 |
| FR-M01-02 | P0 | Login Firebase Auth; API verifikasi ID token, role dan akun aktif | AC-M01-02 |
| FR-M01-03 | P0 | Logout, token refresh dan revocation memakai Firebase Auth; tanpa sesi/password paralel | AC-M01-03 |
| FR-M01-04 | P0 | Reset password memakai Firebase Auth dengan respons dan redirect aman | AC-M01-04 |
| FR-M01-05 | P0 | Role dan ownership enforced di server | AC-M01-05 |
| FR-M02-01 | P0 | Baca dan edit profil sendiri (nama, kontak, instansi, alamat bila relevan) | AC-M02-01 |
| FR-M02-02 | P0 | Validasi kontak dan field wajib | AC-M02-02 |
| FR-M02-03 | P0 | Admin daftar, cari dan detail customer dengan booking terkait | AC-M02-03 |
| FR-M02-04 | P0 | Lindungi data historis | AC-M02-04 |
| FR-M03-01 | P0 | Admin tambah, ubah, lihat unit bus dengan kode unik, nama/tipe, kapasitas, fasilitas, foto, status | AC-M03-01 |
| FR-M03-02 | P0 | Pengelolaan fasilitas dan foto katalog | AC-M03-02 |
| FR-M03-03 | P0 | Status operasional dan nonaktif | AC-M03-03 |
| FR-M03-04 | P0 | Customer melihat katalog sesuai publikasi/status yang diizinkan | AC-M03-04 |
| FR-M03-05 | P0 | Pertahankan histori armada | AC-M03-05 |
| FR-M04-01 | P0 | Admin kelola kategori layanan (study tour, ziarah, city tour, dan kategori PO yang disetujui) | AC-M04-01 |
| FR-M04-02 | P0 | Admin kelola paket/kategori, tarif harian dan biaya tambahan bernama; policy satuan jelas | AC-M04-02 |
| FR-M04-03 | P0 | Customer browse, cari dan lihat detail paket | AC-M04-03 |
| FR-M04-04 | P0 | Riwayat harga tidak berubah saat master diubah | AC-M04-04 |
| FR-M05-01 | P0 | Isi charter satu bus: kontak, periode berangkat–pulang, peserta, jemput, tujuan dan paket | AC-M05-01 |
| FR-M05-02 | P0 | Quote harga server, persetujuan customer dan submit atomik AWAITING_DP dengan hold/invoice | AC-M05-02 |
| FR-M05-03 | P0 | Daftar dan detail booking menurut ownership | AC-M05-03 |
| FR-M05-04 | P0 | Admin monitor/detail dan tangani exception/cancel sah; approval harga per booking tidak aktif | AC-M05-04 |
| FR-M05-05 | P0 | Snapshot harga final server, hold dan invoice DP dibuat bersama submit; bukan penawaran admin | AC-M05-05 |
| FR-M05-06 | P0 | Tampilkan rincian harga, paymentSummary, bookingStatus, deadline dan histori terpisah | AC-M05-06 |
| FR-M05-07 | P0 | Konfirmasi booking berdasarkan pembayaran terverifikasi | AC-M05-07 |
| FR-M05-08 | P0 | Admin mulai dan selesaikan perjalanan | AC-M05-08 |
| FR-M05-09 | P0 | Pembatalan sesuai kebijakan dan histori | AC-M05-09 |
| FR-M06-01 | P0 | Cek ketersediaan berdasar interval, kapasitas, status dan blok | AC-M06-01 |
| FR-M06-02 | P0 | Reservasi sementara dengan expiry | AC-M06-02 |
| FR-M06-03 | P0 | Anti double booking melalui Firestore Transaction server dengan guard bersama per bus; uji paralel nyata | AC-M06-03 |
| FR-M06-04 | P0 | Kapasitas dan periode alokasi | AC-M06-04 |
| FR-M06-05 | P0 | Kalender bulanan per bus, lintas bulan WIB, legenda tersedia/hold/terbooking/perjalanan/maintenance | AC-M06-05 |
| FR-M06-06 | P0 | Admin membuat/mengakhiri blok operasional/maintenance | AC-M06-06 |
| FR-M06-07 | P0 | Pelepasan hold dan penanganan pembayaran terlambat | AC-M06-07 |
| FR-M07-01 | P0 | Invoice DP/saldo dari snapshot formula tarif×hari+biaya dan policy DP sah | AC-M07-01 |
| FR-M07-02 | P0 | Checkout DP dan pelunasan Midtrans Snap sandbox dibuat backend untuk invoice sah | AC-M07-02 |
| FR-M07-03 | P0 | Webhook/status gateway diverifikasi backend; redirect dan klaim client bukan bukti sukses | AC-M07-03 |
| FR-M07-04 | P0 | Idempotensi dan urutan event | AC-M07-04 |
| FR-M07-05 | P0 | Status dan ringkasan pembayaran terpisah dari booking | AC-M07-05 |
| FR-M07-06 | P0 | Penanganan transaksi gagal, pending, expiry dan retry | AC-M07-06 |
| FR-M07-07 | P0 | Rekonsiliasi admin dan riwayat transaksi | AC-M07-07 |
| FR-M07-08 | P0 | Pembayaran manual/upload bukti OFF; admin tidak dapat menetapkan sukses gateway; perubahan perlu approval terpisah | AC-M07-08 |
| FR-M07-09 | P0 | Pembatalan dengan dana masuk mengikuti kebijakan | AC-M07-09 |
| FR-M08-01 | P1 | Satu kanal eksternal yang disetujui: WhatsApp atau email | AC-M08-01 |
| FR-M08-02 | P1 | Trigger event booking, pembayaran dan pengingat jadwal | AC-M08-02 |
| FR-M08-03 | P1 | Pencatatan delivery dan retry terbatas | AC-M08-03 |
| FR-M08-04 | P1 | Privasi pesan dan akses informasi | AC-M08-04 |
| FR-M09-01 | P0 | Kartu ringkasan booking per status, customer, armada operasional dan paket aktif | AC-M09-01 |
| FR-M09-02 | P0 | Ringkasan pembayaran berhasil dan saldo tagihan | AC-M09-02 |
| FR-M09-03 | P0 | Rekap booking/penerimaan dengan filter periode/status dan angka aktual yang konsisten | AC-M09-03 |
| FR-M09-04 | P1 | Grafik tren booking/penerimaan dan distribusi status | AC-M09-04 |
| FR-M09-05 | P1 | Ringkasan utilisasi armada dengan filter periode lanjutan | AC-M09-05 |
| FR-M10-01 | P1 | Sesi pengiriman lokasi terbatas pada unit/perjalanan aktif | AC-M10-01 |
| FR-M10-02 | P1 | Terima koordinat nyata dari perangkat yang disetujui | AC-M10-02 |
| FR-M10-03 | P1 | Peta admin perjalanan aktif | AC-M10-03 |
| FR-M10-04 | P1 | Peta customer terkait booking aktif miliknya | AC-M10-04 |
| FR-M10-05 | P1 | Indikator tidak ada data dan stale | AC-M10-05 |
| FR-M11-01 | P0 | Firebase ID token, role/isActive dan ownership ditegakkan pada API; provisioning admin terkontrol | AC-M11-01 |
| FR-M11-02 | P0 | Validasi input, query aman, field update allowlist | AC-M11-02 |
| FR-M11-03 | P0 | Firebase Auth session/revocation, IAM server, Firestore Rules API-only deny direct client, HTTPS dan secret server-only | AC-M11-03 |
| FR-M11-04 | P0 | Audit trail aksi kritis | AC-M11-04 |
| FR-M11-05 | P0 | Atomicity Firestore, guard jadwal bersama, idempotensi, retry aman dan error stabil | AC-M11-05 |
| FR-M11-06 | P0 | Pagination, filter, query/index sesuai desain | AC-M11-06 |
| FR-M11-07 | P0 | Backup, retensi dan privacy | AC-M11-07 |
| FR-M12-01 | P0 | Seluruh customer P0 memakai satu API/Firestore dan Firebase Auth; tanpa client write transaksi langsung | AC-M12-01 |
| FR-M12-02 | P0 | State loading/error/empty dan validasi UX | AC-M12-02 |
| FR-M12-03 | P0 | Pengelolaan sesi dan konfigurasi environment | AC-M12-03 |
| FR-M12-04 | P0 | Android build uji dan handover | AC-M12-04 |
| FR-M12-05 | P0 | Integrasi P1 hanya jika modul disetujui | AC-M12-05 |
| FR-M09-06 | P0 | Ekspor seluruh hasil filter booking dan penerimaan ke PDF serta Excel .xlsx, angka/detail konsisten dan admin-only | AC-M09-06 |
| FR-M09-07 | P0 | Invoice PDF owner/admin dari snapshot; tagihan belum bayar dibedakan dari receipt paid | AC-M09-07 |

### 5.1 Perincian flow sukses

1. Customer login Firebase Auth; API memverifikasi ID token dan profil CUSTOMER aktif.
2. Customer memilih kategori/paket, periode, peserta dan bus dari availability.
3. Quote server menghitung tarifHarian × jumlahHari + biaya tambahan, DP, saldo
   serta menampilkan deadline/policy. Quote belum reservasi.
4. Customer menyetujui rincian dan submit dengan idempotency key dan versi quote.
   Server recheck harga dan jadwal. Transaksi menciptakan AWAITING_DP, snapshot,
   hold, invoice DP, histori dan idempotency result atomik.
5. Backend mereservasi attempt/ref stabil, lalu meminta checkout gateway di luar
   transaksi Firestore. Client membuka hosted checkout tanpa server secret.
6. Callback terverifikasi memproses receipt/allocation dan mengonfirmasi booking
   hanya bila hold sah. Customer melihat DP Dibayar; kalender menjadi terbooking.
7. Customer membayar invoice sisa; callback sah membuat summary Lunas.
8. Admin memulai/menyelesaikan perjalanan sesuai guard. Lunas sendiri tidak
   otomatis berarti berangkat atau selesai. Dokumen/laporan memakai fakta yang sama.

### 5.2 Jalur gagal dan UX

- Bus/paket nonaktif, kapasitas kurang, konflik interval atau maintenance: tolak
  submit tanpa efek parsial; customer refresh availability dan memilih ulang.
- PRICE_CHANGED/RESOURCE_CHANGED: rincian baru ditampilkan untuk konfirmasi;
  tidak membuat invoice atau charge otomatis.
- Policy hari/DP/hold belum sah: POLICY_NOT_CONFIGURED; tidak memakai fallback angka.
- Timeout/gagal koneksi: pending/retry aman; tidak menampilkan sukses palsu.
- Attempt gateway pending/unknown: gunakan reference sama dan lookup/reconciliation.
- Hold expired/cancel: tutup invoice lokal dan release sah. Dana terlambat menjadi
  exception; tidak merebut bus, menghidupkan booking atau menghilangkan uang.
- Webhook invalid/duplicate/out-of-order: reject/dedup, histori dan saldo tidak rusak.
- Owner/role salah: 401/403/404 sesuai kontrak tanpa PII transaksi lain.
- Ekspor tidak memiliki data: empty state atau file nol record dengan label jelas;
  tidak menyisipkan contoh transaksi. Retry, disabled/pending dan error tersedia.

### 5.3 Harga, kalender dan dokumen

Rule tunggal di BR-PRC-01–12: CALENDAR_WIB, tarif bus/driver/BBM, biaya PER_TRIP/PER_RENTAL_DAY dan snapshot; angka quote, invoice, checkout dan ekspor harus cocok.
Bus yang dipilih merujuk ID katalog aktual, bukan fallback dummy.
Kalender bulanan WIB memperlihatkan lintas tanggal/bulan, hold, alokasi dan
maintenance dari sumber yang sama; konflik juga diperiksa saat membuat blok.
Ekspor PDF/Excel mencakup seluruh filter dan menyebut asOf/timezone/basis tanggal;
bukan hanya halaman tabel aktif. Invoice belum dibayar tidak boleh dilabeli lunas.
Contoh wajib BR §7.2 mencakup lintas tengah malam, akhir tepat 00:00, biaya harian/per perjalanan, bus diganti, tarif berubah dan tampering. Tarif/mandatory fee belum lengkap menolak quote. Nominal contoh adalah fixture; detail ledger dimiliki Business Rules, bukan formula client.

## 6. Non-functional requirements

| ID     | Target                                                                                             |
| ------ | -------------------------------------------------------------------------------------------------- |
| NFR-01 | Firebase Auth, Rules deny direct business access, IAM, API role/owner, HTTPS, secret server-only   |
| NFR-02 | Firestore atomicity, guard bersama per bus, harga snapshot, dedup dana dan uji concurrency         |
| NFR-03 | Loading/empty/error/retry/pending, touch target, keyboard/focus, validasi dan UI responsive        |
| NFR-04 | API modular, satu client API per aplikasi, configuration/DTO terpusat; tidak ada DB bisnis paralel |
| NFR-05 | Query/index/pagination dan biaya read/write diukur pada dataset realistis; tidak mengklaim SLA     |
| NFR-06 | Retry terbatas, emulator terisolasi, staging sandbox, backup/restore dan health bounded            |
| NFR-07 | PII minimum, log redact, export privat, retensi disetujui sebelum production                       |
| NFR-08 | Android build uji dan browser admin; versi minimum dikunci setelah pemeriksaan toolchain           |

## 7. Acceptance criteria produk

Semua hasil implementasi 0.3.1 NOT_RUN. Screenshot/fixture saja bukan bukti integrasi.
| Gate | Requirement | Bukti wajib |
| --- | --- | --- |
| AC-01 | M01–05/M12 | Firebase login, master aktual, quote dan submit persist setelah reload |
| AC-02 | M03–06 | Admin kelola master/kalender, perjalanan dan exception; uji akses negatif |
| AC-03 | FR-M06-03 | Dua submit bersamaan bus/interval sama, termasuk saat jadwal masih kosong: maksimal satu hold; konflik lainnya tanpa booking aktif parsial |
| AC-04 | M05/M06 | Hold/snapshot/invoice atomik; expiry versus callback/cancel/maintenance, timezone/buffer/overrun |
| AC-05 | M07 | Midtrans sandbox DP dan pelunasan, signature invalid, nominal mismatch, timeout, duplicate/out-of-order dan late payment |
| AC-06 | M05/M07/M12 | Kedua client menampilkan snapshot, payment summary dan saldo identik |
| AC-07 | M01/M11 | Rules emulator + API RBAC/IDOR: customer lain tidak dapat membaca/menulis transaksi, role/harga/status tidak dapat dipalsukan |
| AC-08 | M09 | Rekap, PDF, .xlsx dan invoice PDF dibandingkan fixture terhitung; seluruh filter, total, privasi dan formula injection |
| AC-09 | M12 | Android build uji dan admin terhadap API/Firebase project yang sama; manual setup dapat direproduksi |
| AC-10 | Seluruh P0 | Test/regression dan error paths, concurrency project staging, sandbox nyata, tanpa blocker kritis sebelum release |
| P1-NOTIF | M08 | Pengiriman kanal uji, failure/retry/dedup dan privasi |
| P1-GPS | M10 | Perangkat nyata, izin, stale/revoke dan ownership |
| P1-REPORT | M09 P1 | Grafik/utilisasi konsisten dengan rekap |

Detail pengujian: dua customer dan admin, unit berbeda, interval bersentuhan/lintas
hari/bulan, dua create saat query kosong, expired hold, admin maintenance paralel,
replay checkout/webhook, disabled/revoked Auth, seluruh record ekspor melebihi satu
halaman. Emulator berguna untuk isolasi tetapi tidak menggantikan bukti staging
Firestore dan pembayaran sandbox. Tidak menjalankan uang asli untuk acceptance MVP.

## 8. Keputusan yang dikunci dan yang terbuka

| ID     | Status revisi dan pemilik                                                                                                       |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| DEC-01 | Charter satu PO dikunci developer; validasi operasional PO tetap diperlukan                                                     |
| DEC-02 | Paket katalog P0; custom trip tidak aktif — BR                                                                                  |
| DEC-03 | CALENDAR_WIB, tarif×hari+biaya, inclusion/biaya/snapshot/konsistensi bus dikunci; nominal dan cakupan tarif aktual dari PO — BR |
| DEC-04 | Satu bus UI P0; multi-unit tidak aktif — BR                                                                                     |
| DEC-05 | Hold pada submit dikunci; durasi/buffer/lead time pending — BR                                                                  |
| DEC-06 | DP+pelunasan gateway, manual OFF dikunci; nominal/deadline/cancel/refund pending — BR                                           |
| DEC-07 | Source lokal terinventarisasi; akun/project/data Firebase existing masih UNVERIFIED — roadmap                                   |
| DEC-08 | Firebase Auth + Firestore utama + Express + Flutter/React disetujui; bukan PostgreSQL/Prisma — architecture                     |
| DEC-09 | Midtrans sandbox dipilih; merchant/key/metode/callback belum diverifikasi; production OFF                                       |
| DEC-10 | P1 notifikasi satu kanal; provider/consent belum dipilih                                                                        |
| DEC-11 | P1 GPS foreground; perangkat/provider/retensi belum final                                                                       |
| DEC-12 | MVP fungsional, production belum disetujui; jadwal release direbaseline                                                         |
| DEC-13 | Git/remote, project Firebase, credential/data/asset/hosting perlu akses sah                                                     |
| DEC-14 | Enam prioritas penelitian masuk P0; pembayaran memakai gateway menggantikan manual; grafik/GPS/notifikasi tetap P1              |
| DEC-15 | 13 Des 2026 (developer): sistem diselaraskan dengan laporan jurnal. Pembayaran manual (unggah bukti + verifikasi admin) ON, Midtrans OFF default via flag; jadwal per hari `busDays`; web admin Flutter Web; revisi bagian DEC-14/DEC-06 "gateway menggantikan manual" | Nilai `proofReviewGraceMinutes` produksi, App Check provider, penjadwal cloud |

## 9. Gate menuju skenario database

Konsep dikunci sesuai persetujuan developer pada sesi ini. Policy wajib yang belum
diputuskan tetap blocker use case terkait. Rincian collection/index/security rules
belum menjadi skema aktif; foundation 01 menyusun skenario dan implementation plan
berdasarkan aturan ini. Tidak ada deploy/migration/dependency change yang diizinkan
hanya karena revisi PRD. ID historis tetap dapat ditelusuri melalui snapshot revisi.
