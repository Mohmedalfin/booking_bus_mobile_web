/// Kategori tetap (BR-MST-01); server mengirim daftar nama.
const List<String> kategoriTetap = [
  'Study Tour',
  'City Tour',
  'Family Gathering',
  'Ziarah',
];

class TravelPackage {
  const TravelPackage({
    required this.id,
    required this.nama,
    required this.kategori,
    required this.rute,
    required this.deskripsi,
    required this.durasiHari,
    required this.hargaPaket,
    required this.fotoKey,
    this.aktif = true,
  });

  factory TravelPackage.fromJson(Map<String, dynamic> json) => TravelPackage(
    id: json['id'] as String,
    nama: json['nama'] as String,
    kategori: json['kategori'] as String,
    rute: json['rute'] as String,
    deskripsi: json['deskripsi'] as String? ?? '',
    durasiHari: json['durasiHari'] as int,
    hargaPaket: json['hargaPaket'] as int,
    fotoKey: json['fotoKey'] as String?,
    aktif: json['aktif'] as bool? ?? true,
  );

  final String id;
  final String nama;
  final String kategori;
  final String rute;
  final String deskripsi;
  final int durasiHari;

  /// Harga per orang (BR-PRC-02).
  final int hargaPaket;
  final String? fotoKey;

  /// Hanya terisi dari endpoint admin; katalog customer selalu aktif.
  final bool aktif;
}

class Bus {
  const Bus({
    required this.id,
    required this.nama,
    required this.kelas,
    required this.kapasitas,
    required this.fasilitas,
    required this.tarifPerhari,
    required this.fotoKey,
    this.aktif = true,
  });

  factory Bus.fromJson(Map<String, dynamic> json) => Bus(
    id: json['id'] as String,
    nama: json['nama'] as String,
    kelas: json['kelas'] as String,
    kapasitas: json['kapasitas'] as int,
    fasilitas: [
      for (final f in json['fasilitas'] as List<dynamic>) f as String,
    ],
    tarifPerhari: json['tarifPerhari'] as int,
    fotoKey: json['fotoKey'] as String?,
    aktif: json['aktif'] as bool? ?? true,
  );

  final String id;
  final String nama;
  final String kelas;
  final int kapasitas;
  final List<String> fasilitas;
  final int tarifPerhari;
  final String? fotoKey;
  final bool aktif;
}

/// Snapshot harga dari server (BR-PRC-05); klien hanya menampilkan.
class RincianHarga {
  const RincianHarga({
    required this.namaPaket,
    required this.namaBus,
    required this.hargaPaket,
    required this.jumlahPeserta,
    required this.subtotalPaket,
    required this.tarifPerhari,
    required this.jumlahHari,
    required this.subtotalBus,
    required this.totalHarga,
  });

  factory RincianHarga.fromJson(Map<String, dynamic> json) => RincianHarga(
    namaPaket: json['namaPaket'] as String,
    namaBus: json['namaBus'] as String,
    hargaPaket: json['hargaPaket'] as int,
    jumlahPeserta: json['jumlahPeserta'] as int,
    subtotalPaket: json['subtotalPaket'] as int,
    tarifPerhari: json['tarifPerhari'] as int,
    jumlahHari: json['jumlahHari'] as int,
    subtotalBus: json['subtotalBus'] as int,
    totalHarga: json['totalHarga'] as int,
  );

  final String namaPaket;
  final String namaBus;
  final int hargaPaket;
  final int jumlahPeserta;
  final int subtotalPaket;
  final int tarifPerhari;
  final int jumlahHari;
  final int subtotalBus;
  final int totalHarga;
}

/// Bus yang tersedia pada rentang tanggal. Harga dihitung setelah jumlah peserta
/// diisi (kutipan di Form Booking), sehingga tidak ada pada daftar bus.
class AvailableBus {
  const AvailableBus({required this.bus});

  factory AvailableBus.fromJson(Map<String, dynamic> json) =>
      AvailableBus(bus: Bus.fromJson(json));

  final Bus bus;
}

class Availability {
  const Availability({required this.jumlahHari, required this.buses});

  factory Availability.fromJson(Map<String, dynamic> json) => Availability(
    jumlahHari: json['jumlahHari'] as int,
    buses: [
      for (final b in json['buses'] as List<dynamic>)
        AvailableBus.fromJson(b as Map<String, dynamic>),
    ],
  );

  final int jumlahHari;
  final List<AvailableBus> buses;
}

class Quote {
  const Quote({required this.rincianHarga, required this.tersedia});

  factory Quote.fromJson(Map<String, dynamic> json) => Quote(
    rincianHarga: RincianHarga.fromJson(
      json['rincianHarga'] as Map<String, dynamic>,
    ),
    tersedia: json['tersedia'] as bool,
  );

  final RincianHarga rincianHarga;
  final bool tersedia;
}

/// Pilihan perjalanan customer; tanggal berformat `YYYY-MM-DD` (WIB).
class TripSearch {
  const TripSearch({
    required this.packageId,
    required this.tanggalBerangkat,
    required this.tanggalPulang,
    this.jumlahPeserta,
  });

  final String packageId;
  final String tanggalBerangkat;
  final String tanggalPulang;

  /// Diisi di Form Booking; null pada tahap pilih tanggal dan pilih bus.
  final int? jumlahPeserta;

  TripSearch withParticipants(int jumlah) => TripSearch(
    packageId: packageId,
    tanggalBerangkat: tanggalBerangkat,
    tanggalPulang: tanggalPulang,
    jumlahPeserta: jumlah,
  );

  Map<String, Object?> toJson() => {
    'packageId': packageId,
    'tanggalBerangkat': tanggalBerangkat,
    'tanggalPulang': tanggalPulang,
    if (jumlahPeserta != null) 'jumlahPeserta': jumlahPeserta,
  };
}
