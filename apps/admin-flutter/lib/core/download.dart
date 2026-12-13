// Unduhan peramban hanya ada di web; di VM uji dipakai stub agar `flutter test` tetap dapat dikompilasi.
export 'download_stub.dart' if (dart.library.js_interop) 'download_web.dart';
