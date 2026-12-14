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

/// Tanggal (tanpa jam) menurut WIB.
String formatDate(DateTime instant) {
  final w = toWib(instant);
  return '${w.day} ${_months[w.month - 1]} ${w.year}';
}

String formatDateTime(DateTime instant) {
  final w = toWib(instant);
  return '${w.day} ${_months[w.month - 1]} ${w.year}, ${_two(w.hour)}.${_two(w.minute)} WIB';
}

/// `YYYY-MM-DD` dari tanggal kalender pilihan pengguna (tanpa konversi zona).
String ymd(DateTime day) => '${day.year}-${_two(day.month)}-${_two(day.day)}';
String ym(DateTime day) => '${day.year}-${_two(day.month)}';

DateTime parseDay(String value) {
  final p = value.split('-');
  return DateTime(int.parse(p[0]), int.parse(p[1]), int.parse(p[2]));
}

/// Hari ini menurut WIB.
DateTime todayWib([DateTime? now]) {
  final w = toWib(now ?? DateTime.now());
  return DateTime(w.year, w.month, w.day);
}

String formatDay(String value) {
  final d = parseDay(value);
  return '${d.day} ${_months[d.month - 1]} ${d.year}';
}

String formatDayRange(String from, String to) =>
    from == to ? formatDay(from) : '${formatDay(from)} – ${formatDay(to)}';

const monthNames = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

String formatMonth(DateTime d) => '${monthNames[d.month - 1]} ${d.year}';

const bookingStatuses = [
  'Pending',
  'DP Dibayar',
  'Lunas',
  'Selesai',
  'Dibatalkan',
];
