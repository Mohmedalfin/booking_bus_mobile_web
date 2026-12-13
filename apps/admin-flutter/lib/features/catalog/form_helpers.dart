/// Pembantu form katalog: slug dari nama dan validator nominal rupiah.
String slugify(String input) {
  final slug = input
      .toLowerCase()
      .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
      .replaceAll(RegExp(r'^-+|-+$'), '');
  return slug;
}

String? requiredField(String? v) =>
    (v == null || v.trim().isEmpty) ? 'Wajib diisi' : null;

/// Nominal rupiah bulat positif (string angka, tanpa pemisah).
String? rupiahField(String? v, {bool allowZero = false}) {
  final text = (v ?? '').trim();
  if (!RegExp(r'^\d{1,12}$').hasMatch(text))
    return 'Isi angka rupiah tanpa titik';
  if (!allowZero && int.parse(text) == 0) return 'Harus lebih dari 0';
  return null;
}
