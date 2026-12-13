import 'dart:convert';

import 'package:booking_bus_mobile/core/auth/auth_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;

import 'package:booking_bus_mobile/features/booking/booking_success_screen.dart';

import 'support/fakes.dart';

const _user = SessionUser(uid: 'u1', email: 'budi@test.id');

Map<String, dynamic> _package() => {
  'id': 'p1',
  'categoryId': 'c1',
  'name': 'Study Tour Bandung - Jogja',
  'description': 'Kunjungan edukasi dua kota.',
  'routeScope': 'Bandung, Yogyakarta',
  'inclusions': ['Driver dan kru', 'BBM'],
  'startingDailyRate': '3200000',
  'photo': {'storageKey': 'asset:pkg-bandung-jogja.jpg', 'caption': null},
};

Map<String, dynamic> _busOption(String id, String name, String rate) => {
  'bus': {
    'id': id,
    'code': id.toUpperCase(),
    'name': name,
    'type': 'Deluxe',
    'capacity': 45,
    'facilities': ['AC', 'Toilet'],
    'photos': [
      {'storageKey': 'asset:bus-1.jpg', 'caption': null, 'order': 0},
    ],
  },
  'tariff': {
    'dailyRate': rate,
    'fees': [
      {
        'feeId': 'toll',
        'name': 'Tol dan parkir',
        'amount': '850000',
        'basis': 'PER_TRIP',
        'mandatory': true,
      },
    ],
  },
};

({int status, Object body})? _api(http.Request r) {
  final path = r.url.path;
  if (path.endsWith('/me')) return ok(profileJson());
  if (path.endsWith('/categories')) {
    return ok({
      'items': [
        {
          'id': 'c1',
          'name': 'Study Tour',
          'slug': 'study-tour',
          'description': null,
        },
        {'id': 'c2', 'name': 'Ziarah', 'slug': 'ziarah', 'description': null},
      ],
    });
  }
  if (path.endsWith('/packages')) {
    return ok({
      'items': r.url.queryParameters['categoryId'] == 'c1'
          ? [_package()]
          : <Object>[],
    });
  }
  if (path.endsWith('/packages/p1')) {
    return ok({
      ..._package(),
      'category': {'name': 'Study Tour'},
      'busOptions': [
        _busOption('b1', 'Mahendra Deluxe 1', '3200000'),
        _busOption('b2', 'Jetbus Executive 3', '3800000'),
      ],
    });
  }
  return null;
}

void main() {
  testWidgets('kategori → paket → detail → pilih bus menampilkan data server', (
    tester,
  ) async {
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: _user),
        api: fakeApi(_api),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Kategori Perjalanan'), findsOneWidget);
    expect(find.text('Study Tour'), findsOneWidget);
    expect(find.text('Ziarah'), findsOneWidget);

    await tester.tap(find.text('Study Tour'));
    await tester.pumpAndSettle();
    expect(find.text('Study Tour Bandung - Jogja'), findsOneWidget);
    expect(find.textContaining('Rp3.200.000'), findsOneWidget);

    await tester.tap(find.text('Study Tour Bandung - Jogja'));
    await tester.pumpAndSettle();
    expect(find.text('Biaya'), findsOneWidget);
    expect(find.textContaining('Tol dan parkir'), findsOneWidget);

    await tester.tap(find.text('Pilih Bus'));
    await tester.pumpAndSettle();
    expect(find.text('Paket dipilih'), findsOneWidget);
    expect(find.text('Mahendra Deluxe 1'), findsOneWidget);
    expect(find.text('Jetbus Executive 3'), findsOneWidget);
    expect(find.text('Pilih Bus'), findsWidgets);
  });

  testWidgets('kategori tanpa paket menampilkan keadaan kosong', (
    tester,
  ) async {
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: _user),
        api: fakeApi(_api),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ziarah'));
    await tester.pumpAndSettle();
    expect(find.text('Belum ada paket pada kategori ini.'), findsOneWidget);
  });

  testWidgets('lupa kata sandi mengirim email reset dengan respons seragam', (
    tester,
  ) async {
    final auth = FakeAuth();
    await tester.pumpWidget(testApp(auth: auth, api: fakeApi((_) => null)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Lupa kata sandi?'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Kirim tautan reset'));
    await tester.pumpAndSettle();
    expect(find.text('Masukkan email yang valid'), findsOneWidget);
    await tester.enterText(find.byType(TextFormField), 'budi@test.id');
    await tester.tap(find.text('Kirim tautan reset'));
    await tester.pumpAndSettle();
    expect(auth.lastResetEmail, 'budi@test.id');
    expect(find.textContaining('Jika email terdaftar'), findsWidgets);
  });

  testWidgets('pesanan saya dapat difilter menurut status tampilan', (
    tester,
  ) async {
    Map<String, dynamic> booking(String id, String code, String display) => {
      ...bookingJson(display: display),
      'id': id,
      'code': code,
    };
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: _user),
        api: fakeApi((r) {
          if (r.url.path.endsWith('/bookings')) {
            return ok({
              'items': [
                booking('b1', 'MB-1', 'Pending'),
                booking('b2', 'MB-2', 'Lunas'),
                booking('b3', 'MB-3', 'Dibatalkan'),
              ],
            });
          }
          return _api(r);
        }),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pesanan'));
    await tester.pumpAndSettle();
    expect(find.text('MB-1'), findsOneWidget);
    expect(find.text('MB-2'), findsOneWidget);
    await tester.tap(find.widgetWithText(ChoiceChip, 'Lunas'));
    await tester.pumpAndSettle();
    expect(find.text('MB-2'), findsOneWidget);
    expect(find.text('MB-1'), findsNothing);
    expect(find.text('MB-3'), findsNothing);
  });

  testWidgets('ubah profil mengirim expectedVersion dan menampilkan hasil', (
    tester,
  ) async {
    final log = <http.Request>[];
    await tester.pumpWidget(
      testApp(
        auth: FakeAuth(user: _user),
        api: fakeApi((r) {
          if (r.method == 'PATCH' && r.url.path.endsWith('/me')) {
            return ok({...profileJson(), 'name': 'Budi Santoso', 'version': 2});
          }
          return _api(r);
        }, log: log),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Profil'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ubah profil'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Nama lengkap'),
      'Budi Santoso',
    );
    await tester.tap(find.text('Simpan perubahan'));
    await tester.pumpAndSettle();
    final patch = log.firstWhere((r) => r.method == 'PATCH');
    final body = jsonDecode(patch.body) as Map<String, dynamic>;
    expect(body['expectedVersion'], 1);
    expect(body['name'], 'Budi Santoso');
    expect(body.containsKey('role'), isFalse);
    expect(find.text('Budi Santoso'), findsOneWidget);
  });

  testWidgets('keluar meminta konfirmasi sebelum sign out', (tester) async {
    final auth = FakeAuth(user: _user);
    await tester.pumpWidget(testApp(auth: auth, api: fakeApi(_api)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Profil'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(OutlinedButton, 'Keluar'));
    await tester.pumpAndSettle();
    expect(find.text('Keluar dari akun?'), findsOneWidget);
    await tester.tap(find.text('Batal'));
    await tester.pumpAndSettle();
    expect(auth.current, isNotNull);
    await tester.tap(find.widgetWithText(OutlinedButton, 'Keluar'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(TextButton, 'Keluar'));
    await tester.pumpAndSettle();
    expect(auth.current, isNull);
  });

  testWidgets('Booking Berhasil menampilkan kode dan kembali ke awal', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () => Navigator.of(context).push<void>(
                MaterialPageRoute<void>(
                  builder: (_) =>
                      const BookingSuccessScreen(code: 'MB-261213-ABC123'),
                ),
              ),
              child: const Text('buka'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('buka'));
    await tester.pumpAndSettle();
    expect(find.text('Booking Berhasil!'), findsOneWidget);
    expect(find.text('MB-261213-ABC123'), findsOneWidget);
    await tester.tap(find.text('Kembali ke Home'));
    await tester.pumpAndSettle();
    expect(find.text('buka'), findsOneWidget);
  });
}
