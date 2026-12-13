import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../bookings/bookings_screen.dart';
import '../calendar/calendar_screen.dart';
import '../dashboard/dashboard_screen.dart';
import '../catalog/catalog_screen.dart';
import '../settings/settings_screen.dart';
import '../fleet/fleet_screen.dart';
import '../payments/payments_screen.dart';
import '../reconciliation/reconciliation_screen.dart';
import '../reports/reports_screen.dart';

class _Section {
  const _Section(this.label, this.icon, this.builder);
  final String label;
  final IconData icon;
  final Widget Function() builder;
}

/// Navigasi admin (AD-01..): dashboard, verifikasi pembayaran, pesanan, kalender, armada, laporan.
class AdminShell extends StatefulWidget {
  const AdminShell({super.key, required this.profile});
  final Profile profile;

  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> {
  int _index = 0;

  static final _sections = <_Section>[
    _Section('Dashboard', Icons.dashboard_outlined, DashboardScreen.new),
    _Section('Verifikasi bayar', Icons.fact_check_outlined, PaymentsScreen.new),
    _Section('Pesanan', Icons.receipt_long_outlined, BookingsScreen.new),
    _Section('Kalender', Icons.calendar_month_outlined, CalendarScreen.new),
    _Section('Armada', Icons.directions_bus_outlined, FleetScreen.new),
    _Section('Katalog', Icons.map_outlined, CatalogScreen.new),
    _Section('Rekonsiliasi', Icons.balance_outlined, ReconciliationScreen.new),
    _Section('Laporan', Icons.summarize_outlined, ReportsScreen.new),
    _Section('Pengaturan', Icons.settings_outlined, SettingsScreen.new),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Row(
        children: [
          NavigationRail(
            selectedIndex: _index,
            labelType: NavigationRailLabelType.all,
            onDestinationSelected: (i) => setState(() => _index = i),
            leading: Padding(
              padding: const EdgeInsets.symmetric(vertical: 12),
              child: Text(
                'Mahendra\nAdmin',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.titleSmall,
              ),
            ),
            trailing: Expanded(
              child: Align(
                alignment: Alignment.bottomCenter,
                child: Padding(
                  padding: const EdgeInsets.only(bottom: 16),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(
                        widget.profile.name,
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                      TextButton(
                        onPressed: AppScope.of(context).auth.signOut,
                        child: const Text('Keluar'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            destinations: [
              for (final s in _sections)
                NavigationRailDestination(
                  icon: Icon(s.icon),
                  label: Text(s.label),
                ),
            ],
          ),
          const VerticalDivider(width: 1),
          // Setiap menu dibuat ulang saat dipilih agar data selalu segar.
          Expanded(
            child: KeyedSubtree(
              key: ValueKey(_index),
              child: _sections[_index].builder(),
            ),
          ),
        ],
      ),
    );
  }
}
