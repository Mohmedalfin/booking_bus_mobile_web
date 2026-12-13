import 'dart:convert';

import 'package:booking_bus_mobile/core/app_scope.dart';
import 'package:booking_bus_mobile/core/auth/auth_service.dart';
import 'package:booking_bus_mobile/features/booking/booking_review_screen.dart';
import 'package:booking_bus_mobile/features/my_bookings/booking_detail_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:mahendra_api/mahendra_api.dart';

import 'support/fakes.dart';

const _user = SessionUser(uid: 'u1', email: 'budi@test.id');

({int status, Object body})? _catalog(http.Request r) {
  final path = r.url.path;
  if (path.endsWith('/me')) return ok(profileJson());
  if (path.endsWith('/categories')) {
    return ok({
      'items': [
        {'id': 'c1', 'name': 'Wisata', 'slug': 'wisata', 'description': null},
      ],
    });
  }
  if (path.endsWith('/packages')) {
    return ok({
      'items': [
        {
          'id': 'p1',
          'categoryId': 'c1',
          'name': 'Paket Jogja',
          'description': null,
          'routeScope': 'Semarang – Yogyakarta',
          'inclusions': <String>[],
          'startingDailyRate': '500000',
        },
      ],
    });
  }
  return null;
}

void main() {
  testWidgets(
    'pengguna baru melengkapi profil lalu melihat kategori dan paket',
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
        return _catalog(r);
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

      final bootstrap = log.firstWhere(
        (r) => r.url.path.endsWith('/auth/bootstrap'),
      );
      final body = jsonDecode(bootstrap.body) as Map<String, dynamic>;
      expect(body.keys, containsAll(['name', 'phone']));
      expect(
        body.containsKey('role'),
        isFalse,
        reason: 'klien tidak menentukan peran',
      );
      expect(find.text('Wisata'), findsOneWidget);
      await tester.tap(find.text('Wisata'));
      await tester.pumpAndSettle();
      expect(find.text('Paket Jogja'), findsOneWidget);
      expect(find.textContaining('Rp500.000'), findsOneWidget);
    },
  );

  testWidgets('akun admin tidak masuk ke aplikasi customer', (tester) async {
    final api = fakeApi(
      (r) => r.url.path.endsWith('/me') ? ok(profileJson(role: 'ADMIN')) : null,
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
    'error jaringan menampilkan pesan dan tombol coba lagi yang memuat ulang',
    (tester) async {
      var attempts = 0;
      final api = fakeApi((r) {
        if (r.url.path.endsWith('/me')) return ok(profileJson());
        if (r.url.path.endsWith('/categories') ||
            r.url.path.endsWith('/packages')) {
          attempts++;
          return attempts <= 1
              ? apiError(503, 'DATABASE_UNAVAILABLE')
              : _catalog(r);
        }
        return null;
      });
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: _user),
          api: api,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Coba lagi'), findsOneWidget);
      await tester.tap(find.text('Coba lagi'));
      await tester.pumpAndSettle();
      expect(find.text('Wisata'), findsOneWidget);
    },
  );

  group('detail pesanan', () {
    Future<void> openDetail(WidgetTester tester, CustomerApi api) async {
      await tester.pumpWidget(
        AppScope(
          key: UniqueKey(),
          auth: FakeAuth(user: _user),
          api: api,
          child: const MaterialApp(home: BookingDetailScreen(bookingId: 'b1')),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets(
      'menampilkan displayStatus dari server dan tombol unggah untuk invoice OPEN',
      (tester) async {
        final api = fakeApi((r) {
          if (r.url.path.endsWith('/bookings/b1')) return ok(bookingJson());
          if (r.url.path.endsWith('/bookings/b1/proofs')) {
            return ok({'items': <Object>[]});
          }
          return null;
        });
        await openDetail(tester, api);
        expect(find.text('Pending'), findsOneWidget);
        expect(find.text('Bayar DP'), findsOneWidget);
        await tester.scrollUntilVisible(find.text('Batalkan pesanan'), 300);
        expect(find.text('Batalkan pesanan'), findsOneWidget);
      },
    );

    for (final withAccount in [true, false]) {
      testWidgets(
        withAccount
            ? 'layar pembayaran menampilkan metode dan rekening dari server'
            : 'layar pembayaran memberi tahu bila metode belum tersedia',
        (tester) async {
          final api = fakeApi((r) {
            if (r.url.path.endsWith('/payment-instructions')) {
              return withAccount
                  ? ok({
                      'bankName': 'Bank Uji',
                      'accountNumber': '1234 567 890',
                      'accountHolder': 'PO Mahendra Uji',
                      'accounts': [
                        {
                          'bankName': 'Bank Uji',
                          'accountNumber': '1234 567 890',
                          'accountHolder': 'PO Mahendra Uji',
                        },
                        {
                          'bankName': 'Bank Dua',
                          'accountNumber': '9876 5432 10',
                          'accountHolder': 'PO Mahendra Uji',
                        },
                      ],
                      'qris': {
                        'imageKey': 'asset:qris-demo.png',
                        'label': 'QRIS PO Uji',
                      },
                      'cash': {'note': 'Bayar langsung di kantor PO'},
                      'note': 'Cantumkan kode pesanan',
                      'version': 1,
                    })
                  : okNull();
            }
            if (r.url.path.endsWith('/bookings/b1')) return ok(bookingJson());
            if (r.url.path.endsWith('/bookings/b1/proofs')) {
              return ok({'items': <Object>[]});
            }
            return null;
          });
          await openDetail(tester, api);
          await tester.tap(find.text('Bayar DP'));
          await tester.pumpAndSettle();
          if (withAccount) {
            expect(find.text('Total Pembayaran'), findsOneWidget);
            expect(find.text('Transfer Bank'), findsOneWidget);
            expect(find.text('QRIS'), findsOneWidget);
            expect(find.text('Cash'), findsOneWidget);
            await tester.tap(find.text('Transfer Bank'));
            await tester.pumpAndSettle();
            expect(find.text('1234 567 890'), findsOneWidget);
            expect(find.text('9876 5432 10'), findsOneWidget);
            expect(find.text('Cantumkan kode pesanan'), findsOneWidget);
            await tester.tap(find.text('QRIS'));
            await tester.pumpAndSettle();
            expect(find.text('Scan QRIS'), findsOneWidget);
            expect(find.text('QRIS PO Uji'), findsOneWidget);
            // Cash hanya informasi: tombol Bayar nonaktif.
            await tester.tap(find.text('Cash'));
            await tester.pumpAndSettle();
            expect(find.text('Bayar langsung di kantor PO'), findsOneWidget);
            final pay = tester.widget<FilledButton>(
              find.widgetWithText(FilledButton, 'Bayar'),
            );
            expect(pay.onPressed, isNull);
          } else {
            expect(
              find.textContaining('Metode pembayaran belum tersedia'),
              findsOneWidget,
            );
          }
        },
      );
    }

    testWidgets(
      'pembatalan wajib alasan: kosong menahan dialog, terisi mengirim cancel',
      (tester) async {
        final bodies = <String>[];
        final api = fakeApi((r) {
          if (r.url.path.endsWith('/bookings/b1/cancel')) {
            bodies.add(r.body);
            return ok(bookingJson(status: 'CANCELLED'));
          }
          if (r.url.path.endsWith('/bookings/b1')) return ok(bookingJson());
          if (r.url.path.endsWith('/bookings/b1/proofs')) {
            return ok({'items': <Object>[]});
          }
          return null;
        });
        await openDetail(tester, api);
        await tester.scrollUntilVisible(find.text('Batalkan pesanan'), 300);
        await tester.tap(find.text('Batalkan pesanan'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Batalkan'));
        await tester.pumpAndSettle();
        expect(find.text('Alasan pembatalan wajib diisi'), findsOneWidget);
        expect(bodies, isEmpty);
        await tester.enterText(find.byType(TextField), 'Jadwal berubah');
        await tester.tap(find.text('Batalkan'));
        await tester.pumpAndSettle();
        expect(bodies, hasLength(1));
        expect(bodies.single, contains('Jadwal berubah'));
      },
    );

    testWidgets(
      'bukti menunggu verifikasi menyembunyikan unggah; penolakan menampilkan catatan admin',
      (tester) async {
        Map<String, dynamic> proof(String status, {String? note}) => {
          'id': 'pr1',
          'bookingId': 'b1',
          'kind': 'DP',
          'declaredAmount': '330000',
          'senderName': null,
          'contentType': 'image/jpeg',
          'sizeBytes': 10,
          'status': status,
          'reviewNote': note,
          'reviewedAt': null,
          'submittedAt': '2026-12-13T01:00:00.000Z',
          'version': 1,
        };
        var rejected = false;
        final api = fakeApi((r) {
          if (r.url.path.endsWith('/bookings/b1')) return ok(bookingJson());
          if (r.url.path.endsWith('/proofs')) {
            return ok({
              'items': [
                rejected
                    ? proof('REJECTED', note: 'Nominal tidak sesuai')
                    : proof('PENDING_REVIEW'),
              ],
            });
          }
          return null;
        });
        await openDetail(tester, api);
        expect(
          find.textContaining('Menunggu verifikasi admin', findRichText: true),
          findsOneWidget,
        );
        expect(find.text('Bayar DP'), findsNothing);

        rejected = true;
        await openDetail(tester, api);
        expect(
          find.textContaining(
            'Catatan admin: Nominal tidak sesuai',
            findRichText: true,
          ),
          findsOneWidget,
        );
        expect(
          find.text('Bayar DP'),
          findsOneWidget,
          reason: 'boleh unggah ulang setelah ditolak',
        );
      },
    );

    testWidgets(
      'pesanan terminal tanpa invoice OPEN tidak menawarkan unggah maupun batal',
      (tester) async {
        final api = fakeApi((r) {
          if (r.url.path.endsWith('/bookings/b1')) {
            return ok(
              bookingJson(
                status: 'CANCELLED',
                display: 'Dibatalkan',
                invoices: [
                  {
                    'id': 'i1',
                    'code': 'INV-X-DP',
                    'kind': 'DP',
                    'amount': '330000',
                    'status': 'VOID',
                    'dueAt': null,
                    'paidAt': null,
                  },
                ],
              ),
            );
          }
          return r.url.path.endsWith('/proofs')
              ? ok({'items': <Object>[]})
              : null;
        });
        await openDetail(tester, api);
        expect(find.text('Dibatalkan'), findsOneWidget);
        expect(find.textContaining('Bayar '), findsNothing);
        expect(find.text('Batalkan pesanan'), findsNothing);
      },
    );
  });

  testWidgets(
    'submit memakai satu Idempotency-Key dan mengirim echo expected dari server',
    (tester) async {
      final log = <http.Request>[];
      final api = fakeApi((r) {
        if (r.method == 'POST' && r.url.path.endsWith('/bookings')) {
          return ok(bookingJson());
        }
        if (r.url.path.endsWith('/bookings/b1')) return ok(bookingJson());
        if (r.url.path.endsWith('/proofs')) return ok({'items': <Object>[]});
        return null;
      }, log: log);
      final quote = Quote.fromJson({
        'dayCount': 2,
        'lines': [
          {
            'kind': 'BUS',
            'label': 'Sewa bus',
            'unitAmount': '500000',
            'quantity': 2,
            'lineTotal': '1000000',
          },
        ],
        'subtotalBus': '1000000',
        'feesTotal': '100000',
        'total': '1100000',
        'dpAmount': '330000',
        'balanceAmount': '770000',
        'holdMinutes': 60,
        'balanceDueAt': '2026-12-17T00:00:00.000Z',
        'expected': {
          'total': '1100000',
          'tariffVersion': 1,
          'policyVersionId': 'pol1',
        },
      });
      const pkg = TravelPackage(
        id: 'p1',
        categoryId: 'c1',
        name: 'Paket Jogja',
        description: null,
        routeScope: 'Jogja',
        inclusions: [],
        startingDailyRate: '500000',
      );
      const option = BusOption(
        bus: Bus(
          id: 'bus1',
          code: 'B1',
          name: 'Bus 1',
          type: 'Big Bus',
          capacity: 45,
          facilities: [],
        ),
        dailyRate: '500000',
        fees: [],
      );
      await tester.pumpWidget(
        AppScope(
          auth: FakeAuth(user: _user),
          api: api,
          child: MaterialApp(
            home: BookingReviewScreen(
              package: pkg,
              option: option,
              request: TripRequest(
                packageId: 'p1',
                busId: 'bus1',
                tripStart: DateTime.utc(2026, 12, 20),
                tripEnd: DateTime.utc(2026, 12, 21),
                participants: 40,
              ),
              quote: quote,
              pickup: 'Sekolah',
              destination: 'Jogja',
              notes: '',
            ),
          ),
        ),
      );
      expect(find.text('Rp1.100.000'), findsWidgets);
      await tester.scrollUntilVisible(find.text('Lanjut Pembayaran'), 300);
      await tester.tap(find.text('Lanjut Pembayaran'));
      await tester.pump();
      // Ketukan kedua saat permintaan berjalan tidak boleh membuat booking lain.
      await tester.tap(find.byType(FilledButton), warnIfMissed: false);
      await tester.pumpAndSettle();

      final posts = log
          .where((r) => r.method == 'POST' && r.url.path.endsWith('/bookings'))
          .toList();
      expect(posts, hasLength(1));
      expect(posts.single.headers['Idempotency-Key'], isNotEmpty);
      final body = jsonDecode(posts.single.body) as Map<String, dynamic>;
      expect(body['expected'], quote.expected);
      expect(body.containsKey('total'), isFalse);
      // Detail menjadi dasar tumpukan; layar Pembayaran DP terbuka di atasnya.
      expect(find.text('Detail pesanan', skipOffstage: false), findsOneWidget);
      expect(find.text('Pembayaran'), findsOneWidget);
    },
  );
}
