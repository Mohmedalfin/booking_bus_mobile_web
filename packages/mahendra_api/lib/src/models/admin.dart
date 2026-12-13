class Dashboard {
  const Dashboard({
    required this.asOf,
    required this.bookingsTotal,
    required this.byStatus,
    required this.awaitingDpLapsed,
    required this.customers,
    required this.fleetTotal,
    required this.fleetOperational,
    required this.packagesTotal,
    required this.packagesPublished,
    required this.receivedVerified,
    required this.netReceived,
    required this.unallocatedReceipts,
    required this.outstandingConfirmed,
    required this.openReconciliationCases,
  });

  factory Dashboard.fromJson(Map<String, dynamic> j) {
    final bookings = j['bookings'] as Map<String, dynamic>;
    final payments = j['payments'] as Map<String, dynamic>;
    final fleet = j['fleet'] as Map<String, dynamic>;
    final packages = j['packages'] as Map<String, dynamic>;
    return Dashboard(
      asOf: DateTime.parse(j['asOf'] as String),
      bookingsTotal: bookings['total'] as int,
      byStatus: {
        for (final e in (bookings['byStatus'] as Map<String, dynamic>).entries)
          e.key: e.value as int,
      },
      awaitingDpLapsed: bookings['awaitingDpLapsed'] as int,
      customers: (j['customers'] as Map<String, dynamic>)['total'] as int,
      fleetTotal: fleet['total'] as int,
      fleetOperational: fleet['operational'] as int,
      packagesTotal: packages['total'] as int,
      packagesPublished: packages['published'] as int,
      receivedVerified: payments['receivedVerified'] as String,
      netReceived: payments['netReceived'] as String,
      unallocatedReceipts: payments['unallocatedReceipts'] as String,
      outstandingConfirmed: payments['outstandingConfirmed'] as String,
      openReconciliationCases: payments['openReconciliationCases'] as int,
    );
  }

  final DateTime asOf;
  final int bookingsTotal;
  final Map<String, int> byStatus;
  final int awaitingDpLapsed;
  final int customers;
  final int fleetTotal;
  final int fleetOperational;
  final int packagesTotal;
  final int packagesPublished;
  final String receivedVerified;
  final String netReceived;
  final String unallocatedReceipts;
  final String outstandingConfirmed;
  final int openReconciliationCases;
}

/// Satu bus pada satu tanggal WIB di kalender (BR-SCH, busDays).
class ScheduleDay {
  const ScheduleDay({
    required this.busDayId,
    required this.busId,
    required this.date,
    required this.kind,
    required this.state,
    required this.display,
    required this.maintenanceId,
    required this.reason,
    required this.bookingId,
    required this.bookingCode,
  });

  factory ScheduleDay.fromJson(Map<String, dynamic> j) {
    final booking = j['booking'] as Map<String, dynamic>?;
    return ScheduleDay(
      busDayId: j['busDayId'] as String,
      busId: j['busId'] as String,
      date: j['date'] as String,
      kind: j['kind'] as String,
      state: j['state'] as String,
      display: j['display'] as String?,
      maintenanceId: j['maintenanceId'] as String?,
      reason: j['reason'] as String?,
      bookingId: booking?['id'] as String?,
      bookingCode: booking?['code'] as String?,
    );
  }

  final String busDayId;
  final String busId;

  /// YYYY-MM-DD (WIB)
  final String date;

  /// BOOKING | MAINTENANCE
  final String kind;

  /// HOLD | ALLOCATED | BLOCKED | COMPLETED
  final String state;
  final String? display;
  final String? maintenanceId;
  final String? reason;
  final String? bookingId;
  final String? bookingCode;

  bool get isMaintenance => kind == 'MAINTENANCE';
}

class AdminBus {
  const AdminBus({
    required this.id,
    required this.code,
    required this.name,
    required this.type,
    required this.capacity,
    required this.plateNumber,
    required this.operationalStatus,
    required this.isPublished,
    required this.version,
  });
  factory AdminBus.fromJson(Map<String, dynamic> j) => AdminBus(
    id: j['id'] as String,
    code: j['code'] as String,
    name: j['name'] as String,
    type: j['type'] as String,
    capacity: j['capacity'] as int,
    plateNumber: j['plateNumber'] as String?,
    operationalStatus: j['operationalStatus'] as String,
    isPublished: j['isPublished'] as bool,
    version: j['version'] as int,
  );
  final String id;
  final String code;
  final String name;
  final String type;
  final int capacity;
  final String? plateNumber;
  final String operationalStatus;
  final bool isPublished;
  final int version;
}

class ReconciliationCase {
  const ReconciliationCase({
    required this.id,
    required this.reasonCode,
    required this.bookingId,
    required this.status,
    required this.resolution,
    required this.createdAt,
    required this.version,
  });
  factory ReconciliationCase.fromJson(Map<String, dynamic> j) =>
      ReconciliationCase(
        id: j['id'] as String,
        reasonCode: j['reasonCode'] as String,
        bookingId: j['bookingId'] as String?,
        status: j['status'] as String,
        resolution: j['resolution'] as String?,
        createdAt: DateTime.parse(j['createdAt'] as String),
        version: j['version'] as int,
      );
  final String id;

  /// LATE_PAYMENT | AMOUNT_MISMATCH | DUPLICATE_CHARGE | UNKNOWN_REFERENCE | PAID_AFTER_CANCEL
  final String reasonCode;
  final String? bookingId;
  final String status;
  final String? resolution;
  final DateTime createdAt;
  final int version;
  bool get isOpen => status == 'OPEN';
}
