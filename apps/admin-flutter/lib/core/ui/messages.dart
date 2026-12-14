import 'package:mahendra_api/mahendra_api.dart';

/// Pesan untuk admin dari kode error stabil server.
String messageFor(Object error) {
  if (error is! ApiException) return 'Terjadi kesalahan. Coba lagi.';
  return switch (error.code) {
    'NETWORK_ERROR' =>
      'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.',
    'UNAUTHENTICATED' => 'Sesi berakhir. Silakan masuk kembali.',
    'FORBIDDEN' || 'ACCOUNT_DISABLED' => 'Akun tidak memiliki akses.',
    'VERSION_CONFLICT' =>
      'Data sudah diubah pihak lain. Muat ulang lalu ulangi.',
    'PAYMENT_ALREADY_DECIDED' => 'Bukti ini sudah ditinjau sebelumnya.',
    'INVALID_TRANSITION' =>
      'Status tidak mengizinkan aksi ini (mis. booking sudah dibatalkan atau belum lewat tanggal pulang).',
    'SCHEDULE_CONFLICT' =>
      'Jadwal bentrok dengan booking atau maintenance lain.',
    'RESOURCE_INACTIVE' => 'Data ini sudah nonaktif.',
    'DUPLICATE_KEY' => 'Data dengan nama tersebut sudah ada.',
    'VALIDATION_ERROR' => 'Data belum valid. Periksa kembali isian.',
    'INVALID_DATE_RANGE' => 'Rentang tanggal tidak valid.',
    'NOT_FOUND' => 'Data tidak ditemukan.',
    'RATE_LIMITED' => 'Terlalu banyak permintaan. Tunggu sebentar.',
    'DEPENDENCY_UNAVAILABLE' =>
      'Penyimpanan bukti belum dikonfigurasi di server.',
    _ => 'Terjadi kesalahan. Coba lagi.',
  };
}
