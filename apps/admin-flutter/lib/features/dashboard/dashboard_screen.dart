import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';

class DashboardScreen extends StatelessWidget {
  const DashboardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return AsyncView<Dashboard>(
      load: () => AppScope.of(context).api.dashboard(),
      builder: (context, d, reload) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Dashboard',
                    style: Theme.of(context).textTheme.headlineSmall,
                  ),
                ),
                Text(
                  'Per ${formatDateTime(d.asOf)}',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                IconButton(
                  tooltip: 'Muat ulang',
                  onPressed: reload,
                  icon: const Icon(Icons.refresh),
                ),
              ],
            ),
            const SizedBox(height: 16),
            Wrap(
              spacing: 12,
              runSpacing: 12,
              children: [
                _Kpi('Pesanan', '${d.bookingsTotal}'),
                _Kpi('Customer', '${d.customers}'),
                _Kpi(
                  'Armada operasional',
                  '${d.fleetOperational}/${d.fleetTotal}',
                ),
                _Kpi(
                  'Paket terbit',
                  '${d.packagesPublished}/${d.packagesTotal}',
                ),
                _Kpi('Dana terverifikasi', formatRupiah(d.receivedVerified)),
                _Kpi('Dana bersih', formatRupiah(d.netReceived)),
                _Kpi(
                  'Belum dialokasikan',
                  formatRupiah(d.unallocatedReceipts),
                  warn: d.unallocatedReceipts != '0',
                ),
                _Kpi(
                  'Sisa tagihan (terkonfirmasi)',
                  formatRupiah(d.outstandingConfirmed),
                ),
                _Kpi(
                  'Kasus rekonsiliasi terbuka',
                  '${d.openReconciliationCases}',
                  warn: d.openReconciliationCases > 0,
                ),
              ],
            ),
            const SizedBox(height: 24),
            Text(
              'Pesanan per status',
              style: Theme.of(context).textTheme.titleMedium,
            ),
            const SizedBox(height: 8),
            for (final e in bookingStatusLabels.entries)
              Text('${e.value}: ${d.byStatus[e.key] ?? 0}'),
            if (d.awaitingDpLapsed > 0) ...[
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      '${d.awaitingDpLapsed} hold DP sudah lewat batas dan belum dilepas.',
                    ),
                  ),
                  OutlinedButton(
                    onPressed: () async {
                      try {
                        await AppScope.of(context).api.expireHolds();
                        if (context.mounted) {
                          showInfo(context, 'Hold kedaluwarsa dilepas.');
                        }
                        await reload();
                      } catch (e) {
                        if (context.mounted) showError(context, e);
                      }
                    },
                    child: const Text('Lepas sekarang'),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _Kpi extends StatelessWidget {
  const _Kpi(this.label, this.value, {this.warn = false});
  final String label;
  final String value;
  final bool warn;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      width: 220,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        border: Border.all(color: warn ? scheme.error : scheme.outlineVariant),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 4),
          Text(
            value,
            style: Theme.of(
              context,
            ).textTheme.titleLarge?.copyWith(color: warn ? scheme.error : null),
          ),
        ],
      ),
    );
  }
}
