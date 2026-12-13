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
      'Harga atau kebijakan berubah. Hitung ulang harga sebelum mengajukan.',
    'HOLD_EXPIRED' => 'Batas pembayaran DP sudah lewat.',
    'VERSION_CONFLICT' => 'Data sudah berubah. Muat ulang lalu coba lagi.',
    'INVOICE_NOT_PAYABLE' => 'Invoice ini tidak dapat dibayar saat ini.',
    'PROOF_AMOUNT_MISMATCH' => 'Nominal harus sama persis dengan invoice.',
    'PROOF_ALREADY_PENDING' =>
      'Bukti sebelumnya masih menunggu verifikasi admin.',
    'PROOF_LIMIT_REACHED' =>
      'Batas jumlah unggahan bukti tercapai. Hubungi admin.',
    'FILE_TOO_LARGE' => 'Ukuran file maksimal 5 MB.',
    'UNSUPPORTED_FILE_TYPE' => 'Hanya file JPG, PNG atau PDF yang diterima.',
    'PAYMENT_METHOD_DISABLED' => 'Metode pembayaran ini tidak aktif.',
    'PROVIDER_UNAVAILABLE' =>
      'Layanan pembayaran belum tersedia. Coba lagi nanti.',
    'VALIDATION_ERROR' ||
    'INVALID_INTERVAL' ||
    'INVALID_AMOUNT' => 'Data yang dimasukkan belum valid. Periksa kembali.',
    'NOT_FOUND' => 'Data tidak ditemukan.',
    'FORBIDDEN' || 'ACCOUNT_DISABLED' => 'Akun tidak memiliki akses.',
    _ => 'Terjadi kesalahan. Coba lagi.',
  };
}

String reasonLabel(String reason) => switch (reason) {
  'TOO_SOON' => 'Terlalu mendadak dari batas minimum pemesanan.',
  'CAPACITY_INSUFFICIENT' => 'Kapasitas bus kurang dari jumlah peserta.',
  'SCHEDULE_CONFLICT' => 'Bus sudah terpakai pada tanggal tersebut.',
  _ => 'Tidak tersedia ($reason).',
};
