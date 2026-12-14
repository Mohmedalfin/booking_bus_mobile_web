import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mahendra_admin/core/app_scope.dart';
import 'package:mahendra_admin/core/auth/auth_service.dart';
import 'package:mahendra_admin/core/theme.dart';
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
    if (r.bytes != null) {
      return http.Response.bytes(r.bytes!, r.status, headers: r.headers);
    }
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
      child: MaterialApp(
        theme: buildAppTheme(),
        home: home ?? const SessionGate(),
      ),
    );

Map<String, dynamic> profileJson({String role = 'admin'}) => {
  'uid': 'a1',
  'role': role,
  'nama': 'Admin Uji',
  'email': 'admin@test.id',
  'noHp': null,
  'instansi': null,
  'alamat': null,
  'version': 1,
};

Map<String, dynamic> dashboardJson() => {
  'totalBooking': 7,
  'totalCustomer': 4,
  'totalArmada': 5,
  'totalPaket': 10,
  'pembayaranMenunggu': 1,
  'bookingPerStatus': {'Pending': 2, 'Lunas': 3, 'Selesai': 1, 'Dibatalkan': 1},
};

Map<String, dynamic> rincianJson() => {
  'namaPaket': 'Paket Jogja',
  'namaBus': 'Bus Satu',
  'hargaPaket': 100000,
  'jumlahPeserta': 40,
  'subtotalPaket': 4000000,
  'tarifPerhari': 1500000,
  'jumlahHari': 2,
  'subtotalBus': 3000000,
  'totalHarga': 7000000,
};

Map<String, dynamic> bookingJson({
  String status = 'Pending',
  int dibayar = 0,
  int? nominalDp,
  String? batasPelunasan,
  String? danaPembatalan,
}) => {
  'id': 'b1',
  'kodeBooking': 'BK-ABC123',
  'userId': 'u1',
  'namaCustomer': 'Budi Santoso',
  'noHpCustomer': '081200000000',
  'packageId': 'p1',
  'busId': 'bus1',
  'tanggalBerangkat': '2026-12-20',
  'tanggalPulang': '2026-12-21',
  'jumlahHari': 2,
  'jumlahPeserta': 40,
  'titikJemput': 'Sekolah',
  'tujuan': 'Yogyakarta',
  'catatan': null,
  'rincianHarga': rincianJson(),
  'totalHarga': 7000000,
  'totalDibayar': dibayar,
  'sisaTagihan': 7000000 - dibayar,
  'status': status,
  'nominalDp': nominalDp,
  'batasPelunasan': batasPelunasan,
  'danaPembatalan': danaPembatalan,
  'batasBayar': '2026-12-15T02:00:00.000Z',
  'alasanBatal': null,
  'dibatalkanOleh': null,
  'dibuatPada': '2026-12-14T02:00:00.000Z',
  'diubahPada': '2026-12-14T02:00:00.000Z',
};

Map<String, dynamic> paymentJson({
  String status = 'Menunggu',
  String jenis = 'Pelunasan',
  int nominal = 7000000,
}) => {
  'id': 'pay1',
  'bookingId': 'b1',
  'kodeBooking': 'BK-ABC123',
  'namaCustomer': 'Budi Santoso',
  'jenis': jenis,
  'nominal': nominal,
  'metode': 'Transfer',
  'status': status,
  'catatanAdmin': null,
  'buktiContentType': 'application/pdf',
  'dibuatPada': '2026-12-14T03:00:00.000Z',
};

Map<String, dynamic> busJson() => {
  'id': 'bus1',
  'nama': 'Bus Satu',
  'kelas': 'Deluxe',
  'kapasitas': 45,
  'fasilitas': ['AC', 'Toilet'],
  'tarifPerhari': 1500000,
  'aktif': true,
  'fotoKey': null,
};
