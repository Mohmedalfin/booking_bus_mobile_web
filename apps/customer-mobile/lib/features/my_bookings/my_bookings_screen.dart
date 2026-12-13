import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/status_chip.dart';
import 'booking_detail_screen.dart';

/// CU-06: riwayat pesanan milik sendiri.
class MyBookingsScreen extends StatelessWidget {
  const MyBookingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return AsyncView<ListPage<Booking>>(
      load: () => AppScope.of(context).api.bookings(),
      isEmpty: (p) => p.items.isEmpty,
      emptyMessage: 'Belum ada pesanan. Pilih paket untuk mulai memesan.',
      builder: (context, page, reload) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text('Pesanan saya', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 8),
            for (final b in page.items)
              Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  contentPadding: const EdgeInsets.all(14),
                  title: Text('${b.packageName} · ${b.code}'),
                  subtitle: Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      '${formatDate(b.tripStart)} – ${formatDate(b.tripEnd)}\n${formatRupiah(b.total)}',
                    ),
                  ),
                  isThreeLine: true,
                  trailing: StatusChip(b.displayStatus),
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
      ),
    );
  }
}
