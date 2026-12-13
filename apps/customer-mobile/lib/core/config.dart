/// Alamat API; diatur saat build (`--dart-define=API_BASE_URL=...`). Default = emulator Android.
const apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://10.0.2.2:4000/api/v1',
);
