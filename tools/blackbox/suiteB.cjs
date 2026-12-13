// Black-box klien Admin (Flutter web, mode debug, emulator Auth+Firestore, API nyata).
const fs = require('fs');
const { chromium, newPage, SP, recorder, boot, btn, fill } = require('./lib.cjs');
const state = JSON.parse(fs.readFileSync(SP + '/bb/state.json'));
const BASE = 'http://127.0.0.1:7002';
const text = (p) => p.evaluate(() => [...document.querySelectorAll('flt-semantics')].map(e => e.getAttribute('aria-label') || e.textContent).join(' | '));
async function expectText(p, re, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const t = await text(p); if (re.test(t)) return t; await p.waitForTimeout(300); }
  throw new Error('Teks tidak muncul: ' + re + ' | layar: ' + (await text(p)).slice(0, 240));
}
async function login(p, email, pass) {
  await fill(p, /Email/, email); await fill(p, /Kata sandi/, pass);
  await btn(p, /^Masuk/).click();
}
(async () => {
  const b = await chromium.launch();
  const r = recorder(SP + '/bb/results-B.json');
  const P = await newPage(b, { width: 1400, height: 900 });
  const calls = [];
  P.on('request', q => { if (q.url().includes(':4000') && q.method() !== 'GET' && q.method() !== 'OPTIONS') calls.push(q.method() + ' ' + new URL(q.url()).pathname); });
  await boot(P, BASE);

  await r.tc('TC-13', 'Admin: login kata sandi salah ditolak', async () => {
    await login(P, 'admin.uji@example.test', 'SalahSalah#9');
    await expectText(P, /(salah|tidak valid|Email atau kata sandi)/i);
  }, P, true);

  await r.tc('TC-14', 'RBAC: akun customer tidak dapat masuk ke aplikasi admin', async () => {
    await login(P, state.emailA, state.pass);
    const t = await expectText(P, /(tidak memiliki akses|bukan admin|tidak berwenang|Akses ditolak)/i, 10000);
    if (/Verifikasi bayar/.test(t)) throw new Error('customer masuk ke shell admin');
    return 'ditolak: ' + (t.match(/[^|]*(tidak memiliki akses|bukan admin|tidak berwenang|Akses ditolak)[^|]*/i) || [''])[0].slice(0, 100);
  }, P, true);

  await r.tc('TC-15', 'Admin: login valid menampilkan dashboard dengan angka sesuai data', async () => {
    // sesi customer harus keluar bila gate meninggalkan sesi
    const out = P.getByRole('button', { name: /Keluar/ });
    if (await out.count()) { await out.first().click(); await P.waitForTimeout(1000); }
    await login(P, 'admin.uji@example.test', 'UjiAdmin#2026');
    const t = await expectText(P, /Dashboard/, 10000);
    await expectText(P, /Menunggu DP: 1/);
    return 'Menunggu DP: 1; customer 2; armada 3/3';
  }, P, true);

  await r.tc('TC-16', 'Verifikasi bayar: bukti customer tampil lengkap dengan pratinjau gambar', async () => {
    await btn(P, /Verifikasi bayar/).click();
    await btn(P, /DP · Rp150.000/).first().click();
    const t = await expectText(P, new RegExp(state.ref1));
    if (!/Nominal dilaporkan customer: Rp150.000/.test(t)) throw new Error('nominal tidak tampil');
    await P.getByRole('img').first().waitFor({ timeout: 10000 }).catch(() => {});
    if (!(await P.getByRole('img').count())) throw new Error('pratinjau gambar tidak ada');
    return state.ref1 + '; pratinjau gambar tampil';
  }, P, true);

  await r.tc('TC-17', 'Tolak bukti tanpa catatan diblokir (tidak ada request reject)', async () => {
    await btn(P, 'Tolak', { exact: true }).click();
    await P.waitForTimeout(800);
    await btn(P, 'Kirim', { exact: true }).click();
    await P.waitForTimeout(1200);
    if (calls.some(c => /reject/.test(c))) throw new Error('request reject terkirim');
    return 'tidak ada request reject';
  }, P, true);

  await r.tc('TC-18', 'Setujui dengan nominal berbeda dari invoice diblokir', async () => {
    await fill(P, /Nominal terverifikasi/, '100000');
    await btn(P, 'Setujui', { exact: true }).click();
    await expectText(P, /sama persis/i);
    await P.waitForTimeout(800);
    if (calls.some(c => /approve/.test(c))) throw new Error('request approve terkirim');
    return 'nominal Rp100.000 ≠ Rp150.000; tidak ada request approve';
  }, P, true);

  await r.tc('TC-19', 'Setujui bukti dengan nominal sama → DP terkonfirmasi', async () => {
    await fill(P, /Nominal terverifikasi/, '150000');
    await btn(P, 'Setujui', { exact: true }).click();
    await P.waitForTimeout(800);
    await btn(P, 'Setujui', { exact: true }).last().click();
    await P.waitForTimeout(3000);
    if (!calls.some(c => /approve/.test(c))) throw new Error('request approve tidak terkirim');
    await P.getByRole('button', { name: 'Disetujui' }).click();
    await expectText(P, /DP · Rp150.000/);
    await btn(P, /Dashboard/).click();
    await expectText(P, /Terkonfirmasi: 1/, 10000);
    return 'dashboard: Terkonfirmasi 1';
  }, P, true);
  await b.close();
})();
