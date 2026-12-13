class Category {
  const Category({
    required this.id,
    required this.name,
    required this.slug,
    required this.description,
  });
  factory Category.fromJson(Map<String, dynamic> j) => Category(
    id: j['id'] as String,
    name: j['name'] as String,
    slug: j['slug'] as String,
    description: j['description'] as String?,
  );
  final String id;
  final String name;
  final String slug;
  final String? description;
}

class TravelPackage {
  const TravelPackage({
    required this.id,
    required this.categoryId,
    required this.name,
    required this.description,
    required this.routeScope,
    required this.inclusions,
    required this.startingDailyRate,
    this.photoKey,
  });
  factory TravelPackage.fromJson(Map<String, dynamic> j) => TravelPackage(
    id: j['id'] as String,
    categoryId: j['categoryId'] as String,
    name: j['name'] as String,
    description: j['description'] as String?,
    routeScope: j['routeScope'] as String,
    inclusions: [
      for (final i in (j['inclusions'] as List<dynamic>? ?? const []))
        i as String,
    ],
    startingDailyRate: j['startingDailyRate'] as String?,
    photoKey: (j['photo'] as Map<String, dynamic>?)?['storageKey'] as String?,
  );
  final String id;
  final String categoryId;
  final String name;
  final String? description;
  final String routeScope;
  final List<String> inclusions;

  /// "Mulai dari": biaya tambahan tidak termasuk (BR-PRC-12).
  final String? startingDailyRate;

  /// Kunci foto (`asset:nama.jpg` untuk foto bawaan aplikasi); null bila belum ada.
  final String? photoKey;
}

class Bus {
  const Bus({
    required this.id,
    required this.code,
    required this.name,
    required this.type,
    required this.capacity,
    required this.facilities,
    this.photoKey,
  });
  factory Bus.fromJson(Map<String, dynamic> j) => Bus(
    id: j['id'] as String,
    code: j['code'] as String,
    name: j['name'] as String,
    type: j['type'] as String,
    capacity: j['capacity'] as int,
    facilities: [
      for (final f in (j['facilities'] as List<dynamic>? ?? const []))
        f as String,
    ],
    photoKey: _firstPhotoKey(j['photos']),
  );
  final String id;
  final String code;
  final String name;
  final String type;
  final int capacity;
  final List<String> facilities;
  final String? photoKey;
}

String? _firstPhotoKey(Object? photos) {
  if (photos is! List<dynamic> || photos.isEmpty) return null;
  return (photos.first as Map<String, dynamic>)['storageKey'] as String?;
}

/// Hasil cek ketersediaan; hanya alasan, tidak pernah siapa yang memegang bus (BR-SCH-11).
class Availability {
  const Availability({required this.available, required this.reasons});
  factory Availability.fromJson(Map<String, dynamic> j) => Availability(
    available: j['available'] as bool,
    reasons: [
      for (final r in (j['reasons'] as List<dynamic>? ?? const [])) r as String,
    ],
  );
  final bool available;
  final List<String> reasons;
}

class FeeOption {
  const FeeOption({
    required this.feeId,
    required this.name,
    required this.amount,
    required this.basis,
    required this.mandatory,
  });
  factory FeeOption.fromJson(Map<String, dynamic> j) => FeeOption(
    feeId: j['feeId'] as String,
    name: j['name'] as String,
    amount: j['amount'] as String,
    basis: j['basis'] as String,
    mandatory: j['mandatory'] as bool,
  );
  final String feeId;
  final String name;
  final String amount;
  final String basis;
  final bool mandatory;
}

class BusOption {
  const BusOption({
    required this.bus,
    required this.dailyRate,
    required this.fees,
  });
  factory BusOption.fromJson(Map<String, dynamic> j) {
    final tariff = j['tariff'] as Map<String, dynamic>;
    return BusOption(
      bus: Bus.fromJson(j['bus'] as Map<String, dynamic>),
      dailyRate: tariff['dailyRate'] as String,
      fees: [
        for (final f in (tariff['fees'] as List<dynamic>))
          FeeOption.fromJson(f as Map<String, dynamic>),
      ],
    );
  }
  final Bus bus;
  final String dailyRate;
  final List<FeeOption> fees;
}

class PackageDetail {
  const PackageDetail({
    required this.package,
    required this.categoryName,
    required this.busOptions,
  });
  factory PackageDetail.fromJson(Map<String, dynamic> j) => PackageDetail(
    package: TravelPackage.fromJson(j),
    categoryName: (j['category'] as Map<String, dynamic>)['name'] as String,
    busOptions: [
      for (final o in (j['busOptions'] as List<dynamic>))
        BusOption.fromJson(o as Map<String, dynamic>),
    ],
  );
  final TravelPackage package;
  final String categoryName;
  final List<BusOption> busOptions;
}
