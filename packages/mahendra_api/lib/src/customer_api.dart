import 'dart:typed_data';

import 'api_client.dart';
import 'models/booking.dart';
import 'models/catalog.dart';
import 'models/catalog_admin.dart';
import 'models/payment.dart';
import 'models/profile.dart';

/// Endpoint untuk aplikasi Customer. Semua keputusan (harga, status, kelayakan) ada di server.
class CustomerApi {
  CustomerApi(this._client);
  final ApiClient _client;

  Future<Profile> bootstrap({
    required String name,
    required String phone,
    String? institution,
  }) async => Profile.fromJson(
    (await _client.post(
      '/auth/bootstrap',
      body: {
        'name': name,
        'phone': phone,
        if (institution != null && institution.isNotEmpty)
          'institution': institution,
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

  Future<List<Category>> categories() async => (await _client.get(
    '/categories',
    auth: false,
  )).page(Category.fromJson).items;

  Future<ListPage<TravelPackage>> packages({
    String? categoryId,
    String? cursor,
  }) async => (await _client.get(
    '/packages',
    query: {'categoryId': categoryId, 'cursor': cursor},
    auth: false,
  )).page(TravelPackage.fromJson);

  Future<PackageDetail> packageDetail(String id) async =>
      PackageDetail.fromJson(
        (await _client.get('/packages/$id', auth: false)).map,
      );

  Future<List<Bus>> buses() async =>
      (await _client.get('/buses', auth: false)).page(Bus.fromJson).items;

  Future<Availability> availability(
    String busId, {
    required DateTime start,
    required DateTime end,
    int? participants,
  }) async => Availability.fromJson(
    (await _client.get(
      '/buses/$busId/availability',
      query: {
        'start': start.toUtc().toIso8601String(),
        'end': end.toUtc().toIso8601String(),
        'participants': participants?.toString(),
      },
      auth: false,
    )).map,
  );

  Future<Quote> quote(TripRequest request) async => Quote.fromJson(
    (await _client.post('/bookings/quote', body: request.toJson())).map,
  );

  /// [idempotencyKey] dibuat sekali per niat pengguna; ulangi key yang sama saat retry.
  Future<Booking> submit(
    TripRequest request, {
    required String pickup,
    required String destination,
    String? notes,
    required Quote quote,
    required String idempotencyKey,
  }) async => Booking.fromJson(
    (await _client.post(
      '/bookings',
      idempotencyKey: idempotencyKey,
      body: {
        ...request.toJson(),
        'pickup': pickup,
        'destination': destination,
        if (notes != null && notes.isNotEmpty) 'notes': notes,
        'expected': quote.expected,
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

  Future<Booking> cancel(
    String id, {
    required int expectedVersion,
    required String reason,
  }) async => Booking.fromJson(
    (await _client.post(
      '/bookings/$id/cancel',
      body: {'expectedVersion': expectedVersion, 'reason': reason},
    )).map,
  );

  /// Pembayaran manual (BR-PAY-17): unggah bukti; nominal harus sama persis dengan invoice.
  Future<PaymentProof> uploadProof(
    String bookingId, {
    required String kind,
    required Uint8List bytes,
    required String filename,
    required String amount,
    String? senderName,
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
    return PaymentProof.fromJson(
      (await _client.upload(
        '/bookings/$bookingId/invoices/${kind.toLowerCase()}/proofs',
        bytes: bytes,
        filename: filename,
        contentType: contentType,
        fields: {
          'amount': amount,
          if (senderName != null && senderName.isNotEmpty)
            'senderName': senderName,
        },
      )).map,
    );
  }

  /// Rekening tujuan transfer; null bila admin belum mengisi.
  Future<PaymentInstructions?> paymentInstructions() async {
    final data = (await _client.get('/payment-instructions')).data;
    return data == null
        ? null
        : PaymentInstructions.fromJson(data as Map<String, dynamic>);
  }

  Future<List<PaymentProof>> proofs(String bookingId) async =>
      (await _client.get(
        '/bookings/$bookingId/proofs',
      )).page(PaymentProof.fromJson).items;

  Future<BinaryResponse> invoicePdf(String bookingId, String kind) => _client
      .download('/bookings/$bookingId/invoices/${kind.toLowerCase()}/pdf');
}
