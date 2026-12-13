import 'dart:async';
import 'dart:convert';

import 'package:booking_bus_mobile/core/app_scope.dart';
import 'package:booking_bus_mobile/core/auth/auth_service.dart';
import 'package:booking_bus_mobile/features/auth/session_gate.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mahendra_api/mahendra_api.dart';

class FakeAuth implements AuthService {
  FakeAuth({this._user});
  SessionUser? _user;
  final _controller = StreamController<SessionUser?>.broadcast();
  String? lastRegisteredEmail;
  String? lastResetEmail;

  @override
  Stream<SessionUser?> get changes => _controller.stream;
  @override
  SessionUser? get current => _user;
  @override
  Future<void> signIn({required String email, required String password}) async {
    _user = SessionUser(uid: 'u1', email: email);
    _controller.add(_user);
  }

  @override
  Future<void> register({
    required String email,
    required String password,
  }) async {
    lastRegisteredEmail = email;
    await signIn(email: email, password: password);
  }

  @override
  Future<void> signOut() async {
    _user = null;
    _controller.add(null);
  }

  @override
  Future<void> sendPasswordReset(String email) async => lastResetEmail = email;

  @override
  Future<String?> idToken() async => _user == null ? null : 'fake-token';
}

/// Respons API palsu per permintaan; `null` dari handler = 404 NOT_FOUND.
typedef Responder = ({int status, Object body})? Function(http.Request request);

({int status, Object body}) ok(
  Object data, {
  Map<String, Object?> meta = const {},
}) => (status: 200, body: {'data': data, 'meta': meta});

/// Respons sukses dengan `data: null` (mis. rekening belum diisi).
({int status, Object body}) okNull() =>
    (status: 200, body: {'data': null, 'meta': <String, Object?>{}});
({int status, Object body}) apiError(int status, String code) => (
  status: status,
  body: {
    'error': {'code': code, 'message': code},
    'meta': {},
  },
);

CustomerApi fakeApi(Responder responder, {List<http.Request>? log}) {
  final mock = MockClient((request) async {
    log?.add(request);
    final r = responder(request) ?? apiError(404, 'NOT_FOUND');
    return http.Response(
      jsonEncode(r.body),
      r.status,
      headers: {'content-type': 'application/json'},
    );
  });
  return CustomerApi(
    ApiClient(
      baseUrl: 'http://api.test/api/v1',
      tokenProvider: () async => 'fake-token',
      httpClient: mock,
    ),
  );
}

Widget testApp({required FakeAuth auth, required CustomerApi api}) => AppScope(
  auth: auth,
  api: api,
  child: const MaterialApp(home: SessionGate()),
);

Map<String, dynamic> profileJson({String role = 'CUSTOMER'}) => {
  'uid': 'u1',
  'role': role,
  'name': 'Budi',
  'email': 'budi@test.id',
  'phone': '+6281200000000',
  'institution': null,
  'address': null,
  'version': 1,
};

Map<String, dynamic> bookingJson({
  String status = 'AWAITING_DP',
  String display = 'Pending',
  List<Map<String, dynamic>>? invoices,
}) => {
  'id': 'b1',
  'code': 'MB-261213-ABCDEF',
  'status': status,
  'effectiveStatus': status,
  'displayStatus': display,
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
  'invoices':
      invoices ??
      [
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
