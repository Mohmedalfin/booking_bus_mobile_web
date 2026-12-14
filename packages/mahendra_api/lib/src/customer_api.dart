import 'dart:typed_data';

import 'api_client.dart';
import 'models/booking.dart';
import 'models/catalog.dart';
import 'models/payment.dart';
import 'models/profile.dart';

/// Endpoint untuk aplikasi Customer. Harga, status dan kelayakan ditetapkan server.
class CustomerApi {
  CustomerApi(this._client);
  final ApiClient _client;

  Future<Profile> bootstrap({
    required String nama,
    required String noHp,
    String? instansi,
  }) async => Profile.fromJson(
    (await _client.post(
      '/auth/bootstrap',
      body: {
        'nama': nama,
        'noHp': noHp,
        if (instansi != null && instansi.isNotEmpty) 'instansi': instansi,
      },
    )).map,
  );

  Future<Profile> me() async =>
      Profile.fromJson((await _client.get('/me')).map);

  Future<Profile> updateMe({
    required int expectedVersion,
    required Map<String, Object?> changes,
  }) async => Profile.fromJson(
    (await _client.patch(
      '/me',
      body: {'expectedVersion': expectedVersion, ...changes},
    )).map,
  );

  Future<List<String>> categories() async => [
    for (final c in (await _client.get('/categories')).list) c as String,
  ];

  Future<List<TravelPackage>> packages({String? kategori}) async => [
    for (final p in (await _client.get(
      '/packages',
      query: {'kategori': kategori},
    )).list)
      TravelPackage.fromJson(p as Map<String, dynamic>),
  ];

  Future<TravelPackage> packageDetail(String id) async =>
      TravelPackage.fromJson((await _client.get('/packages/$id')).map);

  /// Bus yang benar-benar tersedia pada rentang tanggal (F-04).
  Future<Availability> availability(TripSearch search) async =>
      Availability.fromJson(
        (await _client.get(
          '/availability',
          query: {
            'packageId': search.packageId,
            'tanggalBerangkat': search.tanggalBerangkat,
            'tanggalPulang': search.tanggalPulang,
            if (search.jumlahPeserta != null)
              'jumlahPeserta': '${search.jumlahPeserta}',
          },
        )).map,
      );

  Future<Quote> quote(TripSearch search, String busId) async => Quote.fromJson(
    (await _client.post(
      '/pricing/quote',
      body: {...search.toJson(), 'busId': busId},
    )).map,
  );

  /// [expectedTotal] dari pratinjau; server menolak 409 PRICE_CHANGED bila berbeda.
  Future<Booking> createBooking(
    TripSearch search, {
    required String busId,
    String? titikJemput,
    String? tujuan,
    String? catatan,
    required int expectedTotal,
  }) async => Booking.fromJson(
    (await _client.post(
      '/bookings',
      body: {
        ...search.toJson(),
        'busId': busId,
        if (titikJemput != null && titikJemput.isNotEmpty)
          'titikJemput': titikJemput,
        if (tujuan != null && tujuan.isNotEmpty) 'tujuan': tujuan,
        if (catatan != null && catatan.isNotEmpty) 'catatan': catatan,
        'expectedTotal': expectedTotal,
      },
    )).map,
  );

  Future<ListPage<Booking>> bookings({String? cursor}) async =>
      (await _client.get(
        '/bookings',
        query: {'cursor': cursor},
      )).page(Booking.fromJson);

  Future<Booking> booking(String id) async =>
      Booking.fromJson((await _client.get('/bookings/$id')).map);

  Future<Booking> cancel(String id, {String? alasan}) async => Booking.fromJson(
    (await _client.post(
      '/bookings/$id/cancel',
      body: {if (alasan != null && alasan.isNotEmpty) 'alasan': alasan},
    )).map,
  );

  /// Info rekening/QRIS/Cash; kosong bila admin belum mengisi.
  Future<PaymentInstructions> paymentInstructions() async =>
      PaymentInstructions.fromJson(
        (await _client.get('/payment-instructions')).map,
      );

  /// Unggah bukti (F-06). [jenis] `DP` atau `Pelunasan`; nominal selalu ditentukan
  /// server (DP = persentase tetap, Pelunasan = sisa tagihan), tidak pernah dikirim klien.
  Future<Payment> uploadProof(
    String bookingId, {
    required String metode,
    String jenis = 'Pelunasan',
    required Uint8List bytes,
    required String filename,
  }) async {
    final contentType = proofContentTypeFor(filename);
    if (contentType == null) {
      throw const ApiException(
        code: 'UNSUPPORTED_FILE_TYPE',
        message: 'Hanya file JPG, PNG atau PDF yang diterima',
      );
    }
    if (bytes.length > maxProofBytes) {
      throw const ApiException(
        code: 'FILE_TOO_LARGE',
        message: 'Ukuran file maksimal 5 MB',
      );
    }
    return Payment.fromJson(
      (await _client.upload(
        '/bookings/$bookingId/payments',
        bytes: bytes,
        filename: filename,
        contentType: contentType,
        fields: {'metode': metode, 'jenis': jenis},
      )).map,
    );
  }

  Future<List<Payment>> payments(String bookingId) async => [
    for (final p in (await _client.get('/bookings/$bookingId/payments')).list)
      Payment.fromJson(p as Map<String, dynamic>),
  ];

  Future<BinaryResponse> invoicePdf(String bookingId) =>
      _client.download('/bookings/$bookingId/invoice.pdf');
}
