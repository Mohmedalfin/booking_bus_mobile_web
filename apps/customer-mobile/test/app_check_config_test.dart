import 'package:flutter_test/flutter_test.dart';
import 'package:booking_bus_mobile/core/firebase/app_check.dart';

bool configured({
  bool enabled = true,
  bool useEmulator = false,
  bool isWeb = false,
  bool debug = false,
  String siteKey = '',
}) => appCheckConfigured(
  enabled: enabled,
  useEmulator: useEmulator,
  isWeb: isWeb,
  debug: debug,
  siteKey: siteKey,
);

void main() {
  test('mati secara bawaan dan pada emulator', () {
    expect(configured(enabled: false), isFalse);
    expect(configured(useEmulator: true, siteKey: 'k'), isFalse);
  });

  test('web memerlukan site key atau mode debug', () {
    expect(configured(isWeb: true), isFalse);
    expect(configured(isWeb: true, siteKey: 'kunci-publik'), isTrue);
    expect(configured(isWeb: true, debug: true), isTrue);
  });

  test('Android tidak memerlukan site key', () {
    expect(configured(), isTrue);
  });

  test('tanpa aktivasi tidak ada token (header tidak dikirim)', () async {
    expect(await appCheckToken(), isNull);
  });
}
