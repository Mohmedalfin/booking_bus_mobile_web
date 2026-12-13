import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/ui/async_view.dart';
import '../booking/booking_form_screen.dart';

/// CU-04/05: detail paket dan pilihan armada (tarif per bus per hari kalender).
class PackageDetailScreen extends StatelessWidget {
  const PackageDetailScreen({super.key, required this.packageId});
  final String packageId;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Detail paket')),
      body: AsyncView<PackageDetail>(
        load: () => AppScope.of(context).api.packageDetail(packageId),
        builder: (context, detail, reload) => RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(
                detail.package.name,
                style: Theme.of(context).textTheme.titleLarge,
              ),
              Text(
                detail.categoryName,
                style: Theme.of(context).textTheme.bodySmall,
              ),
              if (detail.package.description != null) ...[
                const SizedBox(height: 8),
                Text(detail.package.description!),
              ],
              const SizedBox(height: 8),
              Text('Rute: ${detail.package.routeScope}'),
              if (detail.package.inclusions.isNotEmpty) ...[
                const SizedBox(height: 12),
                Text('Termasuk', style: Theme.of(context).textTheme.titleSmall),
                for (final i in detail.package.inclusions) Text('• $i'),
              ],
              const SizedBox(height: 16),
              Text(
                'Pilih armada',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              if (detail.busOptions.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Text('Belum ada armada untuk paket ini.'),
                ),
              for (final option in detail.busOptions)
                Card(
                  margin: const EdgeInsets.only(top: 8),
                  child: ListTile(
                    title: Text('${option.bus.name} · ${option.bus.type}'),
                    subtitle: Text(
                      [
                        'Kapasitas ${option.bus.capacity} penumpang',
                        if (option.bus.facilities.isNotEmpty)
                          option.bus.facilities.join(', '),
                        '${formatRupiah(option.dailyRate)} / hari',
                      ].join('\n'),
                    ),
                    isThreeLine: true,
                    trailing: FilledButton(
                      onPressed: () => Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => BookingFormScreen(
                            package: detail.package,
                            option: option,
                          ),
                        ),
                      ),
                      child: const Text('Pesan'),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
