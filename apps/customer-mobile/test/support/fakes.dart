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

Map<String, dynamic> profileJson({String role = 'customer'}) => {
  'uid': 'u1',
  'role': role,
  'nama': 'Budi',
  'email': 'budi@test.id',
  'noHp': '081200000000',
  'instansi': null,
  'alamat': null,
  'version': 1,
};

Map<String, dynamic> rincianJson({int peserta = 40, int hari = 2}) => {
  'namaPaket': 'Paket Jogja',
  'namaBus': 'Bus Satu',
  'hargaPaket': 100000,
  'jumlahPeserta': peserta,
  'subtotalPaket': 100000 * peserta,
  'tarifPerhari': 1500000,
  'jumlahHari': hari,
  'subtotalBus': 1500000 * hari,
  'totalHarga': 100000 * peserta + 1500000 * hari,
};

Map<String, dynamic> packageJson() => {
  'id': 'p1',
  'nama': 'Paket Jogja',
  'kategori': 'Study Tour',
  'rute': 'Semarang – Yogyakarta',
  'deskripsi': 'Kunjungan edukasi.',
  'durasiHari': 2,
  'hargaPaket': 100000,
  'fotoKey': null,
};

Map<String, dynamic> busJson() => {
  'id': 'bus1',
  'nama': 'Bus Satu',
  'kelas': 'Big Bus',
  'kapasitas': 50,
  'fasilitas': ['AC', 'Reclining Seat'],
  'tarifPerhari': 1500000,
  'fotoKey': null,
};

Map<String, dynamic> bookingJson({
  String status = 'Pending',
  int dibayar = 0,
  String? alasanBatal,
  int? nominalDp,
  String? batasPelunasan,
  String? danaPembatalan,
}) {
  final r = rincianJson();
  final total = r['totalHarga']! as int;
  return {
    'id': 'b1',
    'kodeBooking': 'MB-261214-ABCDEF',
    'packageId': 'p1',
    'busId': 'bus1',
    'tanggalBerangkat': '2026-12-20',
    'tanggalPulang': '2026-12-21',
    'jumlahHari': 2,
    'jumlahPeserta': 40,
    'titikJemput': 'Sekolah',
    'tujuan': 'Yogyakarta',
    'catatan': null,
    'rincianHarga': r,
    'totalHarga': total,
    'totalDibayar': dibayar,
    'sisaTagihan': total - dibayar,
    'status': status,
    'batasBayar': '2026-12-15T02:00:00.000Z',
    'alasanBatal': alasanBatal,
    'nominalDp': nominalDp,
    'batasPelunasan': batasPelunasan,
    'danaPembatalan': danaPembatalan,
    'dibuatPada': '2026-12-14T02:00:00.000Z',
  };
}

Map<String, dynamic> paymentJson({
  String status = 'Menunggu',
  String? catatan,
  String jenis = 'Pelunasan',
}) => {
  'id': 'pay1',
  'bookingId': 'b1',
  'jenis': jenis,
  'nominal': 7000000,
  'metode': 'Transfer',
  'status': status,
  'catatanAdmin': catatan,
  'dibuatPada': '2026-12-14T03:00:00.000Z',
};
