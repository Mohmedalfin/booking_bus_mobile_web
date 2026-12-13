import 'package:flutter_test/flutter_test.dart';
import 'package:booking_bus_mobile/features/auth/auth_screen.dart';

import 'support/fakes.dart';

void main() {
  testWidgets('tanpa sesi menampilkan layar masuk', (tester) async {
    await tester.pumpWidget(
      testApp(auth: FakeAuth(), api: fakeApi((_) => null)),
    );
    await tester.pumpAndSettle();
    expect(find.byType(AuthScreen), findsOneWidget);
    expect(find.text('Masuk'), findsWidgets);
  });
}
