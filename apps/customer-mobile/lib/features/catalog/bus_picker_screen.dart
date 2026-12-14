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
                      package.nama,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    Text(
                      '${formatDayRange(search.tanggalBerangkat, search.tanggalPulang)} · ${availability.jumlahHari} hari · ${search.jumlahPeserta} peserta',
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
          if (availability.buses.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: Center(
                child: Text(
                  'Tidak ada bus yang tersedia untuk tanggal dan jumlah peserta ini. '
                  'Ubah tanggal atau jumlah peserta.',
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
    final facilities = [bus.kelas, ...bus.fasilitas.take(3)].join(' • ');
    final total = option.rincianHarga.totalHarga;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(10),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            CatalogPhoto(photoKey: bus.fotoKey, width: 96, height: 132),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    container: true,
                    label:
                        '${bus.nama}, kapasitas ${bus.kapasitas} seat, ${formatRupiah(bus.tarifPerhari)} per hari, total ${formatRupiah(total)}',
                    child: ExcludeSemantics(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            bus.nama,
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Text(
                            'Kapasitas: ${bus.kapasitas} Seat',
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
                                  text: formatRupiah(total),
                                  style: const TextStyle(
                                    color: AppColors.gold,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                TextSpan(
                                  text:
                                      ' total (bus ${formatRupiah(bus.tarifPerhari)}/hari)',
                                  style: const TextStyle(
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
