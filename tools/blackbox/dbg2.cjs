const { chromium, newPage, boot, btn, fill, dump } = require('./lib.cjs');
(async () => {
  const b = await chromium.launch();
  const P = await newPage(b, { width: 1400, height: 900 });
  await boot(P, 'http://127.0.0.1:7002');
  await fill(P, /Email/, 'admin.uji@example.test'); await fill(P, /Kata sandi/, 'UjiAdmin#2026');
  await btn(P, /^Masuk/).click(); await P.waitForTimeout(3000);
  await btn(P, /^Katalog/).click(); await P.waitForTimeout(1500);
  await P.getByRole('tab', { name: 'Kategori' }).click(); await P.waitForTimeout(1500);
  console.log(await dump(P, 60));
  await b.close();
})();
