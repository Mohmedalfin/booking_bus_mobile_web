import 'dart:async';

import 'package:firebase_auth/firebase_auth.dart';

/// Pengguna Firebase; peran/profil tetap diputuskan server (`GET /me`).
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

abstract interface class AuthService {
  Stream<SessionUser?> get changes;
  SessionUser? get current;
  Future<void> signIn({required String email, required String password});
  Future<void> register({required String email, required String password});
  Future<void> signOut();

  /// Kirim email reset kata sandi. Respons tidak membedakan email terdaftar atau tidak.
  Future<void> sendPasswordReset(String email);

  /// Token terbaru untuk header Authorization; null bila belum masuk.
  Future<String?> idToken();
}

class FirebaseAuthService implements AuthService {
  FirebaseAuthService(this._auth);
  final FirebaseAuth _auth;

  SessionUser? _map(User? user) =>
      user == null ? null : SessionUser(uid: user.uid, email: user.email);

  @override
  Stream<SessionUser?> get changes => _auth.authStateChanges().map(_map);

  @override
  SessionUser? get current => _map(_auth.currentUser);

  @override
  Future<void> signIn({required String email, required String password}) =>
      _wrap(
        () =>
            _auth.signInWithEmailAndPassword(email: email, password: password),
      );

  @override
  Future<void> register({required String email, required String password}) =>
      _wrap(
        () => _auth.createUserWithEmailAndPassword(
          email: email,
          password: password,
        ),
      );

  @override
  Future<void> signOut() => _auth.signOut();

  @override
  Future<void> sendPasswordReset(String email) async {
    try {
      await _auth.sendPasswordResetEmail(email: email);
    } on FirebaseAuthException catch (e) {
      // Email tak terdaftar sengaja diperlakukan sukses agar akun tidak dapat ditebak.
      if (e.code == 'user-not-found') return;
      throw AuthFailure(_message(e.code));
    }
  }

  @override
  Future<String?> idToken() async => _auth.currentUser?.getIdToken();

  Future<void> _wrap(Future<Object?> Function() action) async {
    try {
      await action();
    } on FirebaseAuthException catch (e) {
      throw AuthFailure(_message(e.code));
    }
  }

  static String _message(String code) => switch (code) {
    'invalid-credential' ||
    'wrong-password' ||
    'user-not-found' => 'Email atau kata sandi salah.',
    'email-already-in-use' => 'Email sudah terdaftar. Silakan masuk.',
    'weak-password' => 'Kata sandi terlalu lemah (minimal 6 karakter).',
    'invalid-email' => 'Format email tidak valid.',
    'too-many-requests' => 'Terlalu banyak percobaan. Coba lagi nanti.',
    'network-request-failed' => 'Tidak ada koneksi internet.',
    _ => 'Autentikasi gagal. Coba lagi.',
  };
}
