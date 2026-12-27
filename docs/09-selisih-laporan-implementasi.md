# 09 — Selisih Laporan vs Implementasi

Versi 1.0 · 27 Desember 2026. Sumber laporan: "Implementasi dan Pengembangan Sistem Informasi Booking Bus Pariwisata Multi-Platform (Studi Kasus: PO Mahendra Jaya Gemilang)", dibaca sampai hlm. 46 (BAB III, 3.5.1–3.5.5, dan awal BAB IV). **Belum dibaca:** BAB I–II, BAB IV hlm. 47–65, BAB V, lampiran.

Keputusan developer (27 Des 2026): perbedaan rumus harga, skema tambahan, dan status `DP Dibayar` **diterima** (tidak perlu disamakan dengan laporan).

## 1. Yang sesuai
| Laporan | Implementasi |
| --- | --- |
| Aktor Customer/Admin; Customer membayar DP dan pelunasan (Tabel 3.2) | Sesuai; skema DP 30% dan pelunasan H-7 |
| F-02–F-10 (Tabel 3.3) | Ada dan lolos uji emulator |
| ERD: users, packages, buses, bookings, payments, maintenance, busDays | Koleksi dan field inti sama |
| `busDays` kunci anti double booking dan sumber kalender | Sama; transaksi atomik |
| Rincian harga snapshot di booking | Sama (`rincianHarga`, `totalHarga`) |
| NF-02 atomik, NF-03 satu fungsi harga, NF-05 audit | Sesuai |
| Tolak bukti + catatan, upload ulang; Selesai setelah tanggal pulang | Sesuai |

## 2. Selisih yang diterima (tidak perlu diubah)
| Butir | Laporan | Implementasi | Catatan untuk laporan |
| --- | --- | --- | --- |
| Rumus harga | bus×hari + paket + biaya tambahan | `hargaPaket × peserta + tarifPerhari × hari`, tanpa biaya tambahan | Sesuaikan teks Gambar 3.8 |
| Skema tambahan | 7 koleksi | + `bookingCodes`, `settings`, `auditLogs`, `nominalDp`, `batasPelunasan`, `buktiPath` (bukan `buktiUrl`) | Tambahkan ke ERD |
| Status | Pending, Lunas, Selesai, Dibatalkan | + `DP Dibayar` | Tambahkan ke state diagram dan F-07 |

## 2b. Real-time (laporan: perubahan langsung terlihat di kedua sisi)
Klien tidak memakai listener Firestore (karena lewat API). Sebagai gantinya `AsyncView` menyegarkan data diam-diam tiap 15 detik (`POLL_SECONDS`, 0 = mati) pada Riwayat/Detail pesanan customer, serta Dashboard, Kelola Booking, dan Antrean Pembayaran admin; berhenti saat aplikasi di latar belakang atau tertutup halaman/dialog lain. Terbukti: layar customer berubah ke "DP Dibayar" 2,6 dtk setelah admin menyetujui (POLL_SECONDS=3). Catatan untuk laporan: "pembaruan otomatis berkala (polling)" menggantikan "real-time listener".

## 3. Selisih yang perlu keputusan / tindak lanjut
| # | Butir | Laporan | Implementasi | Usulan |
| --- | --- | --- | --- | --- |
| 1 | Arsitektur | Flutter → App Check → Firebase langsung; transaction di aplikasi; Cloud Function penjadwal (Gbr 3.2, 3.8) | Flutter → **API Express** → Firestore (Admin SDK); Rules menolak akses klien langsung | Pertahankan; jelaskan di laporan sebagai keputusan desain (harga/saldo/status tidak boleh ditentukan klien; idempotensi dan audit di server). Gratis: mode hybrid Spark |
| 2 | App Check (F-01, NF-01) | Wajib | **Belum diimplementasi** | Catat sebagai batasan, atau implementasikan (butuh pendaftaran Play Integrity/reCAPTCHA di Console) |
| 3 | Penjadwal | Cloud Function | Timer dalam API (`EXPIRE_JOB_INTERVAL_MINUTES`) memanggil use case yang sama; otomatis selama API hidup. Cloud Scheduler/Function butuh Blaze | Sesuai fungsi untuk mode Spark; tulis di laporan sebagai pengganti Cloud Function |
| 4 | Storage bukti | Firebase Storage | Disk server (`PROOF_LOCAL_DIR`) pada mode Spark | Batasan Spark; Storage pada Blaze |
| 5 | Teks BAB IV hlm. 46 | "pemilihan bus dan **kursi**", "rute", "**e-ticket**", login "email atau nomor telepon" | Unit pesan = bus utuh per tanggal; tanpa kursi/e-ticket; login email | **Revisi teks laporan** (kemungkinan sisa template aplikasi tiket) |
| 6 | Pengujian | "Black Box 100%" dengan 5 skenario contoh (Tabel 3.4) | Black-box C01–C08, A01–A14 (tanggal harness perlu diperbarui) | Jalankan 20 TC penuh dan lampirkan bukti |
| 7 | Rules `users` | — | Dokumen 03 menyebut `users/{uid}` dibaca pemilik; Rules aktual menolak semua | Selaraskan dokumen 03 ke Rules aktual (lebih ketat) |

## 4. Tindak lanjut teknis
1. Perbarui tanggal harness black-box (relatif terhadap hari ini) dan jalankan regresi penuh.
2. Isi data seed dengan armada dan tarif PO bila daftar tersedia.
3. Baca sisa laporan (BAB IV 47–65, BAB V) dan lengkapi dokumen ini.
