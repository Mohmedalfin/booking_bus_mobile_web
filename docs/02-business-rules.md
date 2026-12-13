# 02 — Business Rules

## Mahendra Booking | Kontrak domain terpusat

| Atribut   | Keterangan                                                               |
| --------- | ------------------------------------------------------------------------ |
| Versi     | 0.3.1 — menggantikan aturan approval/penawaran 0.2.0                     |
| Status    | Alur Firebase + gateway disetujui developer; nilai policy PO belum final |
| Tanggal   | 9 Desember 2026                                                          |
| Referensi | Overview 00, PRD 01, Architecture 03                                     |

## 1. Invariant (BR-CORE)

| ID         | Aturan                                                                                                     |
| ---------- | ---------------------------------------------------------------------------------------------------------- |
| BR-CORE-01 | Harga, saldo, role, ownership, jadwal dan status authoritative ditetapkan lapisan server.                  |
| BR-CORE-02 | Tidak boleh ada dua hold hidup/alokasi/blok operasional overlap pada bus yang sama.                        |
| BR-CORE-03 | Periode valid, kapasitas mencukupi dan bus layak beroperasi.                                               |
| BR-CORE-04 | Hasil pencarian bukan reservasi; hanya submit atomik yang berhasil menciptakan hold berjangka.             |
| BR-CORE-05 | Snapshot bus, kontak, tarif dan policy historis tidak berubah akibat edit master.                          |
| BR-CORE-06 | Dana diterima hanya dari hasil provider yang terverifikasi; redirect/upload/screenshot bukan bukti server. |
| BR-CORE-07 | Customer hanya mengakses resource sendiri; admin dibatasi kewenangannya.                                   |
| BR-CORE-08 | Setiap efek kritis dicatat sekali beserta audit dan reference.                                             |
| BR-CORE-09 | Histori booking/keuangan tidak dihapus lewat CRUD biasa.                                                   |
| BR-CORE-10 | Lokasi P1 hanya untuk perjalanan/sesi sah dan izin yang disetujui.                                         |

## 2. Identitas dan customer (M01/M02)

BR-ID-01: Firebase Authentication memiliki identitas/kredensial; aplikasi tidak menyimpan
password atau menerbitkan refresh token auth paralel. Profil bisnis mengacu Firebase UID.
BR-ID-02: registrasi publik hanya CUSTOMER. ADMIN diprovision terkontrol oleh operator
berwenang; tidak ada pilihan role publik atau password admin bawaan.
BR-ID-03: owner diambil dari token terverifikasi, bukan body/query; izin dan isActive
profil diperiksa server. Perubahan email/reset mengikuti Firebase Auth; profil email
bukan bukti identitas independen. Provision profil setelah Auth bersifat idempoten.
BR-ID-04: Firebase Auth dan penulisan Firestore tidak diasumsikan satu transaksi;
kegagalan pembuatan profil ditangani retry/recovery, bukan sukses palsu.
BR-ID-05: role/profile/claims tidak boleh dapat dipromosikan customer. Otoritas role
bisnis ada pada profil terkontrol server; claims jika dipakai hanya mirror tervalidasi.

## 3. Master armada dan katalog (M03/M04)

BR-MST-01: kode bus unik; nama, tipe, kapasitas positif, fasilitas, foto dan status terdefinisi.
BR-MST-02: hanya bus ACTIVE, terpublikasi, kapasitas cukup dan tersedia yang ditampilkan
untuk pemesanan baru. Unit yang dipilih harus sama ID-nya dengan katalog yang ditampilkan.
BR-MST-03: server memvalidasi ulang ID bus/paket; nama/kapasitas/harga dari client tidak dipercaya.
BR-MST-04: bus nonaktif/maintenance tidak boleh menerima booking baru. Perubahan master
yang memengaruhi kelayakan memakai protokol konkurensi jadwal yang sama.
BR-MST-05: kategori/paket berelasi valid dan memiliki satuan harga transparan; tarif tidak negatif.
BR-MST-06: edit/nonaktif tidak mengubah histori; master terpakai tidak dihapus fisik.

## 4. Booking langsung (M05)

| ID        | Aturan                                                                                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-BKG-01 | Owner UID dari Auth; kontak, instansi bila relevan, titik jemput, tujuan, peserta dan periode wajib sesuai schema.                                                                    |
| BR-BKG-02 | Baseline memilih paket/kategori katalog; custom trip/negosiasi tidak aktif.                                                                                                           |
| BR-BKG-03 | tripStart < tripEnd; waktu lampau/lead time diperiksa server sesuai DEC-05. WIB untuk kalender, instant UTC untuk penyimpanan.                                                        |
| BR-BKG-04 | Peserta integer positif dan tidak melebihi kapasitas snapshot satu bus.                                                                                                               |
| BR-BKG-05 | Bus yang dipilih berasal dari hasil katalog; server recheck master dan semua konflik tepat saat submit.                                                                               |
| BR-BKG-06 | Submit berhasil menciptakan booking AWAITING_DP, snapshot harga/policy, hold dan invoice DP dalam satu Firestore Transaction. Tidak ada tahap SUBMITTED tanpa hold pada baseline ini. |
| BR-BKG-07 | Idempotency per owner+aksi+key; payload sama mengembalikan hasil yang sama, payload berbeda konflik.                                                                                  |
| BR-BKG-08 | Admin memonitor reservasi/exception dan master; tidak perlu menyetujui harga tiap booking sebelum checkout.                                                                           |
| BR-BKG-09 | Customer tidak mengedit bus/periode/harga setelah submit; ubah sebelum submit atau batalkan secara sah dan buat booking baru. Reschedule/negosiasi bukan MVP.                         |
| BR-BKG-10 | Quote memuat versi master/policy. Perubahan harga/kelayakan sebelum submit mengembalikan PRICE_CHANGED/RESOURCE_CHANGED dan ringkasan baru untuk persetujuan ulang; tidak autocharge. |
| BR-BKG-11 | Konflik satu langkah menggagalkan semua perubahan; tidak ada booking aktif tanpa hold/invoice sah.                                                                                    |
| BR-BKG-12 | Satu snapshot harga final per booking; invoice/ledger merujuk snapshot sama. Penawaran admin dan revision workflow lama tidak aktif.                                                  |

Quote hanya perhitungan indikatif dan belum mengunci bus. Checkout tidak dibuat bila
submit konflik. Booking tidak boleh ditandai berhasil sebelum commit persistensi.

## 5. Lifecycle dan tampilan status (BR-ST)

| Status booking | Tampilan              | Semantik                                         |
| -------------- | --------------------- | ------------------------------------------------ |
| AWAITING_DP    | Pending / Menunggu DP | Hold sementara dan invoice DP aktif              |
| CONFIRMED      | Dikonfirmasi          | DP terverifikasi, hold menjadi alokasi           |
| IN_PROGRESS    | Dalam perjalanan      | Admin memulai perjalanan dengan syarat sah       |
| COMPLETED      | Selesai               | Admin menyatakan perjalanan benar-benar selesai  |
| CANCELLED      | Dibatalkan            | Pembatalan sah, bukan bukti refund               |
| EXPIRED        | Kedaluwarsa           | Batas pembayaran/hold lewat tanpa konfirmasi sah |

SUBMITTED, REVISION_REQUIRED dan REJECTED dari baseline 0.2.0 bukan state aktif baru.
Jika data lama berisi state tersebut, mapping/cutover perlu audit terpisah.

| ID       | Transisi                        | Guard dan efek                                                                                             |
| -------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| BR-ST-01 | Tidak ada booking → AWAITING_DP | Submit owner valid, policy lengkap, harga disetujui, jadwal tersedia; hold/invoice/snapshot/history atomik |
| BR-ST-02 | AWAITING_DP → CONFIRMED         | DP terverifikasi dan seluruh hold sah; receipt/allocation/invoice/alokasi/history atomik                   |
| BR-ST-03 | AWAITING_DP → EXPIRED           | Deadline server lewat; release hold dan tutup invoice; pembayaran terlambat direkonsiliasi                 |
| BR-ST-04 | AWAITING_DP → CANCELLED         | Owner/admin berwenang, policy sah; release hold, tutup invoice, audit                                      |
| BR-ST-05 | CONFIRMED → CANCELLED           | Policy pembatalan setelah DP mengizinkan; alokasi dilepas dan kewajiban/dana direkonsiliasi                |
| BR-ST-06 | CONFIRMED → IN_PROGRESS         | Admin; alokasi sah, waktu/operasional valid dan lunas sesuai policy sebelum berangkat                      |
| BR-ST-07 | IN_PROGRESS → COMPLETED         | Admin; waktu selesai aktual valid; tutup sesi GPS bila aktif                                               |
| BR-ST-08 | Transisi lain                   | Ditolak; tidak ada generic PATCH status atau menghidupkan booking terminal                                 |

BR-ST-09: command memeriksa expectedVersion dan izin; retry tidak menggandakan histori.
BR-ST-10: status pembayaran terpisah: UNPAID, DP_PAID, PAID; diturunkan dari kewajiban dan
dana applied, bukan editable. Status attempt terpisah PENDING/SUCCEEDED/FAILED/EXPIRED.
BR-ST-11: customer melihat Pending → DP Dibayar → Lunas → Selesai sebagai ringkasan gabungan;
detail tetap menampilkan bookingStatus dan paymentSummary. Dibatalkan/Kedaluwarsa terminal
booking tetap dapat memiliki dana masuk/refund/rekonsiliasi. Tidak menyebutnya Lunas aktif.
BR-ST-12: pelunasan tidak otomatis memulai atau menyelesaikan perjalanan.

## 6. Ketersediaan, hold dan kalender (M06)

BR-SCH-01 (DEC-15): interval setengah terbuka [start,end); occupied = trip ± buffer policy
sekali. Ketersediaan dihitung per tanggal kalender WIB (`busDays`): bus diduduki pada setiap
tanggal yang tersentuh interval occupied, sehingga satu bus hanya untuk satu booking per
tanggal walau jam tidak bertabrakan. Perjalanan yang berakhir tepat 00:00 tidak menduduki
tanggal berikutnya. Batas teknis 60 hari per penempatan.
BR-SCH-02: aktif/published, kapasitas, hold hidup, alokasi dan blok menentukan availability.
Hasil query UI hanya indikatif; tanggal yang tampak tersedia dapat konflik saat submit.
BR-SCH-03: semua writer jadwal memakai Firestore Transaction server dan guard bersama
per bus. Cek query kosong saja tidak cukup; read/write guard bersama dan dokumen `busDays`
berID deterministik wajib membuat dua submit paralel berkontensi. Detail fisik di
database-design §5.10.
BR-SCH-04: hold dimulai pada submit berhasil, memiliki holdExpiresAt dan batas checkout
yang selaras. Nilai hold/buffer/lead time harus ditetapkan PO; tidak ada default bisnis fiktif.
BR-SCH-05: hold expired tidak lagi dianggap tersedia-terblokir saat read; writer baru
menyelesaikan status stale dan release secara konsisten. Job cleanup bukan satu-satunya
proteksi expiry. Hold tidak diperpanjang otomatis karena customer membuka checkout lagi.
BR-SCH-06: callback DP hanya mengonfirmasi ketika hold milik booking masih sah pada
keputusan final terproteksi. Jika hold lepas/berpindah, dana sah direkonsiliasi dan tidak
merebut unit. Semantik waktu server/deadline dan race diuji pada foundation/fitur;
serverTimestamp bukan asumsi bahwa client mengetahui waktu commit.
BR-SCH-07: satu bus per booking P0; jika multi-unit disetujui, transaksi all-or-nothing
dengan urutan guard deterministik, kapasitas agregat dan release semua unit.
BR-SCH-08: blok maintenance memuat periode dan alasan, tidak boleh overlap hold/alokasi.
Admin tidak boleh memaksa maintenance menimpa booking tanpa penyelesaian operasional sah.
BR-SCH-09: perubahan/pengakhiran blok diaudit. Record `maintenance` tidak dihapus (status
ENDED); hari `busDays` dihapus saat dilepas dan histori tersimpan di record serta audit.
BR-SCH-10: kalender bulanan per bus memakai sumber jadwal yang sama dengan availability.
Legenda tersedia, hold/Pending, terbooking, dalam perjalanan, maintenance; periode lintas
bulan ditampilkan utuh sesuai WIB. Klik interval membuka detail sesuai role.
BR-SCH-11: customer tidak melihat identitas pemesan lain. Unit IN_PROGRESS melewati
jadwal akhir tidak menerima alokasi baru sampai selesai; booking berikut yang sudah
terkonfirmasi diberi exception operasional, tidak dibatalkan diam-diam.
Wajib uji dua submit bersamaan, submit versus maintenance, expiry versus callback,
cancel versus callback, interval bertemu, lintas hari/bulan dan overrun.

## 7. Harga (M04/M05)

| ID        | Aturan                                                                                                                                                                                                                       |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-PRC-01 | Server menghitung total = tarifHarian × jumlahHari + jumlahBiayaTambahan; tidak mengalikan bus charter dengan peserta.                                                                                                       |
| BR-PRC-02 | jumlahHari adalah jumlah tanggal kalender Asia/Jakarta yang tersentuh interval [tripStart,tripEnd), minimum satu hari; dayCountingMode CALENDAR_WIB. Akhir tepat 00:00 tidak menambah tanggal berikutnya; bukan blok 24 jam. |
| BR-PRC-03 | Snapshot memuat busId/kode/nama/kapasitas/foto referensi, packageId, tariffId/version, tarif, jumlahHari, dayCountingMode, komponen biaya/basis/qty, subtotal, total, policyVersion, DP dan deadline.                        |
| BR-PRC-04 | Biaya tambahan dari katalog/policy server dengan nama, nominal dan basis PER_TRIP atau PER_RENTAL_DAY, transparan dan disetujui sebelum submit; tidak menerima harga/quantity biaya bebas dari customer.                     |
| BR-PRC-05 | IDR integer exact; perhitungan aman dari pembulatan floating point dan overflow. API uang string desimal; representation Firestore diputuskan foundation 01.                                                                 |
| BR-PRC-06 | Master berubah tidak mengubah harga booking; beda harga pada quote-versus-submit meminta persetujuan ulang.                                                                                                                  |
| BR-PRC-07 | DP positive dan kurang dari total untuk baseline DP+pelunasan; besaran/rounding ditetapkan DEC-06.                                                                                                                           |
| BR-PRC-08 | Paket merujuk tarif bus/rute kompatibel; hanya satu tarif bus dihitung. Harga paket bukan lump sum kedua yang ditambahkan di atas tarif bus.                                                                                 |

Sisa tagihan = kewajiban sah - dana applied net, bukan total dikurangi status attempt.
Tidak ada angka operasional Rp500.000/Rp10.000.000 bawaan. Fixture harus menunjukkan
rincian hitung yang cocok di quote, booking, invoice, checkout dan laporan.

### 7.1 Kebijakan harga MVP yang dipilih developer

Pada 9 Desember 2026 developer meminta agent menetapkan rekomendasi proses PO untuk
mesin harga. Ini baseline rancangan, bukan klaim persetujuan tertulis PO atau standar
semua operator. Admin tetap mengisi tarif aktual; DP/hold/refund berbeda lingkup.

- **BR-PRC-09 — hari kalender WIB:** gunakan CALENDAR_WIB, minimum satu hari.
  Hitung tanggal WIB yang tersentuh interval [berangkat,pulang); pulang tepat 00:00
  tidak menyentuh hari berikutnya. Pemakaian sesudah tengah malam menambah hari
  walau durasi kurang dari 24 jam. Tampilkan tanggal/jam dan jumlah hari sebelum
  konfirmasi. Buffer operasional tidak menambah hari tagihan.
- **BR-PRC-10 — tarif dasar:** satu unit bus per hari untuk satu rombongan, termasuk
  kendaraan, driver/kru standar dan BBM dalam cakupan rute/paket yang dipublikasikan.
  Tidak dikalikan peserta. Bus/paket/rute di luar cakupan tarif tidak dapat checkout.
- **BR-PRC-11 — biaya tambahan:** tol, parkir, penyeberangan, tiket wisata,
  konsumsi/penginapan kru atau layanan tambahan hanya ditagihkan jika belum termasuk
  paket dan dikonfigurasi eksplisit. PER_TRIP dikenakan sekali; PER_RENTAL_DAY dikalikan
  jumlahHari yang sama. Mandatory charge ditentukan paket/rute server; customer hanya
  memilih opsi tersedia. Nominal tetap disepakati sebelum submit, bukan tagihan aktual
  tak terbatas setelah DP. Item included tidak ditagih lagi; item tidak berlaku nol
  secara eksplisit, bukan data hilang dianggap nol. Tarif/mandatory fee belum lengkap
  menolak quote dengan POLICY_NOT_CONFIGURED.
- **BR-PRC-12 — konsistensi:** semua layar merujuk busId/tariffId sama. Server menolak
  bus nonaktif/tidak terkait paket, kapasitas kurang, tarif kosong atau manipulasi
  ID/nominal; tidak ada bus/harga dummy fallback. Ganti bus menghitung quote baru dan
  membatalkan persetujuan quote sebelumnya. Harga berubah sebelum submit meminta
  konfirmasi ulang. Invoice, gateway dan laporan mengambil snapshot booking sama.
  Keterlambatan pulang adalah exception operasional; tidak autocharge overtime atau
  mengubah invoice historis. Koreksi biaya memerlukan policy/fitur terpisah.

Rumus authoritative:

```text
subtotalBus = tarifHarianBus × jumlahHari
biayaItem   = nominalItem × (PER_TRIP ? 1 : jumlahHari)
total       = subtotalBus + sum(biayaItem yang berlaku)
```

Integer rupiah exact; invalid range/negatif/overflow ditolak. Harga katalog berlabel
"mulai dari .../bus/hari" bila biaya tambahan belum dihitung. Ringkasan final menampilkan
seluruh komponen, bukan menyamakan harga awal dengan total.

### 7.2 Contoh wajib dan acceptance harga

Nominal di bawah adalah fixture pengujian, bukan daftar harga PO.

| Kasus WIB                                       | Hari | Rincian fixture                                      | Hasil       |
| ----------------------------------------------- | ---- | ---------------------------------------------------- | ----------- |
| 9 Des 2026 06:00 sampai 9 Des 2026 22:00        | 1    | Rp500.000 × 1, tanpa tambahan                        | Rp500.000   |
| 9 Des 2026 06:00 sampai 10 Des 2026 22:00       | 2    | Rp500.000 × 2 + tol PER_TRIP Rp100.000               | Rp1.100.000 |
| 9 Des 2026 23:00 sampai 10 Des 2026 01:00       | 2    | Rp500.000 × 2                                        | Rp1.000.000 |
| 9 Des 2026 06:00 sampai 10 Des 2026 00:00 tepat | 1    | Rp500.000 × 1                                        | Rp500.000   |
| 9 Des 2026 00:00 sampai 11 Des 2026 00:00 tepat | 2    | Rp500.000 × 2 + konsumsi PER_RENTAL_DAY Rp50.000 × 2 | Rp1.100.000 |

Uji juga akhir bulan/tahun, offset input ekuivalen, end <= start, buffer,
tampering jumlahHari/fee, bus berbeda, tarif berubah dan biaya sudah included.
Rp10.000.000 tidak boleh muncul untuk fixture Rp500.000 × 1 tanpa komponen sah
yang menghasilkan total tersebut.

Praktik pembanding berbeda: [Hiace Trans Wisata](https://hiacetranswisata.com/syarat-ketentuan-sewa/)
memakai hari/tanggal; [Discovery](https://busdiscovery.id/sewa-bus/) membatasi jam pada
hari sama dan memisahkan tol/parkir dari tarif unit/BBM/driver. Kebijakan di sini adalah
keputusan produk, bukan salinan tarif/ketentuan resmi PO lain.

## 8. DP dan pelunasan gateway (M07)

BR-PAY-01: invoice DP dari snapshot dibuat pada submit; invoice saldo diturunkan dari
kewajiban sah setelah DP terkonfirmasi. Satu invoice aktif per jenis untuk baseline;
penggantian invoice terminal memerlukan policy tersendiri.
BR-PAY-02: checkout hanya invoice milik owner yang aktif, belum dibayar, nominal sah,
booking dapat dibayar dan hold DP masih hidup. Nominal ditentukan backend.
BR-PAY-03: merchantRef/attempt stabil disimpan dahulu; panggil Midtrans di luar
Firestore Transaction. Retry callback transaksi Firestore tidak boleh mengirim charge,
email atau membuat token gateway kedua. Simpan hasil provider setelah recheck state.
BR-PAY-04: reference provider/merchant unik pada namespace environment, currency IDR
dan amount dibandingkan exact; timeout create dianggap UNKNOWN/PENDING, lookup ref sama.
BR-PAY-05: redirect/SDK success hanya memicu refresh status backend; bukan bukti dana.
BR-PAY-06: attempt gagal/pending/expired tidak menambah saldo atau membatalkan booking
selama hold masih sah; retry tidak memperpanjang hold.
BR-PAY-07: webhook diverifikasi autentisitasnya sesuai provider/versi, merchant,
environment, reference, currency/amount dan status; status API provider bila diperlukan.
BR-PAY-08: callback palsu tidak membuat receipt; raw payload sensitif tidak masuk log.
BR-PAY-09: event inbox durable dan dedup efek receipt/allocation; event berbeda untuk
provider transaction sama tidak menggandakan uang. Acknowledge setelah tersimpan aman.
BR-PAY-10: receipt + allocation + status invoice + DP confirmation/slot + history/audit
diterapkan atomik. Notifikasi diproses setelah commit.
BR-PAY-11: callback duplikat/out-of-order tidak menurunkan sukses atau menggandakan dana.
BR-PAY-12: DP sukses setelah expiry/cancel atau setelah bus direalokasi masuk
reconciliation; booking terminal tidak dihidupkan dan unit tidak direbut.
BR-PAY-13: pelunasan hanya pada invoice sah; PAID diturunkan dari dana applied;
tidak otomatis IN_PROGRESS/COMPLETED.
BR-PAY-14: webhook, expiry dan cancel memakai guard bersama dan validasi versi;
retry aman mengulang reads/keputusan, bukan efek eksternal.
BR-PAY-15: dana nyata mismatch/overpay/duplicate charge disimpan dan direkonsiliasi,
tidak otomatis dianggap membayar invoice yang dituju.
BR-PAY-16: admin melihat monitoring/exception; tidak dapat menekan tombol untuk
mengubah gateway attempt menjadi sukses. Verifikasi bukti transfer manual (BR-PAY-17+)
adalah jalur terpisah dan tidak menyentuh attempt gateway.
BR-PAY-17 (DEC-15, 13 Des 2026): pembayaran manual ON sebagai jalur utama: customer
mengunggah bukti transfer per invoice (DP/pelunasan), admin menyetujui atau menolak.
Gateway Midtrans OFF secara default lewat flag konfigurasi; kode dan uji sandbox
dipertahankan. Hanya satu jalur aktif per environment agar dana tidak ganda.
BR-PAY-20: bukti disimpan di storage privat; hanya JPG/PNG/PDF maksimal 5 MB, tipe dan
ukuran diperiksa server (bukan hanya ekstensi). Unduh admin memakai URL bertenggat/
terautentikasi; customer hanya melihat bukti miliknya.
BR-PAY-21: satu invoice memiliki paling banyak satu bukti PENDING_REVIEW. Status bukti:
PENDING_REVIEW, APPROVED, REJECTED. Ditolak wajib catatan; customer boleh unggah ulang
selama invoice masih sah dibayar. Bukti APPROVED/REJECTED tidak berubah lagi.
BR-PAY-22: persetujuan hanya jika nominal bukti sama persis dengan nominal invoice
terbuka; selisih ditolak dengan catatan (tidak ada alokasi parsial manual). Persetujuan
membuat receipt bersumber MANUAL_TRANSFER, mengalokasikan ke invoice, dan menerapkan
efek yang sama dengan BR-PAY-10 dalam satu transaksi, dengan audit siapa dan kapan.
BR-PAY-23: selama ada bukti PENDING_REVIEW pada invoice DP, hold tidak dilepas oleh
expiry sampai batas tinjau (policy `proofReviewGraceMinutes`, nilai produksi ditetapkan
PO) terlewati; setelah itu booking kedaluwarsa dan bukti yang disetujui terlambat
diperlakukan sebagai BR-PAY-12 (rekonsiliasi, tidak merebut unit).
BR-PAY-24: approve/reject memakai expectedVersion dan idempoten; dua admin tidak bisa
memutuskan bukti yang sama dua kali. Admin tidak dapat membuat receipt tanpa bukti.
BR-PAY-18: ledger konseptual memisahkan:
receivedVerified = jumlah receipt sukses unik; refundVerified = refund confirmed unik;
netReceipts = receivedVerified - refundVerified; appliedNet = alokasi - reversal sah;
outstanding = max(0, kewajibanSah - appliedNet); unapplied = netReceipts - appliedNet.
Booking batal tidak otomatis membuat kewajiban nol atau mengembalikan dana.
BR-PAY-19: refund requested bukan dana kembali; summary refund/reconciliation
berdampingan dengan status booking/pembayaran, tidak menimpa fakta historis.
Sandbox P0; uang asli/production tidak diaktifkan oleh persetujuan rancangan ini.

## 9. Pembatalan dan refund

BR-CAN-01: hanya transisi BR-ST yang diizinkan; aktor/alasan/waktu/audit wajib.
BR-CAN-02: sebelum DP, tutup invoice lokal dan release hold; pantau provider pending
untuk late payment, bukan mengasumsikan cancel lokal menghentikan transfer.
BR-CAN-03: setelah DP, hak batal, batas waktu, biaya dan refund menunggu DEC-06;
tidak mengasumsikan DP hangus ataupun refund penuh.
BR-CAN-04: release dan penyesuaian kewajiban dalam transaksi sah; dana/refund tetap utuh.
BR-CAN-05: refund kumulatif tidak melebihi dana diterima; referensi unik dan bukti provider/admin
berwenang sesuai policy. Reversal applied tidak melebihi dana applied.
BR-CAN-06: refund otomatis kompleks bukan MVP; penyelesaian refund perlu prosedur sah.
BR-CAN-07: IN_PROGRESS/COMPLETED tidak dapat dibatalkan lewat alur normal.
BR-CAN-08: kebutuhan perjalanan setelah terminal memerlukan booking baru; tidak ada
reschedule atau transfer dana antarbooking otomatis.

## 10. Laporan, ekspor dan invoice

BR-RPT-01: total booking menghitung booking unik; filter periode/status dan basis submittedAt jelas.
BR-RPT-02: kelompok status menggunakan cakupan sama; jumlah cocok dengan total, tidak mengaku
rekonstruksi status historis jika query hanya state terkini.
BR-RPT-03: customer/master aktif dan availability dibedakan; tersedia dihitung dari interval.
BR-RPT-04: laporan penerimaan = receipt gateway terverifikasi unik - refund confirmed sesuai
basis waktu pembayaran/refund WIB. Total nilai booking bukan pendapatan diterima.
BR-RPT-05: outstanding dan unapplied/reconciliation terpisah; tidak double counting dari join/agregasi.
BR-RPT-06: ekspor booking dan penerimaan PDF serta Excel (.xlsx) wajib P0, admin-only;
filter/status/periode/timezone, generatedAt, total record dan total nominal tercantum.
Ekspor harus mencakup seluruh hasil filter, bukan hanya halaman yang sedang terlihat;
jika perlu batas ukuran, tampilkan eksplisit atau job terkontrol, bukan potong diam-diam.
BR-RPT-07: grafik tren P1 memakai agregat yang sama; tidak ada data dummy operasional.
BR-RPT-08: utilisasi P1 memisahkan hold/maintenance/durasi perjalanan aktual; policy sebelum aktif.
BR-RPT-09: invoice PDF P0 dapat diunduh owner/admin setelah invoice tersedia; berisi kode,
snapshot bus/periode, rincian tarif×hari/biaya, total, DP, saldo, status dan waktu penerbitan.
Invoice belum bayar bukan kuitansi; paid receipt/reference gateway ditampilkan terpisah.
BR-RPT-10: PDF/Excel tidak membocorkan credential/PII berlebih; formula injection pada Excel
dicegah. Data ekspor ditetapkan pada satu snapshot/asOf atau dataset materialized konsisten
agar jumlah dan detail tidak berubah di tengah ekspor. Unduh privat dan ownership diuji.
Tidak mencakup forecast, laba-rugi atau akuntansi penuh.

## 11. Notifikasi P1

BR-NOT-01: satu kanal disetujui, WhatsApp atau email; riwayat status aplikasi tetap P0.
BR-NOT-02: trigger baseline submit/Pending, DP, pelunasan, expiry/cancel dan reminder;
penawaran/revisi admin bukan event baseline baru.
BR-NOT-03: dedup per event/penerima/template; outbox/retry terbatas setelah commit.
BR-NOT-04: kegagalan pengiriman tidak rollback dana/booking.
BR-NOT-05: penerima sah dan isi minimum; provider/template/consent menunggu DEC-10.

## 12. GPS P1

BR-GPS-01–07: sesi sender foreground hanya booking IN_PROGRESS dan bus terkait;
token terbatas/expiring/revocable; koordinat finite dan range sah; observedAt/freshness
valid; posisi lama tidak menimpa baru; owner/admin saja; tampilkan stale/no data nyata;
cabut sesi saat selesai. Provider, izin perangkat, interval dan retensi menunggu DEC-11.
Tidak ada jaminan background, histori lokasi penuh atau tracking publik.

## 13. Security dan audit

BR-SEC-01: API default deny, Auth token terverifikasi, role/isActive dan ownership;
field role/owner/price/status tidak boleh dimutasi client.
BR-SEC-02: Firebase Auth lifecycle, revocation/disabled checks sesuai arsitektur;
HTTPS production, CORS allowlist, validasi allowlist, rate limit dan secret server-only.
BR-SEC-03: audit append-only actor UID/source, resource, aksi, waktu server, reason,
version dan correlation/reference; tidak menyimpan password/token atau raw payload sensitif.
BR-SEC-04: correction finansial berupa event sah baru, bukan edit/delete histori.
BR-SEC-05: Firestore Rules deny direct client reads/writes pada data bisnis baseline
API-only; bukan test mode. Admin SDK melewati Rules, sehingga IAM least privilege
dan authorization service tetap wajib. Rules test dan API authorization test terpisah.
BR-SEC-06: kedua client membaca sumber bisnis sama via API; gagal jaringan bukan sukses.
BR-SEC-07: audit project/data existing dan backup/restore plan sebelum import/cutover;
tidak menghapus data atau rules existing tanpa izin.
BR-SEC-08: retensi akun/finansial/export/lokasi disetujui sebelum production;
download file privat tidak memakai URL publik permanen.

## 14. Keputusan dan blocker policy

| ID     | Dikunci                                                                                               | Masih perlu keputusan PO/akses                                                     |
| ------ | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| DEC-02 | Katalog paket P0                                                                                      | Custom trip tidak aktif                                                            |
| DEC-03 | Rumus harian+biaya, CALENDAR_WIB, bus/driver/BBM included, basis biaya dan snapshot dikunci developer | Tarif/fee dan cakupan rute/paket aktual diisi admin dari PO; overtime otomatis OFF |
| DEC-04 | Satu bus per booking UI                                                                               | Multi-unit belum diaktifkan                                                        |
| DEC-05 | Submit langsung membuat hold; interval dan maintenance tervalidasi                                    | Durasi hold, buffer, lead time dan kebijakan overrun operasional                   |
| DEC-06 | DP+pelunasan gateway; manual OFF; uang dan booking terpisah                                           | DP fixed/% dan rounding, deadline pelunasan, cancel/refund, biaya gateway          |
| DEC-10 | Notifikasi P1 satu kanal                                                                              | Provider, consent, template, reminder                                              |
| DEC-11 | GPS foreground P1                                                                                     | Perangkat, interval, stale dan retensi                                             |

Gunakan policy versioned; snapshot nilai yang disetujui pada booking.
POLICY_NOT_CONFIGURED memblokir quote final/submit/aksi terkait bila parameter wajib
hilang; tidak memakai nominal atau timeout demo sebagai policy produksi.
Rancangan ini belum merupakan persetujuan kebijakan PO. Detail fisik Firestore
mengikuti foundation 01; tidak menyalin desain tabel SQL menjadi collection tanpa review.
