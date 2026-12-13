/// Nominal API berupa string rupiah bulat ("1100000"); tidak pernah double.
String formatRupiah(String amount) {
  final negative = amount.startsWith('-');
  final digits = negative ? amount.substring(1) : amount;
  final buffer = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) buffer.write('.');
    buffer.write(digits[i]);
  }
  return '${negative ? '-' : ''}Rp$buffer';
}

/// Validasi input nominal dari form sebelum dikirim (server tetap memvalidasi).
bool isRupiahAmount(String value) =>
    RegExp(r'^(0|[1-9][0-9]{0,11})$').hasMatch(value);
