import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import 'core/app_scope.dart';
import 'core/auth/app_check.dart';
import 'core/auth/auth_service.dart';
import 'core/config.dart';
import 'core/theme.dart';
import 'features/auth/session_gate.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    final auth = await FirebaseAuthService.initialize();
    final api = AdminApi(
      ApiClient(
        baseUrl: apiBaseUrl,
        tokenProvider: auth.idToken,
        appCheckTokenProvider: appCheckToken,
      ),
    );
    runApp(AdminApp(auth: auth, api: api));
  } catch (_) {
    runApp(
      const Directionality(
        textDirection: TextDirection.ltr,
        child: Center(child: Text('Konfigurasi Firebase belum dapat dimuat.')),
      ),
    );
  }
}

class AdminApp extends StatelessWidget {
  const AdminApp({super.key, required this.auth, required this.api});
  final AuthService auth;
  final AdminApi api;

  @override
  Widget build(BuildContext context) {
    return AppScope(
      auth: auth,
      api: api,
      child: MaterialApp(
        title: 'Mahendra Admin',
        debugShowCheckedModeBanner: false,
        theme: buildAppTheme(),
        home: const SessionGate(),
      ),
    );
  }
}
