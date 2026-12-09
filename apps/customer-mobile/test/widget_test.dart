import 'package:flutter_test/flutter_test.dart';
import 'package:booking_bus_mobile/main.dart';

void main() {
  testWidgets('shows the initial screen', (tester) async {
    await tester.pumpWidget(const BookingBusApp());

    expect(find.text('Booking Bus'), findsOneWidget);
  });
}
