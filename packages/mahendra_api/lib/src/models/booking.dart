class PriceLine {
  const PriceLine({
    required this.kind,
    required this.label,
    required this.unitAmount,
    required this.quantity,
    required this.lineTotal,
  });
  factory PriceLine.fromJson(Map<String, dynamic> j) => PriceLine(
    kind: j['kind'] as String,
    label: j['label'] as String,
    unitAmount: j['unitAmount'] as String,
    quantity: j['quantity'] as int,
    lineTotal: j['lineTotal'] as String,
  );
  final String kind;
  final String label;
  final String unitAmount;
  final int quantity;
  final String lineTotal;
}

/// Kutipan server (D2: tidak disimpan). [expected] dikirim balik saat submit (BR-BKG-10).
class Quote {
  const Quote({
    required this.dayCount,
    required this.lines,
    required this.subtotalBus,
    required this.feesTotal,
    required this.total,
    required this.dpAmount,
    required this.balanceAmount,
    required this.holdMinutes,
    required this.balanceDueAt,
    required this.expected,
  });
  factory Quote.fromJson(Map<String, dynamic> j) => Quote(
    dayCount: j['dayCount'] as int,
    lines: [
      for (final l in (j['lines'] as List<dynamic>))
        PriceLine.fromJson(l as Map<String, dynamic>),
    ],
    subtotalBus: j['subtotalBus'] as String,
    feesTotal: j['feesTotal'] as String,
    total: j['total'] as String,
    dpAmount: j['dpAmount'] as String,
    balanceAmount: j['balanceAmount'] as String,
    holdMinutes: j['holdMinutes'] as int,
    balanceDueAt: DateTime.parse(j['balanceDueAt'] as String),
    expected: Map<String, dynamic>.from(j['expected'] as Map<dynamic, dynamic>),
  );
  final int dayCount;
  final List<PriceLine> lines;
  final String subtotalBus;
  final String feesTotal;
  final String total;
  final String dpAmount;
  final String balanceAmount;
  final int holdMinutes;
  final DateTime balanceDueAt;
  final Map<String, dynamic> expected;
}

/// Masukan yang menentukan harga; dipakai bersama oleh quote dan submit.
class TripRequest {
  const TripRequest({
    required this.packageId,
    required this.busId,
    required this.tripStart,
    required this.tripEnd,
    required this.participants,
    this.selectedFeeIds = const [],
  });
  final String packageId;
  final String busId;
  final DateTime tripStart;
  final DateTime tripEnd;
  final int participants;
  final List<String> selectedFeeIds;

  Map<String, Object?> toJson() => {
    'packageId': packageId,
    'busId': busId,
    'tripStart': tripStart.toUtc().toIso8601String(),
    'tripEnd': tripEnd.toUtc().toIso8601String(),
    'participants': participants,
    'selectedFeeIds': selectedFeeIds,
  };
}

class InvoiceSummary {
  const InvoiceSummary({
    required this.id,
    required this.code,
    required this.kind,
    required this.amount,
    required this.status,
    required this.dueAt,
    required this.paidAt,
  });
  factory InvoiceSummary.fromJson(Map<String, dynamic> j) => InvoiceSummary(
    id: j['id'] as String,
    code: j['code'] as String,
    kind: j['kind'] as String,
    amount: j['amount'] as String,
    status: j['status'] as String,
    dueAt: _date(j['dueAt']),
    paidAt: _date(j['paidAt']),
  );
  final String id;
  final String code;
  final String kind;
  final String amount;
  final String status;
  final DateTime? dueAt;
  final DateTime? paidAt;
  bool get isOpen => status == 'OPEN';
}

class HistoryEntry {
  const HistoryEntry({
    required this.fromStatus,
    required this.toStatus,
    required this.reason,
    required this.at,
  });
  factory HistoryEntry.fromJson(Map<String, dynamic> j) => HistoryEntry(
    fromStatus: j['fromStatus'] as String?,
    toStatus: j['toStatus'] as String,
    reason: j['reason'] as String?,
    at: DateTime.parse(j['at'] as String),
  );
  final String? fromStatus;
  final String toStatus;
  final String? reason;
  final DateTime at;
}

class Booking {
  const Booking({
    required this.id,
    required this.code,
    required this.status,
    required this.effectiveStatus,
    required this.displayStatus,
    required this.version,
    required this.tripStart,
    required this.tripEnd,
    required this.participants,
    required this.pickup,
    required this.destination,
    required this.notes,
    required this.holdExpiresAt,
    required this.balanceDueAt,
    required this.packageName,
    required this.categoryName,
    required this.busName,
    required this.busType,
    required this.contactName,
    required this.contactPhone,
    required this.total,
    required this.dpAmount,
    required this.balanceAmount,
    required this.paymentStatus,
    required this.appliedNet,
    required this.outstanding,
    required this.hasOpenReconciliation,
    required this.lines,
    required this.invoices,
    required this.history,
  });

  factory Booking.fromJson(Map<String, dynamic> j) {
    final trip = j['trip'] as Map<String, dynamic>;
    final pricing = j['pricing'] as Map<String, dynamic>;
    final summary = j['paymentSummary'] as Map<String, dynamic>;
    final catalog = j['catalog'] as Map<String, dynamic>;
    final bus = j['bus'] as Map<String, dynamic>;
    final contact = j['contact'] as Map<String, dynamic>;
    return Booking(
      id: j['id'] as String,
      code: j['code'] as String,
      status: j['status'] as String,
      effectiveStatus: j['effectiveStatus'] as String,
      displayStatus: j['displayStatus'] as String,
      version: j['version'] as int,
      tripStart: DateTime.parse(trip['start'] as String),
      tripEnd: DateTime.parse(trip['end'] as String),
      participants: j['participants'] as int,
      pickup: j['pickup'] as String,
      destination: j['destination'] as String,
      notes: j['notes'] as String?,
      holdExpiresAt: _date(j['holdExpiresAt']),
      balanceDueAt: _date(j['balanceDueAt']),
      packageName: catalog['packageName'] as String,
      categoryName: catalog['categoryName'] as String,
      busName: bus['name'] as String,
      busType: bus['type'] as String,
      contactName: contact['name'] as String,
      contactPhone: contact['phone'] as String,
      total: pricing['total'] as String,
      dpAmount: pricing['dpAmount'] as String,
      balanceAmount: pricing['balanceAmount'] as String,
      paymentStatus: summary['status'] as String,
      appliedNet: summary['appliedNet'] as String,
      outstanding: summary['outstanding'] as String,
      hasOpenReconciliation: summary['hasOpenReconciliation'] as bool,
      lines: [
        for (final l in (pricing['lines'] as List<dynamic>))
          PriceLine.fromJson(l as Map<String, dynamic>),
      ],
      invoices: [
        for (final i in (j['invoices'] as List<dynamic>? ?? const []))
          InvoiceSummary.fromJson(i as Map<String, dynamic>),
      ],
      history: [
        for (final h in (j['history'] as List<dynamic>? ?? const []))
          HistoryEntry.fromJson(h as Map<String, dynamic>),
      ],
    );
  }

  final String id;
  final String code;

  /// Status internal; UI customer menampilkan [displayStatus] (BR-ST-11).
  final String status;
  final String effectiveStatus;
  final String displayStatus;
  final int version;
  final DateTime tripStart;
  final DateTime tripEnd;
  final int participants;
  final String pickup;
  final String destination;
  final String? notes;
  final DateTime? holdExpiresAt;
  final DateTime? balanceDueAt;
  final String packageName;
  final String categoryName;
  final String busName;
  final String busType;
  final String contactName;
  final String contactPhone;
  final String total;
  final String dpAmount;
  final String balanceAmount;
  final String paymentStatus;
  final String appliedNet;
  final String outstanding;
  final bool hasOpenReconciliation;
  final List<PriceLine> lines;
  final List<InvoiceSummary> invoices;
  final List<HistoryEntry> history;

  bool get canCancel =>
      effectiveStatus == 'AWAITING_DP' || effectiveStatus == 'CONFIRMED';
  InvoiceSummary? invoice(String kind) {
    for (final i in invoices) {
      if (i.kind == kind) return i;
    }
    return null;
  }
}

DateTime? _date(Object? value) =>
    value == null ? null : DateTime.parse(value as String);
