import 'dart:typed_data';

/// Hanya untuk uji/VM: mencatat unduhan alih-alih menyimpan berkas.
final List<({String filename, String contentType, int size})> savedDownloads =
    [];

void saveBytes(Uint8List bytes, String filename, String contentType) {
  savedDownloads.add((
    filename: filename,
    contentType: contentType,
    size: bytes.length,
  ));
}
