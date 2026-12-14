import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mahendra_api/mahendra_api.dart';
import 'package:test/test.dart';

http.Response json(Object? body, [int status = 200]) => http.Response(
  jsonEncode(body),
  status,
  headers: {'content-type': 'application/json'},
);

AdminApi apiFor(MockClient mock) => AdminApi(
  ApiClient(
    baseUrl: 'http://api.test/api/v1',
    tokenProvider: () async => 'tok',
    httpClient: mock,
  ),
);

void main() {
  test(
    'dashboard dan daftar pembayaran membaca nama customer + kode booking',
    () async {
      final api = apiFor(
        MockClient((r) async {
          if (r.url.path.endsWith('/admin/dashboard')) {
            return json({
              'data': {
                'totalBooking': 5,
                'totalCustomer': 3,
                'totalArmada': 4,
                'totalPaket': 10,
                'pembayaranMenunggu': 2,
                'bookingPerStatus': {'Pending': 2, 'Lunas': 3},
              },
              'meta': {},
            });
          }
          expect(r.url.queryParameters['status'], 'Menunggu');
          return json({
            'data': [
              {
                'id': 'pay1',
                'bookingId': 'b1',
                'kodeBooking': 'BK-ABC123',
                'namaCustomer': 'Budi',
                'jenis': 'Pelunasan',
                'nominal': 1000000,
                'metode': 'Transfer',
                'status': 'Menunggu',
                'catatanAdmin': null,
                'buktiContentType': 'image/png',
                'dibuatPada': '2026-12-14T03:00:00.000Z',
              },
            ],
            'meta': {'nextCursor': 'c2'},
          });
        }),
      );
      final d = await api.dashboard();
      expect(d.pembayaranMenunggu, 2);
      expect(d.bookingPerStatus['Lunas'], 3);
      final page = await api.payments(status: 'Menunggu');
      expect(page.nextCursor, 'c2');
      expect(page.items.single.namaCustomer, 'Budi');
      expect(page.items.single.payment.menunggu, isTrue);
    },
  );

  test(
    'reject mengirim catatan; delete maintenance menerima 204 kosong',
    () async {
      final seen = <String>[];
      final api = apiFor(
        MockClient((r) async {
          seen.add('${r.method} ${r.url.path}');
          if (r.method == 'DELETE') return http.Response('', 204);
          expect((jsonDecode(r.body) as Map)['catatan'], 'Nominal kurang');
          return json({'data': {}, 'meta': {}});
        }),
      );
      await api.rejectPayment('pay1', catatan: 'Nominal kurang');
      await api.deleteMaintenance('m1');
      expect(seen, [
        'POST /api/v1/admin/payments/pay1/reject',
        'DELETE /api/v1/admin/maintenance/m1',
      ]);
    },
  );

  test('simpan info bayar: cash kosong dikirim null', () async {
    final api = apiFor(
      MockClient((r) async {
        final body = jsonDecode(r.body) as Map<String, dynamic>;
        expect(body['cash'], isNull);
        expect(body['qris'], isNull);
        expect((body['transfer'] as List).single['bank'], 'BCA');
        return json({'data': body, 'meta': {}});
      }),
    );
    final saved = await api.savePaymentInstructions(
      transfer: const [
        BankAccount(bank: 'BCA', noRekening: '123', atasNama: 'PO'),
      ],
    );
    expect(saved.transfer.single.noRekening, '123');
  });
}
