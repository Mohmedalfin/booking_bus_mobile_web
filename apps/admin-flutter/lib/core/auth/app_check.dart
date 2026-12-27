import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

/// App Check (F-01/NF-01): aktif hanya bila `--dart-define=APP_CHECK=true`, bukan emulator.
/// Web: `APP_CHECK_SITE_KEY` (reCAPTCHA v3, publik) atau `APP_CHECK_DEBUG=true`.
/// Android: Play Integrity, atau debug token bila `APP_CHECK_DEBUG=true`.
const appCheckEnabled = bool.fromEnvironment('APP_CHECK');
const appCheckSiteKey = String.fromEnvironment('APP_CHECK_SITE_KEY');
const appCheckDebug = bool.fromEnvironment('APP_CHECK_DEBUG');

FirebaseAppCheck? _active;

/// Apakah App Check dapat diaktifkan dengan konfigurasi ini (murni, mudah diuji).
bool appCheckConfigured({
  required bool enabled,
  required bool useEmulator,
  required bool isWeb,
  required bool debug,
  required String siteKey,
}) {
  if (!enabled || useEmulator) return false;
  return !isWeb || debug || siteKey.isNotEmpty;
}

/// Mengaktifkan App Check. Kegagalan tidak boleh mematikan aplikasi: tanpa token,
/// API mode `monitor` tetap melayani dan mode `enforce` menolak dengan pesan jelas.
Future<void> activateAppCheck(
  FirebaseApp app, {
  required bool useEmulator,
}) async {
  if (!appCheckConfigured(
    enabled: appCheckEnabled,
    useEmulator: useEmulator,
    isWeb: kIsWeb,
    debug: appCheckDebug,
    siteKey: appCheckSiteKey,
  )) {
    return;
  }
  try {
    final instance = FirebaseAppCheck.instanceFor(app: app);
    await instance.activate(
      providerWeb: appCheckDebug
          ? WebDebugProvider()
          : ReCaptchaV3Provider(appCheckSiteKey),
      providerAndroid: appCheckDebug
          ? const AndroidDebugProvider()
          : const AndroidPlayIntegrityProvider(),
    );
    _active = instance;
  } catch (_) {
    _active = null;
  }
}

/// Token App Check terkini untuk header `X-Firebase-AppCheck`; null bila tidak aktif/gagal.
Future<String?> appCheckToken() async {
  final instance = _active;
  if (instance == null) return null;
  try {
    return await instance.getToken();
  } catch (_) {
    return null;
  }
}
