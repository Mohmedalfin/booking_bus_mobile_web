import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

import '../../firebase_options.dart';
import '../config.dart';
import 'app_check.dart';

class SessionUser {
  const SessionUser({required this.uid, required this.email});
  final String uid;
  final String? email;
}

class AuthFailure implements Exception {
  const AuthFailure(this.message);
  final String message;
  @override
  String toString() => message;
}

/// Admin hanya masuk (tanpa registrasi); peran ADMIN dipastikan server lewat `GET /me`.
abstract interface class AuthService {
  Stream<SessionUser?> get changes;
  SessionUser? get current;
  Future<void> signIn({required String email, required String password});
  Future<void> signOut();
  Future<String?> idToken();
}

class FirebaseAuthService implements AuthService {
  FirebaseAuthService(this._auth);
  final FirebaseAuth _auth;

  static Future<FirebaseAuthService> initialize() async {
    if (useFirebaseEmulator && kReleaseMode) {
      throw StateError(
        'Firebase emulator tidak boleh dipakai pada build release',
      );
    }
    final app = await Firebase.initializeApp(
      name: useFirebaseEmulator ? 'mahendra-admin-emulator' : null,
      options: useFirebaseEmulator
          ? DefaultFirebaseOptions.emulator
          : DefaultFirebaseOptions.web,
    );
    final expected = useFirebaseEmulator
        ? DefaultFirebaseOptions.emulatorProjectId
        : DefaultFirebaseOptions.cloudProjectId;
    if (app.options.projectId != expected) {
      throw StateError(
        'Firebase memakai project ${app.options.projectId}, seharusnya $expected',
      );
    }
    await activateAppCheck(app, useEmulator: useFirebaseEmulator);
    final auth = FirebaseAuth.instanceFor(app: app);
    if (useFirebaseEmulator) {
      await auth.useAuthEmulator(firebaseEmulatorHost, 9099);
    }
    return FirebaseAuthService(auth);
  }

  SessionUser? _map(User? user) =>
      user == null ? null : SessionUser(uid: user.uid, email: user.email);

  @override
  Stream<SessionUser?> get changes => _auth.authStateChanges().map(_map);

  @override
  SessionUser? get current => _map(_auth.currentUser);

  @override
  Future<void> signIn({required String email, required String password}) async {
    try {
      await _auth.signInWithEmailAndPassword(email: email, password: password);
    } on FirebaseAuthException catch (e) {
      throw AuthFailure(switch (e.code) {
        'invalid-credential' ||
        'wrong-password' ||
        'user-not-found' => 'Email atau kata sandi salah.',
        'too-many-requests' => 'Terlalu banyak percobaan. Coba lagi nanti.',
        'network-request-failed' => 'Tidak ada koneksi internet.',
        _ => 'Autentikasi gagal. Coba lagi.',
      });
    }
  }

  @override
  Future<void> signOut() => _auth.signOut();

  @override
  Future<String?> idToken() async => _auth.currentUser?.getIdToken();
}
