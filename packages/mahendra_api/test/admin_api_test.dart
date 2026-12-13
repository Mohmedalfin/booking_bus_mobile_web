import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mahendra_api/mahendra_api.dart';
import 'package:test/test.dart';

AdminApi apiFor(Future<http.Response> Function(http.Request) handler) =>
    AdminApi(
      ApiClient(
        baseUrl: 'http://api.test/api/v1',
        tokenProvider: () async => 'tok',
        httpClient: MockClient(handler),
      ),
    );

http.Response ok(Object data, [Map<String, Object?> meta = const {}]) =>
    http.Response(
      jsonEncode({'data': data, 'meta': meta}),
      200,
      headers: {'content-type': 'application/json'},
    );

void main() {
  test(
    'approve mengirim expectedVersion dan verifiedAmount string rupiah',
    () async {
      late http.Request seen;
      final api = apiFor((r) async {
        seen = r;
        return ok(
          {
            'id': 'pr1',
            'bookingId': 'b1',
            'kind': 'DP',
            'declaredAmount': '330000',
            'senderName': null,
            'contentType': 'image/jpeg',
            'sizeBytes': 4,
            'status': 'APPROVED',
            'reviewNote': null,
            'reviewedAt': '2026-12-13T02:00:00.000Z',
            'submittedAt': '2026-12-13T01:00:00.000Z',
            'version': 2,
          },
          {'outcome': 'RECONCILIATION', 'reasonCode': 'LATE_PAYMENT'},
        );
      });
      final proof = await api.approveProof(
        'pr1',
        expectedVersion: 1,
        verifiedAmount: '330000',
      );
      expect(seen.url.path, '/api/v1/admin/payment-proofs/pr1/approve');
      expect(jsonDecode(seen.body), {
        'expectedVersion': 1,
        'verifiedAmount': '330000',
      });
      expect(proof.proof.status, 'APPROVED');
      expect(proof.needsReconciliation, isTrue);
      expect(proof.reasonCode, 'LATE_PAYMENT');
    },
  );

  test('filter pesanan hanya mengirim parameter yang diisi', () async {
    late http.Request seen;
    final api = apiFor((r) async {
      seen = r;
      return ok({'items': <Object>[]}, {'nextCursor': null});
    });
    await api.bookings(status: 'CONFIRMED');
    expect(seen.url.queryParameters, {'status': 'CONFIRMED'});
  });

  test('kalender dan dashboard terurai dari bentuk respons server', () async {
    final api = apiFor((r) async {
      if (r.url.path.endsWith('/schedule')) {
        return ok({
          'month': '2026-12',
          'items': [
            {
              'busDayId': 'bus1_2026-12-20',
              'busId': 'bus1',
              'date': '2026-12-20',
              'kind': 'MAINTENANCE',
              'state': 'BLOCKED',
              'display': 'Maintenance',
              'maintenanceId': 'm1',
              'reason': 'Servis',
              'booking': null,
            },
          ],
        });
      }
      return ok({
        'asOf': '2026-12-13T02:00:00.000Z',
        'bookings': {
          'total': 3,
          'byStatus': {'CONFIRMED': 2, 'AWAITING_DP': 1},
          'awaitingDpLapsed': 0,
        },
        'customers': {'total': 5, 'active': 5},
        'fleet': {'total': 2, 'operational': 2},
        'packages': {'total': 1, 'published': 1},
        'payments': {
          'receivedVerified': '330000',
          'refundConfirmed': '0',
          'netReceived': '330000',
          'unallocatedReceipts': '0',
          'outstandingConfirmed': '770000',
          'openReconciliationCases': 1,
        },
      });
    });
    final days = await api.calendar('2026-12');
    expect(days.single.isMaintenance, isTrue);
    expect(days.single.maintenanceId, 'm1');
    final dash = await api.dashboard();
    expect(dash.byStatus['CONFIRMED'], 2);
    expect(dash.openReconciliationCases, 1);
  });

  test(
    'ekspor receipts tidak mengirim filter status (skema server strict)',
    () async {
      late http.Request seen;
      final api = apiFor((r) async {
        seen = r;
        return http.Response(
          'x',
          200,
          headers: {'content-type': 'application/pdf'},
        );
      });
      final file = await api.exportReport(
        report: 'receipts',
        from: '2026-12-01',
        to: '2026-12-31',
        format: 'pdf',
        status: 'CONFIRMED',
      );
      expect(seen.url.queryParameters.containsKey('status'), isFalse);
      expect(file.contentType, 'application/pdf');
    },
  );

  group('katalog, kebijakan dan rekening', () {
    test(
      'saveTariff memakai PUT dengan expectedVersion null untuk tarif baru',
      () async {
        late http.Request seen;
        final api = apiFor((r) async {
          seen = r;
          return ok({
            'id': 'p1_b1',
            'packageId': 'p1',
            'busId': 'b1',
            'dailyRate': '400000',
            'fees': [
              {
                'feeId': 'tol',
                'name': 'Tol',
                'amount': '100000',
                'basis': 'PER_TRIP',
                'mandatory': true,
              },
            ],
            'isActive': true,
            'version': 1,
          });
        });
        final t = await api.saveTariff(
          'p1',
          'b1',
          expectedVersion: null,
          dailyRate: '400000',
          fees: const [
            TariffFee(
              feeId: 'tol',
              name: 'Tol',
              amount: '100000',
              basis: 'PER_TRIP',
              mandatory: true,
            ),
          ],
          isActive: true,
        );
        expect(seen.method, 'PUT');
        expect(seen.url.path, '/api/v1/admin/packages/p1/tariffs/b1');
        final body = jsonDecode(seen.body) as Map<String, dynamic>;
        expect(body['expectedVersion'], isNull);
        expect(body['dailyRate'], '400000');
        expect((body['fees'] as List).single['feeId'], 'tol');
        expect(t.fees.single.mandatory, isTrue);
      },
    );

    test('policy membaca aturan DP persen dan FIXED', () async {
      final api = apiFor(
        (r) async => ok({
          'active': {
            'id': 'v2',
            'note': 'n',
            'holdMinutes': 60,
            'bufferBeforeMinutes': 60,
            'bufferAfterMinutes': 60,
            'minLeadTimeHours': 24,
            'dpRule': {
              'type': 'PERCENT',
              'percent': 30,
              'roundingUnit': '1000',
            },
            'balanceDueRule': {'hoursBeforeDeparture': 72},
            'createdAt': '2026-12-13T00:00:00.000Z',
          },
          'history': [
            {
              'id': 'v1',
              'note': 'lama',
              'holdMinutes': 30,
              'bufferBeforeMinutes': 0,
              'bufferAfterMinutes': 0,
              'minLeadTimeHours': 0,
              'dpRule': {'type': 'FIXED', 'amount': '500000'},
              'balanceDueRule': {'hoursBeforeDeparture': 24},
              'createdAt': '2026-12-01T00:00:00.000Z',
            },
          ],
        }),
      );
      final overview = await api.policy();
      expect(overview.active!.dpType, 'PERCENT');
      expect(overview.active!.dpValue, '30');
      expect(overview.active!.dpRoundingUnit, '1000');
      expect(overview.history.single.dpType, 'FIXED');
      expect(overview.history.single.dpValue, '500000');
    });

    test(
      'paymentInstructions null bila belum diisi; save mengirim versi',
      () async {
        var saved = false;
        late http.Request seen;
        final api = apiFor((r) async {
          if (r.method == 'PUT') {
            saved = true;
            seen = r;
            return ok({
              'bankName': 'Bank A',
              'accountNumber': '123456',
              'accountHolder': 'PO',
              'note': null,
              'version': 1,
            });
          }
          return ok(Object());
        });
        // ok(Object()) tidak dapat di-encode; gunakan envelope null manual
        final nullApi = apiFor(
          (r) async => http.Response(
            jsonEncode({'data': null, 'meta': {}}),
            200,
            headers: {'content-type': 'application/json'},
          ),
        );
        expect(await nullApi.paymentInstructions(), isNull);
        final result = await api.savePaymentInstructions(
          expectedVersion: null,
          bankName: 'Bank A',
          accountNumber: '123456',
          accountHolder: 'PO',
        );
        expect(saved, isTrue);
        expect(jsonDecode(seen.body)['expectedVersion'], isNull);
        expect(result.version, 1);
      },
    );
  });

  test(
    'PaymentInstructions membaca metode ganda dan kompatibel dengan respons lama',
    () {
      final multi = PaymentInstructions.fromJson({
        'bankName': 'A',
        'accountNumber': '11111',
        'accountHolder': 'PO',
        'accounts': [
          {'bankName': 'A', 'accountNumber': '11111', 'accountHolder': 'PO'},
          {'bankName': 'B', 'accountNumber': '22222', 'accountHolder': 'PO'},
        ],
        'qris': {'imageKey': 'asset:q.png', 'label': 'QRIS'},
        'cash': {'note': 'Di kantor'},
        'note': null,
        'version': 3,
      });
      expect(multi.accounts.map((a) => a.bankName), ['A', 'B']);
      expect(multi.extraAccounts.single.bankName, 'B');
      expect(multi.qris!.imageKey, 'asset:q.png');
      expect(multi.cashNote, 'Di kantor');
      final legacy = PaymentInstructions.fromJson({
        'bankName': 'A',
        'accountNumber': '11111',
        'accountHolder': 'PO',
        'note': null,
        'version': 1,
      });
      expect(legacy.accounts.single.accountNumber, '11111');
      expect(legacy.qris, isNull);
      expect(legacy.cashNote, isNull);
    },
  );
}
