/// Model sisi admin untuk katalog, tarif, kebijakan dan rekening (PH-06B-6). Nominal = string rupiah.
class AdminCategory {
  const AdminCategory({
    required this.id,
    required this.name,
    required this.slug,
    required this.description,
    required this.sortOrder,
    required this.isPublished,
    required this.version,
  });
  factory AdminCategory.fromJson(Map<String, dynamic> j) => AdminCategory(
    id: j['id'] as String,
    name: j['name'] as String,
    slug: j['slug'] as String,
    description: j['description'] as String?,
    sortOrder: j['sortOrder'] as int,
    isPublished: j['isPublished'] as bool,
    version: j['version'] as int,
  );
  final String id;
  final String name;
  final String slug;
  final String? description;
  final int sortOrder;
  final bool isPublished;
  final int version;
}

class AdminPackage {
  const AdminPackage({
    required this.id,
    required this.categoryId,
    required this.name,
    required this.slug,
    required this.description,
    required this.routeScope,
    required this.inclusions,
    required this.startingDailyRate,
    required this.isPublished,
    required this.version,
  });
  factory AdminPackage.fromJson(Map<String, dynamic> j) => AdminPackage(
    id: j['id'] as String,
    categoryId: j['categoryId'] as String,
    name: j['name'] as String,
    slug: j['slug'] as String,
    description: j['description'] as String,
    routeScope: j['routeScope'] as String,
    inclusions: [for (final i in j['inclusions'] as List<dynamic>) i as String],
    startingDailyRate: j['startingDailyRate'] as String?,
    isPublished: j['isPublished'] as bool,
    version: j['version'] as int,
  );
  final String id;
  final String categoryId;
  final String name;
  final String slug;
  final String description;
  final String routeScope;
  final List<String> inclusions;
  final String? startingDailyRate;
  final bool isPublished;
  final int version;
}

/// Biaya tambahan pada tarif; [basis] `PER_TRIP` | `PER_RENTAL_DAY`.
class TariffFee {
  const TariffFee({
    required this.feeId,
    required this.name,
    required this.amount,
    required this.basis,
    required this.mandatory,
  });
  factory TariffFee.fromJson(Map<String, dynamic> j) => TariffFee(
    feeId: j['feeId'] as String,
    name: j['name'] as String,
    amount: j['amount'] as String,
    basis: j['basis'] as String,
    mandatory: j['mandatory'] as bool,
  );
  Map<String, Object?> toJson() => {
    'feeId': feeId,
    'name': name,
    'amount': amount,
    'basis': basis,
    'mandatory': mandatory,
  };
  final String feeId;
  final String name;
  final String amount;
  final String basis;
  final bool mandatory;
}

class AdminTariff {
  const AdminTariff({
    required this.id,
    required this.packageId,
    required this.busId,
    required this.dailyRate,
    required this.fees,
    required this.isActive,
    required this.version,
    this.busLabel,
  });
  factory AdminTariff.fromJson(Map<String, dynamic> j) {
    final bus = j['bus'] as Map<String, dynamic>?;
    return AdminTariff(
      id: j['id'] as String,
      packageId: j['packageId'] as String,
      busId: j['busId'] as String,
      dailyRate: j['dailyRate'] as String,
      fees: [
        for (final f in j['fees'] as List<dynamic>)
          TariffFee.fromJson(f as Map<String, dynamic>),
      ],
      isActive: j['isActive'] as bool,
      version: j['version'] as int,
      busLabel: bus == null ? null : '${bus['code']} · ${bus['name']}',
    );
  }
  final String id;
  final String packageId;
  final String busId;
  final String dailyRate;
  final List<TariffFee> fees;
  final bool isActive;
  final int version;
  final String? busLabel;
}

/// Versi kebijakan booking (immutable). DP: `FIXED{amount}` atau `PERCENT{percent,roundingUnit}`.
class PolicyVersion {
  const PolicyVersion({
    required this.id,
    required this.note,
    required this.holdMinutes,
    required this.bufferBeforeMinutes,
    required this.bufferAfterMinutes,
    required this.minLeadTimeHours,
    required this.dpType,
    required this.dpValue,
    required this.dpRoundingUnit,
    required this.balanceDueHours,
    required this.cancellationRule,
    required this.createdAt,
  });
  factory PolicyVersion.fromJson(Map<String, dynamic> j) {
    final dp = j['dpRule'] as Map<String, dynamic>;
    final percent = dp['type'] == 'PERCENT';
    return PolicyVersion(
      id: j['id'] as String,
      note: j['note'] as String,
      holdMinutes: j['holdMinutes'] as int,
      bufferBeforeMinutes: j['bufferBeforeMinutes'] as int,
      bufferAfterMinutes: j['bufferAfterMinutes'] as int,
      minLeadTimeHours: j['minLeadTimeHours'] as int,
      dpType: dp['type'] as String,
      dpValue: percent ? '${dp['percent']}' : dp['amount'] as String,
      dpRoundingUnit: percent ? dp['roundingUnit'] as String : null,
      balanceDueHours:
          (j['balanceDueRule'] as Map<String, dynamic>)['hoursBeforeDeparture']
              as int,
      cancellationRule: Map<String, Object?>.from(
        (j['cancellationRule'] as Map<String, dynamic>?) ?? const {},
      ),
      createdAt: DateTime.parse(j['createdAt'] as String),
    );
  }
  final String id;
  final String note;
  final int holdMinutes;
  final int bufferBeforeMinutes;
  final int bufferAfterMinutes;
  final int minLeadTimeHours;
  final String dpType;
  final String dpValue;
  final String? dpRoundingUnit;
  final int balanceDueHours;

  /// Struktur menunggu DEC-06; diteruskan apa adanya saat membuat versi baru.
  final Map<String, Object?> cancellationRule;
  final DateTime createdAt;
}

class PolicyOverview {
  const PolicyOverview({required this.active, required this.history});
  factory PolicyOverview.fromJson(Map<String, dynamic> j) => PolicyOverview(
    active: j['active'] == null
        ? null
        : PolicyVersion.fromJson(j['active'] as Map<String, dynamic>),
    history: [
      for (final h in j['history'] as List<dynamic>)
        PolicyVersion.fromJson(h as Map<String, dynamic>),
    ],
  );
  final PolicyVersion? active;
  final List<PolicyVersion> history;
}

/// Satu rekening tujuan transfer.
class PaymentAccount {
  const PaymentAccount({
    required this.bankName,
    required this.accountNumber,
    required this.accountHolder,
  });
  factory PaymentAccount.fromJson(Map<String, dynamic> j) => PaymentAccount(
    bankName: j['bankName'] as String,
    accountNumber: j['accountNumber'] as String,
    accountHolder: j['accountHolder'] as String,
  );
  Map<String, dynamic> toJson() => {
    'bankName': bankName,
    'accountNumber': accountNumber,
    'accountHolder': accountHolder,
  };
  final String bankName;
  final String accountNumber;
  final String accountHolder;
}

/// QRIS statis milik PO; pembayaran tetap manual (unggah bukti).
class PaymentQris {
  const PaymentQris({required this.imageKey, required this.label});
  factory PaymentQris.fromJson(Map<String, dynamic> j) => PaymentQris(
    imageKey: j['imageKey'] as String,
    label: j['label'] as String,
  );
  Map<String, dynamic> toJson() => {'imageKey': imageKey, 'label': label};
  final String imageKey;
  final String label;
}

class PaymentInstructions {
  const PaymentInstructions({
    required this.bankName,
    required this.accountNumber,
    required this.accountHolder,
    required this.note,
    required this.version,
    this.accounts = const [],
    this.qris,
    this.cashNote,
  });
  factory PaymentInstructions.fromJson(Map<String, dynamic> j) {
    final primary = PaymentAccount(
      bankName: j['bankName'] as String,
      accountNumber: j['accountNumber'] as String,
      accountHolder: j['accountHolder'] as String,
    );
    final accounts = j['accounts'];
    final cash = j['cash'] as Map<String, dynamic>?;
    final qris = j['qris'] as Map<String, dynamic>?;
    return PaymentInstructions(
      bankName: primary.bankName,
      accountNumber: primary.accountNumber,
      accountHolder: primary.accountHolder,
      note: j['note'] as String?,
      version: j['version'] as int,
      accounts: accounts is List
          ? [
              for (final a in accounts)
                PaymentAccount.fromJson(a as Map<String, dynamic>),
            ]
          : [primary],
      qris: qris == null ? null : PaymentQris.fromJson(qris),
      cashNote: cash?['note'] as String?,
    );
  }
  final String bankName;
  final String accountNumber;
  final String accountHolder;
  final String? note;
  final int version;

  /// Semua rekening; yang pertama adalah rekening utama.
  final List<PaymentAccount> accounts;
  final PaymentQris? qris;

  /// Teks informasi Cash; null = metode tidak ditampilkan.
  final String? cashNote;

  /// Rekening selain yang utama (dipertahankan saat admin menyimpan rekening utama).
  List<PaymentAccount> get extraAccounts =>
      accounts.length > 1 ? accounts.sublist(1) : const [];
}
