import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import 'core/app_scope.dart';
import 'core/auth/auth_service.dart';
import 'core/config.dart';
import 'core/firebase/firebase_bootstrap.dart';
import 'features/auth/session_gate.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    final firebaseAuth = await initializeFirebase();
    final auth = FirebaseAuthService(firebaseAuth);
    final api = CustomerApi(
      ApiClient(baseUrl: apiBaseUrl, tokenProvider: auth.idToken),
    );
    runApp(BookingBusApp(auth: auth, api: api));
  } catch (_) {
    runApp(
      const Directionality(
        textDirection: TextDirection.ltr,
        child: Center(child: Text('Konfigurasi Firebase belum dapat dimuat.')),
      ),
    );
  }
}

class BookingBusApp extends StatelessWidget {
  const BookingBusApp({super.key, required this.auth, required this.api});
  final AuthService auth;
  final CustomerApi api;

  @override
  Widget build(BuildContext context) {
    return AppScope(
      auth: auth,
      api: api,
      child: MaterialApp(
        title: 'Mahendra Booking',
        debugShowCheckedModeBanner: false,
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF0B3C6E)),
          useMaterial3: true,
          inputDecorationTheme: const InputDecorationTheme(isDense: true),
        ),
        home: const SessionGate(),
      ),
    );
  }
}
