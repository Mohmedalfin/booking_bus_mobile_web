import 'package:mahendra_api/mahendra_api.dart';

/// Pesan untuk pengguna dari kode error stabil server; pesan teknis tidak ditampilkan mentah.
String messageFor(Object error) {
  if (error is! ApiException) return 'Terjadi kesalahan. Coba lagi.';
  return switch (error.code) {
    'NETWORK_ERROR' =>
      'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.',
    'UNAUTHENTICATED' => 'Sesi berakhir. Silakan masuk kembali.',
    'RATE_LIMITED' =>
      'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.',
    'SCHEDULE_CONFLICT' =>
      'Bus tidak tersedia pada tanggal tersebut. Pilih tanggal atau bus lain.',
    'PRICE_CHANGED' =>
      'Harga berubah sejak ringkasan ditampilkan. Periksa ulang lalu ajukan lagi.',
    'VERSION_CONFLICT' => 'Data sudah berubah. Muat ulang lalu coba lagi.',
    'PAYMENT_PENDING_EXISTS' =>
      'Bukti sebelumnya masih menunggu verifikasi admin.',
    'RESOURCE_INACTIVE' => 'Paket atau bus ini sudah tidak tersedia.',
    'FILE_TOO_LARGE' => 'Ukuran file maksimal 5 MB.',
    'UNSUPPORTED_FILE_TYPE' => 'Hanya file JPG, PNG atau PDF yang diterima.',
    'INVALID_TRANSITION' =>
      'Status pesanan tidak mengizinkan tindakan ini. Muat ulang detail pesanan.',
    'PAYLOAD_TOO_LARGE' => 'Ukuran file maksimal 5 MB.',
    'INVALID_DATE_RANGE' =>
      'Rentang tanggal tidak valid (tanggal lampau atau lebih dari 14 hari).',
    'VALIDATION_ERROR' => 'Data yang dimasukkan belum valid. Periksa kembali.',
    'NOT_FOUND' => 'Data tidak ditemukan.',
    'FORBIDDEN' || 'ACCOUNT_DISABLED' => 'Akun tidak memiliki akses.',
    _ => 'Terjadi kesalahan. Coba lagi.',
  };
}
