import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/auth/auth_service.dart';
import '../../core/ui/async_view.dart';
import '../home/home_screen.dart';
import 'auth_screen.dart';
import 'profile_setup_screen.dart';

/// Memilih layar menurut sesi: belum masuk → login; masuk tanpa profil → lengkapi; ADMIN → ditolak.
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
        if (user == null) return const AuthScreen();
        return _ProfileGate(key: ValueKey(user.uid), user: user);
      },
    );
  }
}

class _ProfileGate extends StatefulWidget {
  const _ProfileGate({super.key, required this.user});
  final SessionUser user;

  @override
  State<_ProfileGate> createState() => _ProfileGateState();
}

class _ProfileGateState extends State<_ProfileGate> {
  late Future<Profile?> _profile = _load();

  Future<Profile?> _load() async {
    final scope = AppScope.of(context);
    try {
      return await scope.api.me();
    } on ApiException catch (e) {
      if (e.code == 'PROFILE_NOT_PROVISIONED') return null;
      // Auth emulator dapat direset sementara browser masih menyimpan sesi lama.
      if (e.isUnauthenticated) await scope.auth.signOut();
      rethrow;
    }
  }

  void _retry() {
    final next = _load();
    // FutureBuilder baru berlangganan saat rebuild; tangani error yang datang lebih awal.
    next.ignore();
    setState(() {
      _profile = next;
    });
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<Profile?>(
      future: _profile,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Scaffold(
            body: Center(child: CircularProgressIndicator()),
          );
        }
        if (snapshot.hasError) {
          return Scaffold(
            appBar: AppBar(
              title: const Text('Profil'),
              actions: [
                TextButton(
                  onPressed: AppScope.of(context).auth.signOut,
                  child: const Text('Keluar'),
                ),
              ],
            ),
            body: ErrorRetry(
              message: _gateMessage(snapshot.error!),
              onRetry: _retry,
            ),
          );
        }
        final profile = snapshot.data;
        if (profile == null) {
          return ProfileSetupScreen(email: widget.user.email, onDone: _retry);
        }
        if (profile.isAdmin) {
          return Scaffold(
            body: Center(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Text(
                      'Akun administrator memakai aplikasi web admin.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton(
                      onPressed: AppScope.of(context).auth.signOut,
                      child: const Text('Keluar'),
                    ),
                  ],
                ),
              ),
            ),
          );
        }
        return HomeScreen(profile: profile);
      },
    );
  }

  String _gateMessage(Object error) =>
      error is ApiException && error.code == 'ACCOUNT_DISABLED'
      ? 'Akun dinonaktifkan. Hubungi admin.'
      : 'Tidak dapat memuat profil. Periksa koneksi lalu coba lagi.';
}
