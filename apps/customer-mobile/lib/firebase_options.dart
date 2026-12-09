// Public client configuration from the registered Firebase apps supplied by the developer.
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

class DefaultFirebaseOptions {
  static const cloudProjectId = 'mahendra-booking-dev';
  static const emulatorProjectId = 'demo-mahendra-booking';

  static FirebaseOptions get currentPlatform {
    if (kIsWeb) return web;
    if (defaultTargetPlatform == TargetPlatform.android) return android;
    throw UnsupportedError('Firebase configured for Android and web only.');
  }

  /// Options for the separate emulator app. Only the project differs: the Auth
  /// emulator accepts any key, and the demo project keeps token audience
  /// aligned with the API running in emulator mode.
  static FirebaseOptions get emulator {
    final cloud = currentPlatform;
    return FirebaseOptions(
      apiKey: cloud.apiKey,
      appId: cloud.appId,
      messagingSenderId: cloud.messagingSenderId,
      projectId: emulatorProjectId,
    );
  }

  static const web = FirebaseOptions(
    apiKey: "AIzaSyCj74-KZ8tDY-j__-UzCH3869QkmcDGQqc",
    appId: "1:889505810063:web:fefbef74901c07f69bd2fa",
    messagingSenderId: "889505810063",
    projectId: cloudProjectId,
    authDomain: "mahendra-booking-dev.firebaseapp.com",
    storageBucket: "mahendra-booking-dev.firebasestorage.app",
  );

  static const android = FirebaseOptions(
    apiKey: "AIzaSyCoK9nPQ4wR2W_5u2LHvewe_y9YvNthm1Y",
    appId: "1:889505810063:android:d41bf31816c0ef099bd2fa",
    messagingSenderId: "889505810063",
    projectId: cloudProjectId,
    storageBucket: "mahendra-booking-dev.firebasestorage.app",
  );
}
