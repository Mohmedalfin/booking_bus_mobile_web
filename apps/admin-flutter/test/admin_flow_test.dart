import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
    final cards = <Element>{};
    for (final label in [
      'Total Booking: 7',
      'Customer Terdaftar: 4',
      'Armada Aktif: 5',
      'Paket Aktif: 10',
    ]) {
      final metric = find.bySemanticsLabel(label);
      expect(metric, findsOneWidget);
      cards.add(
        find
            .ancestor(of: metric, matching: find.byType(Card))
            .evaluate()
            .single,
      );
    }
    expect(cards, hasLength(4));
  });

  testWidgets('dashboard memuat booking terbaru dan membuka menu operasional', (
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

    final listRequest = log.singleWhere(
      (request) => request.url.path.endsWith('/admin/bookings'),
    );
    expect(listRequest.url.queryParameters['limit'], '5');
    expect(find.text('Booking Terbaru'), findsOneWidget);
    expect(find.text('BK-ABC123'), findsOneWidget);
    expect(find.text('Total'), findsNothing);

    await tester.tap(find.byTooltip('Buka detail BK-ABC123'));
    await tester.pumpAndSettle();
    expect(find.byType(Dialog), findsOneWidget);
    await tester.tap(find.byTooltip('Tutup'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Lihat semua'));
    await tester.pumpAndSettle();
    expect(find.text('Kelola Booking'), findsOneWidget);
    expect(find.text('Total'), findsOneWidget);

    await tester.tap(find.bySemanticsLabel('Dashboard'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tinjau pembayaran'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Buka detail BK-ABC123'), findsNothing);
    expect(
      log.any((request) => request.url.path.endsWith('/admin/payments')),
      isTrue,
    );
  });

  testWidgets('dashboard menampilkan keadaan kosong pada layar sempit', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(768, 920);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: fakeApi((request) {
          final path = request.url.path;
          if (path.endsWith('/admin/dashboard')) {
            return ok({
              ...dashboardJson(),
              'totalBooking': 0,
              'pembayaranMenunggu': 0,
              'bookingPerStatus': <String, int>{},
            });
          }
          if (path.endsWith('/admin/bookings')) return ok([]);
          return _api(request);
        }),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Tidak ada bukti menunggu verifikasi'), findsOneWidget);
    expect(find.text('Tinjau pembayaran'), findsNothing);
    expect(find.text('Belum ada booking.'), findsOneWidget);
    expect(tester.takeException(), isNull);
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

  testWidgets(
    'booking panjang tetap terbaca dan detail bisa dibuka saat tabel digeser',
    (tester) async {
      tester.view.physicalSize = const Size(768, 920);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);

      const package =
          'Studi Lapangan Sejarah dan Budaya Yogyakarta Bersama Sekolah';
      const bus =
          'Mahendra Super High Deck Executive dengan Fasilitas Rombongan';
      final pending = {
        ...bookingJson(),
        'rincianHarga': {
          ...rincianJson(),
          'namaPaket': package,
          'namaBus': bus,
        },
      };
      final canceled = {
        ...bookingJson(status: 'Dibatalkan'),
        'id': 'b2',
        'kodeBooking': 'BK-BATAL2',
      };
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          api: fakeApi((request) {
            if (request.url.path.endsWith('/admin/bookings')) {
              return ok([pending, canceled]);
            }
            return _api(request, booking: pending);
          }),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel('Booking'));
      await tester.pumpAndSettle();

      final table = find.byType(DataTable);
      expect(find.text(package), findsOneWidget);
      expect(find.text(bus), findsOneWidget);
      expect(tester.getSize(find.text(package)).height, greaterThan(28));
      expect(tester.getSize(find.text(bus)).height, greaterThan(26));
      expect(
        find.byWidgetPredicate(
          (widget) => widget is Scrollbar && widget.thumbVisibility == true,
        ),
        findsOneWidget,
      );

      await tester.tap(find.widgetWithText(ChoiceChip, 'Dibatalkan  1'));
      await tester.pumpAndSettle();
      expect(find.text('BK-BATAL2'), findsOneWidget);
      expect(find.text(package), findsNothing);

      await tester.tap(find.widgetWithText(ChoiceChip, 'Semua  2'));
      await tester.pumpAndSettle();
      final detail = find.byTooltip('Buka detail BK-ABC123');
      await tester.ensureVisible(detail);
      await tester.pumpAndSettle();
      await tester.tap(detail);
      await tester.pumpAndSettle();
      expect(find.byType(Dialog), findsOneWidget);
      expect(tester.takeException(), isNull);

      await tester.tap(find.byTooltip('Tutup'));
      await tester.pumpAndSettle();
      tester.view.physicalSize = const Size(1440, 1000);
      await tester.pumpAndSettle();
      final card = find.ancestor(of: table, matching: find.byType(Card));
      expect(tester.getRect(table).left, tester.getRect(card.first).left);
      expect(tester.getRect(table).right, tester.getRect(card.first).right);
      expect(tester.takeException(), isNull);
    },
  );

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
    'antrean sempit dapat membuka bukti dan memuat ulang PDF yang gagal',
    (tester) async {
      tester.view.physicalSize = const Size(768, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      var proofRequests = 0;
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          api: fakeApi((request) {
            if (request.url.path.endsWith('/proof') && proofRequests++ == 0) {
              return apiError(404, 'NOT_FOUND');
            }
            return _api(request);
          }),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel('Verifikasi Pembayaran'));
      await tester.pumpAndSettle();

      final action = find.widgetWithText(TextButton, 'Tinjau');
      expect(
        find.byWidgetPredicate(
          (widget) => widget is Scrollbar && widget.thumbVisibility == true,
        ),
        findsOneWidget,
      );
      await tester.ensureVisible(action);
      await tester.pumpAndSettle();
      await tester.tap(action);
      await tester.pumpAndSettle();

      final proof = find.text('Bukti pembayaran');
      final amount = find.text('Nominal bukti');
      expect(
        tester.getTopLeft(proof).dy,
        greaterThan(tester.getTopLeft(amount).dy),
      );
      expect(find.text('Berkas bukti tidak dapat dimuat.'), findsOneWidget);

      final retry = find.widgetWithText(TextButton, 'Coba lagi');
      await tester.ensureVisible(retry);
      await tester.tap(retry);
      await tester.pumpAndSettle();
      expect(proofRequests, 2);
      expect(find.text('Unduh bukti (PDF)'), findsOneWidget);
      expect(
        find.widgetWithText(FilledButton, 'Setujui').hitTestable(),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('footer detail booking tetap terlihat saat riwayat digulir', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(768, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: fakeApi(_api),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.bySemanticsLabel('Booking'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('BK-ABC123'));
    await tester.pumpAndSettle();

    final invoice = find.widgetWithText(OutlinedButton, 'Invoice PDF');
    final footerY = tester.getTopLeft(invoice).dy;
    final historyAction = find.widgetWithText(TextButton, 'Lihat');
    await tester.ensureVisible(historyAction);
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(invoice).dy, footerY);
    expect(invoice.hitTestable(), findsOneWidget);

    await tester.tap(historyAction);
    await tester.pumpAndSettle();
    expect(find.text('Verifikasi BK-ABC123'), findsOneWidget);
    expect(find.byType(Dialog), findsOneWidget);
    expect(find.text('Unduh bukti (PDF)'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Setujui'), findsNothing);
    await tester.tap(find.byTooltip('Kembali ke booking'));
    await tester.pumpAndSettle();
    expect(find.byType(Dialog), findsOneWidget);
    expect(find.text('Verifikasi BK-ABC123'), findsNothing);
    expect(invoice.hitTestable(), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets(
    'verifikasi dari booking kembali dan menyegarkan status tanpa tumpukan',
    (tester) async {
      await _bigScreen(tester);
      var approved = false;
      var listLoads = 0;
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          api: fakeApi((request) {
            if (request.url.path.endsWith('/approve')) approved = true;
            if (request.url.path.endsWith('/admin/bookings')) listLoads++;
            return _api(
              request,
              booking: bookingJson(
                status: approved ? 'Lunas' : 'Pending',
                dibayar: approved ? 7000000 : 0,
              ),
              payment: paymentJson(status: approved ? 'Diterima' : 'Menunggu'),
            );
          }),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel('Booking'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('BK-ABC123'));
      await tester.pumpAndSettle();
      final review = find.widgetWithText(TextButton, 'Tinjau');
      await tester.ensureVisible(review);
      await tester.tap(review);
      await tester.pumpAndSettle();
      expect(find.byType(Dialog), findsOneWidget);
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(find.text('Verifikasi BK-ABC123'), findsNothing);
      expect(find.byType(Dialog), findsOneWidget);
      await tester.ensureVisible(review);
      await tester.tap(review);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Setujui'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Setujui').last);
      await tester.pumpAndSettle();
      expect(approved, isTrue);
      expect(find.byType(Dialog), findsOneWidget);
      expect(find.text('Verifikasi BK-ABC123'), findsNothing);
      expect(
        find.descendant(of: find.byType(Dialog), matching: find.text('Lunas')),
        findsOneWidget,
      );
      final loadsBeforeClose = listLoads;
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.pumpAndSettle();
      expect(find.byType(Dialog), findsNothing);
      expect(listLoads, loadsBeforeClose + 1);
      expect(find.text('Lunas'), findsWidgets);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'verifikasi gagal tetap di bukti dan bisa ditutup tanpa modal tersisa',
    (tester) async {
      await _bigScreen(tester);
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          api: fakeApi(
            (request) => request.url.path.endsWith('/approve')
                ? apiError(409, 'CONFLICT')
                : _api(request, payment: paymentJson()),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.bySemanticsLabel('Booking'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('BK-ABC123'));
      await tester.pumpAndSettle();
      final review = find.widgetWithText(TextButton, 'Tinjau');
      await tester.ensureVisible(review);
      await tester.tap(review);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Setujui'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Setujui').last);
      await tester.pumpAndSettle();
      expect(find.byType(Dialog), findsOneWidget);
      expect(find.text('Verifikasi BK-ABC123'), findsOneWidget);
      expect(
        tester
            .widget<FilledButton>(find.widgetWithText(FilledButton, 'Setujui'))
            .onPressed,
        isNotNull,
      );
      await tester.tap(find.byTooltip('Tutup'));
      await tester.pumpAndSettle();
      expect(find.byType(Dialog), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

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
    expect(find.text('Pembayaran'), findsOneWidget);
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
