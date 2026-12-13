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
        padding: const EdgeInsets.all(16),
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: BoxDecoration(
              color: const Color(0xFF1F1A0A),
              borderRadius: BorderRadius.circular(14),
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
                const SizedBox(height: 2),
                Text(
                  detail.package.name,
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
              ],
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

  @override
  Widget build(BuildContext context) {
    final bus = option.bus;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                CatalogPhoto(photoKey: bus.photoKey, width: 140, height: 104),
                const SizedBox(width: 12),
                Expanded(
                  child: Semantics(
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
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Kapasitas: ${bus.capacity} Seat',
                            style: const TextStyle(
                              color: AppColors.muted,
                              fontSize: 13,
                            ),
                          ),
                          Text(
                            [bus.type, ...bus.facilities.take(3)].join(' · '),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              color: AppColors.muted,
                              fontSize: 13,
                            ),
                          ),
                          const SizedBox(height: 4),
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
                ),
              ],
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        BookingFormScreen(package: package, option: option),
                  ),
                ),
                child: const Text('Pilih Bus'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
