/// Zona waktu produk tetap WIB (+07:00) tanpa bergantung pada zona perangkat (BR-SCH).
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

/// Komponen tanggal/jam WIB → instant UTC yang dikirim ke API.
DateTime wibToInstant(int year, int month, int day, int hour, int minute) =>
    DateTime.utc(year, month, day, hour, minute).subtract(wibOffset);

String _two(int v) => v.toString().padLeft(2, '0');

String formatDate(DateTime instant) {
  final w = toWib(instant);
  return '${w.day} ${_months[w.month - 1]} ${w.year}';
}

String formatDateTime(DateTime instant) {
  final w = toWib(instant);
  return '${w.day} ${_months[w.month - 1]} ${w.year}, ${_two(w.hour)}.${_two(w.minute)} WIB';
}

String formatSize(int bytes) => bytes >= 1024 * 1024
    ? '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB'
    : '${(bytes / 1024).ceil()} KB';
