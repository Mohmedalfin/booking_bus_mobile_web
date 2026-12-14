import 'booking.dart';
import 'payment.dart';
import 'profile.dart';

/// Booking dengan identitas pemesan (hanya dari endpoint admin).
class AdminBooking {
  const AdminBooking({
    required this.booking,
    required this.namaCustomer,
    required this.noHpCustomer,
  });

  factory AdminBooking.fromJson(Map<String, dynamic> json) => AdminBooking(
    booking: Booking.fromJson(json),
    namaCustomer: json['namaCustomer'] as String? ?? '',
    noHpCustomer: json['noHpCustomer'] as String?,
  );

  final Booking booking;
  final String namaCustomer;
  final String? noHpCustomer;
}

/// Bukti pembayaran pada antrean verifikasi.
class AdminPayment {
  const AdminPayment({
    required this.id,
    required this.bookingId,
    required this.kodeBooking,
    required this.namaCustomer,
    required this.payment,
    required this.buktiContentType,
  });

  factory AdminPayment.fromJson(Map<String, dynamic> json) => AdminPayment(
    id: json['id'] as String,
    bookingId: json['bookingId'] as String,
    kodeBooking: json['kodeBooking'] as String? ?? '',
    namaCustomer: json['namaCustomer'] as String? ?? '',
    payment: Payment.fromJson(json),
    buktiContentType: json['buktiContentType'] as String?,
  );

  final String id;
  final String bookingId;
  final String kodeBooking;
  final String namaCustomer;
  final Payment payment;
  final String? buktiContentType;

  bool get bukanGambar => buktiContentType == 'application/pdf';
}

class CustomerAccount {
  const CustomerAccount({
    required this.profile,
    required this.aktif,
    required this.dibuatPada,
    required this.riwayat,
  });

  factory CustomerAccount.fromJson(Map<String, dynamic> json) =>
      CustomerAccount(
        profile: Profile.fromJson(json),
        aktif: json['aktif'] as bool? ?? true,
        dibuatPada: DateTime.parse(json['dibuatPada'] as String),
        riwayat: [
          for (final b
              in (json['riwayatBooking'] as List<dynamic>? ?? const []))
            Booking.fromJson(b as Map<String, dynamic>),
        ],
      );

  final Profile profile;
  final bool aktif;
  final DateTime dibuatPada;
  final List<Booking> riwayat;
}

class Dashboard {
  const Dashboard({
    required this.totalBooking,
    required this.totalCustomer,
    required this.totalArmada,
    required this.totalPaket,
    required this.pembayaranMenunggu,
    required this.bookingPerStatus,
  });

  factory Dashboard.fromJson(Map<String, dynamic> json) => Dashboard(
    totalBooking: json['totalBooking'] as int,
    totalCustomer: json['totalCustomer'] as int,
    totalArmada: json['totalArmada'] as int,
    totalPaket: json['totalPaket'] as int,
    pembayaranMenunggu: json['pembayaranMenunggu'] as int,
    bookingPerStatus: {
      for (final e
          in (json['bookingPerStatus'] as Map<String, dynamic>).entries)
        e.key: e.value as int,
    },
  );

  final int totalBooking;
  final int totalCustomer;
  final int totalArmada;
  final int totalPaket;
  final int pembayaranMenunggu;
  final Map<String, int> bookingPerStatus;
}

class CalendarDay {
  const CalendarDay({
    required this.tanggal,
    required this.status,
    this.keterangan,
    this.maintenanceId,
    this.bookingId,
    this.kodeBooking,
    this.statusBooking,
    this.namaCustomer,
    this.jumlahPeserta,
  });

  factory CalendarDay.fromJson(Map<String, dynamic> json) => CalendarDay(
    tanggal: json['tanggal'] as String,
    status: json['status'] as String,
    keterangan: json['keterangan'] as String?,
    maintenanceId: json['maintenanceId'] as String?,
    bookingId: json['bookingId'] as String?,
    kodeBooking: json['kodeBooking'] as String?,
    statusBooking: json['statusBooking'] as String?,
    namaCustomer: json['namaCustomer'] as String?,
    jumlahPeserta: json['jumlahPeserta'] as int?,
  );

  final String tanggal;

  /// Tersedia | Terbooking | Maintenance.
  final String status;
  final String? keterangan;
  final String? maintenanceId;
  final String? bookingId;
  final String? kodeBooking;
  final String? statusBooking;
  final String? namaCustomer;
  final int? jumlahPeserta;
}

class CalendarMonth {
  const CalendarMonth({
    required this.busId,
    required this.namaBus,
    required this.bulan,
    required this.days,
  });

  factory CalendarMonth.fromJson(Map<String, dynamic> json) => CalendarMonth(
    busId: json['busId'] as String,
    namaBus: json['namaBus'] as String,
    bulan: json['bulan'] as String,
    days: [
      for (final d in json['days'] as List<dynamic>)
        CalendarDay.fromJson(d as Map<String, dynamic>),
    ],
  );

  final String busId;
  final String namaBus;
  final String bulan;
  final List<CalendarDay> days;
}

class Maintenance {
  const Maintenance({
    required this.id,
    required this.busId,
    required this.mulai,
    required this.selesai,
    required this.keterangan,
  });

  factory Maintenance.fromJson(Map<String, dynamic> json) => Maintenance(
    id: json['id'] as String,
    busId: json['busId'] as String,
    mulai: json['mulai'] as String,
    selesai: json['selesai'] as String,
    keterangan: json['keterangan'] as String,
  );

  final String id;
  final String busId;
  final String mulai;
  final String selesai;
  final String keterangan;
}

class ReportSummary {
  const ReportSummary({
    required this.jumlahBooking,
    required this.bookingPerStatus,
    required this.jumlahPembayaranDiterima,
    required this.pendapatanTerverifikasi,
    required this.basis,
  });

  factory ReportSummary.fromJson(Map<String, dynamic> json) => ReportSummary(
    jumlahBooking: json['jumlahBooking'] as int,
    bookingPerStatus: {
      for (final e
          in (json['bookingPerStatus'] as Map<String, dynamic>).entries)
        e.key: e.value as int,
    },
    jumlahPembayaranDiterima: json['jumlahPembayaranDiterima'] as int,
    pendapatanTerverifikasi: json['pendapatanTerverifikasi'] as int,
    basis: (json['periode'] as Map<String, dynamic>)['basis'] as String,
  );

  final int jumlahBooking;
  final Map<String, int> bookingPerStatus;
  final int jumlahPembayaranDiterima;
  final int pendapatanTerverifikasi;
  final String basis;
}

/// Input form bus/paket; field null tidak dikirim.
Map<String, Object?> compact(Map<String, Object?> input) => {
  for (final e in input.entries)
    if (e.value != null) e.key: e.value,
};
