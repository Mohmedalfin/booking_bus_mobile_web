import 'package:flutter_test/flutter_test.dart';
import 'package:booking_bus_mobile/features/auth/auth_screen.dart';
import 'package:booking_bus_mobile/core/auth/auth_service.dart';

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

  const user = SessionUser(uid: 'u1', email: 'budi@test.id');

  testWidgets('profil 401 menghapus sesi lama dan kembali ke login', (
    tester,
  ) async {
    final auth = FakeAuth(user: user);
    await tester.pumpWidget(
      testApp(
        auth: auth,
        api: fakeApi((_) => apiError(401, 'UNAUTHENTICATED')),
      ),
    );
    await tester.pumpAndSettle();

    expect(auth.current, isNull);
    expect(find.byType(AuthScreen), findsOneWidget);
    expect(find.textContaining('Periksa koneksi'), findsNothing);
  });

  testWidgets('error koneksi mempertahankan sesi dan bisa dicoba ulang', (
    tester,
  ) async {
    final auth = FakeAuth(user: user);
    var requests = 0;
    await tester.pumpWidget(
      testApp(
        auth: auth,
        api: fakeApi((_) {
          requests++;
          return apiError(503, 'NETWORK_ERROR');
        }),
      ),
    );
    await tester.pumpAndSettle();

    expect(auth.current, user);
    expect(find.textContaining('Periksa koneksi'), findsOneWidget);
    await tester.tap(find.text('Coba lagi'));
    await tester.pumpAndSettle();
    expect(requests, 2);
    expect(auth.current, user);

    await tester.tap(find.text('Keluar'));
    await tester.pumpAndSettle();
    expect(auth.current, isNull);
    expect(find.byType(AuthScreen), findsOneWidget);
  });

  testWidgets('akun dinonaktifkan menampilkan pesan dan tombol keluar', (
    tester,
  ) async {
    final auth = FakeAuth(user: user);
    await tester.pumpWidget(
      testApp(
        auth: auth,
        api: fakeApi((_) => apiError(403, 'ACCOUNT_DISABLED')),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Akun dinonaktifkan. Hubungi admin.'), findsOneWidget);
    expect(auth.current, user);
    await tester.tap(find.text('Keluar'));
    await tester.pumpAndSettle();
    expect(find.byType(AuthScreen), findsOneWidget);
  });

  testWidgets('profil belum dibuat tetap menuju lengkapi profil', (
    tester,
  ) async {
    final auth = FakeAuth(user: user);
    await tester.pumpWidget(
      testApp(
        auth: auth,
        api: fakeApi((_) => apiError(403, 'PROFILE_NOT_PROVISIONED')),
      ),
    );
    await tester.pumpAndSettle();

    expect(auth.current, user);
    expect(find.text('Lengkapi profil'), findsOneWidget);
    expect(find.byType(AuthScreen), findsNothing);
  });
}
