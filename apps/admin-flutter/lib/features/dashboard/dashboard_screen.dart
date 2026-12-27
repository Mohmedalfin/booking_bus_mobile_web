import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';
import '../bookings/booking_detail.dart';
import '../bookings/booking_table.dart';

class DashboardScreen extends StatelessWidget {
  const DashboardScreen({
    super.key,
    required this.onViewBookings,
    required this.onReviewPayments,
  });

  final VoidCallback onViewBookings;
  final VoidCallback onReviewPayments;

  @override
  Widget build(BuildContext context) => PageFrame(
    title: 'Dashboard',
    subtitle: 'Ringkasan operasional PO Mahendra Jaya Gemilang',
    child: AsyncView<Dashboard>(
      refreshInterval: pollInterval,
      load: () => AppScope.of(context).api.dashboard(),
      builder: (context, data, reload) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            _DashboardMetrics(data: data),
            const SizedBox(height: 16),
            LayoutBuilder(
              builder: (context, constraints) {
                final statuses = _StatusSummary(counts: data.bookingPerStatus);
                final payments = _PaymentSummary(
                  pending: data.pembayaranMenunggu,
                  onReview: onReviewPayments,
                );
                if (constraints.maxWidth < 900) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [statuses, const SizedBox(height: 12), payments],
                  );
                }
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(flex: 2, child: statuses),
                    const SizedBox(width: 16),
                    Expanded(child: payments),
                  ],
                );
              },
            ),
            const SizedBox(height: 16),
            _RecentBookings(onViewAll: onViewBookings, onChanged: reload),
          ],
        ),
      ),
    ),
  );
}

class _DashboardMetrics extends StatelessWidget {
  const _DashboardMetrics({required this.data});

  final Dashboard data;

  @override
  Widget build(BuildContext context) {
    final metrics = [
      _Metric('Total Booking', data.totalBooking, Icons.receipt_long_outlined),
      _Metric('Customer Terdaftar', data.totalCustomer, Icons.people_outline),
      _Metric('Armada Aktif', data.totalArmada, Icons.directions_bus_outlined),
      _Metric('Paket Aktif', data.totalPaket, Icons.map_outlined),
    ];
    return LayoutBuilder(
      builder: (context, constraints) {
        final columns = switch (constraints.maxWidth) {
          >= 760 => 4,
          >= 320 => 2,
          _ => 1,
        };
        final rows = metrics.length ~/ columns;
        return Column(
          children: [
            for (var row = 0; row < rows; row++) ...[
              if (row > 0) const SizedBox(height: 12),
              IntrinsicHeight(
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    for (var column = 0; column < columns; column++) ...[
                      if (column > 0) const SizedBox(width: 12),
                      Expanded(
                        child: Card(child: metrics[row * columns + column]),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ],
        );
      },
    );
  }
}

class _Metric extends StatelessWidget {
  const _Metric(this.label, this.value, this.icon);

  final String label;
  final int value;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    excludeSemantics: true,
    label: '$label: $value',
    child: Padding(
      padding: const EdgeInsets.all(18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(color: AppColors.muted),
                ),
              ),
              const SizedBox(width: 8),
              Icon(icon, size: 19, color: AppColors.gold),
            ],
          ),
          const Spacer(),
          const SizedBox(height: 10),
          Text(
            '$value',
            style: const TextStyle(
              fontFeatures: [FontFeature.tabularFigures()],
              fontSize: 32,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    ),
  );
}

class _StatusSummary extends StatelessWidget {
  const _StatusSummary({required this.counts});

  final Map<String, int> counts;

  @override
  Widget build(BuildContext context) {
    final entries = [
      for (final status in bookingStatuses)
        MapEntry(status, counts[status] ?? 0),
    ];
    final recorded = entries.where((entry) => entry.value > 0);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Status Booking',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 14),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: SizedBox(
                height: 8,
                child: recorded.isEmpty
                    ? const ColoredBox(
                        color: AppColors.surfaceHigh,
                        child: SizedBox.expand(),
                      )
                    : Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          for (final entry in recorded)
                            Expanded(
                              flex: entry.value,
                              child: ColoredBox(
                                color: StatusChip.colorOf(entry.key),
                              ),
                            ),
                        ],
                      ),
              ),
            ),
            const SizedBox(height: 14),
            Wrap(
              spacing: 20,
              runSpacing: 10,
              children: [
                for (final entry in entries)
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.circle,
                        size: 8,
                        color: StatusChip.colorOf(entry.key),
                      ),
                      const SizedBox(width: 7),
                      Flexible(
                        child: Text.rich(
                          TextSpan(
                            text: '${entry.key}  ',
                            style: const TextStyle(
                              color: AppColors.muted,
                              fontSize: 13,
                            ),
                            children: [
                              TextSpan(
                                text: '${entry.value}',
                                style: const TextStyle(
                                  color: AppColors.text,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _PaymentSummary extends StatelessWidget {
  const _PaymentSummary({required this.pending, required this.onReview});

  final int pending;
  final VoidCallback onReview;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(18),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            Icons.fact_check_outlined,
            size: 20,
            color: pending > 0 ? AppColors.gold : AppColors.muted,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Perlu Ditinjau',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 4),
                Text(
                  pending > 0
                      ? '$pending bukti menunggu verifikasi'
                      : 'Tidak ada bukti menunggu verifikasi',
                  style: const TextStyle(color: AppColors.muted),
                ),
                if (pending > 0) ...[
                  const SizedBox(height: 4),
                  TextButton.icon(
                    onPressed: onReview,
                    icon: const Icon(Icons.arrow_forward, size: 16),
                    iconAlignment: IconAlignment.end,
                    label: const Text('Tinjau pembayaran'),
                    style: TextButton.styleFrom(
                      padding: EdgeInsets.zero,
                      alignment: Alignment.centerLeft,
                    ),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

class _RecentBookings extends StatelessWidget {
  const _RecentBookings({required this.onViewAll, required this.onChanged});

  final VoidCallback onViewAll;
  final Future<void> Function() onChanged;

  @override
  Widget build(BuildContext context) => Card(
    clipBehavior: Clip.antiAlias,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 6),
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            children: [
              const Text(
                'Booking Terbaru',
                style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
              ),
              TextButton.icon(
                onPressed: onViewAll,
                icon: const Icon(Icons.arrow_forward, size: 16),
                iconAlignment: IconAlignment.end,
                label: const Text('Lihat semua'),
              ),
            ],
          ),
        ),
        const Divider(),
        ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 100),
          child: AsyncView<List<AdminBooking>>(
            load: () async =>
                (await AppScope.of(context).api.bookings(limit: 5)).items,
            isEmpty: (bookings) => bookings.isEmpty,
            emptyMessage: 'Belum ada booking.',
            builder: (context, bookings, _) => BookingTable(
              bookings: bookings,
              showTotal: false,
              onOpen: (entry) async {
                final changed = await showBookingDetail(
                  context,
                  bookingId: entry.booking.id,
                );
                if (changed == true && context.mounted) await onChanged();
              },
            ),
          ),
        ),
      ],
    ),
  );
}
