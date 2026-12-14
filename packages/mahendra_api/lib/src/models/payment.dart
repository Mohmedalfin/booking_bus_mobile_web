class Payment {
  const Payment({
    required this.id,
    required this.bookingId,
    required this.jenis,
    required this.nominal,
    required this.metode,
    required this.status,
    required this.catatanAdmin,
    required this.dibuatPada,
  });

  factory Payment.fromJson(Map<String, dynamic> json) => Payment(
    id: json['id'] as String,
    bookingId: json['bookingId'] as String,
    jenis: json['jenis'] as String,
    nominal: json['nominal'] as int,
    metode: json['metode'] as String,
    status: json['status'] as String,
    catatanAdmin: json['catatanAdmin'] as String?,
    dibuatPada: DateTime.parse(json['dibuatPada'] as String),
  );

  final String id;
  final String bookingId;
  final String jenis;
  final int nominal;
  final String metode;

  /// Menunggu | Diterima | Ditolak.
  final String status;
  final String? catatanAdmin;
  final DateTime dibuatPada;

  bool get menunggu => status == 'Menunggu';
  bool get ditolak => status == 'Ditolak';
}

class BankAccount {
  const BankAccount({
    required this.bank,
    required this.noRekening,
    required this.atasNama,
  });

  factory BankAccount.fromJson(Map<String, dynamic> json) => BankAccount(
    bank: json['bank'] as String,
    noRekening: json['noRekening'] as String,
    atasNama: json['atasNama'] as String,
  );

  final String bank;
  final String noRekening;
  final String atasNama;
}

class QrisInfo {
  const QrisInfo({required this.imageKey, required this.label});
  final String imageKey;
  final String label;
}

/// Info tujuan bayar (BR-PAY-08): hanya tampilan, bukan gateway.
class PaymentInstructions {
  const PaymentInstructions({
    required this.transfer,
    required this.qris,
    required this.cashKeterangan,
  });

  factory PaymentInstructions.fromJson(Map<String, dynamic> json) {
    final qris = json['qris'] as Map<String, dynamic>?;
    final cash = json['cash'] as Map<String, dynamic>?;
    return PaymentInstructions(
      transfer: [
        for (final a in (json['transfer'] as List<dynamic>? ?? const []))
          BankAccount.fromJson(a as Map<String, dynamic>),
      ],
      qris: qris == null
          ? null
          : QrisInfo(
              imageKey: qris['imageKey'] as String,
              label: qris['label'] as String? ?? '',
            ),
      cashKeterangan: cash?['keterangan'] as String?,
    );
  }

  final List<BankAccount> transfer;
  final QrisInfo? qris;
  final String? cashKeterangan;

  bool get kosong => transfer.isEmpty && qris == null && cashKeterangan == null;
}

const int maxProofBytes = 5 * 1024 * 1024;

/// Tipe berkas dari ekstensi; null bila bukan JPG/PNG/PDF.
String? proofContentTypeFor(String filename) {
  final lower = filename.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  return null;
}
