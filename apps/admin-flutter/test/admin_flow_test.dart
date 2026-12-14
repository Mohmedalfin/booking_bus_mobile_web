import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import 'support/fakes.dart';

Reply? _api(
  http.Request r, {
  String bookingStatus = 'Pending',
  List<http.Request>? log,
  Map<String, dynamic>? booking,
  Map<String, dynamic>? payment,
}) {
  final path = r.url.path;
  if (path.endsWith('/me')) return ok(profileJson());
  if (path.endsWith('/admin/dashboard')) return ok(dashboardJson());
  if (path.endsWith('/admin/payments') && r.method == 'GET') {
    return ok([payment ?? paymentJson()]);
  }
  if (path.endsWith('/admin/payments/pay1/proof')) {
    return binary([0x25, 0x50, 0x44, 0x46], 'application/pdf');
  }
  if (path.endsWith('/approve') || path.endsWith('/reject')) {
    return ok(paymentJson(status: 'Diterima'));
  }
  if (path.endsWith('/admin/bookings/b1/payments')) {
    return ok([payment ?? paymentJson(status: 'Diterima')]);
  }
  if (path.endsWith('/admin/bookings/b1')) {
    return ok(booking ?? bookingJson(status: bookingStatus));
  }
  if (path.endsWith('/admin/bookings')) {
    return ok([booking ?? bookingJson()]);
  }
  if (path.endsWith('/admin/buses') && r.method == 'GET') {
    return ok([busJson()]);
  }
  if (path.endsWith('/admin/buses') && r.method == 'POST') {
    return ok(busJson());
  }
  return null;
}

Future<void> _bigScreen(WidgetTester tester) async {
  tester.view.physicalSize = const Size(1440, 1000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

void main() {
  testWidgets('admin masuk dan melihat dashboard dengan kartu statistik', (
    tester,
  ) async {
    await _bigScreen(tester);
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: fakeApi(_api),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Dashboard'), findsWidgets);
    expect(find.bySemanticsLabel('Total Booking: 7'), findsOneWidget);
    expect(find.bySemanticsLabel('Customer Terdaftar: 4'), findsOneWidget);
    expect(find.bySemanticsLabel('Armada Aktif: 5'), findsOneWidget);
    expect(find.bySemanticsLabel('Paket Aktif: 10'), findsOneWidget);
  });

  testWidgets('akun customer ditolak di aplikasi admin', (tester) async {
    await _bigScreen(tester);
    final api = fakeApi(
      (r) =>
          r.url.path.endsWith('/me') ? ok(profileJson(role: 'customer')) : null,
    );
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: api,
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('bukan administrator'), findsOneWidget);
  });

  testWidgets('tabel booking menampilkan nama customer dan mencari kode', (
    tester,
  ) async {
    await _bigScreen(tester);
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: fakeApi(_api),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Booking'));
    await tester.pumpAndSettle();
    expect(find.text('BK-ABC123'), findsOneWidget);
    expect(find.text('Budi Santoso'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'tidak-ada');
    await tester.pumpAndSettle();
    expect(find.text('BK-ABC123'), findsNothing);
    expect(find.text('Tidak ada booking yang cocok.'), findsOneWidget);
  });

  testWidgets('setujui pembayaran memanggil approve setelah konfirmasi', (
    tester,
  ) async {
    await _bigScreen(tester);
    final log = <http.Request>[];
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: fakeApi(_api, log: log),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Verifikasi Pembayaran'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('BK-ABC123'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Rp7.000.000'), findsWidgets);
    await tester.tap(find.widgetWithText(FilledButton, 'Setujui'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Setujui').last);
    await tester.pumpAndSettle();
    expect(
      log.any((r) => r.method == 'POST' && r.url.path.endsWith('/approve')),
      isTrue,
    );
  });

  testWidgets('tolak pembayaran mengirim catatan untuk customer', (
    tester,
  ) async {
    await _bigScreen(tester);
    final log = <http.Request>[];
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: fakeApi(_api, log: log),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Verifikasi Pembayaran'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('BK-ABC123'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(OutlinedButton, 'Tolak'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, 'Nominal kurang');
    await tester.tap(find.widgetWithText(FilledButton, 'Kirim'));
    await tester.pumpAndSettle();
    final reject = log.firstWhere((r) => r.url.path.endsWith('/reject'));
    expect((jsonDecode(reject.body) as Map)['catatan'], 'Nominal kurang');
  });

  testWidgets(
    'tambah bus mengirim field berbahasa Indonesia dengan angka integer',
    (tester) async {
      await _bigScreen(tester);
      final log = <http.Request>[];
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          api: fakeApi(_api, log: log),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel('Bus'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tambah Bus'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Simpan'));
      await tester.pumpAndSettle();
      expect(find.text('Wajib diisi'), findsWidgets); // validasi klien
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Nama bus'),
        'Bus Dua',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Kelas (mis. Deluxe, Executive)'),
        'Executive',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Kapasitas (seat)'),
        '40',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Fasilitas (pisahkan dengan koma)'),
        'AC, Toilet',
      );
      await tester.enterText(
        find.widgetWithText(TextFormField, 'Tarif per hari (Rp)'),
        '2000000',
      );
      await tester.tap(find.widgetWithText(FilledButton, 'Simpan'));
      await tester.pumpAndSettle();
      final post = log.firstWhere(
        (r) => r.method == 'POST' && r.url.path.endsWith('/admin/buses'),
      );
      final body = jsonDecode(post.body) as Map<String, dynamic>;
      expect(body['kapasitas'], 40);
      expect(body['tarifPerhari'], 2000000);
      expect(body['fasilitas'], ['AC', 'Toilet']);
    },
  );

  // Skema DP: total 7.000.000 → DP 30% = 2.100.000.
  testWidgets('antrean verifikasi menandai DP; setujui DP menjadi DP Dibayar', (
    tester,
  ) async {
    await _bigScreen(tester);
    final log = <http.Request>[];
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: fakeApi(
          (r) => _api(
            r,
            log: log,
            booking: bookingJson(nominalDp: 2100000),
            payment: paymentJson(jenis: 'DP', nominal: 2100000),
          ),
          log: log,
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Verifikasi Pembayaran'));
    await tester.pumpAndSettle();
    expect(find.text('Jenis'), findsOneWidget);
    expect(find.text('DP'), findsWidgets);
    await tester.tap(find.text('BK-ABC123'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Setujui'));
    await tester.pumpAndSettle();
    expect(find.textContaining('menjadi DP Dibayar'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Setujui').last);
    await tester.pumpAndSettle();
    expect(
      log.any((r) => r.method == 'POST' && r.url.path.endsWith('/approve')),
      isTrue,
    );
  });

  testWidgets(
    'detail DP Dibayar: batas pelunasan, batal tersedia, selesai tidak',
    (tester) async {
      await _bigScreen(tester);
      tester.view.physicalSize = const Size(1440, 2400);
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          api: fakeApi(
            (r) => _api(
              r,
              booking: bookingJson(
                status: 'DP Dibayar',
                dibayar: 2100000,
                nominalDp: 2100000,
                batasPelunasan: '2026-12-18T16:59:59.999Z',
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel('Booking'));
      await tester.pumpAndSettle();
      expect(find.text('DP Dibayar'), findsWidgets);
      await tester.tap(find.text('BK-ABC123'));
      await tester.pumpAndSettle();
      expect(find.text('Batas pelunasan'), findsOneWidget);
      expect(find.text('18 Des 2026'), findsOneWidget);
      expect(find.text('Rp4.900.000'), findsWidgets);
      expect(find.text('Tandai Selesai'), findsNothing);
      await tester.tap(find.widgetWithText(OutlinedButton, 'Batalkan'));
      await tester.pumpAndSettle();
      expect(find.textContaining('dikembalikan ke customer'), findsOneWidget);
    },
  );
}
