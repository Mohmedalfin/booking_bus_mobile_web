// Black-box: tampilan Customer menyegarkan diri (polling) saat admin memutuskan pembayaran.
// Prasyarat: ./reset.sh dan customer Flutter web di :7001 dengan --dart-define=POLL_SECONDS=3.
const { chromium, newPage, boot, btn, fill } = require('./lib.cjs');
const API = 'http://127.0.0.1:4000/api/v1';
const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts';
const pass = 'UjiPassword#1';
const email = `rt.${Date.now()}@example.test`;
const text = (p) => p.evaluate(() => [...document.querySelectorAll('flt-semantics')].map(e => e.getAttribute('aria-label') || e.textContent).join(' | '));
async function expectText(p, re, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const t = await text(p); if (re.test(t)) return t; await p.waitForTimeout(300); }
  throw new Error('Teks tidak muncul: ' + re + ' | layar: ' + (await text(p)).slice(0, 240));
}
const post = async (path, token, body, form) => {
  const res = await fetch(API + path, { method: 'POST', headers: { authorization: 'Bearer ' + token, ...(form ? {} : { 'content-type': 'application/json' }) }, body: form ?? JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${JSON.stringify(json).slice(0, 200)}`);
  return json.data;
};
const signIn = async (mail, pw, create) => (await (await fetch(`${AUTH}:${create ? 'signUp' : 'signInWithPassword'}?key=x`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: mail, password: pw, returnSecureToken: true }) })).json()).idToken;
const wib = (plus) => new Date(Date.now() + 7 * 3600e3 + plus * 86400e3).toISOString().slice(0, 10);

(async () => {
  const token = await signIn(email, pass, true);
  await post('/auth/bootstrap', token, { nama: 'Uji Realtime', noHp: '081234567890' });
  const booking = await post('/bookings', token, { packageId: 'demo-pkg-01', busId: 'demo-bus-02', tanggalBerangkat: wib(12), tanggalPulang: wib(14), jumlahPeserta: 20, titikJemput: 'Semarang' });
  const form = new FormData();
  form.set('metode', 'Transfer'); form.set('jenis', 'DP');
  form.set('file', new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])], { type: 'image/png' }), 'bukti.png');
  const payment = await post(`/bookings/${booking.id}/payments`, token, null, form);

  const b = await chromium.launch();
  const p = await newPage(b, { width: 420, height: 860 });
  await boot(p, 'http://127.0.0.1:7001');
  await fill(p, 'Email', email); await fill(p, 'Kata sandi', pass);
  await btn(p, 'Masuk', { exact: true }).click();
  await expectText(p, /Kategori Perjalanan/, 20000);
  await p.getByRole('tab', { name: 'Pesanan' }).click();
  await btn(p, /BK-/).first().click();
  await expectText(p, /Menunggu verifikasi admin/);
  console.log('1. Detail Pending tampil, menunggu verifikasi');

  const adminToken = await signIn('admin.uji@example.test', 'UjiAdmin#2026');
  const t0 = Date.now();
  await post(`/admin/payments/${payment.id}/approve`, adminToken, {});
  console.log('2. Admin menyetujui DP lewat API');
  await expectText(p, /DP Dibayar/, 15000);
  console.log(`3. PASS layar customer berubah sendiri ke "DP Dibayar" dalam ${((Date.now() - t0) / 1000).toFixed(1)} dtk, tanpa muat ulang`);
  await b.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
