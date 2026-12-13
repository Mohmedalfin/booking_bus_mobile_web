const fs = require('fs');
const { chromium, newPage, SP, boot, btn, fill, dump } = require('./lib.cjs');
const state = JSON.parse(fs.readFileSync(SP + '/bb/state.json'));
(async () => {
  const b = await chromium.launch();
  const B = await newPage(b, { width: 420, height: 860 });
  await boot(B, 'http://127.0.0.1:7001');
  await fill(B, 'Email', state.emailB); await fill(B, 'Kata sandi', state.pass);
  await btn(B, 'Masuk', { exact: true }).click(); await B.waitForTimeout(3000);
  await B.getByRole('tab', { name: 'Pesanan' }).click(); await B.waitForTimeout(1500);
  await B.getByRole('button', { name: /MB-/ }).first().click(); await B.waitForTimeout(2000);
  await btn(B, /Unggah bukti DP/).click(); await B.waitForTimeout(3000);
  console.log(await dump(B, 40));
  await b.close();
})();
