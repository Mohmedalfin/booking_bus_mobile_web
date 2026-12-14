import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';

/// Dashboard: kartu statistik operasional (total booking, customer, armada aktif, paket aktif).
class DashboardScreen extends StatelessWidget {
  const DashboardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Dashboard',
      subtitle: 'Ringkasan operasional PO Mahendra Jaya Gemilang',
      child: AsyncView<Dashboard>(
        load: () => AppScope.of(context).api.dashboard(),
        builder: (context, d, reload) => RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            children: [
              LayoutBuilder(
                builder: (context, c) {
                  final cols = c.maxWidth > 900 ? 4 : 2;
                  return GridView(
                    gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: cols,
                      mainAxisSpacing: 14,
                      crossAxisSpacing: 14,
                      mainAxisExtent: 96,
                    ),
                    shrinkWrap: true,
                    physics: const NeverScrollableScrollPhysics(),
                    children: [
                      StatCard(
                        label: 'Total Booking',
                        value: '${d.totalBooking}',
                        icon: Icons.receipt_long_outlined,
                      ),
                      StatCard(
                        label: 'Customer Terdaftar',
                        value: '${d.totalCustomer}',
                        icon: Icons.people_outline,
                        accent: AppColors.info,
                      ),
                      StatCard(
                        label: 'Armada Aktif',
                        value: '${d.totalArmada}',
                        icon: Icons.directions_bus_outlined,
                        accent: AppColors.success,
                      ),
                      StatCard(
                        label: 'Paket Aktif',
                        value: '${d.totalPaket}',
                        icon: Icons.map_outlined,
                      ),
                    ],
                  );
                },
              ),
              const SizedBox(height: 18),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Status Booking',
                        style: TextStyle(
                          color: AppColors.gold,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 28,
                        runSpacing: 12,
                        children: [
                          for (final e in d.bookingPerStatus.entries)
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                StatusChip(e.key),
                                const SizedBox(width: 8),
                                Text(
                                  '${e.value}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                    fontSize: 18,
                                  ),
                                ),
                              ],
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 14),
              Card(
                child: ListTile(
                  leading: Icon(
                    Icons.fact_check_outlined,
                    color: d.pembayaranMenunggu > 0
                        ? AppColors.gold
                        : AppColors.muted,
                  ),
                  title: Text(
                    d.pembayaranMenunggu > 0
                        ? '${d.pembayaranMenunggu} bukti pembayaran menunggu verifikasi'
                        : 'Tidak ada bukti pembayaran yang menunggu verifikasi',
                  ),
                  subtitle: const Text(
                    'Buka menu Verifikasi Pembayaran untuk meninjau.',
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
