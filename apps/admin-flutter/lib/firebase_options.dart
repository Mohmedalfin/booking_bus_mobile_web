// Konfigurasi publik klien web (bukan rahasia): sama dengan app web yang terdaftar di Firebase.
import 'package:firebase_core/firebase_core.dart';

class DefaultFirebaseOptions {
  static const cloudProjectId = 'mahendra-booking-dev';
  static const emulatorProjectId = 'demo-mahendra-booking';

  /// App emulator memakai project demo agar audience token cocok dengan API mode emulator.
  static FirebaseOptions get emulator => FirebaseOptions(
    apiKey: web.apiKey,
    appId: web.appId,
    messagingSenderId: web.messagingSenderId,
    projectId: emulatorProjectId,
  );

  static const web = FirebaseOptions(
    apiKey: "AIzaSyCj74-KZ8tDY-j__-UzCH3869QkmcDGQqc",
    appId: "1:889505810063:web:fefbef74901c07f69bd2fa",
    messagingSenderId: "889505810063",
    projectId: cloudProjectId,
    authDomain: "mahendra-booking-dev.firebaseapp.com",
    storageBucket: "mahendra-booking-dev.firebasestorage.app",
  );
}
