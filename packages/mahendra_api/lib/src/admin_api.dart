import 'api_client.dart';
import 'models/admin.dart';
import 'models/catalog.dart';
import 'models/payment.dart';
import 'models/profile.dart';

/// Endpoint `/admin/*` untuk Admin Web. Peran diperiksa server; klien hanya menampilkan.
class AdminApi {
  AdminApi(this._client);
  final ApiClient _client;

  Future<Profile> me() async =>
      Profile.fromJson((await _client.get('/me')).map);

  Future<Dashboard> dashboard() async =>
      Dashboard.fromJson((await _client.get('/admin/dashboard')).map);

  // --- Booking
  Future<ListPage<AdminBooking>> bookings({
    String? status,
    String? cursor,
    int limit = 50,
  }) async => (await _client.get(
    '/admin/bookings',
    query: {'status': status, 'cursor': cursor, 'limit': '$limit'},
  )).page(AdminBooking.fromJson);

  Future<AdminBooking> booking(String id) async =>
      AdminBooking.fromJson((await _client.get('/admin/bookings/$id')).map);

  Future<AdminBooking> cancelBooking(
    String id, {
    required String alasan,
  }) async => AdminBooking.fromJson(
    (await _client.post(
      '/admin/bookings/$id/cancel',
      body: {'alasan': alasan},
    )).map,
  );

  Future<AdminBooking> completeBooking(String id) async =>
      AdminBooking.fromJson(
        (await _client.post('/admin/bookings/$id/complete')).map,
      );

  Future<BinaryResponse> invoicePdf(String bookingId) =>
      _client.download('/admin/bookings/$bookingId/invoice.pdf');

  // --- Pembayaran
  Future<ListPage<AdminPayment>> payments({
    String? status,
    String? cursor,
    int limit = 50,
  }) async => (await _client.get(
    '/admin/payments',
    query: {'status': status, 'cursor': cursor, 'limit': '$limit'},
  )).page(AdminPayment.fromJson);

  Future<List<Payment>> bookingPayments(String bookingId) async => [
    for (final p in (await _client.get(
      '/admin/bookings/$bookingId/payments',
    )).list)
      Payment.fromJson(p as Map<String, dynamic>),
  ];

  Future<BinaryResponse> proof(String paymentId) =>
      _client.download('/admin/payments/$paymentId/proof');

  Future<void> approvePayment(String id) async {
    await _client.post('/admin/payments/$id/approve');
  }

  Future<void> rejectPayment(String id, {required String catatan}) async {
    await _client.post(
      '/admin/payments/$id/reject',
      body: {'catatan': catatan},
    );
  }

  Future<PaymentInstructions> paymentInstructions() async =>
      PaymentInstructions.fromJson(
        (await _client.get('/admin/payment-instructions')).map,
      );

  Future<PaymentInstructions> savePaymentInstructions({
    required List<BankAccount> transfer,
    QrisInfo? qris,
    String? cashKeterangan,
  }) async => PaymentInstructions.fromJson(
    (await _client.put(
      '/admin/payment-instructions',
      body: {
        'transfer': [
          for (final a in transfer)
            {
              'bank': a.bank,
              'noRekening': a.noRekening,
              'atasNama': a.atasNama,
            },
        ],
        'qris': qris == null
            ? null
            : {'imageKey': qris.imageKey, 'label': qris.label},
        'cash': cashKeterangan == null || cashKeterangan.trim().isEmpty
            ? null
            : {'keterangan': cashKeterangan.trim()},
      },
    )).map,
  );

  // --- Master data
  Future<List<Bus>> buses({bool? aktif}) async => [
    for (final b in (await _client.get(
      '/admin/buses',
      query: {'aktif': aktif?.toString()},
    )).list)
      Bus.fromJson(b as Map<String, dynamic>),
  ];

  Future<Bus> createBus(Map<String, Object?> input) async =>
      Bus.fromJson((await _client.post('/admin/buses', body: input)).map);

  Future<Bus> updateBus(String id, Map<String, Object?> changes) async =>
      Bus.fromJson(
        (await _client.patch('/admin/buses/$id', body: changes)).map,
      );

  Future<List<TravelPackage>> packages({bool? aktif, String? kategori}) async =>
      [
        for (final p in (await _client.get(
          '/admin/packages',
          query: {'aktif': aktif?.toString(), 'kategori': kategori},
        )).list)
          TravelPackage.fromJson(p as Map<String, dynamic>),
      ];

  Future<TravelPackage> createPackage(Map<String, Object?> input) async =>
      TravelPackage.fromJson(
        (await _client.post('/admin/packages', body: input)).map,
      );

  Future<TravelPackage> updatePackage(
    String id,
    Map<String, Object?> changes,
  ) async => TravelPackage.fromJson(
    (await _client.patch('/admin/packages/$id', body: changes)).map,
  );

  // --- Customer
  Future<({List<Profile> items, int total, int? nextOffset})> customers({
    String? cari,
    int offset = 0,
    int limit = 20,
  }) async {
    final r = await _client.get(
      '/admin/customers',
      query: {
        'cari': cari == null || cari.isEmpty ? null : cari,
        'offset': '$offset',
        'limit': '$limit',
      },
    );
    return (
      items: [
        for (final c in r.list) Profile.fromJson(c as Map<String, dynamic>),
      ],
      total: r.meta['total'] as int? ?? 0,
      nextOffset: r.meta['nextOffset'] as int?,
    );
  }

  Future<CustomerAccount> customer(String id) async =>
      CustomerAccount.fromJson((await _client.get('/admin/customers/$id')).map);

  Future<void> setCustomerActive(String id, {required bool aktif}) async {
    await _client.patch('/admin/customers/$id', body: {'aktif': aktif});
  }

  // --- Kalender & maintenance
  Future<CalendarMonth> calendar(String busId, String bulan) async =>
      CalendarMonth.fromJson(
        (await _client.get(
          '/admin/calendar',
          query: {'busId': busId, 'bulan': bulan},
        )).map,
      );

  Future<List<Maintenance>> maintenance({String? busId}) async => [
    for (final m in (await _client.get(
      '/admin/maintenance',
      query: {'busId': busId},
    )).list)
      Maintenance.fromJson(m as Map<String, dynamic>),
  ];

  Future<Maintenance> createMaintenance({
    required String busId,
    required String mulai,
    required String selesai,
    required String keterangan,
  }) async => Maintenance.fromJson(
    (await _client.post(
      '/admin/maintenance',
      body: {
        'busId': busId,
        'mulai': mulai,
        'selesai': selesai,
        'keterangan': keterangan,
      },
    )).map,
  );

  Future<void> deleteMaintenance(String id) async {
    await _client.delete('/admin/maintenance/$id');
  }

  // --- Laporan
  Future<ReportSummary> reportSummary(String from, String to) async =>
      ReportSummary.fromJson(
        (await _client.get(
          '/admin/reports/summary',
          query: {'from': from, 'to': to},
        )).map,
      );

  /// [format] `pdf` atau `xlsx`; [jenis] `booking` atau `pendapatan`.
  Future<BinaryResponse> exportReport({
    required String format,
    required String jenis,
    required String from,
    required String to,
  }) => _client.download(
    '/admin/reports/export.$format',
    query: {'from': from, 'to': to, 'jenis': jenis},
  );
}

/// Tipe berkas bukti untuk pratinjau.
bool isImageContentType(String contentType) => contentType.startsWith('image/');
