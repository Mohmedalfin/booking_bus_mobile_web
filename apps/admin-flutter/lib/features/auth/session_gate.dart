import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/auth/auth_service.dart';
import '../../core/ui/async_view.dart';
import '../shell/admin_shell.dart';
import 'login_screen.dart';

/// Belum masuk → login; masuk tetapi bukan ADMIN menurut server → akses ditolak.
class SessionGate extends StatelessWidget {
  const SessionGate({super.key});

  @override
  Widget build(BuildContext context) {
    final auth = AppScope.of(context).auth;
    return StreamBuilder<SessionUser?>(
      stream: auth.changes,
      initialData: auth.current,
      builder: (context, snapshot) {
        final user = snapshot.data;
        if (user == null) return const LoginScreen();
        return _RoleGate(key: ValueKey(user.uid));
      },
    );
  }
}

class _RoleGate extends StatefulWidget {
  const _RoleGate({super.key});

  @override
  State<_RoleGate> createState() => _RoleGateState();
}

class _RoleGateState extends State<_RoleGate> {
  late Future<Profile> _profile = AppScope.of(context).api.me();

  void _retry() {
    final next = AppScope.of(context).api.me();
    setState(() {
      _profile = next;
    });
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Profile>(
      future: _profile,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }
        if (snapshot.hasError) {
          final denied =
              snapshot.error is ApiException &&
              [
                'PROFILE_NOT_PROVISIONED',
                'ACCOUNT_DISABLED',
              ].contains((snapshot.error! as ApiException).code);
          return Scaffold(
            body: denied
                ? _Denied(
                    message: 'Akun ini belum terdaftar sebagai administrator.',
                  )
                : ErrorRetry(
                    message:
                        'Tidak dapat memuat profil. Periksa koneksi lalu coba lagi.',
                    onRetry: _retry,
                  ),
          );
        }
        final profile = snapshot.requireData;
        if (!profile.isAdmin) {
          return const Scaffold(
            body: _Denied(
              message: 'Akses ditolak: akun ini bukan administrator.',
            ),
          );
        }
        return AdminShell(profile: profile);
      },
    );
  }
}

class _Denied extends StatelessWidget {
  const _Denied({required this.message});
  final String message;

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(message),
        const SizedBox(height: 12),
        OutlinedButton(
          onPressed: AppScope.of(context).auth.signOut,
          child: const Text('Keluar'),
        ),
      ],
    ),
  );
}
