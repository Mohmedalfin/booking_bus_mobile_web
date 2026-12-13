const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
// Direktori kerja (gitignored): fixture, bundel Firebase JS lokal, tangkapan layar, hasil.
const SP = process.env.BB_WORK || path.join(__dirname, '.work');
const DIST = SP + '/fbjs/dist';
fs.mkdirSync(SP + '/bb/shots', { recursive: true });
// SDK Firebase JS dimuat dari gstatic yang diblokir proxy sandbox; sajikan salinan lokal dari paket npm yang sama.
async function newPage(browser, viewport, shotsDir) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.route('https://www.gstatic.com/firebasejs/**', route => {
    const f = path.join(DIST, path.basename(new URL(route.request().url()).pathname));
    if (fs.existsSync(f)) return route.fulfill({ body: fs.readFileSync(f), contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } });
    return route.abort();
  });
  const page = await ctx.newPage();
  // Spanduk peringatan emulator Auth menutupi bilah navigasi bawah dan mencegat klik; bukan bagian aplikasi.
  await page.addInitScript(() => { const st = document.createElement('style'); st.textContent = '.firebase-emulator-warning{display:none!important}'; document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st)); });
  page.on('pageerror', e => console.log('PAGEERR', String(e).slice(0, 160)));
  return page;
}
module.exports = { chromium, newPage, SP };

const results = [];
function recorder(file) {
  const fsx = require('fs');
  return {
    async tc(id, title, fn, page, shot) {
      let status = 'PASS', note = '';
      try { note = (await fn()) || ''; } catch (e) { status = 'FAIL'; note = String(e.message).split('\n')[0].slice(0, 300); }
      if (page && shot) await page.screenshot({ path: `${SP}/bb/shots/${id}.png` }).catch(() => {});
      console.log(id, status, note);
      results.push({ id, title, status, note });
      fsx.writeFileSync(file, JSON.stringify(results, null, 2));
    },
  };
}
async function boot(p, url) {
  await p.goto(url, { waitUntil: 'load' });
  await p.waitForSelector('flt-semantics-placeholder', { state: 'attached', timeout: 60000 });
  await p.waitForTimeout(3000);
  const ph = await p.$('flt-semantics-placeholder'); if (ph) await ph.evaluate(e => e.click());
  await p.waitForTimeout(1000);
}
const btn = (p, name, o = {}) => p.getByRole('button', { name, ...o });
async function fill(p, label, value) {
  const t = p.getByRole('textbox', { name: label }).first();
  await t.click(); await t.fill(value);
}
module.exports.recorder = recorder; module.exports.boot = boot; module.exports.btn = btn; module.exports.fill = fill;
async function dump(p, n = 60) {
  return p.evaluate((n) => [...document.querySelectorAll('flt-semantics')].map(e => (e.getAttribute('role')||'-')+':'+((e.getAttribute('aria-label')||e.textContent)||'').slice(0,50)).filter(x => x.length > 3).filter((x,i,a)=>a.indexOf(x)===i).slice(0,n).join('\n'), n);
}
module.exports.dump = dump;
async function pickDate(p, which, day) {
  await p.getByRole('button', { name: 'Pilih tanggal' }).nth(which).click();
  await p.waitForTimeout(700);
  await p.getByRole('button', { name: new RegExp('^' + day + ', ') }).first().click();
  await p.getByRole('button', { name: 'OK' }).click();
  await p.waitForTimeout(500);
}
module.exports.pickDate = pickDate;
