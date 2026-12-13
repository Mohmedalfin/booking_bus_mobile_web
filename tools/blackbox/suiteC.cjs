// Verifikasi lintas klien: hasil keputusan admin terlihat oleh customer.
const fs = require('fs');
const { chromium, newPage, SP, recorder, boot, btn, fill } = require('./lib.cjs');
const state = JSON.parse(fs.readFileSync(SP + '/bb/state.json'));
const text = (p) => p.evaluate(() => [...document.querySelectorAll('flt-semantics')].map(e => e.getAttribute('aria-label') || e.textContent).join(' | '));
async function expectText(p, re, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const t = await text(p); if (re.test(t)) return t; await p.waitForTimeout(300); }
  throw new Error('Teks tidak muncul: ' + re + ' | layar: ' + (await text(p)).slice(0, 240));
}
(async () => {
  const b = await chromium.launch();
  const r = recorder(SP + '/bb/results-C.json');
  const A = await newPage(b, { width: 420, height: 860 });
  await boot(A, 'http://127.0.0.1:7001');
  await r.tc('TC-20', 'Customer melihat pesanan terkonfirmasi & DP terbayar setelah disetujui admin', async () => {
    await fill(A, 'Email', state.emailA); await fill(A, 'Kata sandi', state.pass);
    await btn(A, 'Masuk', { exact: true }).click();
    await expectText(A, /Pilih paket perjalanan/);
    await A.getByRole('tab', { name: 'Pesanan' }).click();
    await btn(A, new RegExp(state.ref1)).first().click();
    const t = await expectText(A, /Terbayar Rp150\.000/);
    if (!/sisa Rp350\.000/.test(t)) throw new Error('sisa tagihan salah');
    if (/Unggah bukti DP/.test(t)) throw new Error('tombol unggah DP masih ada');
    return 'Terbayar Rp150.000 · sisa Rp350.000';
  }, A, true);
  await b.close();
})();
