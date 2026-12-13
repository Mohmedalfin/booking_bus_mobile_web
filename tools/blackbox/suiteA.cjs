// Black-box klien Customer (Flutter web, mode debug, emulator Auth+Firestore, API nyata).
const fs = require('fs');
const { chromium, newPage, SP, recorder, boot, btn, fill, dump, pickDate } = require('./lib.cjs');
const URL = 'http://127.0.0.1:7001';
const FX = SP + '/bb/fixtures/';
const state = { emailA: `budi.${Date.now()}@example.test`, emailB: `sari.${Date.now()}@example.test`, pass: 'UjiPassword#1' };
const text = (p) => p.evaluate(() => [...document.querySelectorAll('flt-semantics')].map(e => e.getAttribute('aria-label') || e.textContent).join(' | '));
async function expectText(p, re, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const t = await text(p); if (re.test(t)) return t; await p.waitForTimeout(300); }
  throw new Error('Teks tidak muncul: ' + re + ' | layar: ' + (await text(p)).slice(0, 200));
}
async function register(p, email, name) {
  await btn(p, 'Belum punya akun? Daftar').click();
  await fill(p, 'Email', email); await fill(p, 'Kata sandi', state.pass); await fill(p, 'Ulangi kata sandi', state.pass);
  await btn(p, 'Daftar', { exact: true }).click();
  await expectText(p, /Lengkapi profil/);
  await fill(p, 'Nama lengkap', name); await fill(p, 'Nomor HP', '081234567890');
  await btn(p, 'Simpan').click();
  await expectText(p, /Kategori Perjalanan/);
}
// urutan armada di layar detail: Mahendra 03, 01, 02
const BUS_ORDER = ['Mahendra 03', 'Mahendra 01', 'Mahendra 02'];
// layar pilih bus: tombol "Pilih Bus" per kartu armada (tombol layar detail tertutup rute di atasnya)
const busPesan = (p, re) => p.getByRole('button', { name: 'Pilih Bus', exact: true }).nth(BUS_ORDER.findIndex(n => re.test(n)));
// beranda -> tile kategori -> kartu paket -> detail -> Pilih Bus -> kartu armada -> form
async function openForm(p, pkg, busRe) {
  const category = /^Ziarah/.test(pkg) ? 'Ziarah' : 'Study Tour';
  await p.getByRole('button', { name: category, exact: true }).click();
  await expectText(p, new RegExp(pkg));
  await btn(p, new RegExp(pkg)).first().click();
  await expectText(p, /Biaya/);
  await btn(p, 'Pilih Bus', { exact: true }).click();
  await expectText(p, /Paket dipilih/);
  await busPesan(p, busRe).click();
  await expectText(p, /Form Booking/);
}
async function fillForm(p, day, people) {
  await pickDate(p, 0, day); await pickDate(p, 0, day);
  await fill(p, /Jumlah peserta/, String(people));
  await fill(p, 'Lokasi penjemputan', 'SMA Negeri 1 Semarang'); await fill(p, 'Tujuan', 'Yogyakarta');
}
async function submit(p) {
  await btn(p, 'Cek ketersediaan & hitung harga').click();
  await expectText(p, /Ringkasan Booking/);
}
// Ringkasan → "Lanjut Pembayaran" membuat booking dan membuka layar Pembayaran; kembali ke detail.
async function submitToDetail(p) {
  await btn(p, 'Lanjut Pembayaran').click();
  await expectText(p, /Total Pembayaran/);
  await p.getByRole('button', { name: 'Back' }).click();
  return expectText(p, /Bayar DP/);
}
// Layar Pembayaran → pilih Transfer Bank (bila metode tersedia) → Bayar → layar unggah bukti.
async function payToUpload(p) {
  await expectText(p, /Total Pembayaran/);
  const tile = p.getByRole('button', { name: /^Transfer Bank/ });
  if (await tile.count()) await tile.first().click();
  await btn(p, 'Bayar', { exact: true }).click();
  await expectText(p, /Unggah bukti transfer/);
}
// Setelah Kirim bukti: layar Booking Berhasil → Home → Pesanan → buka detail booking.
async function afterUpload(p, ref) {
  const t = await expectText(p, /Booking Berhasil/, 15000);
  await btn(p, 'Kembali ke Home').click();
  await p.getByRole('tab', { name: 'Pesanan' }).click();
  await btn(p, ref ? new RegExp(ref) : /MB-/).first().click();
  return t;
}
module.exports = { state, text, expectText, register, openForm, fillForm, submit, submitToDetail, payToUpload, afterUpload, URL, FX };

if (require.main === module) (async () => {
  const b = await chromium.launch();
  const r = recorder(SP + '/bb/results-A.json');
  const A = await newPage(b, { width: 420, height: 860 });
  await boot(A, URL);

  await r.tc('TC-01', 'Registrasi customer + lengkapi profil, katalog tampil', async () => {
    await register(A, state.emailA, 'Budi Uji');
    await expectText(A, /Study Tour/);
    await expectText(A, /Ziarah/);
  }, A, true);

  await r.tc('TC-02', 'Registrasi email yang sudah terdaftar ditolak', async () => {
    await A.getByRole('tab', { name: 'Profil' }).click(); await expectText(A, /Keluar/);
    await btn(A, 'Keluar').first().click(); await expectText(A, /Keluar dari akun\?/);
    await A.getByRole('button', { name: 'Keluar', exact: true }).last().click(); await expectText(A, /Masuk/);
    await btn(A, 'Belum punya akun? Daftar').click();
    await fill(A, 'Email', state.emailA); await fill(A, 'Kata sandi', state.pass); await fill(A, 'Ulangi kata sandi', state.pass);
    await btn(A, 'Daftar', { exact: true }).click();
    await expectText(A, /Email sudah terdaftar/);
    return 'pesan: Email sudah terdaftar';
  }, A, true);

  await r.tc('TC-03', 'Login dengan kata sandi salah ditolak', async () => {
    await btn(A, 'Sudah punya akun? Masuk').click();
    await fill(A, 'Email', state.emailA); await fill(A, 'Kata sandi', 'SalahSalah#9');
    await btn(A, 'Masuk', { exact: true }).click();
    await expectText(A, /(salah|tidak valid|Email atau kata sandi)/i);
  }, A, true);

  await r.tc('TC-04', 'Login valid membuka beranda', async () => {
    await fill(A, 'Kata sandi', state.pass);
    await btn(A, 'Masuk', { exact: true }).click();
    await expectText(A, /Kategori Perjalanan/);
  }, A, true);

  await r.tc('TC-05', 'Tile kategori → paket → detail → pilih bus menampilkan armada', async () => {
    await A.getByRole('button', { name: 'Ziarah', exact: true }).click();
    let t = await expectText(A, /Ziarah Wali Songo/);
    if (/Study Tour Yogyakarta/.test(t)) throw new Error('paket kategori lain ikut tampil');
    await A.getByRole('button', { name: 'Back' }).click();
    await A.getByRole('button', { name: 'Study Tour', exact: true }).click();
    await btn(A, /Study Tour Yogyakarta/).first().click();
    await expectText(A, /Biaya/);
    await btn(A, 'Pilih Bus', { exact: true }).click();
    t = await expectText(A, /Paket dipilih/);
    for (const n of ['Mahendra 01', 'Mahendra 02', 'Mahendra 03']) if (!t.includes(n)) throw new Error('armada hilang ' + n);
  }, A, true);

  await r.tc('TC-06', 'Form booking kosong ditolak validasi', async () => {
    await busPesan(A, /Mahendra 03/).click();
    await expectText(A, /Form Booking/);
    await btn(A, 'Cek ketersediaan & hitung harga').click();
    await expectText(A, /(Wajib diisi|Masukkan jumlah peserta)/i);
  }, A, true);

  await r.tc('TC-07', 'Ringkasan harga sesuai tarif (Rp500.000, DP Rp150.000)', async () => {
    await fillForm(A, 22, 30);
    await submit(A);
    const t = await text(A);
    for (const v of ['Rp400.000', 'Rp100.000', 'Rp500.000', 'Rp150.000', 'Rp350.000']) if (!t.includes(v)) throw new Error('nominal ' + v + ' tidak ada');
    return 'total Rp500.000; DP Rp150.000; pelunasan Rp350.000';
  }, A, true);

  await r.tc('TC-08', 'Lanjut Pembayaran → AWAITING_DP, bus ditahan, layar Pembayaran terbuka', async () => {
    await btn(A, 'Lanjut Pembayaran').click();
    const pay = await expectText(A, /Total Pembayaran/);
    state.ref1 = (pay.match(/MB-\d{6}-[A-Z0-9]{6}/) || [])[0];
    if (!state.ref1) throw new Error('kode booking tidak tampil di layar Pembayaran');
    await A.getByRole('button', { name: 'Back' }).click();
    const t = await expectText(A, /Bayar DP/);
    if (!/AWAITING_DP/.test(t)) throw new Error('status bukan AWAITING_DP');
    return 'kode ' + state.ref1;
  }, A, true);

  // Customer B mencoba bus & tanggal yang sama
  const B = await newPage(b, { width: 420, height: 860 });
  await boot(B, URL);
  await register(B, state.emailB, 'Sari Uji');
  await r.tc('TC-09', 'Customer lain memesan bus & tanggal yang sama ditolak (konflik jadwal)', async () => {
    await openForm(B, 'Study Tour Yogyakarta', /Mahendra 03/);
    await fillForm(B, 22, 20);
    await btn(B, 'Cek ketersediaan & hitung harga').click();
    const t = await expectText(B, /Bus belum dapat dipesan/);
    if (/Ringkasan Booking/.test(t)) throw new Error('lolos ke ringkasan');
    return t.match(/•[^|]*/)?.[0] || 'ditolak';
  }, B, true);

  // Unggah bukti (customer A)
  await r.tc('TC-10', 'Unggah bukti berkas palsu (teks berekstensi .jpg) ditolak', async () => {
    await btn(A, /Bayar DP/).click();
    await payToUpload(A);
    const [fc] = await Promise.all([A.waitForEvent('filechooser'), btn(A, /Pilih file|\.(jpg|png|pdf) · /).click()]);
    await fc.setFiles(FX + 'bukti-palsu.jpg');
    await A.waitForTimeout(800);
    await btn(A, 'Kirim bukti').click();
    await expectText(A, /Hanya file JPG, PNG atau PDF yang diterima/);
    return 'pesan: Hanya file JPG, PNG atau PDF yang diterima';
  }, A, true);

  await r.tc('TC-11', 'Unggah bukti > 5 MB ditolak', async () => {
    const [fc] = await Promise.all([A.waitForEvent('filechooser'), btn(A, /Pilih file|\.(jpg|png|pdf) · /).click()]);
    await fc.setFiles(FX + 'bukti-terlalu-besar.png');
    await expectText(A, /Ukuran file maksimal 5 MB/);
    if (await btn(A, 'Kirim bukti').isEnabled()) throw new Error('tombol Kirim bukti masih aktif');
    return 'pesan: Ukuran file maksimal 5 MB; tombol Kirim bukti nonaktif';
  }, A, true);

  await r.tc('TC-12', 'Unggah bukti valid → Booking Berhasil → menunggu verifikasi admin', async () => {
    const [fc] = await Promise.all([A.waitForEvent('filechooser'), btn(A, /Pilih file|\.(jpg|png|pdf) · /).click()]);
    await fc.setFiles(FX + 'bukti-transfer.png');
    await A.waitForTimeout(800);
    await btn(A, 'Kirim bukti').click();
    await afterUpload(A, state.ref1);
    await expectText(A, /(Menunggu verifikasi|PENDING_REVIEW|Menunggu)/i, 10000);
    return 'layar Booking Berhasil lalu status: menunggu verifikasi';
  }, A, true);

  fs.writeFileSync(SP + '/bb/state.json', JSON.stringify(state));
  console.log('state', JSON.stringify(state));
  await b.close();
})();
