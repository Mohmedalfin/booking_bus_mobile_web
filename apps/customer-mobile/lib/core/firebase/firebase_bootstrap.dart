import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

import '../../firebase_options.dart';
import 'app_check.dart';

const _useEmulatorFromEnvironment = bool.fromEnvironment(
  'USE_FIREBASE_EMULATOR',
);
const emulatorAppName = 'mahendra-emulator';

/// Initializes Firebase and returns the Auth instance for the active mode.
///
/// Use the returned instance, never `FirebaseAuth.instance`: on Android the
/// native default app is always created from google-services.json (cloud), so
/// emulator mode must run on its own named app with the demo project.
Future<FirebaseAuth> initializeFirebase({
  bool useEmulator = _useEmulatorFromEnvironment,
}) async {
  if (!useEmulator) {
    final app = await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );
    _ensureProject(app, DefaultFirebaseOptions.cloudProjectId);
    await activateAppCheck(app, useEmulator: false);
    return FirebaseAuth.instanceFor(app: app);
  }
  // Emulator hanya untuk debug/profile lokal; build release tidak pernah boleh memakainya.
  if (kReleaseMode) {
    throw StateError('Firebase emulator is not allowed in release builds');
  }
  final app = await Firebase.initializeApp(
    name: emulatorAppName,
    options: DefaultFirebaseOptions.emulator,
  );
  _ensureProject(app, DefaultFirebaseOptions.emulatorProjectId);
  const configuredHost = String.fromEnvironment('FIREBASE_EMULATOR_HOST');
  final host = configuredHost.isNotEmpty
      ? configuredHost
      : (!kIsWeb && defaultTargetPlatform == TargetPlatform.android
            ? '10.0.2.2'
            : '127.0.0.1');
  final auth = FirebaseAuth.instanceFor(app: app);
  await auth.useAuthEmulator(host, 9099);
  return auth;
}

void _ensureProject(FirebaseApp app, String expected) {
  final actual = app.options.projectId;
  if (actual != expected) {
    throw StateError(
      'Firebase app "${app.name}" uses project $actual, expected $expected',
    );
  }
}
