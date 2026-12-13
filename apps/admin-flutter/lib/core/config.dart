/// Alamat API; diatur saat build: `--dart-define=API_BASE_URL=https://.../api/v1`.
const apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://127.0.0.1:4000/api/v1',
);

const useFirebaseEmulator = bool.fromEnvironment('USE_FIREBASE_EMULATOR');
const firebaseEmulatorHost = String.fromEnvironment(
  'FIREBASE_EMULATOR_HOST',
  defaultValue: '127.0.0.1',
);
