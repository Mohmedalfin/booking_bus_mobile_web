// Black box perjalanan (06B-5b): mulai/selesai butuh waktu keberangkatan tiba. Jam SERVER digeser lewat
// `BB_CLOCK_OFFSET_MINUTES=15840 ./api.sh` (harness emulator-only); klien dan token memakai jam nyata.
// Prasyarat: suiteA–D pada lingkungan yang sama.
const fs = require('fs');
const { chromium, newPage, SP, recorder, boot, btn, fill } = require('./lib.cjs');
const { expectText } = require('./suiteA.cjs');
const state = JSON.parse(fs.readFileSync(SP + '/bb/state.json'));
(async () => {
  const b = await chromium.launch();
  const r = recorder(SP + '/bb/results-E.json');
  const P = await newPage(b, { width: 1400, height: 900 });
  const A = await newPage(b, { width: 420, height: 860 });
  await boot(P, 'http://127.0.0.1:7002'); await boot(A, 'http://127.0.0.1:7001');
  await fill(P, /Email/, 'admin.uji@example.test'); await fill(P, /Kata sandi/, 'UjiAdmin#2026');
  await btn(P, /^Masuk/).click(); await expectText(P, /Dashboard/, 10000);
  const open = async (ref) => { await btn(P, /^Pesanan/).first().click(); await btn(P, new RegExp(ref)).first().click(); await expectText(P, /Riwayat/); };

  await r.tc('TC-27', 'Mulai perjalanan ditolak bila pelunasan belum diterima (pesanan 2)', async () => {
    await open(state.ref2);
    await btn(P, 'Mulai perjalanan').click();
    await expectText(P, /Pelunasan belum diterima/);
    return 'pesan: Pelunasan belum diterima; perjalanan belum dapat dimulai';
  }, P, true);

  await r.tc('TC-28', 'Mulai perjalanan pada pesanan lunas → Berjalan', async () => {
    await open(state.ref1);
    await btn(P, 'Mulai perjalanan').click();
    await expectText(P, /Perjalanan dimulai/);
    await btn(P, /Dashboard/).click();
    await expectText(P, /Berjalan: 1/, 10000);
    return 'dashboard: Berjalan 1';
  }, P, true);

  await r.tc('TC-29', 'Selesaikan perjalanan → Selesai; customer melihat status Selesai', async () => {
    await open(state.ref1);
    await btn(P, 'Selesaikan perjalanan').click();
    await expectText(P, /Perjalanan selesai/);
    await btn(P, /Dashboard/).click();
    await expectText(P, /Selesai: 1/, 10000);
    await fill(A, 'Email', state.emailA); await fill(A, 'Kata sandi', state.pass);
    await btn(A, 'Masuk', { exact: true }).click();
    await expectText(A, /Pilih paket perjalanan/);
    await A.getByRole('tab', { name: 'Pesanan' }).click();
    await expectText(A, new RegExp(state.ref1));
    await btn(A, new RegExp(state.ref1)).first().click();
    await expectText(A, /(Selesai|COMPLETED)/);
    return 'dashboard: Selesai 1; customer melihat pesanan selesai';
  }, A, true);
  await b.close();
})();
