import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/theme.dart';
import '../../core/ui/catalog_photo.dart';
import '../booking/booking_form_screen.dart';

/// CU-05: pilih armada untuk paket; ketersediaan tanggal dicek server saat ringkasan.
class BusPickerScreen extends StatelessWidget {
  const BusPickerScreen({super.key, required this.detail});
  final PackageDetail detail;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Pilih Bus')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        children: [
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 300),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: const Color(0xFF1F1A0A),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFF5A4710)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Paket dipilih',
                      style: TextStyle(
                        color: AppColors.gold,
                        fontWeight: FontWeight.w700,
                        fontSize: 12,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      detail.package.name,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    if (detail.package.startingDailyRate != null)
                      Text(
                        'Tarif bus mulai ${formatRupiah(detail.package.startingDailyRate!)} /hari',
                        style: const TextStyle(
                          color: AppColors.muted,
                          fontSize: 12,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          for (final option in detail.busOptions)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _BusCard(package: detail.package, option: option),
            ),
        ],
      ),
    );
  }
}

class _BusCard extends StatelessWidget {
  const _BusCard({required this.package, required this.option});
  final TravelPackage package;
  final BusOption option;

  void _choose(BuildContext context) => Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => BookingFormScreen(package: package, option: option),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final bus = option.bus;
    final facilities = [bus.type, ...bus.facilities.take(3)].join(' • ');
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            CatalogPhoto(photoKey: bus.photoKey, width: 96, height: 132),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    container: true,
                    label:
                        '${bus.name}, kapasitas ${bus.capacity} seat, ${formatRupiah(option.dailyRate)} per hari',
                    child: ExcludeSemantics(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            bus.name,
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Kapasitas: ${bus.capacity} Seat',
                            style: const TextStyle(
                              color: AppColors.muted,
                              fontSize: 13,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Fasilitas: $facilities',
                            style: const TextStyle(
                              color: AppColors.muted,
                              fontSize: 13,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text.rich(
                            TextSpan(
                              children: [
                                TextSpan(
                                  text: formatRupiah(option.dailyRate),
                                  style: const TextStyle(
                                    color: AppColors.gold,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                const TextSpan(
                                  text: ' /hari',
                                  style: TextStyle(
                                    color: AppColors.muted,
                                    fontSize: 12,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 10),
                  FilledButton(
                    onPressed: () => _choose(context),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(96, 40),
                      padding: const EdgeInsets.symmetric(horizontal: 18),
                    ),
                    child: const Text('Pilih Bus'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
