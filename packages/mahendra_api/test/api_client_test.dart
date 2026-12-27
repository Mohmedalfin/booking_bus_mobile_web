import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mahendra_api/mahendra_api.dart';
import 'package:test/test.dart';

http.Response json(Object body, [int status = 200]) => http.Response(
  jsonEncode(body),
  status,
  headers: {'content-type': 'application/json'},
);

CustomerApi apiFor(MockClient mock, {String? token = 'tok'}) => CustomerApi(
  ApiClient(
    baseUrl: 'http://api.test/api/v1',
    tokenProvider: () async => token,
    httpClient: mock,
  ),
);

const rincian = {
  'namaPaket': 'Dieng',
  'namaBus': 'Big Bus',
  'hargaPaket': 1550000,
  'jumlahPeserta': 20,
  'subtotalPaket': 31000000,
  'tarifPerhari': 4500000,
  'jumlahHari': 3,
  'subtotalBus': 13500000,
  'totalHarga': 44500000,
};

Map<String, Object?> bookingJson({String status = 'Pending'}) => {
  'id': 'b1',
  'kodeBooking': 'BK-ABC123',
  'packageId': 'p1',
  'busId': 'bus1',
  'tanggalBerangkat': '2026-12-20',
  'tanggalPulang': '2026-12-22',
  'jumlahHari': 3,
  'jumlahPeserta': 20,
  'titikJemput': null,
  'tujuan': null,
  'catatan': null,
  'rincianHarga': rincian,
  'totalHarga': 44500000,
  'totalDibayar': 0,
  'sisaTagihan': 44500000,
  'status': status,
  'batasBayar': '2026-12-15T03:00:00.000Z',
  'alasanBatal': null,
  'dibuatPada': '2026-12-14T03:00:00.000Z',
};

void main() {
  group('ApiClient', () {
    test('mengirim bearer token dan membuka envelope data/meta', () async {
      late http.Request seen;
      final api = apiFor(
        MockClient((r) async {
          seen = r;
          return json({
            'data': ['Study Tour', 'City Tour'],
            'meta': {'requestId': 'r1'},
          });
        }),
      );
      expect(await api.categories(), ['Study Tour', 'City Tour']);
      expect(seen.url.path, '/api/v1/categories');
      expect(seen.headers['Authorization'], 'Bearer tok');
    });

    test('memetakan error server ke ApiException dengan code stabil', () async {
      final api = apiFor(
        MockClient(
          (r) async => json({
            'error': {
              'code': 'SCHEDULE_CONFLICT',
              'message': 'Bus sudah terisi',
            },
            'meta': {'requestId': 'r9'},
          }, 409),
        ),
      );
      await expectLater(
        api.booking('x'),
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'SCHEDULE_CONFLICT')
              .having((e) => e.status, 'status', 409)
              .having((e) => e.requestId, 'requestId', 'r9'),
        ),
      );
    });

    test('kegagalan jaringan menjadi NETWORK_ERROR', () async {
      final api = apiFor(
        MockClient((r) async => throw http.ClientException('x')),
      );
      await expectLater(
        api.me(),
        throwsA(
          isA<ApiException>().having((e) => e.isNetwork, 'network', true),
        ),
      );
    });
  });

  group('CustomerApi', () {
    test(
      'availability mengirim tanggal dan mem-parse bus + rincian harga',
      () async {
        late http.Request seen;
        final api = apiFor(
          MockClient((r) async {
            seen = r;
            return json({
              'data': {
                'jumlahHari': 3,
                'buses': [
                  {
                    'id': 'bus1',
                    'nama': 'Big Bus',
                    'kelas': 'Executive',
                    'kapasitas': 40,
                    'fasilitas': ['AC', 'Toilet'],
                    'tarifPerhari': 4500000,
                    'aktif': true,
                    'fotoKey': 'asset:bus-1.jpg',
                    'rincianHarga': rincian,
                  },
                ],
              },
              'meta': {},
            });
          }),
        );
        final result = await api.availability(
          const TripSearch(
            packageId: 'p1',
            tanggalBerangkat: '2026-12-20',
            tanggalPulang: '2026-12-22',
            jumlahPeserta: 20,
          ),
        );
        expect(seen.url.queryParameters, {
          'packageId': 'p1',
          'tanggalBerangkat': '2026-12-20',
          'tanggalPulang': '2026-12-22',
          'jumlahPeserta': '20',
        });
        expect(result.jumlahHari, 3);
        expect(result.buses.single.bus.fasilitas, ['AC', 'Toilet']);
      },
    );

    test(
      'createBooking mengirim expectedTotal dan memetakan booking',
      () async {
        late Map<String, dynamic> body;
        final api = apiFor(
          MockClient((r) async {
            body = jsonDecode(r.body) as Map<String, dynamic>;
            return json({'data': bookingJson(), 'meta': {}}, 201);
          }),
        );
        final booking = await api.createBooking(
          const TripSearch(
            packageId: 'p1',
            tanggalBerangkat: '2026-12-20',
            tanggalPulang: '2026-12-22',
            jumlahPeserta: 20,
          ),
          busId: 'bus1',
          titikJemput: 'Sekolah',
          expectedTotal: 44500000,
        );
        expect(body['expectedTotal'], 44500000);
        expect(body['titikJemput'], 'Sekolah');
        expect(body.containsKey('tujuan'), isFalse);
        expect(booking.kodeBooking, 'BK-ABC123');
        expect(booking.menungguPembayaran, isTrue);
        expect(booking.namaPaket, 'Dieng');
        expect(booking.berangkat, DateTime(2026, 12, 20));
      },
    );

    test('riwayat booking berpaginasi dengan cursor', () async {
      late http.Request seen;
      final api = apiFor(
        MockClient((r) async {
          seen = r;
          return json({
            'data': [bookingJson(status: 'Lunas')],
            'meta': {'nextCursor': 'abc'},
          });
        }),
      );
      final page = await api.bookings(cursor: 'c0');
      expect(seen.url.queryParameters['cursor'], 'c0');
      expect(page.nextCursor, 'abc');
      expect(page.items.single.status, 'Lunas');
    });

    test('info bayar: rekening, QRIS, Cash; kosong terdeteksi', () async {
      final api = apiFor(
        MockClient(
          (r) async => json({
            'data': {
              'transfer': [
                {'bank': 'BCA', 'noRekening': '123', 'atasNama': 'PO'},
              ],
              'qris': {'imageKey': 'asset:qris-demo.png', 'label': 'QRIS'},
              'cash': {'keterangan': 'Di kantor'},
            },
            'meta': {},
          }),
        ),
      );
      final info = await api.paymentInstructions();
      expect(info.transfer.single.bank, 'BCA');
      expect(info.qris?.imageKey, 'asset:qris-demo.png');
      expect(info.cashKeterangan, 'Di kantor');
      expect(info.kosong, isFalse);
      expect(
        PaymentInstructions.fromJson({
          'transfer': [],
          'qris': null,
          'cash': null,
        }).kosong,
        isTrue,
      );
    });

    test(
      'upload bukti: multipart field metode dan file ke /payments',
      () async {
        late http.BaseRequest seen;
        final api = apiFor(
          MockClient.streaming((request, stream) async {
            seen = request;
            await stream.toBytes();
            return http.StreamedResponse(
              Stream.value(
                utf8.encode(
                  jsonEncode({
                    'data': {
                      'id': 'pay1',
                      'bookingId': 'b1',
                      'jenis': 'Pelunasan',
                      'nominal': 44500000,
                      'metode': 'Transfer',
                      'status': 'Menunggu',
                      'catatanAdmin': null,
                      'dibuatPada': '2026-12-14T03:00:00.000Z',
                    },
                    'meta': {},
                  }),
                ),
              ),
              201,
              headers: {'content-type': 'application/json'},
            );
          }),
        );
        final payment = await api.uploadProof(
          'b1',
          metode: 'Transfer',
          bytes: Uint8List.fromList([1, 2, 3]),
          filename: 'bukti.png',
        );
        expect(seen.url.path, '/api/v1/bookings/b1/payments');
        expect(seen, isA<http.MultipartRequest>());
        expect((seen as http.MultipartRequest).fields['metode'], 'Transfer');
        expect((seen as http.MultipartRequest).fields['jenis'], 'Pelunasan');
        expect(payment.menunggu, isTrue);
        expect(payment.nominal, 44500000);
      },
    );

    test('upload menolak tipe dan ukuran sebelum menyentuh jaringan', () async {
      var called = false;
      final api = apiFor(
        MockClient((r) async {
          called = true;
          return json({'data': {}, 'meta': {}});
        }),
      );
      await expectLater(
        api.uploadProof(
          'b1',
          metode: 'QRIS',
          bytes: Uint8List(1),
          filename: 'a.exe',
        ),
        throwsA(
          isA<ApiException>().having(
            (e) => e.code,
            'code',
            'UNSUPPORTED_FILE_TYPE',
          ),
        ),
      );
      await expectLater(
        api.uploadProof(
          'b1',
          metode: 'QRIS',
          bytes: Uint8List(maxProofBytes + 1),
          filename: 'a.pdf',
        ),
        throwsA(
          isA<ApiException>().having((e) => e.code, 'code', 'FILE_TOO_LARGE'),
        ),
      );
      expect(called, isFalse);
    });
  });

  test('format rupiah dari bilangan bulat', () {
    expect(formatRupiah(0), 'Rp0');
    expect(formatRupiah(999), 'Rp999');
    expect(formatRupiah(1100000), 'Rp1.100.000');
    expect(formatRupiah(53500000), 'Rp53.500.000');
  });

  group('App Check', () {
    Future<Map<String, String>> headersFor(TokenProvider? appCheck) async {
      late Map<String, String> seen;
      final api = CustomerApi(
        ApiClient(
          baseUrl: 'http://api.test/api/v1',
          tokenProvider: () async => 'tok',
          appCheckTokenProvider: appCheck,
          httpClient: MockClient((r) async {
            seen = r.headers;
            return json({'data': <String>[], 'meta': {}});
          }),
        ),
      );
      await api.categories();
      return seen;
    }

    test('token dikirim di header X-Firebase-AppCheck', () async {
      final h = await headersFor(() async => 'ac-token');
      expect(h['X-Firebase-AppCheck'], 'ac-token');
      expect(h['Authorization'], 'Bearer tok');
    });

    test('tanpa pemasok, null, atau kosong: header tidak dikirim', () async {
      expect(
        (await headersFor(null)).containsKey('X-Firebase-AppCheck'),
        false,
      );
      expect(
        (await headersFor(() async => null)).containsKey('X-Firebase-AppCheck'),
        false,
      );
      expect(
        (await headersFor(() async => '')).containsKey('X-Firebase-AppCheck'),
        false,
      );
    });
  });
}
