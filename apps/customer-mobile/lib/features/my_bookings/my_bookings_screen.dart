import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/status_chip.dart';
import 'booking_detail_screen.dart';

/// Filter label tampilan (BR-ST-11); `null` = semua.
const _filters = <(String label, Set<String>? statuses)>[
  ('Semua', null),
  ('Pending', {'Pending'}),
  ('DP Dibayar', {'DP Dibayar'}),
  ('Lunas', {'Lunas'}),
  ('Selesai', {'Selesai'}),
  ('Dibatalkan', {'Dibatalkan', 'Kedaluwarsa'}),
];

/// CU-09: riwayat pesanan milik sendiri.
class MyBookingsScreen extends StatefulWidget {
  const MyBookingsScreen({super.key});

  @override
  State<MyBookingsScreen> createState() => _MyBookingsScreenState();
}

class _MyBookingsScreenState extends State<MyBookingsScreen> {
  int _filter = 0;

  @override
  Widget build(BuildContext context) {
    return AsyncView<ListPage<Booking>>(
      load: () => AppScope.of(context).api.bookings(),
      isEmpty: (p) => p.items.isEmpty,
      emptyMessage:
          'Belum ada pesanan. Pilih kategori di Beranda untuk mulai memesan.',
      builder: (context, page, reload) {
        final statuses = _filters[_filter].$2;
        final items = page.items
            .where(
              (b) => statuses == null || statuses.contains(b.displayStatus),
            )
            .toList();
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                'Pesanan Saya',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: 12),
              SizedBox(
                height: 40,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  children: [
                    for (var i = 0; i < _filters.length; i++)
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: ChoiceChip(
                          label: Text(_filters[i].$1),
                          selected: _filter == i,
                          labelStyle: TextStyle(
                            color: _filter == i
                                ? AppColors.onGold
                                : AppColors.muted,
                            fontWeight: FontWeight.w500,
                          ),
                          onSelected: (_) => setState(() => _filter = i),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              if (items.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(24),
                  child: Center(
                    child: Text('Tidak ada pesanan pada filter ini.'),
                  ),
                ),
              for (final b in items)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: _BookingCard(
                    booking: b,
                    onTap: () async {
                      await Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => BookingDetailScreen(bookingId: b.id),
                        ),
                      );
                      await reload();
                    },
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}

class _BookingCard extends StatelessWidget {
  const _BookingCard({required this.booking, required this.onTap});
  final Booking booking;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final b = booking;
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    b.code,
                    style: const TextStyle(
                      color: AppColors.gold,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  StatusChip(b.displayStatus),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                b.packageName,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w500,
                ),
              ),
              const SizedBox(height: 2),
              Row(
                children: [
                  const Icon(
                    Icons.calendar_today_outlined,
                    size: 14,
                    color: AppColors.muted,
                  ),
                  const SizedBox(width: 6),
                  Text(
                    '${formatDate(b.tripStart)} – ${formatDate(b.tripEnd)}',
                    style: const TextStyle(
                      color: AppColors.muted,
                      fontSize: 13,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Total',
                    style: TextStyle(color: AppColors.muted, fontSize: 13),
                  ),
                  Text(
                    formatRupiah(b.total),
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
