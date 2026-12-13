import 'dart:convert';
import 'dart:typed_data';

import 'package:web/web.dart' as web;

/// Menyimpan biner dari API sebagai unduhan peramban; Blob dilepas segera setelahnya.
void saveBytes(Uint8List bytes, String filename, String contentType) {
  final url = 'data:$contentType;base64,${base64Encode(bytes)}';
  final anchor = web.HTMLAnchorElement()
    ..href = url
    ..download = filename;
  web.document.body!.append(anchor);
  anchor.click();
  anchor.remove();
}
