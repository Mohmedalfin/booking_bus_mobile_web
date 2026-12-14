import 'catalog.dart';

DateTime _parseDate(String value) => DateTime.parse(value);

class Booking {
  const Booking({
    required this.id,
    required this.kodeBooking,
    required this.packageId,
    required this.busId,
    required this.tanggalBerangkat,
    required this.tanggalPulang,
    required this.jumlahHari,
    required this.jumlahPeserta,
    required this.titikJemput,
    required this.tujuan,
    required this.catatan,
    required this.rincianHarga,
    required this.totalHarga,
    required this.totalDibayar,
    required this.sisaTagihan,
    required this.status,
    required this.batasBayar,
    required this.alasanBatal,
    required this.dibuatPada,
  });

  factory Booking.fromJson(Map<String, dynamic> json) => Booking(
    id: json['id'] as String,
    kodeBooking: json['kodeBooking'] as String,
    packageId: json['packageId'] as String,
    busId: json['busId'] as String,
    tanggalBerangkat: json['tanggalBerangkat'] as String,
    tanggalPulang: json['tanggalPulang'] as String,
    jumlahHari: json['jumlahHari'] as int,
    jumlahPeserta: json['jumlahPeserta'] as int,
    titikJemput: json['titikJemput'] as String?,
    tujuan: json['tujuan'] as String?,
    catatan: json['catatan'] as String?,
    rincianHarga: RincianHarga.fromJson(
      json['rincianHarga'] as Map<String, dynamic>,
    ),
    totalHarga: json['totalHarga'] as int,
    totalDibayar: json['totalDibayar'] as int,
    sisaTagihan: json['sisaTagihan'] as int,
    status: json['status'] as String,
    batasBayar: DateTime.parse(json['batasBayar'] as String),
    alasanBatal: json['alasanBatal'] as String?,
    dibuatPada: DateTime.parse(json['dibuatPada'] as String),
  );

  final String id;
  final String kodeBooking;
  final String packageId;
  final String busId;
  final String tanggalBerangkat;
  final String tanggalPulang;
  final int jumlahHari;
  final int jumlahPeserta;
  final String? titikJemput;
  final String? tujuan;
  final String? catatan;
  final RincianHarga rincianHarga;
  final int totalHarga;
  final int totalDibayar;
  final int sisaTagihan;

  /// Pending | Lunas | Selesai | Dibatalkan (BR-STS).
  final String status;
  final DateTime batasBayar;
  final String? alasanBatal;
  final DateTime dibuatPada;

  DateTime get berangkat => _parseDate(tanggalBerangkat);
  DateTime get pulang => _parseDate(tanggalPulang);
  String get namaPaket => rincianHarga.namaPaket;
  String get namaBus => rincianHarga.namaBus;

  /// Customer hanya dapat membayar/membatalkan saat Pending.
  bool get menungguPembayaran => status == 'Pending';
}
