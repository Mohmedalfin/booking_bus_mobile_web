// Black box 06B-7: data demo nyata → antarmuka customer baru (kategori, paket, armada, harga, pesanan, profil).
// Prasyarat: reset dengan SEED_SCRIPT=seed-demo; klien customer berjalan di :7001.
const { chromium, newPage, SP, recorder, boot, btn, fill } = require('./lib.cjs');
const { state, text, expectText, register, fillForm, submit, afterUpload, FX, URL } = require('./suiteA.cjs');

const back = async (p) => { await p.getByRole('button', { name: 'Back' }).click(); await p.waitForTimeout(400); };
const category = (p, name) => p.getByRole('button', { name, exact: true }).click();
const PACKAGES = {
  'Study Tour': ['Study Tour Bandung - Jogja', 'Study Tour Malang - Bromo', 'Study Tour Jakarta Edukasi', 'Study Tour Bali'],
  'City Tour': ['City Tour Jakarta', 'City Tour Yogyakarta', 'City Tour Semarang Kota Lama'],
  'Family Gathering': ['Family Gathering Dairyland Lembang', 'Family Gathering Dieng Sunrise', 'Family Gathering Bromo Jeep'],
  'Ziarah': ['Ziarah Wali Songo', 'Ziarah Menara Kudus dan Demak'],
};

(async () => {
  const b = await chromium.launch();
  const r = recorder(SP + '/bb/results-G.json');
  const A = await newPage(b, { width: 420, height: 860 });
  await boot(A, URL);

  await r.tc('TC-36', 'Lupa kata sandi: email dikirim dan respons seragam', async () => {
    await btn(A, 'Lupa kata sandi?').click();
    await expectText(A, /Masukkan email akun Anda/);
    await btn(A, 'Kirim tautan reset').click();
    await expectText(A, /Masukkan email yang valid/);
    await fill(A, 'Email', 'tidak.terdaftar@example.test');
    await btn(A, 'Kirim tautan reset').click();
    await expectText(A, /Jika email terdaftar, tautan reset sudah dikirim/);
    await btn(A, 'Kembali ke login').click();
    await expectText(A, /Belum punya akun\? Daftar/);
    return 'validasi email kosong; email tak terdaftar tetap mendapat respons seragam';
  }, A, true);

  await register(A, state.emailA, 'Rina Kusuma');

  await r.tc('TC-37', 'Beranda memuat empat kategori dari data admin', async () => {
    const t = await expectText(A, /Kategori Perjalanan/);
    for (const c of Object.keys(PACKAGES)) if (!t.includes(c)) throw new Error('kategori hilang ' + c);
    return Object.keys(PACKAGES).join(', ');
  }, A, true);

  await r.tc('TC-38', 'Setiap kategori menampilkan paket miliknya saja', async () => {
    const seen = [];
    for (const [cat, pkgs] of Object.entries(PACKAGES)) {
      await category(A, cat);
      let t = await expectText(A, new RegExp(pkgs[0].replace(/[-]/g, '.')));
      // kartu paket besar dan dibangun malas: gulir agar semua masuk pohon semantik
      for (let i = 0; i < 4; i++) { await A.mouse.move(210, 500); await A.mouse.wheel(0, 500); await A.waitForTimeout(400); t += ' ' + await text(A); }
      for (const p of pkgs) if (!t.includes(p)) throw new Error(`${cat}: paket hilang ${p}`);
      for (const [other, list] of Object.entries(PACKAGES)) {
        if (other === cat) continue;
        for (const p of list) if (t.includes(p)) throw new Error(`${cat}: paket kategori ${other} ikut tampil (${p})`);
      }
      seen.push(`${cat} ${pkgs.length}`);
      await back(A);
    }
    return seen.join('; ');
  }, A, true);

  await r.tc('TC-39', 'Detail paket: harga mulai dari dan biaya tambahan dari tarif server', async () => {
    await category(A, 'Study Tour');
    await btn(A, /Study Tour Bandung - Jogja/).first().click();
    const t = await expectText(A, /Biaya/);
    for (const v of ['Rp2.500.000', 'Tol dan parkir', 'Rp850.000', 'Uang makan kru', 'Rp250.000']) if (!t.includes(v)) throw new Error('tidak ada: ' + v);
    return 'mulai dari Rp2.500.000/hari; tol Rp850.000; makan kru Rp250.000';
  }, A, true);

  await r.tc('TC-40', 'Pilih bus: lima armada paket Bandung - Jogja beserta tarif harian', async () => {
    await btn(A, 'Pilih Bus', { exact: true }).click();
    let t = await expectText(A, /Paket dipilih/);
    // daftar kartu dibangun malas; gulir agar semua kartu masuk pohon semantik
    for (let i = 0; i < 4; i++) { await A.mouse.move(210, 500); await A.mouse.wheel(0, 500); await A.waitForTimeout(500); t += ' ' + await text(A); }
    const names = ['Jetbus Executive 3', 'Mahendra Deluxe 1', 'Mahendra Deluxe 2', 'Mahendra Super High Deck 1', 'Medium Bus Mahendra 1'];
    for (const n of names) if (!t.includes(n)) throw new Error('armada hilang ' + n);
    if (t.includes('Medium Bus Mahendra 2')) throw new Error('armada di luar tarif paket ikut tampil');
    for (const v of ['Rp3.800.000', 'Rp3.200.000', 'Rp4.200.000', 'Rp2.500.000']) if (!t.includes(v)) throw new Error('tarif ' + v);
    return '5 armada; tarif Rp2.500.000–Rp4.200.000/hari';
  }, A, true);

  await r.tc('TC-41', 'Ringkasan harga Medium Bus Mahendra 1, satu hari: Rp3.600.000, DP 30% Rp1.080.000', async () => {
    await A.mouse.wheel(0, -3000); await A.waitForTimeout(600);
    await A.getByRole('button', { name: 'Pilih Bus', exact: true }).first().click();
    const f = await expectText(A, /Form Booking/);
    if (!/Medium Bus Mahendra 1/.test(f)) throw new Error('bus pertama bukan Medium Bus Mahendra 1: ' + f.slice(0, 160));
    await fillForm(A, 22, 28);
    await submit(A);
    const t = await text(A);
    for (const v of ['Rp2.500.000', 'Rp850.000', 'Rp250.000', 'Rp3.600.000', 'Rp1.080.000', 'Rp2.520.000']) if (!t.includes(v)) throw new Error('nominal ' + v + ' tidak ada');
    return 'total Rp3.600.000 = 2.500.000 + 850.000 + 250.000; DP Rp1.080.000; pelunasan Rp2.520.000';
  }, A, true);

  await r.tc('TC-42', 'Lanjut Pembayaran: layar Pembayaran menampilkan DP dan metode Transfer Bank, QRIS, Cash', async () => {
    await btn(A, 'Lanjut Pembayaran').click();
    const t = await expectText(A, /Total Pembayaran/);
    state.refG = (t.match(/MB-\d{6}-[A-Z0-9]{6}/) || [])[0];
    if (!state.refG) throw new Error('kode booking tidak tampil');
    if (!t.includes('Rp1.080.000')) throw new Error('nominal DP tidak tampil');
    for (const m of ['Transfer Bank', 'QRIS', 'Cash']) if (!t.includes(m)) throw new Error('metode hilang: ' + m);
    await btn(A, /^Transfer Bank/).click();
    const bank = await expectText(A, /Transfer ke salah satu rekening/);
    for (const v of ['Bank Contoh', 'Bank Contoh Dua', 'Bank Contoh Tiga', '0123 4567 890', '0987 6543 210', '5566 7788 99'])
      if (!bank.includes(v)) throw new Error('rekening hilang: ' + v);
    await btn(A, /^QRIS/).click();
    const q = await expectText(A, /Scan QRIS/);
    if (!q.includes('QRIS PO Mahendra (DEMO)')) throw new Error('label QRIS hilang');
    await btn(A, /^Cash/).click();
    const c = await expectText(A, /Bayar langsung di kantor PO/);
    if (await btn(A, 'Bayar', { exact: true }).isEnabled()) throw new Error('Bayar harus nonaktif untuk Cash');
    return 'DP Rp1.080.000; 3 rekening, QRIS, Cash (tombol Bayar nonaktif); kode ' + state.refG;
  }, A, true);

  await r.tc('TC-43', 'Bayar via Transfer Bank: unggah bukti → layar Booking Berhasil dengan kode booking', async () => {
    await btn(A, /^Transfer Bank/).click();
    await btn(A, 'Bayar', { exact: true }).click();
    await expectText(A, /Metode pembayaran: Transfer Bank/);
    const [fc] = await Promise.all([A.waitForEvent('filechooser'), btn(A, /Pilih file|\.(jpg|png|pdf) · /).click()]);
    await fc.setFiles(FX + 'bukti-transfer.png');
    await A.waitForTimeout(800);
    await btn(A, 'Kirim bukti').click();
    const t = await expectText(A, /Booking Berhasil/, 15000);
    if (!t.includes(state.refG)) throw new Error('kode booking tidak tampil di layar berhasil');
    await btn(A, 'Kembali ke Home').click();
    await expectText(A, /Kategori Perjalanan/);
    return 'Booking Berhasil! ' + state.refG;
  }, A, true);

  await r.tc('TC-44', 'Pesanan saya: filter status menyaring daftar', async () => {
    await A.getByRole('tab', { name: 'Pesanan' }).click();
    await expectText(A, new RegExp(state.refG));
    await A.getByRole('checkbox', { name: 'Lunas' }).click();
    await expectText(A, /Tidak ada pesanan pada filter ini/);
    await A.getByRole('checkbox', { name: 'Pending' }).click();
    await expectText(A, new RegExp(state.refG));
    return 'filter Lunas kosong; filter Pending memuat ' + state.refG;
  }, A, true);

  await r.tc('TC-45', 'Ubah profil: nama baru tersimpan dan tampil di profil', async () => {
    await A.getByRole('tab', { name: 'Profil' }).click();
    await expectText(A, /Rina Kusuma/);
    await btn(A, 'Ubah profil').click();
    await fill(A, 'Nama lengkap', 'Rina Kusuma Putri');
    await btn(A, 'Simpan perubahan').click();
    await expectText(A, /Rina Kusuma Putri/);
    return 'nama diperbarui lewat PATCH /me';
  }, A, true);

  await b.close();
})();
