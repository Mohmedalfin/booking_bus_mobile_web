import 'package:booking_bus_mobile/core/theme.dart';
import 'package:booking_bus_mobile/features/catalog/bus_picker_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mahendra_api/mahendra_api.dart';

import 'support/fakes.dart';

void main() {
  testWidgets('ringkasan sejajar dengan kartu bus pada lebar ponsel', (
    tester,
  ) async {
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    final travelPackage = TravelPackage.fromJson({
      ...packageJson(),
      'nama': 'Family Gathering Dairyland Lembang',
    });
    final availability = Availability.fromJson({
      'jumlahHari': 2,
      'buses': [
        {
          ...busJson(),
          'nama': 'Mahendra Super High Deck 1',
          'fasilitas': ['AC', 'Toilet', 'Reclining Seat'],
        },
      ],
    });

    for (final (width, textScale) in [(390.0, 1.0), (320.0, 2.0)]) {
      tester.view.physicalSize = Size(width, 900);
      await tester.pumpWidget(
        MaterialApp(
          theme: buildAppTheme().copyWith(platform: TargetPlatform.windows),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(
              context,
            ).copyWith(textScaler: TextScaler.linear(textScale)),
            child: child!,
          ),
          home: BusPickerScreen(
            package: travelPackage,
            search: const TripSearch(
              packageId: 'p1',
              tanggalBerangkat: '2026-12-15',
              tanggalPulang: '2026-12-16',
            ),
            availability: availability,
          ),
        ),
      );
      await tester.pumpAndSettle();

      final summary = find.ancestor(
        of: find.text('Paket dipilih'),
        matching: find.byType(Container),
      );
      final summaryRect = tester.getRect(summary.first);
      final cardRect = tester.getRect(find.byType(Card));
      final button = find.widgetWithText(FilledButton, 'Pilih Bus');

      expect(summaryRect.left, cardRect.left);
      expect(summaryRect.right, cardRect.right);
      expect(find.textContaining('Reclining Seat'), findsOneWidget);
      expect(tester.getSize(button).height, greaterThanOrEqualTo(48));
      if (textScale > 1) {
        final rate = find.textContaining('/hari');
        expect(
          tester.getTopLeft(button).dy,
          greaterThanOrEqualTo(tester.getBottomLeft(rate).dy),
        );
      }
      expect(tester.takeException(), isNull);
    }
  });
}
