import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/catalog_photo.dart';
import '../booking/trip_dates_screen.dart';

/// Detail paket. Harga paket per orang; tarif bus dihitung setelah tanggal dan bus dipilih.
class PackageDetailScreen extends StatelessWidget {
  const PackageDetailScreen({super.key, required this.packageId});
  final String packageId;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Detail paket')),
      body: AsyncView<TravelPackage>(
        load: () => AppScope.of(context).api.packageDetail(packageId),
        builder: (context, p, reload) => Column(
          children: [
            Expanded(
              child: RefreshIndicator(
                onRefresh: reload,
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    CatalogPhoto(photoKey: p.fotoKey, height: 200, radius: 16),
                    const SizedBox(height: 14),
                    Text(
                      p.nama,
                      style: Theme.of(context).textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Kategori ${p.kategori}',
                      style: const TextStyle(color: AppColors.muted),
                    ),
                    if (p.deskripsi.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Text(
                        p.deskripsi,
                        style: const TextStyle(
                          color: AppColors.muted,
                          height: 1.5,
                        ),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Text(
                      'Rute: ${p.rute}',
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
                            _Line(
                              'Harga paket',
                              '${formatRupiah(p.hargaPaket)} /orang',
                            ),
                            _Line('Durasi saran', '${p.durasiHari} hari'),
                            const SizedBox(height: 8),
                            const Text(
                              'Total = harga paket × jumlah peserta + tarif bus × jumlah hari. '
                              'Tarif bus tergantung bus yang Anda pilih.',
                              style: TextStyle(
                                color: AppColors.muted,
                                fontSize: 12,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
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
                    onPressed: () => Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => TripDatesScreen(package: p),
                      ),
                    ),
                    child: const Text('Pilih Tanggal'),
                  ),
                ),
              ),
            ),
          ],
        ),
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
