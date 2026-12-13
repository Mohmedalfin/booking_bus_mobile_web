// Black box tambahan (06B-5b): tolak+unggah ulang, pelunasan, pembatalan & pelepasan armada.
// Prasyarat: suiteA, suiteB, suiteC sudah dijalankan pada lingkungan yang sama (state.json).
const fs = require('fs');
const { chromium, newPage, SP, recorder, boot, btn, fill } = require('./lib.cjs');
const { state, text, expectText, register, openForm, fillForm, submit, FX } = require('./suiteA.cjs');
const S = JSON.parse(fs.readFileSync(SP + '/bb/state.json'));
Object.assign(state, S);
const save = () => fs.writeFileSync(SP + '/bb/state.json', JSON.stringify(state));
const uploadProof = async (p, file) => {
  await btn(p, /Unggah bukti (DP|pelunasan)/).click();
  await expectText(p, /Unggah bukti transfer/);
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), btn(p, /Pilih file|\.(jpg|png|pdf) · /).click()]);
  await fc.setFiles(FX + file);
  await p.waitForTimeout(800);
  await btn(p, 'Kirim bukti').click();
};
const customerLogin = async (p, email) => {
  await fill(p, 'Email', email); await fill(p, 'Kata sandi', state.pass);
  await btn(p, 'Masuk', { exact: true }).click();
  await expectText(p, /Pilih paket perjalanan/);
};
const adminLogin = async (P) => {
  await fill(P, /Email/, 'admin.uji@example.test'); await fill(P, /Kata sandi/, 'UjiAdmin#2026');
  await btn(P, /^Masuk/).click(); await expectText(P, /Dashboard/, 10000);
};
const adminOpenProof = async (P, re) => {
  await btn(P, /Verifikasi bayar/).click();
  await btn(P, re).first().click();
  await expectText(P, /Nominal dilaporkan customer/);
};
const adminApprove = async (P, amount) => {
  await fill(P, /Nominal terverifikasi/, String(amount));
  await btn(P, 'Setujui', { exact: true }).click(); await P.waitForTimeout(700);
  await btn(P, 'Setujui', { exact: true }).last().click(); await P.waitForTimeout(2500);
};

(async () => {
  const b = await chromium.launch();
  const r = recorder(SP + '/bb/results-D.json');
  const A = await newPage(b, { width: 420, height: 860 });
  const P = await newPage(b, { width: 1400, height: 900 });
  await boot(A, 'http://127.0.0.1:7001'); await boot(P, 'http://127.0.0.1:7002');
  await customerLogin(A, state.emailA); await adminLogin(P);

  // pesanan 2 (Mahendra 01, 24 Des) + bukti
  await openForm(A, 'Study Tour Yogyakarta', /Mahendra 01/);
  await fillForm(A, 24, 40); await submit(A);
  await btn(A, 'Ajukan pesanan').click();
  const t0 = await expectText(A, /Unggah bukti DP/);
  state.ref2 = t0.match(/MB-\d{6}-[A-Z0-9]{6}/)[0]; save();
  await uploadProof(A, 'bukti-transfer.png'); await expectText(A, /Menunggu verifikasi admin/);

  await r.tc('TC-21', 'Admin menolak bukti dengan catatan; pesanan tetap menunggu DP', async () => {
    await adminOpenProof(P, /DP · Rp[\d.]+/);
    await btn(P, 'Tolak', { exact: true }).click();
    await P.waitForTimeout(700);
    await P.getByRole('textbox').last().fill('Nominal tidak sesuai mutasi rekening');
    await btn(P, 'Kirim', { exact: true }).click();
    await P.waitForTimeout(2500);
    await P.getByRole('button', { name: 'Ditolak', exact: true }).click();
    await expectText(P, /DP · Rp[\d.]+/);
    await btn(P, /DP · Rp[\d.]+/).first().click();
    const t = await expectText(P, /Nominal tidak sesuai mutasi rekening/);
    return state.ref2 + ' ditolak dengan catatan';
  }, P, true);

  await r.tc('TC-22', 'Customer melihat bukti ditolak + catatan, lalu dapat unggah ulang', async () => {
    await A.getByRole('button', { name: 'Back' }).click(); await A.waitForTimeout(500);
    await A.getByRole('tab', { name: 'Pesanan' }).click();
    await btn(A, new RegExp(state.ref2)).first().click();
    await expectText(A, /Ditolak/); await expectText(A, /Catatan admin: Nominal tidak sesuai mutasi rekening/);
    await uploadProof(A, 'bukti-transfer.png');
    await expectText(A, /Menunggu verifikasi admin/);
    return 'catatan admin tampil; bukti kedua menunggu verifikasi';
  }, A, true);

  await r.tc('TC-23', 'Admin menyetujui bukti kedua → pesanan 2 terkonfirmasi', async () => {
    await btn(P, /Verifikasi bayar/).click();
    await P.getByRole('button', { name: 'Menunggu', exact: true }).click();
    await adminOpenProof(P, /DP · Rp[\d.]+/);
    await adminApprove(P, 180000);
    await btn(P, /Dashboard/).click();
    await expectText(P, /Terkonfirmasi: 2/, 10000);
    return 'dashboard: Terkonfirmasi 2';
  }, P, true);

  await r.tc('TC-24', 'Pelunasan: customer unggah bukti, admin setujui → Terbayar penuh', async () => {
    await A.getByRole('button', { name: 'Back' }).click(); await A.waitForTimeout(500);
    await A.getByRole('tab', { name: 'Pesanan' }).click();
    await btn(A, new RegExp(state.ref1)).first().click();
    await expectText(A, /Terbayar Rp150\.000/);
    await uploadProof(A, 'bukti-transfer.png');
    await expectText(A, /Bukti pelunasan \(Rp350\.000\): Menunggu verifikasi admin/);
    await btn(P, /Verifikasi bayar/).click(); await P.waitForTimeout(500);
    await P.getByRole('button', { name: 'Menunggu', exact: true }).click();
    await adminOpenProof(P, /Rp350.000/);
    await adminApprove(P, 350000);
    await A.getByRole('button', { name: 'Back' }).click(); await A.waitForTimeout(500);
    await A.getByRole('tab', { name: 'Pesanan' }).click();
    await btn(A, new RegExp(state.ref1)).first().click();
    await expectText(A, /Terbayar Rp500\.000 · sisa Rp0/, 10000);
    return 'Terbayar Rp500.000 · sisa Rp0';
  }, A, true);

  // pesanan 3 (Mahendra 02, 26 Des) lalu batal
  await A.getByRole('button', { name: 'Back' }).click(); await A.waitForTimeout(500);
  await A.getByRole('tab', { name: 'Paket' }).click();
  await openForm(A, 'Study Tour Yogyakarta', /Mahendra 02/);
  await fillForm(A, 26, 45); await submit(A);
  await btn(A, 'Ajukan pesanan').click();
  const t3 = await expectText(A, /Batalkan pesanan/);
  state.ref3 = t3.match(/MB-\d{6}-[A-Z0-9]{6}/)[0]; save();

  await r.tc('TC-25', 'Customer membatalkan pesanan → status Dibatalkan', async () => {
    await btn(A, 'Batalkan pesanan').click();
    await btn(A, 'Batalkan', { exact: true }).click();
    await expectText(A, /Alasan pembatalan wajib diisi/);
    await fill(A, 'Alasan pembatalan', 'Jadwal rombongan berubah');
    await btn(A, 'Batalkan', { exact: true }).click();
    await expectText(A, /(Dibatalkan|CANCELLED)/i, 10000);
    return state.ref3 + ' dibatalkan; alasan kosong ditahan dengan pesan validasi';
  }, A, true);

  const B = await newPage(b, { width: 420, height: 860 });
  await boot(B, 'http://127.0.0.1:7001'); await customerLogin(B, state.emailB);
  await r.tc('TC-26', 'Setelah dibatalkan, bus & tanggal yang sama dapat dipesan customer lain', async () => {
    await openForm(B, 'Study Tour Yogyakarta', /Mahendra 02/);
    await fillForm(B, 26, 40); await submit(B);
    await btn(B, 'Ajukan pesanan').click();
    await expectText(B, /Unggah bukti DP/);
    return 'Mahendra 02, 26 Des 2026 berhasil dipesan customer B';
  }, B, true);
  fs.writeFileSync(SP + '/bb/state.json', JSON.stringify(state));
  await b.close();
})();
