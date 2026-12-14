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
    this.nominalDp,
    this.batasPelunasan,
    this.danaPembatalan,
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
    nominalDp: json['nominalDp'] as int?,
    batasPelunasan: json['batasPelunasan'] == null
        ? null
        : DateTime.parse(json['batasPelunasan'] as String),
    danaPembatalan: json['danaPembatalan'] as String?,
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

  /// Pending | DP Dibayar | Lunas | Selesai | Dibatalkan (BR-STS).
  final String status;
  final DateTime batasBayar;
  final String? alasanBatal;
  final DateTime dibuatPada;

  /// Nominal DP hitungan server; null = DP tidak ditawarkan (wajib lunas, BR-PAY-10).
  final int? nominalDp;

  /// Batas pelunasan setelah DP (akhir hari H-7, WIB); null bila DP tidak ditawarkan.
  final DateTime? batasPelunasan;

  /// Nasib dana saat dibatalkan: `HANGUS` | `DIKEMBALIKAN_MANUAL`; null bila tidak ada dana.
  final String? danaPembatalan;

  DateTime get berangkat => _parseDate(tanggalBerangkat);
  DateTime get pulang => _parseDate(tanggalPulang);
  String get namaPaket => rincianHarga.namaPaket;
  String get namaBus => rincianHarga.namaBus;

  /// Customer hanya dapat membatalkan sendiri saat Pending (belum ada dana masuk).
  bool get menungguPembayaran => status == 'Pending';

  /// DP sudah dibayar; sisa tagihan harus dilunasi sebelum [batasPelunasan].
  bool get menungguPelunasan => status == 'DP Dibayar';

  /// Masih ada tagihan yang dapat dibayar (DP/lunas saat Pending, pelunasan saat DP Dibayar).
  bool get dapatDibayar => menungguPembayaran || menungguPelunasan;

  /// DP ditawarkan hanya pada booking Pending yang berangkat cukup jauh.
  bool get menawarkanDp => menungguPembayaran && nominalDp != null;
}
