import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mahendra_admin/features/auth/login_screen.dart';

import 'support/fakes.dart';

void _wide(WidgetTester tester) {
  tester.view.physicalSize = const Size(1600, 1000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

Reply? _base(http.Request r, {Reply? extra}) {
  final path = r.url.path;
  if (path.endsWith('/auth/me')) return ok(profileJson());
  if (path.endsWith('/admin/dashboard')) return ok(dashboardJson());
  return extra;
}

void main() {
  testWidgets('tanpa sesi menampilkan layar masuk admin', (tester) async {
    await tester.pumpWidget(
      testApp(auth: FakeAuth(), api: fakeApi((_) => null)),
    );
    await tester.pumpAndSettle();
    expect(find.byType(LoginScreen), findsOneWidget);
  });

  testWidgets('akun non-admin ditolak oleh gerbang peran', (tester) async {
    final api = fakeApi(
      (r) => r.url.path.endsWith('/auth/me')
          ? ok(profileJson(role: 'CUSTOMER'))
          : null,
    );
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: api,
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('bukan administrator'), findsOneWidget);
    expect(find.text('Dashboard'), findsNothing);
  });

  testWidgets('admin melihat dashboard dengan KPI dari server', (tester) async {
    _wide(tester);
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: fakeApi(_base),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Dashboard'), findsWidgets);
    expect(find.text('Rp330.000'), findsWidgets);
    expect(find.text('Rp770.000'), findsOneWidget);
  });

  testWidgets('error dashboard menampilkan coba lagi', (tester) async {
    _wide(tester);
    var calls = 0;
    final api = fakeApi((r) {
      if (r.url.path.endsWith('/admin/dashboard')) {
        calls++;
        return calls == 1
            ? apiError(503, 'DATABASE_UNAVAILABLE')
            : ok(dashboardJson());
      }
      return _base(r);
    });
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: api,
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Coba lagi'), findsOneWidget);
    await tester.tap(find.text('Coba lagi'));
    await tester.pumpAndSettle();
    expect(find.text('Rp770.000'), findsOneWidget);
  });

  group('verifikasi pembayaran', () {
    Future<List<http.Request>> openReview(
      WidgetTester tester, {
      Reply? Function(http.Request)? approve,
    }) async {
      _wide(tester);
      final log = <http.Request>[];
      final api = fakeApi((r) {
        final path = r.url.path;
        if (path.endsWith('/admin/payment-proofs') && r.method == 'GET') {
          return ok({
            'items': [proofJson()],
          });
        }
        if (path.endsWith('/admin/payment-proofs/pr1/file'))
          return binary([0x25, 0x50, 0x44, 0x46], 'application/pdf');
        if (path.endsWith('/admin/bookings/b1')) return ok(bookingJson());
        if (path.endsWith('/approve')) return approve?.call(r);
        if (path.endsWith('/reject')) return ok(proofJson(status: 'REJECTED'));
        return _base(r);
      }, log: log);
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          api: api,
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Verifikasi bayar'));
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining('DP · Rp330.000'));
      await tester.pumpAndSettle();
      return log;
    }

    testWidgets(
      'menampilkan pesanan, tagihan dan bukti; nominal tidak terisi otomatis',
      (tester) async {
        await openReview(tester);
        expect(find.textContaining('MB-261213-ABCDEF'), findsOneWidget);
        expect(find.textContaining('Tagihan DP: Rp330.000'), findsOneWidget);
        expect(find.text('Unduh PDF bukti'), findsOneWidget);
        final field = tester.widget<TextField>(
          find.widgetWithText(TextField, 'Nominal terverifikasi (Rp)'),
        );
        expect(field.controller!.text, isEmpty);
      },
    );

    testWidgets(
      'nominal berbeda dari invoice diblokir tanpa memanggil server',
      (tester) async {
        final log = await openReview(tester);
        await tester.enterText(
          find.widgetWithText(TextField, 'Nominal terverifikasi (Rp)'),
          '300000',
        );
        await tester.tap(find.text('Setujui'));
        await tester.pumpAndSettle();
        expect(log.where((r) => r.url.path.endsWith('/approve')), isEmpty);
        expect(find.textContaining('sama persis'), findsWidgets);
      },
    );

    testWidgets(
      'nominal sama + konfirmasi mengirim approve dengan expectedVersion',
      (tester) async {
        final log = await openReview(
          tester,
          approve: (_) => ok(
            proofJson(status: 'APPROVED'),
            meta: {'outcome': 'DP_CONFIRMED', 'reasonCode': null},
          ),
        );
        await tester.enterText(
          find.widgetWithText(TextField, 'Nominal terverifikasi (Rp)'),
          '330000',
        );
        await tester.tap(find.widgetWithText(FilledButton, 'Setujui'));
        await tester.pumpAndSettle();
        await tester.tap(find.widgetWithText(FilledButton, 'Setujui').last);
        await tester.pumpAndSettle();
        final approve = log.singleWhere((r) => r.url.path.endsWith('/approve'));
        expect(jsonDecode(approve.body), {
          'expectedVersion': 1,
          'verifiedAmount': '330000',
        });
      },
    );

    testWidgets('hasil rekonsiliasi diberi tahu ke admin', (tester) async {
      await openReview(
        tester,
        approve: (_) => ok(
          proofJson(status: 'APPROVED'),
          meta: {'outcome': 'RECONCILIATION', 'reasonCode': 'LATE_PAYMENT'},
        ),
      );
      await tester.enterText(
        find.widgetWithText(TextField, 'Nominal terverifikasi (Rp)'),
        '330000',
      );
      await tester.tap(find.widgetWithText(FilledButton, 'Setujui'));
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(FilledButton, 'Setujui').last);
      await tester.pumpAndSettle();
      expect(find.text('Perlu rekonsiliasi'), findsOneWidget);
      expect(find.textContaining('Pembayaran terlambat'), findsOneWidget);
    });

    testWidgets('tolak wajib catatan dan mengirimkannya', (tester) async {
      final log = await openReview(tester);
      await tester.tap(find.text('Tolak'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Kirim'));
      await tester.pumpAndSettle();
      expect(
        log.where((r) => r.url.path.endsWith('/reject')),
        isEmpty,
        reason: 'catatan kosong tidak dikirim',
      );
      await tester.tap(find.text('Tolak'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byType(TextField).last,
        'Nominal tidak sesuai mutasi',
      );
      await tester.tap(find.text('Kirim'));
      await tester.pumpAndSettle();
      final reject = log.singleWhere((r) => r.url.path.endsWith('/reject'));
      expect(jsonDecode(reject.body), {
        'expectedVersion': 1,
        'note': 'Nominal tidak sesuai mutasi',
      });
    });
  });

  testWidgets('pesanan CONFIRMED menawarkan mulai perjalanan dan batalkan', (
    tester,
  ) async {
    _wide(tester);
    final api = fakeApi((r) {
      final path = r.url.path;
      if (path.endsWith('/admin/bookings'))
        return ok({
          'items': [bookingJson(status: 'CONFIRMED')],
        });
      if (path.endsWith('/admin/bookings/b1'))
        return ok(bookingJson(status: 'CONFIRMED'));
      return _base(r);
    });
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: adminUser),
        api: api,
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pesanan').first);
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('MB-261213-ABCDEF · Paket A'));
    await tester.pumpAndSettle();
    expect(find.text('Mulai perjalanan'), findsOneWidget);
    expect(find.text('Batalkan'), findsOneWidget);
    expect(find.text('Selesaikan perjalanan'), findsNothing);
  });
}
