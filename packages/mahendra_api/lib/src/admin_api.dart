import 'api_client.dart';
import 'models/admin.dart';
import 'models/booking.dart';
import 'models/payment.dart';
import 'models/profile.dart';

/// Hasil approve: DP_CONFIRMED | BALANCE_PAID | RECONCILIATION (+ [reasonCode]).
class ProofReview {
  const ProofReview(this.proof, this.outcome, this.reasonCode);
  final PaymentProof proof;
  final String outcome;
  final String? reasonCode;
  bool get needsReconciliation => outcome == 'RECONCILIATION';
}

/// Endpoint `/admin/*` untuk Admin Flutter Web. RBAC dan validasi tetap di server.
class AdminApi {
  AdminApi(this._client);
  final ApiClient _client;

  Future<Profile> me() async =>
      Profile.fromJson((await _client.get('/auth/me')).map);

  Future<Dashboard> dashboard() async =>
      Dashboard.fromJson((await _client.get('/admin/dashboard')).map);

  // ---------- pesanan ----------
  /// Server hanya mengizinkan satu filter pada satu waktu.
  Future<ListPage<Booking>> bookings({
    String? status,
    String? paymentStatus,
    String? busId,
    String? code,
    String? cursor,
  }) async => (await _client.get(
    '/admin/bookings',
    query: {
      'status': status,
      'paymentStatus': paymentStatus,
      'busId': busId,
      'code': code,
      'cursor': cursor,
    },
  )).page(Booking.fromJson);

  Future<Booking> booking(String id) async =>
      Booking.fromJson((await _client.get('/admin/bookings/$id')).map);

  Future<Booking> cancel(
    String id, {
    required int expectedVersion,
    required String reason,
  }) async => Booking.fromJson(
    (await _client.post(
      '/admin/bookings/$id/cancel',
      body: {'expectedVersion': expectedVersion, 'reason': reason},
    )).map,
  );

  Future<Booking> startTrip(String id, {required int expectedVersion}) async =>
      Booking.fromJson(
        (await _client.post(
          '/admin/bookings/$id/start',
          body: {'expectedVersion': expectedVersion},
        )).map,
      );

  Future<Booking> completeTrip(
    String id, {
    required int expectedVersion,
  }) async => Booking.fromJson(
    (await _client.post(
      '/admin/bookings/$id/complete',
      body: {'expectedVersion': expectedVersion},
    )).map,
  );

  /// Melepas hold DP yang lewat batas (sampai penjadwal otomatis 06B-3 aktif).
  Future<Object?> expireHolds() async =>
      (await _client.post('/admin/jobs/expire-holds', body: const {})).data;

  // ---------- verifikasi pembayaran (BR-PAY-17) ----------
  Future<ListPage<PaymentProof>> proofs({
    String status = 'PENDING_REVIEW',
    String? cursor,
  }) async => (await _client.get(
    '/admin/payment-proofs',
    query: {'status': status, 'cursor': cursor},
  )).page(PaymentProof.fromJson);

  /// File dialirkan lewat API (tanpa URL publik); jangan di-cache oleh klien.
  Future<BinaryResponse> proofFile(String proofId) =>
      _client.download('/admin/payment-proofs/$proofId/file');

  /// [verifiedAmount] harus sama dengan nominal invoice; selisih → tolak dengan catatan.
  /// [ProofReview.outcome] = RECONCILIATION berarti dana diterima tetapi tidak dialokasikan.
  Future<ProofReview> approveProof(
    String id, {
    required int expectedVersion,
    required String verifiedAmount,
  }) async {
    final response = await _client.post(
      '/admin/payment-proofs/$id/approve',
      body: {
        'expectedVersion': expectedVersion,
        'verifiedAmount': verifiedAmount,
      },
    );
    return ProofReview(
      PaymentProof.fromJson(response.map),
      response.meta['outcome'] as String? ?? 'UNKNOWN',
      response.meta['reasonCode'] as String?,
    );
  }

  Future<PaymentProof> rejectProof(
    String id, {
    required int expectedVersion,
    required String note,
  }) async => PaymentProof.fromJson(
    (await _client.post(
      '/admin/payment-proofs/$id/reject',
      body: {'expectedVersion': expectedVersion, 'note': note},
    )).map,
  );

  Future<ListPage<ReconciliationCase>> cases({
    String status = 'OPEN',
    String? cursor,
  }) async => (await _client.get(
    '/admin/reconciliation-cases',
    query: {'status': status, 'cursor': cursor},
  )).page(ReconciliationCase.fromJson);

  Future<ReconciliationCase> resolveCase(
    String id, {
    required int expectedVersion,
    required String resolution,
  }) async => ReconciliationCase.fromJson(
    (await _client.post(
      '/admin/reconciliation-cases/$id/resolve',
      body: {'expectedVersion': expectedVersion, 'resolution': resolution},
    )).map,
  );

  // ---------- kalender & maintenance ----------
  Future<List<ScheduleDay>> calendar(String month, {String? busId}) async {
    final data = (await _client.get(
      '/admin/schedule',
      query: {'month': month, 'busId': busId},
    )).map;
    return [
      for (final i in (data['items'] as List<dynamic>))
        ScheduleDay.fromJson(i as Map<String, dynamic>),
    ];
  }

  Future<String> createMaintenance(
    String busId, {
    required DateTime start,
    required DateTime end,
    required String reason,
  }) async =>
      ((await _client.post(
            '/admin/buses/$busId/maintenance',
            body: {
              'start': start.toUtc().toIso8601String(),
              'end': end.toUtc().toIso8601String(),
              'reason': reason,
            },
          )).map['maintenanceId'])
          as String;

  Future<void> releaseMaintenance(
    String busId,
    String maintenanceId, {
    required String reason,
  }) async {
    await _client.post(
      '/admin/buses/$busId/maintenance/$maintenanceId/release',
      body: {'reason': reason},
    );
  }

  // ---------- armada ----------
  Future<List<AdminBus>> buses() async =>
      (await _client.get('/admin/buses')).page(AdminBus.fromJson).items;

  Future<AdminBus> createBus({
    required String code,
    required String name,
    required String type,
    required int capacity,
    String? plateNumber,
    List<String> facilities = const [],
    bool isPublished = false,
  }) async => AdminBus.fromJson(
    (await _client.post(
      '/admin/buses',
      body: {
        'code': code,
        'name': name,
        'type': type,
        'capacity': capacity,
        'plateNumber': ?plateNumber,
        'facilities': facilities,
        'isPublished': isPublished,
      },
    )).map,
  );

  Future<AdminBus> updateBus(
    String id, {
    required int expectedVersion,
    required Map<String, Object?> changes,
  }) async => AdminBus.fromJson(
    (await _client.patch(
      '/admin/buses/$id',
      body: {'expectedVersion': expectedVersion, ...changes},
    )).map,
  );

  // ---------- laporan ----------
  /// [format]: `pdf` | `xlsx`. Periode berupa tanggal WIB `YYYY-MM-DD`.
  Future<BinaryResponse> exportReport({
    required String report,
    required String from,
    required String to,
    required String format,
    String? status,
  }) => _client.download(
    '/admin/reports/$report/export',
    query: {
      'from': from,
      'to': to,
      'format': format,
      if (report == 'bookings') 'status': status,
    },
  );
}
