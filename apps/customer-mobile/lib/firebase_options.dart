// Public client configuration from the registered Firebase apps supplied by the developer.
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

class DefaultFirebaseOptions {
  static const useEmulator = bool.fromEnvironment('USE_FIREBASE_EMULATOR');

  static FirebaseOptions get currentPlatform {
    if (kIsWeb) return web;
    if (defaultTargetPlatform == TargetPlatform.android) return android;
    throw UnsupportedError('Firebase configured for Android and web only.');
  }

  static const web = FirebaseOptions(
    apiKey: "AIzaSyCj74-KZ8tDY-j__-UzCH3869QkmcDGQqc",
    appId: "1:889505810063:web:fefbef74901c07f69bd2fa",
    messagingSenderId: "889505810063",
    projectId: useEmulator ? "demo-mahendra-booking" : "mahendra-booking-dev",
    authDomain: "mahendra-booking-dev.firebaseapp.com",
    storageBucket: "mahendra-booking-dev.firebasestorage.app",
  );

  static const android = FirebaseOptions(
    apiKey: "AIzaSyCoK9nPQ4wR2W_5u2LHvewe_y9YvNthm1Y",
    appId: "1:889505810063:android:d41bf31816c0ef099bd2fa",
    messagingSenderId: "889505810063",
    projectId: useEmulator ? "demo-mahendra-booking" : "mahendra-booking-dev",
    storageBucket: "mahendra-booking-dev.firebasestorage.app",
  );
}
