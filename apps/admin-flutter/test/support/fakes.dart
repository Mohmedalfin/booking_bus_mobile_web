import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mahendra_admin/core/app_scope.dart';
import 'package:mahendra_admin/core/auth/auth_service.dart';
import 'package:mahendra_admin/features/auth/session_gate.dart';
import 'package:mahendra_api/mahendra_api.dart';

class FakeAuth implements AuthService {
  FakeAuth({SessionUser? user}) : _user = user;
  SessionUser? _user;
  final _controller = StreamController<SessionUser?>.broadcast();

  @override
  Stream<SessionUser?> get changes => _controller.stream;
  @override
  SessionUser? get current => _user;
  @override
  Future<void> signIn({required String email, required String password}) async {
    _user = SessionUser(uid: 'a1', email: email);
    _controller.add(_user);
  }

  @override
  Future<void> signOut() async {
    _user = null;
    _controller.add(null);
  }

  @override
  Future<String?> idToken() async => _user == null ? null : 'fake-token';
}

const adminUser = SessionUser(uid: 'a1', email: 'admin@test.id');

typedef Reply = ({
  int status,
  Object body,
  Map<String, String> headers,
  List<int>? bytes,
});
typedef Responder = Reply? Function(http.Request request);

Reply ok(Object data, {Map<String, Object?> meta = const {}}) => (
  status: 200,
  body: {'data': data, 'meta': meta},
  headers: const {'content-type': 'application/json'},
  bytes: null,
);

/// Respons sukses dengan `data: null` (mis. rekening belum diisi).
Reply okNull() => (
  status: 200,
  body: {'data': null, 'meta': <String, Object?>{}},
  headers: const {'content-type': 'application/json'},
  bytes: null,
);
Reply apiError(int status, String code) => (
  status: status,
  body: {
    'error': {'code': code, 'message': code},
    'meta': <String, Object?>{},
  },
  headers: const {'content-type': 'application/json'},
  bytes: null,
);
Reply binary(List<int> bytes, String contentType) => (
  status: 200,
  body: '',
  headers: {'content-type': contentType},
  bytes: bytes,
);

AdminApi fakeApi(Responder responder, {List<http.Request>? log}) {
  final mock = MockClient((request) async {
    log?.add(request);
    final r = responder(request) ?? apiError(404, 'NOT_FOUND');
    if (r.bytes != null)
      return http.Response.bytes(r.bytes!, r.status, headers: r.headers);
    return http.Response(jsonEncode(r.body), r.status, headers: r.headers);
  });
  return AdminApi(
    ApiClient(
      baseUrl: 'http://api.test/api/v1',
      tokenProvider: () async => 'fake-token',
      httpClient: mock,
    ),
  );
}

Widget testApp({required FakeAuth auth, required AdminApi api, Widget? home}) =>
    AppScope(
      auth: auth,
      api: api,
      child: MaterialApp(home: home ?? const SessionGate()),
    );

Map<String, dynamic> profileJson({String role = 'ADMIN'}) => {
  'uid': 'a1',
  'role': role,
  'name': 'Admin Uji',
  'email': 'admin@test.id',
  'phone': null,
  'institution': null,
  'address': null,
  'version': 1,
};

Map<String, dynamic> dashboardJson() => {
  'asOf': '2026-12-13T02:00:00.000Z',
  'bookings': {
    'total': 3,
    'byStatus': {'AWAITING_DP': 1, 'CONFIRMED': 2},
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
    'openReconciliationCases': 0,
  },
};

Map<String, dynamic> proofJson({String status = 'PENDING_REVIEW'}) => {
  'id': 'pr1',
  'bookingId': 'b1',
  'kind': 'DP',
  'declaredAmount': '330000',
  'senderName': 'Budi Pengirim',
  'contentType': 'application/pdf',
  'sizeBytes': 2048,
  'status': status,
  'reviewNote': null,
  'reviewedAt': null,
  'submittedAt': '2026-12-13T01:00:00.000Z',
  'version': 1,
};

Map<String, dynamic> bookingJson({String status = 'AWAITING_DP'}) => {
  'id': 'b1',
  'code': 'MB-261213-ABCDEF',
  'status': status,
  'effectiveStatus': status,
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
  'holdExpiresAt': '2026-12-13T05:00:00.000Z',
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
      'dueAt': '2026-12-13T05:00:00.000Z',
      'paidAt': null,
    },
  ],
  'history': <Object>[],
};
