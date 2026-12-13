import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mahendra_admin/features/catalog/catalog_screen.dart';
import 'package:mahendra_admin/features/settings/settings_screen.dart';

import 'support/fakes.dart';

void _wide(WidgetTester tester) {
  tester.view.physicalSize = const Size(1400, 1000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

Future<void> _open(
  WidgetTester tester,
  Widget screen,
  Responder r, {
  List<http.Request>? log,
}) async {
  _wide(tester);
  await tester.pumpWidget(
    testApp(
      auth: FakeAuth(user: adminUser),
      api: fakeApi(r, log: log),
      home: Scaffold(body: screen),
    ),
  );
  await tester.pumpAndSettle();
}

Map<String, Object?> _policy({String dpType = 'PERCENT'}) => {
  'id': 'v1',
  'note': 'Keputusan PO',
  'holdMinutes': 60,
  'bufferBeforeMinutes': 60,
  'bufferAfterMinutes': 60,
  'minLeadTimeHours': 24,
  'dpRule': dpType == 'PERCENT'
      ? {'type': 'PERCENT', 'percent': 30, 'roundingUnit': '1000'}
      : {'type': 'FIXED', 'amount': '500000'},
  'balanceDueRule': {'hoursBeforeDeparture': 72},
  'cancellationRule': {'note': 'x'},
  'createdAt': '2026-12-13T00:00:00.000Z',
};

void main() {
  group('Pengaturan', () {
    testWidgets(
      'rekening kosong: validasi lalu simpan dengan expectedVersion null',
      (tester) async {
        final log = <http.Request>[];
        await _open(tester, const SettingsScreen(), (r) {
          if (r.url.path.endsWith('/admin/payment-instructions')) {
            if (r.method == 'PUT') {
              return ok({
                'bankName': 'Bank A',
                'accountNumber': '123456',
                'accountHolder': 'PO',
                'note': null,
                'version': 1,
              });
            }
            return okNull();
          }
          if (r.url.path.endsWith('/admin/booking-policy')) {
            return ok({'active': null, 'history': <Object>[]});
          }
          return null;
        }, log: log);
        expect(find.textContaining('Belum diisi'), findsOneWidget);
        await tester.tap(find.text('Isi rekening'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Simpan'));
        await tester.pumpAndSettle();
        expect(find.text('Wajib diisi'), findsWidgets);
        expect(log.where((r) => r.method == 'PUT'), isEmpty);
        await tester.enterText(
          find.widgetWithText(TextFormField, 'Nama bank'),
          'Bank A',
        );
        await tester.enterText(
          find.widgetWithText(TextFormField, 'Nomor rekening'),
          '123456',
        );
        await tester.enterText(
          find.widgetWithText(TextFormField, 'Atas nama'),
          'PO',
        );
        await tester.tap(find.text('Simpan'));
        await tester.pumpAndSettle();
        final put = log.singleWhere((r) => r.method == 'PUT');
        expect(jsonDecode(put.body), {
          'expectedVersion': null,
          'bankName': 'Bank A',
          'accountNumber': '123456',
          'accountHolder': 'PO',
          'note': '',
          'extraAccounts': <Object>[],
          'qris': null,
          'cash': null,
        });
      },
    );

    testWidgets(
      'kebijakan aktif tampil dan versi baru mengirim expectedActivePolicyVersionId',
      (tester) async {
        final log = <http.Request>[];
        await _open(tester, const SettingsScreen(), (r) {
          if (r.url.path.endsWith('/admin/payment-instructions')) {
            return okNull();
          }
          if (r.url.path.endsWith('/admin/booking-policy/versions')) {
            return ok(_policy());
          }
          if (r.url.path.endsWith('/admin/booking-policy')) {
            return ok({
              'active': _policy(),
              'history': [_policy()],
            });
          }
          return null;
        }, log: log);
        expect(find.textContaining('Tahan DP: 60 menit'), findsOneWidget);
        expect(find.textContaining('DP: 30%'), findsOneWidget);
        await tester.ensureVisible(find.text('Buat versi baru'));
        await tester.tap(find.text('Buat versi baru'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Aktifkan versi'));
        await tester.pumpAndSettle();
        expect(
          find.text('Wajib diisi'),
          findsOneWidget,
          reason: 'catatan wajib',
        );
        expect(log.where((r) => r.method == 'POST'), isEmpty);
        await tester.enterText(
          find.widgetWithText(
            TextFormField,
            'Catatan perubahan (dasar keputusan PO)',
          ),
          'Rapat PO 14 Des',
        );
        await tester.tap(find.text('Aktifkan versi'));
        await tester.pumpAndSettle();
        final post = log.singleWhere((r) => r.method == 'POST');
        final body = jsonDecode(post.body) as Map<String, dynamic>;
        expect(body['expectedActivePolicyVersionId'], 'v1');
        expect(body['dpRule'], {
          'type': 'PERCENT',
          'percent': 30,
          'roundingUnit': '1000',
        });
        expect(body['cancellationRule'], {'note': 'x'});
      },
    );
  });

  group('Katalog', () {
    Map<String, Object?> pkg({bool published = true}) => {
      'id': 'p1',
      'categoryId': 'c1',
      'name': 'Study Tour Yogyakarta',
      'slug': 'study-tour',
      'description': 'Deskripsi',
      'routeScope': 'Semarang - Yogyakarta',
      'inclusions': ['Driver'],
      'photo': null,
      'startingDailyRate': '400000',
      'isPublished': published,
      'version': 3,
    };
    final bus = {
      'id': 'b1',
      'code': 'BUS-01',
      'name': 'Mahendra 01',
      'type': 'Big Bus',
      'capacity': 45,
      'plateNumber': null,
      'operationalStatus': 'ACTIVE',
      'isPublished': true,
      'version': 1,
    };

    Reply? api(http.Request r) {
      final p = r.url.path;
      if (p.endsWith('/admin/categories')) {
        return ok({
          'items': [
            {
              'id': 'c1',
              'name': 'Study Tour',
              'slug': 'study-tour',
              'description': null,
              'sortOrder': 0,
              'isPublished': true,
              'version': 1,
            },
          ],
        });
      }
      if (p.endsWith('/admin/packages'))
        return ok({
          'items': [pkg()],
        });
      if (p.endsWith('/admin/buses'))
        return ok({
          'items': [bus],
        });
      if (p.endsWith('/admin/packages/p1/tariffs'))
        return ok({'items': <Object>[]});
      if (p.endsWith('/admin/packages/p1/tariffs/b1')) {
        return ok({
          'id': 'p1_b1',
          'packageId': 'p1',
          'busId': 'b1',
          'dailyRate': '400000',
          'fees': [],
          'isActive': true,
          'version': 1,
        });
      }
      return null;
    }

    testWidgets('daftar paket menampilkan tarif mulai dan kategori', (
      tester,
    ) async {
      await _open(tester, const CatalogScreen(), api);
      expect(find.text('Study Tour Yogyakarta'), findsOneWidget);
      expect(
        find.textContaining('Study Tour · mulai Rp400.000/bus/hari'),
        findsOneWidget,
      );
    });

    testWidgets(
      'atur tarif: validasi nominal, biaya wajib dengan feeId otomatis',
      (tester) async {
        final log = <http.Request>[];
        await _open(tester, const CatalogScreen(), api, log: log);
        await tester.tap(find.text('Study Tour Yogyakarta'));
        await tester.pumpAndSettle();
        expect(find.text('Belum ada tarif'), findsOneWidget);
        await tester.tap(find.text('Atur tarif'));
        await tester.pumpAndSettle();
        await tester.enterText(
          find.widgetWithText(TextFormField, 'Tarif harian (Rp)'),
          '400.000',
        );
        await tester.tap(find.text('Simpan tarif'));
        await tester.pumpAndSettle();
        expect(find.text('Isi angka rupiah tanpa titik'), findsOneWidget);
        expect(log.where((r) => r.method == 'PUT'), isEmpty);
        await tester.enterText(
          find.widgetWithText(TextFormField, 'Tarif harian (Rp)'),
          '400000',
        );
        await tester.tap(find.text('Tambah biaya'));
        await tester.pumpAndSettle();
        await tester.enterText(
          find.widgetWithText(TextFormField, 'Nama biaya'),
          'Tol',
        );
        await tester.enterText(
          find.widgetWithText(TextFormField, 'Nominal (Rp)'),
          '100000',
        );
        await tester.tap(find.text('Simpan tarif'));
        await tester.pumpAndSettle();
        final put = log.singleWhere((r) => r.method == 'PUT');
        final body = jsonDecode(put.body) as Map<String, dynamic>;
        expect(body['expectedVersion'], isNull);
        expect(body['dailyRate'], '400000');
        expect(body['fees'], [
          {
            'feeId': 'tol',
            'name': 'Tol',
            'amount': '100000',
            'basis': 'PER_TRIP',
            'mandatory': true,
          },
        ]);
      },
    );
  });

  test('parseInclusions membuang kosong dan duplikat', () {
    expect(parseInclusions('Driver, BBM, driver, , Kru'), [
      'Driver',
      'BBM',
      'Kru',
    ]);
  });
}
