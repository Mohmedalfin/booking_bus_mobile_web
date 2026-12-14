import 'dart:convert';

import 'package:booking_bus_mobile/core/auth/auth_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import 'support/fakes.dart';

const _user = SessionUser(uid: 'u1', email: 'budi@test.id');

/// Respons katalog dan pemesanan; `submit` menentukan hasil POST /bookings.
({int status, Object body})? _api(
  http.Request r, {
  ({int status, Object body}) Function()? submit,
  List<Map<String, dynamic>> payments = const [],
  Map<String, dynamic>? booking,
}) {
  final path = r.url.path;
  if (path.endsWith('/me')) return ok(profileJson());
  if (path.endsWith('/categories')) {
    return ok(['Study Tour', 'City Tour', 'Family Gathering', 'Ziarah']);
  }
  if (path.endsWith('/packages')) return ok([packageJson()]);
  if (path.endsWith('/packages/p1')) return ok(packageJson());
  if (path.endsWith('/availability')) {
    return ok({
      'jumlahHari': 2,
      'buses': [
        {...busJson(), 'rincianHarga': rincianJson()},
      ],
    });
  }
  if (path.endsWith('/pricing/quote')) {
    return ok({'rincianHarga': rincianJson(), 'tersedia': true});
  }
  if (path.endsWith('/payment-instructions')) {
    return ok({
      'transfer': [
        {'bank': 'BCA', 'noRekening': '1234567890', 'atasNama': 'PO Mahendra'},
      ],
      'qris': null,
      'cash': null,
    });
  }
  if (path.endsWith('/payments')) return ok(payments);
  if (path.endsWith('/bookings') && r.method == 'POST') {
    return submit?.call() ?? ok(bookingJson());
  }
  if (path.endsWith('/bookings')) return ok([bookingJson()]);
  if (path.endsWith('/bookings/b1')) return ok(booking ?? bookingJson());
  return null;
}

Future<void> _toReview(WidgetTester tester) async {
  tester.view.physicalSize = const Size(2400, 4800);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.tap(find.text('Study Tour'));
  await tester.pumpAndSettle();
  await tester.tap(find.bySemanticsLabel('Pilih Paket Paket Jogja'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Pilih Tanggal'));
  await tester.pumpAndSettle();

  await tester.tap(find.text('Tanggal berangkat'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();
  // Tanggal kembali terisi saran durasi paket (2 hari).
  expect(find.textContaining('Lama sewa: 2 hari'), findsOneWidget);

  // Jumlah peserta tidak lagi diisi di Pilih Tanggal.
  expect(find.widgetWithText(TextFormField, 'Jumlah peserta'), findsNothing);
  await tester.tap(find.text('Cek Bus Tersedia'));
  await tester.pumpAndSettle();
  expect(find.text('Bus Satu'), findsOneWidget);
  // Kartu bus menampilkan tarif per hari tanpa total; peserta diisi di Form Booking.
  expect(find.textContaining('total'), findsNothing);
  expect(find.textContaining('/hari'), findsWidgets);
  await tester.tap(find.widgetWithText(FilledButton, 'Pilih Bus'));
  await tester.pumpAndSettle();

  await tester.enterText(
    find.widgetWithText(TextFormField, 'Jumlah peserta'),
    '40',
  );
  await tester.enterText(
    find.widgetWithText(TextFormField, 'Lokasi penjemputan'),
    'Sekolah',
  );
  await tester.tap(find.text('Lanjut ke Ringkasan'));
  await tester.pumpAndSettle();
  expect(find.text('Ringkasan Booking'), findsOneWidget);
}

void main() {
  testWidgets(
    'pengguna baru melengkapi profil dengan field berbahasa Indonesia',
    (tester) async {
      final log = <http.Request>[];
      var provisioned = false;
      final api = fakeApi((r) {
        if (r.url.path.endsWith('/me')) {
          return provisioned
              ? ok(profileJson())
              : apiError(403, 'PROFILE_NOT_PROVISIONED');
        }
        if (r.url.path.endsWith('/auth/bootstrap')) {
          provisioned = true;
          return ok(profileJson());
        }
        return _api(r);
      }, log: log);
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: _user),
          api: api,
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Lengkapi profil'), findsOneWidget);
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Nama lengkap'),
        'Budi',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Nomor HP'),
        '081200000000',
      );
      await tester.tap(find.text('Simpan'));
      await tester.pumpAndSettle();

      final body =
          jsonDecode(
                log
                    .firstWhere((r) => r.url.path.endsWith('/auth/bootstrap'))
                    .body,
              )
              as Map<String, dynamic>;
      expect(body.keys, containsAll(['nama', 'noHp']));
      expect(body.containsKey('role'), isFalse);
      expect(find.text('Study Tour'), findsOneWidget);
    },
  );

  testWidgets('akun admin tidak masuk ke aplikasi customer', (tester) async {
    final api = fakeApi(
      (r) => r.url.path.endsWith('/me') ? ok(profileJson(role: 'admin')) : null,
    );
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: _user),
        api: api,
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('aplikasi web admin'), findsOneWidget);
  });

  testWidgets(
    'alur pesan: paket → tanggal → bus → form → ringkasan → submit dengan expectedTotal',
    (tester) async {
      final log = <http.Request>[];
      final api = fakeApi(_api, log: log);
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: _user),
          api: api,
        ),
      );
      await tester.pumpAndSettle();
      await _toReview(tester);

      // Rincian dari server: paket × peserta + tarif bus × hari.
      expect(find.textContaining('Rp4.000.000'), findsOneWidget);
      expect(find.textContaining('Rp3.000.000'), findsOneWidget);
      expect(find.textContaining('Rp7.000.000'), findsWidgets);

      await tester.tap(find.text('Lanjut Pembayaran'));
      await tester.pumpAndSettle();

      final submit = log.firstWhere(
        (r) => r.method == 'POST' && r.url.path.endsWith('/bookings'),
      );
      final body = jsonDecode(submit.body) as Map<String, dynamic>;
      expect(body['expectedTotal'], 7000000);
      expect(body['busId'], 'bus1');
      expect(body['jumlahPeserta'], 40);
      expect(body['tanggalPulang'], isNot(body['tanggalBerangkat']));
      expect(
        body.keys,
        isNot(contains('totalHarga')),
        reason: 'klien tidak menetapkan harga final',
      );
      expect(find.text('Pembayaran'), findsWidgets);
      expect(find.text('Transfer Bank'), findsOneWidget);
    },
  );

  testWidgets('409 PRICE_CHANGED menampilkan pesan dan tetap di ringkasan', (
    tester,
  ) async {
    final api = fakeApi(
      (r) => _api(r, submit: () => apiError(409, 'PRICE_CHANGED')),
    );
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: _user),
        api: api,
      ),
    );
    await tester.pumpAndSettle();
    await _toReview(tester);
    await tester.tap(find.text('Lanjut Pembayaran'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Harga berubah'), findsOneWidget);
    expect(find.text('Ringkasan Booking'), findsOneWidget);
  });

  testWidgets('409 SCHEDULE_CONFLICT menampilkan pesan bus tidak tersedia', (
    tester,
  ) async {
    final api = fakeApi(
      (r) => _api(r, submit: () => apiError(409, 'SCHEDULE_CONFLICT')),
    );
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: _user),
        api: api,
      ),
    );
    await tester.pumpAndSettle();
    await _toReview(tester);
    await tester.tap(find.text('Lanjut Pembayaran'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Bus tidak tersedia'), findsOneWidget);
  });

  testWidgets(
    'detail Pending: catatan penolakan admin tampil, unggah ulang tersedia, batalkan mengirim alasan',
    (tester) async {
      final log = <http.Request>[];
      final api = fakeApi((r) {
        if (r.url.path.endsWith('/bookings/b1/cancel')) {
          return ok(bookingJson(status: 'Dibatalkan', alasanBatal: 'Batal'));
        }
        return _api(
          r,
          payments: [paymentJson(status: 'Ditolak', catatan: 'Nominal kurang')],
        );
      }, log: log);
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: _user),
          api: api,
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Pesanan'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('MB-261214-ABCDEF'));
      await tester.pumpAndSettle();

      expect(
        find.textContaining('Catatan admin: Nominal kurang'),
        findsWidgets,
      );
      expect(find.text('Unggah ulang bukti'), findsOneWidget);

      await tester.scrollUntilVisible(
        find.text('Batalkan pesanan'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.tap(find.text('Batalkan pesanan'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, 'Batal');
      await tester.tap(find.text('Batalkan'));
      await tester.pumpAndSettle();

      final cancel = log.firstWhere((r) => r.url.path.endsWith('/cancel'));
      expect((jsonDecode(cancel.body) as Map)['alasan'], 'Batal');
    },
  );

  testWidgets('booking Lunas tidak menawarkan pembayaran atau pembatalan', (
    tester,
  ) async {
    final api = fakeApi(
      (r) => _api(
        r,
        booking: bookingJson(status: 'Lunas', dibayar: 7000000),
        payments: [paymentJson(status: 'Diterima')],
      ),
    );
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: _user),
        api: api,
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pesanan'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('MB-261214-ABCDEF'));
    await tester.pumpAndSettle();
    expect(find.text('Batalkan pesanan'), findsNothing);
    expect(find.text('Bayar sekarang'), findsNothing);
    expect(find.textContaining('Terverifikasi'), findsWidgets);
  });

  // Skema DP (BR-PAY-09..11): total 7.000.000 → DP 30% = 2.100.000; nominal dari server.
  const dp = 2100000;
  const batasLunas = '2026-12-18T16:59:59.999Z';

  Future<void> openDetail(
    WidgetTester tester,
    Map<String, dynamic> booking,
    List<Map<String, dynamic>> payments,
  ) async {
    final api = fakeApi((r) => _api(r, booking: booking, payments: payments));
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: _user),
        api: api,
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pesanan'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('MB-261214-ABCDEF'));
    await tester.pumpAndSettle();
  }

  testWidgets(
    'Pending dengan DP: pilih skema DP atau Lunas, nominal dari server',
    (tester) async {
      tester.view.physicalSize = const Size(2400, 4800);
      addTearDown(tester.view.reset);
      await openDetail(
        tester,
        bookingJson(nominalDp: dp, batasPelunasan: batasLunas),
        const [],
      );
      await tester.tap(find.text('Bayar sekarang'));
      await tester.pumpAndSettle();

      expect(find.text('Skema pembayaran'), findsOneWidget);
      // DP terpilih lebih dulu: nominal = DP, sisa dan batas pelunasan diinformasikan.
      expect(find.text('Rp2.100.000'), findsWidgets);
      expect(find.textContaining('Sisa Rp4.900.000'), findsOneWidget);
      expect(find.textContaining('18 Des 2026'), findsWidgets);

      await tester.tap(find.textContaining('Bayar Lunas'));
      await tester.pumpAndSettle();
      expect(find.text('Rp7.000.000'), findsWidgets);
    },
  );

  testWidgets('Pending tanpa DP (berangkat mendadak): hanya bayar lunas', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(2400, 4800);
    addTearDown(tester.view.reset);
    await openDetail(tester, bookingJson(), const []);
    await tester.tap(find.text('Bayar sekarang'));
    await tester.pumpAndSettle();
    expect(find.text('Skema pembayaran'), findsNothing);
    expect(find.text('Rp7.000.000'), findsWidgets);
  });

  testWidgets(
    'DP Dibayar: sisa dilunasi sebelum batas, tidak ada batalkan sendiri',
    (tester) async {
      tester.view.physicalSize = const Size(2400, 4800);
      addTearDown(tester.view.reset);
      await openDetail(
        tester,
        bookingJson(
          status: 'DP Dibayar',
          dibayar: dp,
          nominalDp: dp,
          batasPelunasan: batasLunas,
        ),
        [paymentJson(status: 'Diterima', jenis: 'DP')],
      );
      expect(find.text('DP Dibayar'), findsWidgets);
      expect(find.textContaining('Lunasi sebelum 18 Des 2026'), findsWidgets);
      expect(find.textContaining('Bukti DP Transfer'), findsWidgets);
      expect(find.text('Batalkan pesanan'), findsNothing);

      await tester.tap(find.text('Bayar pelunasan'));
      await tester.pumpAndSettle();
      expect(find.text('Pelunasan'), findsWidgets);
      expect(find.text('Rp4.900.000'), findsWidgets);
      expect(find.text('Skema pembayaran'), findsNothing);
    },
  );

  testWidgets(
    'Dibatalkan: DP hangus dijelaskan; batal oleh PO dikembalikan manual',
    (tester) async {
      tester.view.physicalSize = const Size(2400, 4800);
      addTearDown(tester.view.reset);
      await openDetail(
        tester,
        bookingJson(
          status: 'Dibatalkan',
          dibayar: dp,
          danaPembatalan: 'HANGUS',
          alasanBatal: 'Melewati batas pelunasan',
        ),
        [paymentJson(status: 'Diterima', jenis: 'DP')],
      );
      expect(find.textContaining('tidak dikembalikan'), findsWidgets);
    },
  );
}
