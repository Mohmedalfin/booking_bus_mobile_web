// Black-box klien Customer (Flutter web debug, emulator Auth+Firestore, API nyata, data seed-demo).
// Prasyarat: ./setup.sh sekali, ./reset.sh, ./run-flutter.sh (customer di :7001).
const { chromium, newPage, SP, recorder, boot, btn, fill } = require('./lib.cjs');
const URL = 'http://127.0.0.1:7001';
const FX = SP + '/bb/fixtures/';
const state = { emailA: `budi.${Date.now()}@example.test`, emailB: `sari.${Date.now()}@example.test`, pass: 'UjiPassword#1' };
const text = (p) => p.evaluate(() => [...document.querySelectorAll('flt-semantics')].map(e => e.getAttribute('aria-label') || e.textContent).join(' | '));
async function expectText(p, re, ms = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const t = await text(p); if (re.test(t)) return t; await p.waitForTimeout(300); }
  throw new Error('Teks tidak muncul: ' + re + ' | layar: ' + (await text(p)).slice(0, 240));
}
const rupiah = (s) => Number(s.replace(/[^\d]/g, ''));
async function register(p, email, name) {
  await btn(p, 'Belum punya akun? Daftar').click();
  await fill(p, 'Email', email); await fill(p, 'Kata sandi', state.pass); await fill(p, 'Ulangi kata sandi', state.pass);
  await btn(p, 'Daftar', { exact: true }).click();
  await expectText(p, /Lengkapi profil/);
  await fill(p, 'Nama lengkap', name); await fill(p, 'Nomor HP', '081234567890');
  await btn(p, 'Simpan').click();
  await expectText(p, /Kategori Perjalanan/);
}
async function pickDay(p, label, day) {
  await p.getByRole('button', { name: new RegExp('^' + label) }).click();
  await p.waitForTimeout(700);
  await p.getByRole('button', { name: new RegExp('^' + day + ', ') }).first().click();
  await btn(p, 'OK').click();
  await p.waitForTimeout(500);
}
// Beranda → kategori → paket → Pilih Tanggal → isi rentang dan peserta → daftar bus tersedia.
async function toBusList(p, category, pkg, day, people) {
  await p.getByRole('button', { name: category, exact: true }).click();
  await expectText(p, new RegExp(pkg));
  await btn(p, new RegExp('Pilih Paket ' + pkg)).first().click();
  await expectText(p, /Biaya/);
  await btn(p, 'Pilih Tanggal', { exact: true }).click();
  await expectText(p, /Jadwal perjalanan/i);
  await pickDay(p, 'Tanggal berangkat', day);
}


const busCards = (p) => p.getByRole('button', { name: 'Pilih Bus', exact: true });
const upload = async (p, file) => {
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), btn(p, /Pilih file|\.(jpg|png|pdf) · /).click()]);
  await fc.setFiles(FX + file);
};

// Bus termurah (31 seat) tidak cukup untuk 40 peserta: Form Booking menolak, lalu pilih bus berikutnya.
async function pickBusFor40(p) {
  await busCards(p).first().click();
  await expectText(p, /Form Booking/);
  await fill(p, /Jumlah peserta/, '40');
  await btn(p, 'Lanjut ke Ringkasan').click();
  await expectText(p, /Melebihi kapasitas bus \(31\)/);
  await p.getByRole('button', { name: 'Back' }).click();
  await expectText(p, /Paket dipilih/);
  await busCards(p).nth(1).click();
  await expectText(p, /Form Booking/);
  await fill(p, /Jumlah peserta/, '40');
}
module.exports = { state, text, expectText, register, toBusList, rupiah, URL, FX, busCards, upload, pickBusFor40 };

if (require.main === module) (async () => {
  const b = await chromium.launch();
  const r = recorder(SP + '/bb/results-customer.json');
  const A = await newPage(b, { width: 420, height: 860 });
  const B = await newPage(b, { width: 420, height: 860 });
  await boot(A, URL);
  const S = { total: 0, buses: 0, code: '' };

  await r.tc('TC-C01', 'Daftar akun baru, lengkapi profil, beranda memuat 4 kategori', async () => {
    await register(A, state.emailA, 'Budi Santoso');
    const t = await text(A);
    for (const c of ['Study Tour', 'City Tour', 'Family Gathering', 'Ziarah']) if (!t.includes(c)) throw new Error('kategori hilang ' + c);
    return 'kategori lengkap';
  }, A, true);

  await r.tc('TC-C02', 'Pilih Tanggal: kembali terisi saran durasi paket, hanya bus tersedia yang tampil', async () => {
    await toBusList(A, 'Study Tour', 'Study Tour Bandung - Jogja', 28, 40);
    if (await A.getByRole('textbox', { name: /Jumlah peserta/ }).count()) throw new Error('jumlah peserta masih ada di Pilih Tanggal');
    await expectText(A, /Tanggal kembali: 30 Des 2026/);
    await expectText(A, /Lama sewa: 3 hari/);
    await btn(A, 'Cek Bus Tersedia').click();
    await expectText(A, /Paket dipilih/);
    await A.waitForTimeout(800);
    const bt = await text(A);
    const cards = bt.split('Paket dipilih')[1] || '';
    if (/total/i.test(cards) || !/Rp3\.500\.000 ?(per|\/) ?hari/.test(cards)) throw new Error('kartu bus: harus ada tarif per hari dan tanpa total');
    S.buses = await busCards(A).count();
    if (S.buses < 2) throw new Error('daftar bus terlalu sedikit: ' + S.buses);
    return S.buses + ' bus tersedia';
  }, A, true);

  await r.tc('TC-C03', 'Form Booking lalu Ringkasan: rincian = paket×peserta + tarif×hari', async () => {
    await pickBusFor40(A);
    await fill(A, 'Lokasi penjemputan', 'SMA Negeri 1 Semarang');
    await btn(A, 'Lanjut ke Ringkasan').click();
    const t = await expectText(A, /Ringkasan Booking/);
    const m = t.match(/Harga Paket \((Rp[\d.]+) × (\d+) orang\)[^R]*(Rp[\d.]+)[^]*?Harga Bus \((Rp[\d.]+) × (\d+) hari\)[^R]*(Rp[\d.]+)[^]*?Total[^R]*(Rp[\d.]+)/);
    if (!m) throw new Error('rincian tidak ditemukan: ' + t.slice(0, 400));
    const [, hp, n, sp, tf, d, sb, tot] = m;
    if (rupiah(hp) * +n !== rupiah(sp)) throw new Error('subtotal paket salah');
    if (rupiah(tf) * +d !== rupiah(sb)) throw new Error('subtotal bus salah');
    if (rupiah(sp) + rupiah(sb) !== rupiah(tot)) throw new Error('total salah');
    if (+n !== 40 || +d !== 3) throw new Error('peserta/hari salah');
    S.total = rupiah(tot);
    return `${sp} + ${sb} = ${tot}`;
  }, A, true);

  await r.tc('TC-C04', 'Bukti palsu (bukan gambar) ditolak di klien/server', async () => {
    await btn(A, 'Lanjut Pembayaran').click();
    const pay = await expectText(A, /Skema pembayaran/);
    // 30% × Rp72.500.000 = Rp21.750.000; nominal dihitung server, sisa dilunasi sebelum H-7.
    if (!/Bayar DP · Rp21\.750\.000/.test(pay) && !/Bayar DP Rp21\.750\.000/.test(pay)) throw new Error('tawaran DP salah: ' + pay.slice(0, 300));
    if (!/Sisa Rp50\.750\.000/.test(pay)) throw new Error('sisa DP salah');
    if (!/Bayar Lunas/.test(pay)) throw new Error('opsi lunas hilang');
    await btn(A, /^Bayar Lunas/).click();
    await expectText(A, /Rp72\.500\.000/);
    await btn(A, /^Bayar DP/).click();
    await btn(A, /^Transfer Bank/).first().click();
    await btn(A, 'Bayar', { exact: true }).click();
    await expectText(A, /Unggah bukti pembayaran/);
    await upload(A, 'bukti-palsu.jpg');
    await btn(A, 'Kirim bukti').click();
    return expectText(A, /Hanya file JPG, PNG atau PDF|Terjadi kesalahan|belum valid/).then(() => 'file palsu ditolak');
  }, A, true);

  await r.tc('TC-C05', 'Bukti > 5 MB ditolak', async () => {
    await upload(A, 'bukti-terlalu-besar.png');
    await expectText(A, /Ukuran file maksimal 5 MB/);
    return 'ditolak';
  }, A, true);

  await r.tc('TC-C06', 'Unggah bukti valid → Booking Berhasil → detail Pending menunggu verifikasi', async () => {
    await upload(A, 'bukti-transfer.png');
    await btn(A, 'Kirim bukti').click();
    const t = await expectText(A, /Booking Berhasil/, 15000);
    S.code = (t.match(/BK-[A-Z0-9]+/) || [''])[0];
    await btn(A, 'Kembali ke Home').click();
    await A.getByRole('tab', { name: 'Pesanan' }).click();
    await btn(A, /BK-/).first().click();
    const d = await expectText(A, /Menunggu verifikasi admin/);
    if (!/Pending/.test(d)) throw new Error('status bukan Pending');
    if (!/Bukti DP Transfer/.test(d)) throw new Error('bukti DP tidak tercatat sebagai DP');
    return S.code;
  }, A, true);

  await r.tc('TC-C07', 'Bus yang sama pada tanggal yang sama tidak lagi tersedia untuk customer lain', async () => {
    await boot(B, URL);
    await register(B, state.emailB, 'Sari Wulandari');
    await toBusList(B, 'Study Tour', 'Study Tour Bandung - Jogja', 28, 40);
    await btn(B, 'Cek Bus Tersedia').click();
    await expectText(B, /Paket dipilih/);
    await B.waitForTimeout(800);
    const n = await busCards(B).count();
    if (n !== S.buses - 1) throw new Error(`diharapkan ${S.buses - 1} bus, dapat ${n}`);
    return `${n} dari ${S.buses}`;
  }, B, true);

  await r.tc('TC-C08', 'Batalkan pesanan Pending → Dibatalkan, bus kembali tersedia', async () => {
    await btn(A, 'Batalkan pesanan').click();
    await fill(A, 'Alasan pembatalan', 'Jadwal sekolah berubah');
    await btn(A, 'Batalkan', { exact: true }).click();
    await expectText(A, /Dibatalkan/);
    await expectText(A, /Alasan pembatalan: Jadwal sekolah berubah/);
    await B.getByRole('button', { name: 'Back' }).click(); await B.waitForTimeout(500);
    await btn(B, 'Cek Bus Tersedia').click();
    await expectText(B, /Paket dipilih/);
    await B.waitForTimeout(800);
    const n = await busCards(B).count();
    if (n !== S.buses) throw new Error(`diharapkan ${S.buses} bus, dapat ${n}`);
    return 'bus tersedia kembali';
  }, A, true);

  await b.close();
})();
