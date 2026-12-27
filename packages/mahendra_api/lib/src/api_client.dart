import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

/// Kesalahan API yang stabil: UI bercabang pada [code], bukan pada [message].
class ApiException implements Exception {
  const ApiException({
    required this.code,
    required this.message,
    this.status,
    this.details,
    this.requestId,
  });

  final String code;
  final String message;
  final int? status;
  final Object? details;
  final String? requestId;

  bool get isUnauthenticated => code == 'UNAUTHENTICATED' || status == 401;
  bool get isNetwork => code == 'NETWORK_ERROR';

  @override
  String toString() => 'ApiException($code, $status)';
}

typedef TokenProvider = Future<String?> Function();

class ListPage<T> {
  const ListPage(this.items, this.nextCursor);
  final List<T> items;
  final String? nextCursor;
}

class BinaryResponse {
  const BinaryResponse(this.bytes, this.contentType);
  final Uint8List bytes;
  final String contentType;
}

/// Satu pintu HTTP: envelope `{data, meta}` / `{error}`, token Firebase, timeout, upload.
class ApiClient {
  ApiClient({
    required this.baseUrl,
    required this.tokenProvider,
    this.appCheckTokenProvider,
    http.Client? httpClient,
    this.timeout = const Duration(seconds: 20),
  }) : _http = httpClient ?? http.Client();

  /// Contoh: `http://10.0.2.2:4000/api/v1`. Tidak ada URL yang di-hardcode di sini.
  final String baseUrl;
  final TokenProvider tokenProvider;

  /// Token App Check untuk header `X-Firebase-AppCheck`; null/kosong = header tidak dikirim.
  final TokenProvider? appCheckTokenProvider;
  final Duration timeout;
  final http.Client _http;

  Uri _uri(String path, [Map<String, String?>? query]) {
    final filtered = <String, String>{
      for (final e in (query ?? const <String, String?>{}).entries)
        if (e.value != null && e.value!.isNotEmpty) e.key: e.value!,
    };
    return Uri.parse(
      '$baseUrl$path',
    ).replace(queryParameters: filtered.isEmpty ? null : filtered);
  }

  Future<Map<String, String>> _headers({
    bool json = false,
    bool auth = true,
    String? idempotencyKey,
  }) async {
    final token = auth ? await tokenProvider() : null;
    final appCheck = await appCheckTokenProvider?.call();
    return {
      'Accept': 'application/json',
      if (json) 'Content-Type': 'application/json',
      'Authorization': ?(token == null ? null : 'Bearer $token'),
      'Idempotency-Key': ?idempotencyKey,
      if (appCheck != null && appCheck.isNotEmpty)
        'X-Firebase-AppCheck': appCheck,
    };
  }

  Future<ApiEnvelope> get(
    String path, {
    Map<String, String?>? query,
    bool auth = true,
  }) => _send(
    () async =>
        _http.get(_uri(path, query), headers: await _headers(auth: auth)),
  );

  Future<ApiEnvelope> post(
    String path, {
    Object? body,
    bool auth = true,
    String? idempotencyKey,
  }) => _send(
    () async => _http.post(
      _uri(path),
      headers: await _headers(
        json: true,
        auth: auth,
        idempotencyKey: idempotencyKey,
      ),
      body: jsonEncode(body ?? const <String, Object?>{}),
    ),
  );

  Future<ApiEnvelope> put(String path, {Object? body}) => _send(
    () async => _http.put(
      _uri(path),
      headers: await _headers(json: true),
      body: jsonEncode(body ?? const {}),
    ),
  );

  Future<ApiEnvelope> patch(String path, {Object? body}) => _send(
    () async => _http.patch(
      _uri(path),
      headers: await _headers(json: true),
      body: jsonEncode(body ?? const {}),
    ),
  );

  Future<ApiEnvelope> delete(String path) =>
      _send(() async => _http.delete(_uri(path), headers: await _headers()));

  /// Unduh biner (PDF/XLSX/bukti) tanpa menampilkan URL publik.
  Future<BinaryResponse> download(
    String path, {
    Map<String, String?>? query,
  }) async {
    final response = await _guard(
      () async => _http
          .get(_uri(path, query), headers: await _headers())
          .timeout(timeout),
    );
    if (response.statusCode >= 400) throw _errorFrom(response);
    return BinaryResponse(
      response.bodyBytes,
      response.headers['content-type'] ?? 'application/octet-stream',
    );
  }

  /// Multipart: satu berkas pada field `file` + field teks.
  Future<ApiEnvelope> upload(
    String path, {
    required Uint8List bytes,
    required String filename,
    required String contentType,
    Map<String, String> fields = const {},
  }) => _send(() async {
    final request = http.MultipartRequest('POST', _uri(path))
      ..headers.addAll(await _headers())
      ..fields.addAll(fields)
      ..files.add(
        http.MultipartFile.fromBytes(
          'file',
          bytes,
          filename: filename,
          contentType: MediaType.parse(contentType),
        ),
      );
    return http.Response.fromStream(await _http.send(request));
  });

  Future<http.Response> _guard(Future<http.Response> Function() call) async {
    try {
      return await call();
    } on TimeoutException {
      throw const ApiException(
        code: 'NETWORK_ERROR',
        message: 'Koneksi ke server melewati batas waktu',
      );
    } on http.ClientException {
      throw const ApiException(
        code: 'NETWORK_ERROR',
        message: 'Tidak dapat terhubung ke server',
      );
    }
  }

  Future<ApiEnvelope> _send(Future<http.Response> Function() call) async {
    final response = await _guard(() => call().timeout(timeout));
    if (response.statusCode >= 400) throw _errorFrom(response);
    return _parse(response);
  }

  ApiEnvelope _parse(http.Response response) {
    if (response.bodyBytes.isEmpty) return const ApiEnvelope(null, {});
    try {
      final decoded =
          jsonDecode(utf8.decode(response.bodyBytes)) as Map<String, dynamic>;
      return ApiEnvelope(
        decoded['data'],
        (decoded['meta'] as Map<String, dynamic>?) ?? const {},
      );
    } on FormatException {
      throw ApiException(
        code: 'BAD_RESPONSE',
        message: 'Respons server tidak dikenali',
        status: response.statusCode,
      );
    }
  }

  ApiException _errorFrom(http.Response response) {
    try {
      final decoded =
          jsonDecode(utf8.decode(response.bodyBytes)) as Map<String, dynamic>;
      final error = decoded['error'] as Map<String, dynamic>;
      final meta = decoded['meta'] as Map<String, dynamic>?;
      return ApiException(
        code: error['code'] as String? ?? 'INTERNAL_ERROR',
        message: error['message'] as String? ?? 'Terjadi kesalahan',
        status: response.statusCode,
        details: error['details'],
        requestId: meta?['requestId'] as String?,
      );
    } on Object {
      return ApiException(
        code: 'BAD_RESPONSE',
        message: 'Respons server tidak dikenali',
        status: response.statusCode,
      );
    }
  }

  void close() => _http.close();
}

class ApiEnvelope {
  const ApiEnvelope(this.data, this.meta);
  final Object? data;
  final Map<String, dynamic> meta;

  Map<String, dynamic> get map => data! as Map<String, dynamic>;
  List<dynamic> get list => data! as List<dynamic>;
  String? get nextCursor => meta['nextCursor'] as String?;

  /// Daftar `data: [...]` dengan `meta.nextCursor`.
  ListPage<T> page<T>(T Function(Map<String, dynamic>) parse) => ListPage([
    for (final item in list) parse(item as Map<String, dynamic>),
  ], nextCursor);
}
