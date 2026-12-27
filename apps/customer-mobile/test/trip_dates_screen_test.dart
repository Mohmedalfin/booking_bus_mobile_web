import 'package:booking_bus_mobile/core/theme.dart';
import 'package:booking_bus_mobile/features/booking/trip_dates_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mahendra_api/mahendra_api.dart';

import 'support/fakes.dart';

void main() {
  testWidgets('kedua label tanggal tetap tampil saat tanggal sama', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(),
        home: TripDatesScreen(
          package: TravelPackage.fromJson({...packageJson(), 'durasiHari': 1}),
          clock: () => DateTime.utc(2026, 12, 14),
        ),
      ),
    );

    const departureLabel = 'Tanggal berangkat';
    const returnLabel = 'Tanggal kembali';
    final returnButton = find.widgetWithText(TextButton, returnLabel);
    expect(tester.widget<TextButton>(returnButton).onPressed, isNull);

    await tester.tap(find.text(departureLabel));
    await tester.pumpAndSettle();
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();

    expect(find.text(departureLabel), findsOneWidget);
    expect(find.text(returnLabel), findsOneWidget);
    expect(find.text('15 Des 2026'), findsNWidgets(2));
    expect(
      find.bySemanticsLabel('$departureLabel: 15 Des 2026'),
      findsOneWidget,
    );
    expect(find.bySemanticsLabel('$returnLabel: 15 Des 2026'), findsOneWidget);
    expect(find.textContaining('Lama sewa: 1 hari'), findsOneWidget);

    await tester.tap(returnButton);
    await tester.pumpAndSettle();
    await tester.tap(find.text('16'));
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();

    expect(find.bySemanticsLabel('$returnLabel: 16 Des 2026'), findsOneWidget);
    expect(find.textContaining('Lama sewa: 2 hari'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
