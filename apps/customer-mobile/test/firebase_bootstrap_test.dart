import 'package:booking_bus_mobile/core/firebase/firebase_bootstrap.dart';
import 'package:booking_bus_mobile/firebase_options.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_core_platform_interface/test.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

/// Simulates Android, where the native default app already exists from
/// google-services.json (cloud project) before Dart code runs.
class _NativeCore extends TestFirebaseCoreHostApi {
  final nativeDefault = CoreFirebaseOptions(
    apiKey: DefaultFirebaseOptions.android.apiKey,
    appId: DefaultFirebaseOptions.android.appId,
    messagingSenderId: DefaultFirebaseOptions.android.messagingSenderId,
    projectId: DefaultFirebaseOptions.cloudProjectId,
    storageBucket: DefaultFirebaseOptions.android.storageBucket,
  );

  @override
  Future<List<CoreInitializeResponse>> initializeCore() async => [
    CoreInitializeResponse(
      name: defaultFirebaseAppName,
      options: nativeDefault,
      pluginConstants: {},
    ),
  ];

  @override
  Future<CoreInitializeResponse> initializeApp(
    String appName,
    CoreFirebaseOptions initializeAppRequest,
  ) async => CoreInitializeResponse(
    name: appName,
    options: initializeAppRequest,
    pluginConstants: {},
  );

  @override
  Future<CoreFirebaseOptions> optionsFromResource() async => nativeDefault;
}

const _useEmulatorChannel =
    'dev.flutter.pigeon.firebase_auth_platform_interface.'
    'FirebaseAuthHostApi.useEmulator';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  var useEmulatorCalls = 0;

  setUpAll(() {
    TestFirebaseCoreHostApi.setUp(_NativeCore());
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMessageHandler(_useEmulatorChannel, (_) async {
          useEmulatorCalls++;
          return const StandardMessageCodec().encodeMessage(<Object?>[null]);
        });
  });
  setUp(() => debugDefaultTargetPlatformOverride = TargetPlatform.android);
  tearDown(() => debugDefaultTargetPlatformOverride = null);

  test('cloud mode uses the native default app and no emulator', () async {
    final auth = await initializeFirebase(useEmulator: false);

    expect(auth.app.name, defaultFirebaseAppName);
    expect(auth.app.options.projectId, DefaultFirebaseOptions.cloudProjectId);
    expect(useEmulatorCalls, 0);
  });

  test(
    'emulator mode uses the demo project even with a cloud native app',
    () async {
      final auth = await initializeFirebase(useEmulator: true);

      expect(auth.app.name, emulatorAppName);
      expect(
        auth.app.options.projectId,
        DefaultFirebaseOptions.emulatorProjectId,
      );
      expect(useEmulatorCalls, 1);
      expect(
        Firebase.app().options.projectId,
        DefaultFirebaseOptions.cloudProjectId,
        reason: 'native default app stays untouched',
      );
    },
  );
}
