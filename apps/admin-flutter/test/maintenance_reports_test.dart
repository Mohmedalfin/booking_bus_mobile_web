import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mahendra_admin/features/maintenance/maintenance_screen.dart';
import 'package:mahendra_admin/features/reports/reports_screen.dart';

import 'support/fakes.dart';

void main() {
  testWidgets(
    'maintenance mencari keterangan panjang dan meminta konfirmasi hapus',
    (tester) async {
      tester.view.physicalSize = const Size(768, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      const note =
          'Penggantian sistem pendingin dan pemeriksaan rem sebelum perjalanan rombongan sekolah';
      var deleted = false;
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: MaintenanceScreen()),
          api: fakeApi((request) {
            if (request.method == 'DELETE') {
              deleted = true;
              return ok(<Object>[]);
            }
            if (request.url.path.endsWith('/buses')) return ok([busJson()]);
            return ok([
              {
                'id': 'm1',
                'busId': 'bus1',
                'mulai': '2027-01-03',
                'selesai': '2027-01-05',
                'keterangan': note,
              },
            ]);
          }),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), ' PENDINGIN ');
      await tester.pumpAndSettle();
      expect(find.text(note), findsOneWidget);
      expect(tester.getSize(find.text(note)).height, greaterThan(30));
      final remove = find.byTooltip('Hapus jadwal');
      await tester.ensureVisible(remove);
      await tester.pumpAndSettle();
      await tester.tap(remove);
      await tester.pumpAndSettle();
      expect(find.text('Hapus maintenance?'), findsOneWidget);
      expect(deleted, isFalse);
      await tester.tap(find.widgetWithText(TextButton, 'Batal'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'tidak ada');
      await tester.pumpAndSettle();
      expect(find.text('Tidak ada maintenance yang cocok.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'KPI laporan tidak terpotong dan pencarian tidak mengubah periode ekspor',
    (tester) async {
      tester.view.physicalSize = const Size(768, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final exports = <Uri>[];
      Uri? summaryRequest;
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: ReportsScreen()),
          api: fakeApi((request) {
            if (request.url.path.contains('/export.')) {
              exports.add(request.url);
              return binary([0x25, 0x50, 0x44, 0x46], 'application/pdf');
            }
            summaryRequest = request.url;
            return ok({
              'jumlahBooking': 3,
              'jumlahPembayaranDiterima': 2,
              'pendapatanTerverifikasi': 123456789000,
              'bookingPerStatus': {'Pending': 1, 'Lunas': 2},
              'periode': {
                'basis':
                    'Booking per tanggal dibuat, penerimaan per tanggal verifikasi.',
              },
            });
          }),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Rp123.456.789.000'), findsOneWidget);
      final search = find.byType(TextField);
      await tester.ensureVisible(search);
      await tester.pumpAndSettle();
      await tester.enterText(search, ' lunas ');
      await tester.pumpAndSettle();
      expect(find.text('Lunas'), findsOneWidget);
      expect(find.text('Pending'), findsNothing);
      expect(find.text('66.7%'), findsOneWidget);
      await tester.ensureVisible(find.text('Ekspor PDF'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Laporan Pendapatan'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Ekspor PDF'));
      await tester.pumpAndSettle();
      expect(exports.single.queryParameters['jenis'], 'pendapatan');
      expect(
        exports.single.queryParameters['from'],
        summaryRequest!.queryParameters['from'],
      );
      expect(
        exports.single.queryParameters['to'],
        summaryRequest!.queryParameters['to'],
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('kontrol laporan sejajar dan proporsi kosong tetap nol', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    for (final width in [1440.0, 768.0]) {
      tester.view.physicalSize = Size(width, 1000);
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: ReportsScreen()),
          api: fakeApi(
            (_) => ok({
              'jumlahBooking': 0,
              'jumlahPembayaranDiterima': 0,
              'pendapatanTerverifikasi': 0,
              'bookingPerStatus': {'Pending': 0, 'Lunas': 0},
              'periode': {'basis': 'Booking per tanggal dibuat.'},
            }),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final from = find.widgetWithText(OutlinedButton, 'Dari tanggal');
      final to = find.widgetWithText(OutlinedButton, 'Sampai tanggal');
      expect(tester.getTopLeft(from).dy, tester.getTopLeft(to).dy);
      expect(tester.getSize(from).height, tester.getSize(to).height);
      expect(tester.getSize(from).height, greaterThanOrEqualTo(48));
      final pdf = find.widgetWithText(FilledButton, 'Ekspor PDF');
      final excel = find.widgetWithText(OutlinedButton, 'Ekspor Excel');
      expect(tester.getTopLeft(pdf).dy, tester.getTopLeft(excel).dy);
      expect(tester.getSize(pdf).height, tester.getSize(excel).height);
      await tester.ensureVisible(find.text('Rekap status booking'));
      await tester.pumpAndSettle();
      expect(find.text('0.0%'), findsNWidgets(2));
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
    }
  });
}
