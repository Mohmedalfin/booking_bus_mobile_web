// Black box 06B-6: rekening tujuan, katalog/tarif, dan kebijakan dari Admin → terlihat oleh Customer.
// Prasyarat: suiteA–D (jam API nyata). Customer B punya pesanan menunggu DP dari suiteD (state.ref4 tidak dipakai; dicari di daftar).
const fs = require('fs');
const { chromium, newPage, SP, recorder, boot, btn, fill } = require('./lib.cjs');
const { expectText, openForm, fillForm, state: _s } = require('./suiteA.cjs');
const state = JSON.parse(fs.readFileSync(SP + '/bb/state.json'));
const text = (p) => p.evaluate(() => [...document.querySelectorAll('flt-semantics')].map(e => e.getAttribute('aria-label') || e.textContent).join(' | '));
const customerLogin = async (p, email) => {
  await fill(p, 'Email', email); await fill(p, 'Kata sandi', state.pass);
  await btn(p, 'Masuk', { exact: true }).click();
  await expectText(p, /Kategori Perjalanan/);
};
(async () => {
  const b = await chromium.launch();
  const r = recorder(SP + '/bb/results-F.json');
  const P = await newPage(b, { width: 1400, height: 900 });
  const B = await newPage(b, { width: 420, height: 860 });
  await boot(P, 'http://127.0.0.1:7002'); await boot(B, 'http://127.0.0.1:7001');
  await fill(P, /Email/, 'admin.uji@example.test'); await fill(P, /Kata sandi/, 'UjiAdmin#2026');
  await btn(P, /^Masuk/).click(); await expectText(P, /Dashboard/, 10000);
  await customerLogin(B, state.emailB);
  const openPay = async () => {
    await B.getByRole('tab', { name: 'Pesanan' }).click();
    await B.getByRole('button', { name: /MB-/ }).first().click();
    await btn(B, /Bayar DP/).click();
    await expectText(B, /Total Pembayaran/);
  };

  await r.tc('TC-30', 'Rekening belum diisi: customer diberi tahu di layar Pembayaran', async () => {
    await openPay();
    await expectText(B, /Metode pembayaran belum tersedia/);
  }, B, true);

  await r.tc('TC-31', 'Admin mengisi rekening tujuan (validasi wajib, lalu tersimpan)', async () => {
    await btn(P, /^Pengaturan/).click();
    await expectText(P, /Belum diisi/);
    await btn(P, 'Isi rekening').click();
    await btn(P, 'Simpan', { exact: true }).click();
    await expectText(P, /Wajib diisi/);
    await fill(P, 'Nama bank', 'Bank Uji Nasional');
    await fill(P, 'Nomor rekening', '1234 5678 90');
    await fill(P, 'Atas nama', 'PO Mahendra Uji');
    await fill(P, /Catatan untuk customer/, 'Cantumkan kode pesanan');
    await btn(P, 'Simpan', { exact: true }).click();
    await expectText(P, /Bank Uji Nasional · 1234 5678 90/);
    return 'tersimpan: Bank Uji Nasional · 1234 5678 90';
  }, P, true);

  await r.tc('TC-32', 'Customer melihat rekening tujuan yang diisi admin', async () => {
    await B.getByRole('button', { name: 'Back' }).click(); await B.waitForTimeout(400);
    await B.getByRole('button', { name: 'Back' }).click(); await B.waitForTimeout(400);
    await openPay();
    await B.getByRole('button', { name: /^Transfer Bank/ }).click({ timeout: 8000 }).catch(async e => { const d = await B.evaluate(() => [...document.querySelectorAll('flt-semantics')].map(x => (x.getAttribute('role') || '-') + ':' + ((x.getAttribute('aria-label') || x.textContent) || '').replace(/\s+/g, ' ').slice(0, 40)).filter((v, i, a) => a.indexOf(v) === i).join(' | ')); throw new Error('klik tile: ' + d.slice(0, 900)); });
    const t = await expectText(B, /Transfer ke salah satu rekening/);
    if (!t.includes('Bank Uji Nasional')) throw new Error('nama bank hilang');
    for (const v of ['1234 5678 90', 'a.n. PO Mahendra Uji', 'Cantumkan kode pesanan']) if (!t.includes(v)) throw new Error('hilang: ' + v);
  }, B, true);

  await r.tc('TC-33', 'Admin membuat kategori dan paket baru, mengatur tarif bus, lalu menerbitkan', async () => {
    await btn(P, /^Katalog/).click();
    await P.getByRole('tab', { name: 'Kategori' }).click();
    await btn(P, 'Tambah kategori').click();
    await fill(P, 'Nama kategori', 'Wisata Uji');
    await btn(P, 'Simpan', { exact: true }).click();
    await expectText(P, /Wisata Uji/);
    await P.getByRole('checkbox', { name: 'Draft' }).last().click();
    await expectText(P, /Terbit/);
    await P.getByRole('tab', { name: 'Paket' }).click();
    await btn(P, 'Tambah paket').click();
    // kategori pertama pada daftar (urutan 0) = Wisata Uji, sudah terpilih bawaan dialog
    await fill(P, 'Nama paket', 'Wisata Uji Bandungan');
    await fill(P, 'Deskripsi', 'Paket uji black box');
    await fill(P, 'Cakupan rute', 'Semarang - Bandungan');
    await fill(P, /Termasuk/, 'Driver, BBM');
    await btn(P, 'Simpan', { exact: true }).click();
    await expectText(P, /Wisata Uji Bandungan/);
    await btn(P, /Wisata Uji Bandungan/).first().click();
    await expectText(P, /Tarif per bus/);
    await btn(P, 'Atur tarif').first().click();
    await fill(P, 'Tarif harian (Rp)', '450000');
    await btn(P, 'Tambah biaya').click();
    await fill(P, 'Nama biaya', 'Tol');
    await fill(P, 'Nominal (Rp)', '75000');
    await btn(P, 'Simpan tarif').click();
    await expectText(P, /Rp450\.000\/hari · aktif · Tol Rp75\.000 \(wajib\)/);
    state.busForNewPackage = (await text(P)).match(/(BUS-\d+) · Mahendra \d+ \(\d+ kursi\)[^|]*\| [^|]*Rp450\.000\/hari/)?.[1] || null;
    await P.getByRole('button', { name: 'Back' }).click();
    await P.getByRole('checkbox', { name: 'Draft' }).first().click();
    await expectText(P, /Terbit/);
    return 'paket Wisata Uji Bandungan terbit; tarif Rp450.000/hari + Tol Rp75.000';
  }, P, true);
  fs.writeFileSync(SP + '/bb/state.json', JSON.stringify(state));

  await r.tc('TC-34', 'Customer melihat paket baru dan harga mengikuti tarif admin', async () => {
    await B.goto('http://127.0.0.1:7001', { waitUntil: 'load' });
    await B.waitForSelector('flt-semantics-placeholder', { state: 'attached', timeout: 60000 });
    await B.waitForTimeout(3000);
    const ph = await B.$('flt-semantics-placeholder'); if (ph) await ph.evaluate(e => e.click());
    await expectText(B, /Wisata Uji/, 15000);
    await B.getByRole('button', { name: 'Wisata Uji', exact: true }).click();
    await expectText(B, /Wisata Uji Bandungan/, 15000);
    await B.getByRole('button', { name: /Wisata Uji Bandungan/ }).first().click();
    await expectText(B, /Biaya/);
    await B.getByRole('button', { name: 'Pilih Bus', exact: true }).click();
    await expectText(B, /Paket dipilih/);
    await B.getByRole('button', { name: 'Pilih Bus', exact: true }).first().click();
    await expectText(B, /Form Booking/);
    await fillForm(B, 28, 20);
    await B.getByRole('button', { name: 'Cek ketersediaan & hitung harga' }).click();
    const t = await expectText(B, /Ringkasan Booking/);
    for (const v of ['Rp450.000', 'Rp75.000', 'Rp525.000']) if (!t.includes(v)) throw new Error('nominal ' + v + ' tidak ada');
    state.dpBefore = (t.match(/DP \(dibayar sekarang\)\s*\|?\s*(Rp[\d.]+)/) || [])[1] || null;
    return 'total Rp525.000 = 450.000 + 75.000; DP ' + state.dpBefore;
  }, B, true);

  await r.tc('TC-35', 'Admin membuat versi kebijakan baru (DP 50%) → ringkasan customer berubah', async () => {
    await btn(P, /^Pengaturan/).click();
    await expectText(P, /Kebijakan booking/);
    await btn(P, 'Buat versi baru').click();
    await btn(P, 'Aktifkan versi').click();
    await expectText(P, /Wajib diisi/);
    await fill(P, /Catatan perubahan/, 'Uji black box: DP 50%');
    await fill(P, /Persen DP/, '50');
    await btn(P, 'Aktifkan versi').click();
    await expectText(P, /DP: 50%/, 10000);
    // customer menghitung ulang pada sesi yang sama (kebijakan dibaca server saat quote)
    await B.getByRole('button', { name: 'Back' }).click(); await B.waitForTimeout(500);
    await B.getByRole('button', { name: 'Cek ketersediaan & hitung harga' }).click();
    const t = await expectText(B, /Ringkasan Booking/);
    const dpAfter = (t.match(/DP \(dibayar sekarang\)\s*\|?\s*(Rp[\d.]+)/) || [])[1];
    if (!dpAfter || dpAfter === state.dpBefore) throw new Error('DP tidak berubah: ' + dpAfter);
    return `DP ${state.dpBefore} → ${dpAfter}`;
  }, B, true);
  fs.writeFileSync(SP + '/bb/state.json', JSON.stringify(state));
  await b.close();
})();
