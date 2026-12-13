import 'package:mahendra_api/mahendra_api.dart';

String messageFor(Object error) {
  if (error is! ApiException) return 'Terjadi kesalahan. Coba lagi.';
  return switch (error.code) {
    'NETWORK_ERROR' =>
      'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.',
    'UNAUTHENTICATED' => 'Sesi berakhir. Silakan masuk kembali.',
    'FORBIDDEN' || 'ACCOUNT_DISABLED' => 'Akun tidak memiliki akses.',
    'VERSION_CONFLICT' =>
      'Data sudah diubah pihak lain. Muat ulang lalu ulangi.',
    'PROOF_NOT_PENDING' => 'Bukti ini sudah ditinjau.',
    'PROOF_AMOUNT_MISMATCH' =>
      'Nominal harus sama persis dengan invoice. Jika berbeda, tolak bukti dengan catatan.',
    'INVALID_TRANSITION' => _transitionMessage(error.details),
    'SCHEDULE_CONFLICT' =>
      'Jadwal bentrok dengan pesanan atau maintenance lain.',
    'VALIDATION_ERROR' ||
    'INVALID_INTERVAL' ||
    'INVALID_AMOUNT' => 'Data belum valid. Periksa kembali isian.',
    'REPORT_TOO_LARGE' => 'Laporan terlalu besar. Persempit periode.',
    'PAYMENT_METHOD_DISABLED' => 'Metode pembayaran ini tidak aktif.',
    'PROVIDER_UNAVAILABLE' =>
      'Penyimpanan bukti belum dikonfigurasi di server.',
    'NOT_FOUND' => 'Data tidak ditemukan.',
    'RATE_LIMITED' => 'Terlalu banyak permintaan. Tunggu sebentar.',
    _ => 'Terjadi kesalahan. Coba lagi.',
  };
}

/// Server menyertakan `details.reason` pada penolakan transisi; tampilkan alasannya.
String _transitionMessage(Object? details) {
  final reason = details is Map ? details['reason'] : null;
  return switch (reason) {
    'BALANCE_UNPAID' =>
      'Pelunasan belum diterima; perjalanan belum dapat dimulai.',
    'TOO_EARLY' => 'Belum waktunya berangkat.',
    'BUS_ON_TRIP' => 'Bus masih dalam perjalanan lain.',
    'SLOT_NOT_ALLOCATED' => 'Alokasi bus tidak sah. Periksa kalender armada.',
    _ => 'Status pesanan tidak mengizinkan aksi ini.',
  };
}
