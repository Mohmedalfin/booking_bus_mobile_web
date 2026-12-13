import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/catalog_photo.dart';
import 'bus_picker_screen.dart';

String _basisLabel(String basis) =>
    basis == 'PER_RENTAL_DAY' ? '/hari' : '/perjalanan';

/// CU-04: detail paket. Biaya tambahan diambil dari tarif armada termurah sebagai gambaran.
class PackageDetailScreen extends StatelessWidget {
  const PackageDetailScreen({super.key, required this.packageId});
  final String packageId;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Detail paket')),
      body: AsyncView<PackageDetail>(
        load: () => AppScope.of(context).api.packageDetail(packageId),
        builder: (context, detail, reload) {
          final p = detail.package;
          final cheapest = detail.busOptions.isEmpty
              ? null
              : (detail.busOptions.toList()..sort(
                      (a, b) => num.parse(
                        a.dailyRate,
                      ).compareTo(num.parse(b.dailyRate)),
                    ))
                    .first;
          return Column(
            children: [
              Expanded(
                child: RefreshIndicator(
                  onRefresh: reload,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      CatalogPhoto(
                        photoKey: p.photoKey,
                        height: 200,
                        radius: 16,
                      ),
                      const SizedBox(height: 14),
                      Text(
                        p.name,
                        style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        'Kategori ${detail.categoryName}',
                        style: const TextStyle(color: AppColors.muted),
                      ),
                      if (p.description != null) ...[
                        const SizedBox(height: 12),
                        Text(
                          p.description!,
                          style: const TextStyle(
                            color: AppColors.muted,
                            height: 1.5,
                          ),
                        ),
                      ],
                      const SizedBox(height: 8),
                      Text(
                        'Rute: ${p.routeScope}',
                        style: const TextStyle(color: AppColors.muted),
                      ),
                      const SizedBox(height: 14),
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Biaya',
                                style: TextStyle(
                                  color: AppColors.gold,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 10),
                              if (p.startingDailyRate != null)
                                _Line(
                                  'Tarif dasar mulai dari',
                                  '${formatRupiah(p.startingDailyRate!)} /hari',
                                ),
                              if (cheapest != null)
                                for (final f in cheapest.fees)
                                  _Line(
                                    f.mandatory
                                        ? f.name
                                        : '${f.name} (opsional)',
                                    '${formatRupiah(f.amount)} ${_basisLabel(f.basis)}',
                                  ),
                              const SizedBox(height: 8),
                              const Text(
                                'Tarif akhir bergantung bus dan jumlah hari. Total dihitung server saat ringkasan.',
                                style: TextStyle(
                                  color: AppColors.muted,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      if (p.inclusions.isNotEmpty) ...[
                        const SizedBox(height: 14),
                        const Text(
                          'Termasuk',
                          style: TextStyle(
                            color: AppColors.gold,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 6),
                        for (final i in p.inclusions) Text('• $i'),
                      ],
                    ],
                  ),
                ),
              ),
              Container(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                decoration: const BoxDecoration(
                  border: Border(top: BorderSide(color: AppColors.border)),
                ),
                child: SafeArea(
                  top: false,
                  child: SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: detail.busOptions.isEmpty
                          ? null
                          : () => Navigator.of(context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => BusPickerScreen(detail: detail),
                              ),
                            ),
                      child: Text(
                        detail.busOptions.isEmpty
                            ? 'Belum ada armada'
                            : 'Pilih Bus',
                      ),
                    ),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Flexible(
          child: Text(label, style: const TextStyle(color: AppColors.muted)),
        ),
        const SizedBox(width: 12),
        Text(value),
      ],
    ),
  );
}
