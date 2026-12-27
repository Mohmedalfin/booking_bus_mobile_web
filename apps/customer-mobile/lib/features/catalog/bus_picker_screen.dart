import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/catalog_photo.dart';
import '../booking/booking_form_screen.dart';

/// Pilih Bus: hanya bus yang tersedia pada rentang tanggal; harga total dihitung server.
class BusPickerScreen extends StatelessWidget {
  const BusPickerScreen({
    super.key,
    required this.package,
    required this.search,
    required this.availability,
  });
  final TravelPackage package;
  final TripSearch search;
  final Availability availability;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Pilih Bus')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
        children: [
          Container(
            padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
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
                  package.nama,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${formatDayRange(search.tanggalBerangkat, search.tanggalPulang)} · ${availability.jumlahHari} hari',
                  style: const TextStyle(color: AppColors.muted, fontSize: 13),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          if (availability.buses.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(
                child: Text(
                  'Tidak ada bus yang tersedia untuk tanggal ini. '
                  'Ubah tanggal perjalanan.',
                  textAlign: TextAlign.center,
                ),
              ),
            ),
          for (final option in availability.buses)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: _BusCard(package: package, search: search, option: option),
            ),
        ],
      ),
    );
  }
}

class _BusCard extends StatelessWidget {
  const _BusCard({
    required this.package,
    required this.search,
    required this.option,
  });
  final TravelPackage package;
  final TripSearch search;
  final AvailableBus option;

  void _choose(BuildContext context) => Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) =>
          BookingFormScreen(package: package, search: search, option: option),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final bus = option.bus;
    final facilities = bus.fasilitas.take(3).join(' • ');
    final dailyRate = formatRupiah(bus.tarifPerhari);
    const specStyle = TextStyle(color: AppColors.muted, fontSize: 13);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            LayoutBuilder(
              builder: (context, constraints) {
                final photoWidth = math.min(constraints.maxWidth * 0.38, 112.0);
                return Row(
                  children: [
                    CatalogPhoto(
                      photoKey: bus.fotoKey,
                      width: photoWidth,
                      height: photoWidth * 3 / 4,
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            bus.nama,
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(bus.kelas, style: specStyle),
                          Text(
                            '${bus.kapasitas} kursi',
                            semanticsLabel: 'Kapasitas ${bus.kapasitas} kursi',
                            style: specStyle,
                          ),
                        ],
                      ),
                    ),
                  ],
                );
              },
            ),
            if (facilities.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                facilities,
                semanticsLabel: 'Fasilitas $facilities',
                style: specStyle,
              ),
            ],
            const SizedBox(height: 10),
            const Divider(),
            const SizedBox(height: 8),
            OverflowBar(
              alignment: MainAxisAlignment.spaceBetween,
              spacing: 12,
              overflowSpacing: 8,
              children: [
                Text.rich(
                  TextSpan(
                    text: dailyRate,
                    children: [TextSpan(text: ' /hari', style: specStyle)],
                  ),
                  semanticsLabel: '$dailyRate per hari',
                  style: const TextStyle(
                    color: AppColors.gold,
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                FilledButton(
                  onPressed: () => _choose(context),
                  style: const ButtonStyle(
                    visualDensity: VisualDensity.standard,
                  ),
                  child: const Text('Pilih Bus'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
