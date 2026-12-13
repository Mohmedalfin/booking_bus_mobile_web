class PaymentProof {
  const PaymentProof({
    required this.id,
    required this.bookingId,
    required this.kind,
    required this.declaredAmount,
    required this.senderName,
    required this.contentType,
    required this.sizeBytes,
    required this.status,
    required this.reviewNote,
    required this.reviewedAt,
    required this.submittedAt,
    required this.version,
  });
  factory PaymentProof.fromJson(Map<String, dynamic> j) => PaymentProof(
    id: j['id'] as String,
    bookingId: j['bookingId'] as String,
    kind: j['kind'] as String,
    declaredAmount: j['declaredAmount'] as String,
    senderName: j['senderName'] as String?,
    contentType: j['contentType'] as String,
    sizeBytes: j['sizeBytes'] as int,
    status: j['status'] as String,
    reviewNote: j['reviewNote'] as String?,
    reviewedAt: j['reviewedAt'] == null
        ? null
        : DateTime.parse(j['reviewedAt'] as String),
    submittedAt: DateTime.parse(j['submittedAt'] as String),
    version: j['version'] as int,
  );
  final String id;
  final String bookingId;
  final String kind;
  final String declaredAmount;
  final String? senderName;
  final String contentType;
  final int sizeBytes;

  /// PENDING_REVIEW | APPROVED | REJECTED
  final String status;
  final String? reviewNote;
  final DateTime? reviewedAt;
  final DateTime submittedAt;
  final int version;

  bool get isPending => status == 'PENDING_REVIEW';
  bool get isRejected => status == 'REJECTED';
}

/// Batas yang sama dengan server (BR-PAY-17); server tetap memvalidasi ulang.
const int maxProofBytes = 5 * 1024 * 1024;
const Set<String> allowedProofTypes = {
  'image/jpeg',
  'image/png',
  'application/pdf',
};

/// Tipe berkas dari ekstensi nama; byte aslinya diperiksa server (magic bytes).
String? proofContentTypeFor(String filename) {
  final lower = filename.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return null;
}
