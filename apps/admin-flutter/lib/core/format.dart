/// Waktu produk tetap WIB (+07:00), tidak bergantung zona browser.
const wibOffset = Duration(hours: 7);
const _months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

DateTime toWib(DateTime instant) => instant.toUtc().add(wibOffset);
String _two(int v) => v.toString().padLeft(2, '0');

String formatDate(DateTime instant) {
  final w = toWib(instant);
  return '${w.day} ${_months[w.month - 1]} ${w.year}';
}

String formatDateTime(DateTime instant) {
  final w = toWib(instant);
  return '${w.day} ${_months[w.month - 1]} ${w.year}, ${_two(w.hour)}.${_two(w.minute)} WIB';
}

/// `YYYY-MM-DD` dari tanggal kalender lokal pilihan pengguna (tanpa konversi zona).
String ymd(DateTime day) => '${day.year}-${_two(day.month)}-${_two(day.day)}';
String ym(DateTime day) => '${day.year}-${_two(day.month)}';

/// Awal hari WIB sebagai instant UTC.
DateTime wibDayStart(DateTime day) =>
    DateTime.utc(day.year, day.month, day.day).subtract(wibOffset);

const bookingStatusLabels = {
  'AWAITING_DP': 'Menunggu DP',
  'CONFIRMED': 'Terkonfirmasi',
  'IN_PROGRESS': 'Berjalan',
  'COMPLETED': 'Selesai',
  'CANCELLED': 'Dibatalkan',
  'EXPIRED': 'Kedaluwarsa',
};

const reasonLabels = {
  'LATE_PAYMENT': 'Pembayaran terlambat',
  'AMOUNT_MISMATCH': 'Nominal berbeda',
  'DUPLICATE_CHARGE': 'Pembayaran ganda',
  'UNKNOWN_REFERENCE': 'Referensi tidak dikenal',
  'PAID_AFTER_CANCEL': 'Dibayar setelah dibatalkan',
};
