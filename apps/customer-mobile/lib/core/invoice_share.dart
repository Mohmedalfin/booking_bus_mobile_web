import 'dart:typed_data';

import 'package:share_plus/share_plus.dart';

/// Bagikan/simpan PDF invoice lewat sheet sistem (Android) atau unduhan (web).
Future<void> shareInvoicePdf({
  required List<int> bytes,
  required String fileName,
}) async {
  await SharePlus.instance.share(
    ShareParams(
      files: [
        XFile.fromData(
          bytes is Uint8List ? bytes : Uint8List.fromList(bytes),
          mimeType: 'application/pdf',
          name: fileName,
        ),
      ],
      fileNameOverrides: [fileName],
      subject: fileName,
    ),
  );
}
