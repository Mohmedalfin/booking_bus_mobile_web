import 'package:flutter_test/flutter_test.dart';
import 'package:mahendra_admin/core/ui/messages.dart';
import 'package:mahendra_api/mahendra_api.dart';

void main() {
  ApiException transition(Object? details) => ApiException(
    status: 409,
    code: 'INVALID_TRANSITION',
    message: 'x',
    details: details,
  );

  test('penolakan transisi menampilkan alasan spesifik dari server', () {
    expect(
      messageFor(transition({'reason': 'BALANCE_UNPAID'})),
      contains('Pelunasan belum diterima'),
    );
    expect(
      messageFor(transition({'reason': 'TOO_EARLY'})),
      'Belum waktunya berangkat.',
    );
  });

  test('alasan tidak dikenal atau tanpa detail memakai pesan umum', () {
    const generic = 'Status pesanan tidak mengizinkan aksi ini.';
    expect(messageFor(transition({'reason': 'STATUS'})), generic);
    expect(messageFor(transition(null)), generic);
  });
}
