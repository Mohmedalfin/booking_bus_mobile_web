import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mahendra_admin/features/catalog/buses_screen.dart';
import 'package:mahendra_admin/features/catalog/packages_screen.dart';
import 'package:mahendra_admin/features/customers/customers_screen.dart';
import 'package:mahendra_admin/features/payments/payments_screen.dart';

import 'support/fakes.dart';

void main() {
  testWidgets(
    'customer pada halaman berikutnya bisa dicari dan dibuka dengan nama panjang',
    (tester) async {
      tester.view.physicalSize = const Size(768, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      const name = 'Muhammad Alfin Maulana Panitia Perjalanan Sekolah';
      const email = 'panitia.perjalanan.sekolah.yogyakarta@example.test';
      const institution = 'Sekolah Menengah Kejuruan Pariwisata Yogyakarta';
      final customer = {
        ...profileJson(role: 'customer'),
        'uid': 'u2',
        'nama': name,
        'email': email,
        'instansi': institution,
        'noHp': '081200000000',
      };
      var pages = 0;
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: CustomersScreen()),
          api: fakeApi((request) {
            if (request.url.path.endsWith('/customers/u2')) {
              return ok({
                ...customer,
                'aktif': true,
                'dibuatPada': '2026-12-14T00:00:00Z',
                'riwayatBooking': <Object>[],
              });
            }
            pages++;
            if (request.url.queryParameters['offset'] == '50') {
              return ok([customer], meta: {'total': 2});
            }
            return ok(
              [
                {...profileJson(role: 'customer'), 'uid': 'u1', 'nama': 'Budi'},
              ],
              meta: {'total': 2, 'nextOffset': 50},
            );
          }),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('2 customer'), findsOneWidget);
      for (final query in [
        ' ALFIN ',
        'yogyakarta@example',
        '081200',
        'PARIWISATA',
      ]) {
        await tester.enterText(find.byType(TextField), query);
        await tester.pumpAndSettle();
        expect(find.text(name), findsOneWidget);
      }
      expect(pages, 2);
      expect(tester.getSize(find.text(email)).height, greaterThan(20));
      final action = find.byTooltip('Lihat customer $name');
      await tester.ensureVisible(action);
      await tester.pumpAndSettle();
      await tester.tap(action);
      await tester.pumpAndSettle();
      expect(find.text('Riwayat Booking'), findsOneWidget);
      expect(find.text('Belum ada booking.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'pencarian paket dan kategori bisa digabung tanpa memotong rute',
    (tester) async {
      tester.view.physicalSize = const Size(768, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      const route =
          'Bandung, Yogyakarta, Solo, dan kawasan wisata budaya sekitarnya';
      const item = {
        'id': 'p1',
        'nama': 'Study Tour Budaya Yogyakarta',
        'kategori': 'Study Tour',
        'rute': route,
        'durasiHari': 3,
        'hargaPaket': 350000,
      };
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: PackagesScreen()),
          api: fakeApi(
            (_) => ok([
              item,
              {
                ...item,
                'id': 'p2',
                'nama': 'City Tour Jakarta',
                'kategori': 'City Tour',
                'rute': 'Jakarta',
              },
            ]),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), ' solo ');
      await tester.pumpAndSettle();
      expect(find.text('1 dari 2 paket'), findsOneWidget);
      expect(find.text(route), findsOneWidget);
      expect(tester.getSize(find.text(route)).height, greaterThan(26));
      await tester.tap(find.widgetWithText(ChoiceChip, 'City Tour  1'));
      await tester.pumpAndSettle();
      expect(find.text('Tidak ada paket yang cocok.'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Study Tour  1'));
      await tester.pumpAndSettle();
      final action = find.byTooltip('Ubah paket Study Tour Budaya Yogyakarta');
      await tester.ensureVisible(action);
      await tester.pumpAndSettle();
      await tester.tap(action);
      await tester.pumpAndSettle();
      expect(find.text('Ubah Paket'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'pencarian pembayaran mencakup halaman berikutnya dan filter status',
    (tester) async {
      tester.view.physicalSize = const Size(1440, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      var requests = 0;
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: PaymentsScreen()),
          api: fakeApi((request) {
            requests++;
            if (request.url.queryParameters['status'] == 'Diterima') {
              return ok([]);
            }
            if (request.url.queryParameters['cursor'] == 'next') {
              return ok([
                {
                  ...paymentJson(),
                  'id': 'pay2',
                  'kodeBooking': 'BK-KEDUA2',
                  'namaCustomer': 'Nadia Rahma',
                },
              ]);
            }
            return ok([paymentJson()], meta: {'nextCursor': 'next'});
          }),
        ),
      );
      await tester.pumpAndSettle();
      expect(requests, 2);
      expect(find.text('2 bukti'), findsOneWidget);
      await tester.enterText(find.byType(TextField), ' nADia ');
      await tester.pumpAndSettle();
      expect(find.text('BK-KEDUA2'), findsOneWidget);
      expect(find.text('BK-ABC123'), findsNothing);
      expect(find.text('1 dari 2 bukti'), findsOneWidget);
      expect(requests, 2);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Diterima'));
      await tester.pumpAndSettle();
      expect(find.text('Tidak ada pembayaran yang cocok.'), findsOneWidget);
      await tester.enterText(find.byType(TextField), '');
      await tester.pumpAndSettle();
      expect(find.text('Tidak ada bukti pada filter ini.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'pencarian bus berpadu dengan filter dan ubah bus pada layar sempit',
    (tester) async {
      tester.view.physicalSize = const Size(768, 920);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      var requests = 0;
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: BusesScreen()),
          api: fakeApi((request) {
            requests++;
            return ok([
              busJson(),
              {
                ...busJson(),
                'id': 'bus2',
                'nama': 'Mahendra Executive',
                'kelas': 'Executive',
                'aktif': false,
                'fasilitas': ['USB charger', 'Reclining seat'],
              },
            ]);
          }),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), ' usb ');
      await tester.pumpAndSettle();
      expect(find.text('Mahendra Executive'), findsOneWidget);
      expect(find.text('Bus Satu'), findsNothing);
      expect(find.text('1 dari 2 bus'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Aktif  1'));
      await tester.pumpAndSettle();
      expect(find.text('Tidak ada bus yang cocok.'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Nonaktif  1'));
      await tester.pumpAndSettle();
      final edit = find.byTooltip('Ubah bus Mahendra Executive');
      await tester.ensureVisible(edit);
      await tester.pumpAndSettle();
      await tester.tap(edit);
      await tester.pumpAndSettle();
      expect(find.text('Ubah Bus'), findsOneWidget);
      expect(
        find.widgetWithText(TextFormField, 'Mahendra Executive'),
        findsOneWidget,
      );
      expect(requests, 1);
      expect(tester.takeException(), isNull);
    },
  );
}
