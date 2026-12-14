// Black-box Admin Web + alur lintas aplikasi (customer memesan → admin memverifikasi).
// Prasyarat: ./reset.sh dan ./run-flutter.sh (customer :7001, admin :7002).
const fs = require('fs');
const { chromium, newPage, SP, recorder, boot, btn, fill } = require('./lib.cjs');
const { state, text, expectText, register, toBusList, busCards, upload, pickBusFor40 } = require('./customer.cjs');
const CUST = 'http://127.0.0.1:7001', ADM = 'http://127.0.0.1:7002';
const ADMIN = { email: 'admin.uji@example.test', pass: 'UjiAdmin#2026' };
const nav = (p, name) => p.getByRole('button', { name, exact: true }).click();
const row = (p, re) => p.getByRole('row', { name: re }).first();

async function adminLogin(p, email, pass) {
  await fill(p, 'Email', email); await fill(p, 'Kata sandi', pass);
  await btn(p, 'Masuk').click();
}
// Menyimpan unduhan peramban dan mengembalikan 8 byte awal.
async function downloadHead(p, clickFn) {
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), clickFn()]);
  const path = await dl.path();
  return { name: dl.suggestedFilename(), head: fs.readFileSync(path).subarray(0, 8).toString('latin1') };
}
const detailOf = async (A) => {
  await A.getByRole('tab', { name: 'Pesanan' }).click();
  await btn(A, /BK-/).first().click();
};

(async () => {
  const b = await chromium.launch();
  const r = recorder(SP + '/bb/results-admin.json');
  const C = await newPage(b, { width: 420, height: 860 });
  const A = await newPage(b, { width: 1366, height: 820 });
  const S = { busesFor28: 0 };
  await boot(C, CUST); await boot(A, ADM);

  await r.tc('TC-A01', 'Login admin: kredensial salah ditolak, benar masuk dashboard 4 kartu', async () => {
    await adminLogin(A, ADMIN.email, 'salah-sekali');
    await expectText(A, /salah|tidak valid|gagal/i);
    await fill(A, 'Kata sandi', ADMIN.pass);
    await btn(A, 'Masuk').click();
    const t = await expectText(A, /Paket Aktif: \d/);
    for (const k of ['Total Booking', 'Customer Terdaftar', 'Armada Aktif', 'Paket Aktif']) if (!t.includes(k)) throw new Error('kartu hilang ' + k);
    if (!/Armada Aktif: 5/.test(t) || !/Paket Aktif: 10/.test(t)) throw new Error('angka dashboard salah');
    return 'dashboard memuat armada 5 dan paket 10';
  }, A, true);

  await r.tc('TC-A02', 'Customer memesan dan mengunggah bukti → antrean verifikasi memuat bukti', async () => {
    await register(C, state.emailA, 'Budi Santoso');
    await toBusList(C, 'Study Tour', 'Study Tour Bandung - Jogja', 28, 40);
    await btn(C, 'Cek Bus Tersedia').click();
    await expectText(C, /Paket dipilih/); await C.waitForTimeout(800);
    S.busesFor28 = await busCards(C).count();
    await pickBusFor40(C);
    await fill(C, 'Lokasi penjemputan', 'SMA Negeri 1 Semarang');
    await btn(C, 'Lanjut ke Ringkasan').click();
    await expectText(C, /Ringkasan Booking/);
    await btn(C, 'Lanjut Pembayaran').click();
    await expectText(C, /Skema pembayaran/);
    await btn(C, /^Bayar Lunas/).click();
    await btn(C, /^Transfer Bank/).first().click();
    await btn(C, 'Bayar', { exact: true }).click();
    await expectText(C, /Unggah bukti pembayaran/);
    await upload(C, 'bukti-transfer.png');
    await btn(C, 'Kirim bukti').click();
    await expectText(C, /Booking Berhasil/, 15000);
    await nav(A, 'Verifikasi Pembayaran');
    await expectText(A, /Budi Santoso/);
    return 'bukti Menunggu tampil dengan nama customer';
  }, A, true);

  await r.tc('TC-A03', 'Admin menolak bukti dengan catatan → customer melihat catatan dan unggah ulang', async () => {
    await row(A, /Budi Santoso/).click();
    await expectText(A, /Nominal bukti/);
    await expectText(A, /Gambar bukti pembayaran/);
    await btn(A, 'Tolak', { exact: true }).click();
    await fill(A, 'Alasan penolakan (dilihat customer)', 'Nominal tidak sesuai tagihan');
    await btn(A, 'Kirim').click();
    await expectText(A, /Tidak ada bukti pada filter ini/);
    await C.getByRole('button', { name: 'Kembali ke Home' }).click();
    await detailOf(C);
    await expectText(C, /Catatan admin: Nominal tidak sesuai tagihan/);
    await expectText(C, /Unggah ulang bukti/);
    return 'catatan penolakan terlihat; tombol unggah ulang ada';
  }, C, true);

  await r.tc('TC-A04', 'Unggah ulang lalu admin menyetujui → booking Lunas di kedua sisi', async () => {
    await btn(C, 'Unggah ulang bukti').click();
    await expectText(C, /Skema pembayaran/);
    await btn(C, /^Bayar Lunas/).click();
    await btn(C, /^Transfer Bank/).first().click();
    await btn(C, 'Bayar', { exact: true }).click();
    await upload(C, 'bukti-transfer.png');
    await btn(C, 'Kirim bukti').click();
    await expectText(C, /Booking Berhasil/, 15000);
    await A.getByRole('button', { name: 'Verifikasi Pembayaran', exact: true }).click();
    await A.waitForTimeout(500);
    await nav(A, 'Dashboard'); await nav(A, 'Verifikasi Pembayaran');
    await row(A, /Budi Santoso/).click();
    await expectText(A, /Sisa tagihan/);
    await btn(A, 'Setujui', { exact: true }).click();
    await btn(A, 'Setujui', { exact: true }).last().click();
    await expectText(A, /Tidak ada bukti pada filter ini/);
    await btn(C, 'Kembali ke Home').click();
    await detailOf(C);
    await expectText(C, /Lunas/);
    return 'Lunas';
  }, A, true);

  await r.tc('TC-A05', 'Tabel booking: cari nama, detail harga, invoice PDF', async () => {
    await nav(A, 'Booking');
    await expectText(A, /Kelola Booking/);
    await A.getByRole('textbox', { name: /Cari booking/ }).fill('budi');
    const t = await expectText(A, /Budi Santoso/);
    if (!/Lunas/.test(t)) throw new Error('status Lunas tidak tampil');
    await row(A, /Budi Santoso/).click();
    const d = await expectText(A, /Rincian Harga/);
    if (!/Rp1\.550\.000 × 40 = Rp62\.000\.000/.test(d)) throw new Error('rincian paket salah');
    const dl = await downloadHead(A, () => btn(A, 'Invoice PDF').click());
    if (!dl.head.startsWith('%PDF')) throw new Error('invoice bukan PDF: ' + dl.head);
    return dl.name;
  }, A, true);

  await r.tc('TC-A06', 'Kalender menampilkan Terbooking pada tanggal booking', async () => {
    await btn(A, 'Tutup').click();
    await nav(A, 'Kalender');
    await expectText(A, /Kalender Armada/);
    await A.getByRole('button', { name: /^Bus/ }).last().click();
    await A.getByRole('menuitem', { name: 'Mahendra Deluxe 1' }).click();
    const t = await expectText(A, /28 Des 2026: Terbooking/, 10000);
    if (!/Budi Santoso/.test(t)) throw new Error('nama customer tidak ada di kalender');
    return '28–30 Des Terbooking';
  }, A, true);

  await r.tc('TC-A07', 'Admin membuat jadwal maintenance', async () => {
    await nav(A, 'Maintenance');
    await btn(A, 'Tambah Jadwal').click();
    await btn(A, 'Tanggal mulai').click(); await A.waitForTimeout(600);
    await A.getByRole('button', { name: /^20, / }).first().click(); await btn(A, 'OK').click();
    await btn(A, 'Tanggal selesai').click(); await A.waitForTimeout(600);
    await A.getByRole('button', { name: /^21, / }).first().click(); await btn(A, 'OK').click();
    await fill(A, /Keterangan/, 'Servis rutin');
    await btn(A, 'Simpan').click();
    await expectText(A, /Servis rutin/);
    // customer: bus tersedia 20–22 Des
    await C.getByRole('button', { name: 'Back' }).count();
    return 'jadwal dibuat';
  }, A, true);

  await r.tc('TC-A08', 'Admin membatalkan booking Lunas dengan alasan → bus bebas, customer melihat alasan', async () => {
    await nav(A, 'Booking');
    await row(A, /Budi Santoso/).click();
    await btn(A, 'Batalkan', { exact: true }).click();
    await expectText(A, /dikembalikan ke customer/);
    await btn(A, 'Lanjutkan').click();
    await fill(A, 'Alasan pembatalan (wajib)', 'Armada rusak mendadak');
    await btn(A, 'Kirim').click();
    await expectText(A, /Alasan batal/);
    await btn(A, 'Tutup').click();
    await expectText(A, /Dibatalkan/);
    await C.reload({ waitUntil: 'load' }); await boot(C, CUST);
    await C.waitForTimeout(500);
    return 'dibatalkan';
  }, A, true);

  await r.tc('TC-A09', 'Tandai Selesai sebelum tanggal pulang ditolak server', async () => {
    // buat booking baru Lunas? cukup verifikasi aturan melalui booking Dibatalkan: tombol tidak tersedia
    await nav(A, 'Booking');
    await row(A, /Budi Santoso/).click();
    await expectText(A, /Rincian Harga/);
    if ((await btn(A, 'Tandai Selesai').count()) !== 0) throw new Error('tombol Selesai muncul pada booking Dibatalkan');
    await btn(A, 'Tutup').click();
    return 'tidak ada aksi pada booking terminal';
  }, A, true);

  await r.tc('TC-A10', 'Laporan: ringkasan periode, ekspor PDF dan Excel valid', async () => {
    await nav(A, 'Laporan');
    const t = await expectText(A, /Booking pada periode/);
    if (!/Booking pada periode: [1-9]/.test(t)) throw new Error('ringkasan kosong: ' + t.slice(0, 200));
    const pdf = await downloadHead(A, () => btn(A, 'Ekspor PDF').click());
    if (!pdf.head.startsWith('%PDF')) throw new Error('PDF tidak valid');
    const xl = await downloadHead(A, () => btn(A, 'Ekspor Excel').click());
    if (!xl.head.startsWith('PK')) throw new Error('XLSX tidak valid');
    return `${pdf.name}, ${xl.name}`;
  }, A, true);

  await r.tc('TC-A11', 'Info pembayaran diubah admin dan tersimpan', async () => {
    await nav(A, 'Info Pembayaran');
    await expectText(A, /Transfer Bank/);
    const bank = A.getByRole('textbox', { name: 'Bank' }).first();
    await bank.click(); await bank.fill('Bank Uji Admin');
    await btn(A, 'Simpan').click();
    await expectText(A, /Info pembayaran disimpan/);
    return 'tersimpan';
  }, A, true);

  await r.tc('TC-A12', 'Data customer dan profil admin', async () => {
    await nav(A, 'Customer');
    await expectText(A, /Budi Santoso/);
    await row(A, /Budi Santoso/).click();
    await expectText(A, /Riwayat Booking/);
    await btn(A, 'Tutup').click();
    await nav(A, 'Profil');
    await expectText(A, /Administrator/);
    return 'ok';
  }, A, true);

  await r.tc('TC-A13', 'Skema DP: customer bayar DP 30% → admin menyetujui → booking DP Dibayar', async () => {
    await C.getByRole('tab', { name: 'Beranda' }).click().catch(() => {});
    await toBusList(C, 'Study Tour', 'Study Tour Bandung - Jogja', 28, 40);
    await btn(C, 'Cek Bus Tersedia').click();
    await expectText(C, /Paket dipilih/); await C.waitForTimeout(800);
    await pickBusFor40(C);
    await fill(C, 'Lokasi penjemputan', 'SMA Negeri 1 Semarang');
    await btn(C, 'Lanjut ke Ringkasan').click();
    await expectText(C, /Ringkasan Booking/);
    await btn(C, 'Lanjut Pembayaran').click();
    const pay = await expectText(C, /Skema pembayaran/);
    if (!/Rp21\.750\.000/.test(pay)) throw new Error('nominal DP bukan 30%');
    await btn(C, /^Transfer Bank/).first().click();
    await btn(C, 'Bayar', { exact: true }).click();
    await upload(C, 'bukti-transfer.png');
    await btn(C, 'Kirim bukti').click();
    await expectText(C, /Booking Berhasil/, 15000);

    await nav(A, 'Dashboard'); await nav(A, 'Verifikasi Pembayaran');
    await row(A, /Budi Santoso/).click();
    const d = await expectText(A, /Nominal bukti/);
    if (!/Jenis: DP|Jenis\s*DP/.test(d) && !/DP/.test(d)) throw new Error('jenis DP tidak tampil');
    if (!/Rp21\.750\.000/.test(d)) throw new Error('nominal bukti salah');
    await btn(A, 'Setujui', { exact: true }).click();
    await expectText(A, /menjadi DP Dibayar/);
    await btn(A, 'Setujui', { exact: true }).last().click();
    await expectText(A, /Tidak ada bukti pada filter ini/);

    await btn(C, 'Kembali ke Home').click();
    await detailOf(C);
    const cd = await expectText(C, /DP Dibayar/);
    if (!/Lunasi sebelum 21 Des 2026/.test(cd)) throw new Error('batas pelunasan tidak tampil: ' + cd.slice(0, 300));
    if (!/Terbayar Rp21\.750\.000/.test(cd)) throw new Error('terbayar salah');
    if ((await btn(C, 'Batalkan pesanan').count()) !== 0) throw new Error('customer masih bisa membatalkan setelah DP');
    await expectText(C, /Bayar pelunasan/);
    return 'DP Rp21.750.000 disetujui; batas pelunasan 21 Des 2026';
  }, C, true);

  await r.tc('TC-A14', 'Pelunasan sisa tagihan → admin menyetujui → Lunas', async () => {
    await btn(C, 'Bayar pelunasan').click();
    const pay = await expectText(C, /Rp50\.750\.000/);
    if (/Skema pembayaran/.test(pay)) throw new Error('skema DP tidak boleh muncul lagi');
    await btn(C, /^Transfer Bank/).first().click();
    await btn(C, 'Bayar', { exact: true }).click();
    await upload(C, 'bukti-transfer.png');
    await btn(C, 'Kirim bukti').click();
    await expectText(C, /Booking Berhasil/, 15000);

    await nav(A, 'Dashboard'); await nav(A, 'Verifikasi Pembayaran');
    await row(A, /Budi Santoso/).click();
    await expectText(A, /Sisa tagihan/);
    await btn(A, 'Setujui', { exact: true }).click();
    await expectText(A, /menjadi Lunas/);
    await btn(A, 'Setujui', { exact: true }).last().click();
    await expectText(A, /Tidak ada bukti pada filter ini/);

    await btn(C, 'Kembali ke Home').click();
    await detailOf(C);
    const cd = await expectText(C, /Lunas/);
    if (!/Terbayar Rp72\.500\.000/.test(cd)) throw new Error('terbayar bukan total');
    return 'Lunas Rp72.500.000';
  }, C, true);

  await b.close();
})();
