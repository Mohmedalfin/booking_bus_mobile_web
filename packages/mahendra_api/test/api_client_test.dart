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

ApiClient clientFor(MockClient mock, {String? token = 'tok'}) => ApiClient(
  baseUrl: 'http://api.test/api/v1',
  tokenProvider: () async => token,
  httpClient: mock,
);

void main() {
  group('ApiClient', () {
    test('mengirim bearer token dan membuka envelope data/meta', () async {
      late http.Request seen;
      final api = CustomerApi(
        clientFor(
          MockClient((r) async {
            seen = r;
            return json({
              'data': {
                'items': [
                  {
                    'id': 'c1',
                    'name': 'Wisata',
                    'slug': 'wisata',
                    'description': null,
                  },
                ],
              },
              'meta': {'requestId': 'r1', 'nextCursor': null},
            });
          }),
        ),
      );
      final categories = await api.categories();
      expect(categories.single.name, 'Wisata');
      expect(seen.url.path, '/api/v1/categories');
      // Katalog publik tidak membawa token.
      expect(seen.headers.containsKey('Authorization'), isFalse);
    });

    test('endpoint privat membawa Authorization', () async {
      late http.Request seen;
      final api = CustomerApi(
        clientFor(
          MockClient((r) async {
            seen = r;
            return json({
              'data': {'items': []},
              'meta': {'nextCursor': 'abc'},
            });
          }),
        ),
      );
      final page = await api.bookings(cursor: 'zz');
      expect(seen.headers['Authorization'], 'Bearer tok');
      expect(seen.url.queryParameters['cursor'], 'zz');
      expect(page.nextCursor, 'abc');
    });

    test('memetakan error server ke ApiException dengan code stabil', () async {
      final api = CustomerApi(
        clientFor(
          MockClient(
            (_) async => json({
              'error': {
                'code': 'SCHEDULE_CONFLICT',
                'message': 'Jadwal bentrok',
                'details': null,
              },
              'meta': {'requestId': 'req-9'},
            }, 409),
          ),
        ),
      );
      await expectLater(
        api.quote(
          TripRequest(
            packageId: 'p',
            busId: 'b',
            tripStart: DateTime.utc(2026, 12, 20),
            tripEnd: DateTime.utc(2026, 12, 21),
            participants: 10,
          ),
        ),
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', 'SCHEDULE_CONFLICT')
              .having((e) => e.status, 'status', 409)
              .having((e) => e.requestId, 'requestId', 'req-9'),
        ),
      );
    });

    test(
      'respons non-JSON menjadi BAD_RESPONSE, jaringan putus menjadi NETWORK_ERROR',
      () async {
        final bad = clientFor(
          MockClient((_) async => http.Response('<html>', 502)),
        );
        await expectLater(
          bad.get('/x'),
          throwsA(
            isA<ApiException>().having((e) => e.code, 'code', 'BAD_RESPONSE'),
          ),
        );
        final down = clientFor(
          MockClient((_) async => throw http.ClientException('x')),
        );
        await expectLater(
          down.get('/x'),
          throwsA(
            isA<ApiException>().having((e) => e.isNetwork, 'network', isTrue),
          ),
        );
      },
    );

    test(
      'submit mengirim Idempotency-Key dan echo expected dari kutipan server',
      () async {
        late http.Request seen;
        final client = clientFor(
          MockClient((r) async {
            seen = r;
            return json({'data': _bookingJson(), 'meta': {}}, 201);
          }),
        );
        final quote = Quote.fromJson(_quoteJson());
        final booking = await CustomerApi(client).submit(
          TripRequest(
            packageId: 'p',
            busId: 'b',
            tripStart: DateTime.utc(2026, 12, 20, 1),
            tripEnd: DateTime.utc(2026, 12, 21, 15),
            participants: 40,
          ),
          pickup: 'Sekolah',
          destination: 'Yogyakarta',
          quote: quote,
          idempotencyKey: 'key-12345678',
        );
        final body = jsonDecode(seen.body) as Map<String, dynamic>;
        expect(seen.headers['Idempotency-Key'], 'key-12345678');
        expect(body['expected'], quote.expected);
        expect(
          body.containsKey('total'),
          isFalse,
          reason: 'klien tidak menetapkan harga',
        );
        expect(booking.displayStatus, 'Pending');
        expect(booking.total, '1100000');
      },
    );

    test('upload bukti: multipart dengan field amount dan file', () async {
      late http.BaseRequest seen;
      final api = CustomerApi(
        clientFor(
          MockClient.streaming((request, body) async {
            seen = request;
            final text = utf8.decode(
              await body.expand((e) => e).toList(),
              allowMalformed: true,
            );
            expect(text, contains('name="amount"'));
            expect(text, contains('330000'));
            expect(text, contains('filename="bukti.jpg"'));
            return http.StreamedResponse(
              Stream.value(
                utf8.encode(jsonEncode({'data': _proofJson(), 'meta': {}})),
              ),
              201,
              headers: {'content-type': 'application/json'},
            );
          }),
        ),
      );
      final proof = await api.uploadProof(
        'b1',
        kind: 'DP',
        bytes: Uint8List.fromList([0xff, 0xd8, 0xff, 1]),
        filename: 'bukti.jpg',
        amount: '330000',
      );
      expect(seen.url.path, '/api/v1/bookings/b1/invoices/dp/proofs');
      expect(proof.isPending, isTrue);
    });

    test('upload menolak tipe dan ukuran sebelum menyentuh jaringan', () async {
      final api = CustomerApi(
        clientFor(
          MockClient((_) async => fail('tidak boleh memanggil jaringan')),
        ),
      );
      await expectLater(
        api.uploadProof(
          'b',
          kind: 'DP',
          bytes: Uint8List(4),
          filename: 'a.exe',
          amount: '1',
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
          'b',
          kind: 'DP',
          bytes: Uint8List(maxProofBytes + 1),
          filename: 'a.pdf',
          amount: '1',
        ),
        throwsA(
          isA<ApiException>().having((e) => e.code, 'code', 'FILE_TOO_LARGE'),
        ),
      );
    });
  });

  group('money', () {
    test('format rupiah dari string bulat', () {
      expect(formatRupiah('0'), 'Rp0');
      expect(formatRupiah('330000'), 'Rp330.000');
      expect(formatRupiah('1100000'), 'Rp1.100.000');
      expect(isRupiahAmount('330000'), isTrue);
      expect(isRupiahAmount('330.000'), isFalse);
      expect(isRupiahAmount('0330'), isFalse);
    });
  });

  test('idempotency key unik dan memenuhi pola server', () {
    final a = newIdempotencyKey();
    expect(a, matches(RegExp(r'^[A-Za-z0-9_-]{8,128}$')));
    expect(newIdempotencyKey(), isNot(a));
  });
}

Map<String, dynamic> _quoteJson() => {
  'dayCount': 2,
  'lines': [
    {
      'kind': 'BUS',
      'label': 'Sewa bus',
      'unitAmount': '500000',
      'quantity': 2,
      'lineTotal': '1000000',
    },
  ],
  'subtotalBus': '1000000',
  'feesTotal': '100000',
  'total': '1100000',
  'dpAmount': '330000',
  'balanceAmount': '770000',
  'holdMinutes': 60,
  'balanceDueAt': '2026-12-17T00:00:00.000Z',
  'expected': {
    'total': '1100000',
    'tariffVersion': 1,
    'policyVersionId': 'pol1',
  },
};

Map<String, dynamic> _proofJson() => {
  'id': 'pr1',
  'bookingId': 'b1',
  'kind': 'DP',
  'declaredAmount': '330000',
  'senderName': null,
  'contentType': 'image/jpeg',
  'sizeBytes': 4,
  'status': 'PENDING_REVIEW',
  'reviewNote': null,
  'reviewedAt': null,
  'submittedAt': '2026-12-13T01:00:00.000Z',
  'version': 1,
};

Map<String, dynamic> _bookingJson() => {
  'id': 'b1',
  'code': 'MB-261213-ABCDEF',
  'status': 'AWAITING_DP',
  'effectiveStatus': 'AWAITING_DP',
  'displayStatus': 'Pending',
  'version': 1,
  'trip': {
    'start': '2026-12-20T01:00:00.000Z',
    'end': '2026-12-21T15:00:00.000Z',
  },
  'participants': 40,
  'pickup': 'Sekolah',
  'destination': 'Yogyakarta',
  'notes': null,
  'holdExpiresAt': '2026-12-13T02:00:00.000Z',
  'balanceDueAt': '2026-12-17T00:00:00.000Z',
  'contact': {
    'name': 'Budi',
    'phone': '+6281200000000',
    'email': 'b@x.id',
    'institution': null,
  },
  'catalog': {'categoryName': 'Wisata', 'packageName': 'Paket A'},
  'bus': {'name': 'Bus 1', 'type': 'Big Bus'},
  'pricing': {
    'total': '1100000',
    'dpAmount': '330000',
    'balanceAmount': '770000',
    'lines': [
      {
        'kind': 'BUS',
        'label': 'Sewa bus',
        'unitAmount': '500000',
        'quantity': 2,
        'lineTotal': '1000000',
      },
    ],
  },
  'paymentSummary': {
    'status': 'UNPAID',
    'obligation': '1100000',
    'appliedNet': '0',
    'outstanding': '1100000',
    'hasOpenReconciliation': false,
  },
  'invoices': [
    {
      'id': 'i1',
      'code': 'INV-X-DP',
      'kind': 'DP',
      'amount': '330000',
      'status': 'OPEN',
      'dueAt': '2026-12-13T02:00:00.000Z',
      'paidAt': null,
    },
  ],
  'history': [],
};
