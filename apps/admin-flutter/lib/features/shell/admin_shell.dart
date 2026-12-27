import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/theme.dart';
import '../bookings/bookings_screen.dart';
import '../calendar/calendar_screen.dart';
import '../catalog/buses_screen.dart';
import '../catalog/packages_screen.dart';
import '../customers/customers_screen.dart';
import '../dashboard/dashboard_screen.dart';
import '../maintenance/maintenance_screen.dart';
import '../payments/payments_screen.dart';
import '../profile/profile_screen.dart';
import '../reports/reports_screen.dart';
import '../settings/payment_settings_screen.dart';

class _Section {
  const _Section(this.label, this.icon, this.builder);
  final String label;
  final IconData icon;
  final Widget Function(Profile profile) builder;
}

/// Navigasi admin: sidebar kiri, isi di kanan (AD-xx).
class AdminShell extends StatefulWidget {
  const AdminShell({super.key, required this.profile});
  final Profile profile;

  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> {
  int _index = 0;

  static final _bookingSection = _Section(
    'Booking',
    Icons.receipt_long_outlined,
    (_) => const BookingsScreen(),
  );
  static final _paymentSection = _Section(
    'Verifikasi Pembayaran',
    Icons.fact_check_outlined,
    (_) => const PaymentsScreen(),
  );

  late final _sections = <_Section>[
    _Section(
      'Dashboard',
      Icons.dashboard_outlined,
      (_) => DashboardScreen(
        onViewBookings: () => _select(_bookingSection),
        onReviewPayments: () => _select(_paymentSection),
      ),
    ),
    _bookingSection,
    _paymentSection,
    _Section('Bus', Icons.directions_bus_outlined, (_) => const BusesScreen()),
    _Section('Paket', Icons.map_outlined, (_) => const PackagesScreen()),
    _Section('Customer', Icons.people_outline, (_) => const CustomersScreen()),
    _Section(
      'Kalender',
      Icons.calendar_month_outlined,
      (_) => const CalendarScreen(),
    ),
    _Section(
      'Maintenance',
      Icons.build_outlined,
      (_) => const MaintenanceScreen(),
    ),
    _Section('Laporan', Icons.summarize_outlined, (_) => const ReportsScreen()),
    _Section(
      'Info Pembayaran',
      Icons.account_balance_outlined,
      (_) => const PaymentSettingsScreen(),
    ),
    _Section('Profil', Icons.person_outline, (p) => ProfileScreen(profile: p)),
  ];

  void _select(_Section section) =>
      setState(() => _index = _sections.indexOf(section));

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Row(
        children: [
          Container(
            width: 232,
            color: AppColors.surface,
            child: SafeArea(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Padding(
                    padding: EdgeInsets.fromLTRB(20, 22, 20, 18),
                    child: Row(
                      children: [
                        Icon(Icons.directions_bus, color: AppColors.gold),
                        SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            'Mahendra Admin',
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: ListView(
                      padding: const EdgeInsets.symmetric(horizontal: 10),
                      children: [
                        for (var i = 0; i < _sections.length; i++)
                          _NavItem(
                            section: _sections[i],
                            selected: i == _index,
                            onTap: () => _select(_sections[i]),
                          ),
                      ],
                    ),
                  ),
                  const Divider(),
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          widget.profile.nama,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        Text(
                          widget.profile.email,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: AppColors.muted,
                            fontSize: 12,
                          ),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton.icon(
                          onPressed: AppScope.of(context).auth.signOut,
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(40),
                            foregroundColor: AppColors.danger,
                            side: const BorderSide(color: AppColors.danger),
                          ),
                          icon: const Icon(Icons.logout, size: 18),
                          label: const Text('Keluar'),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          // Setiap menu dibuat ulang saat dipilih agar data selalu segar.
          Expanded(
            child: KeyedSubtree(
              key: ValueKey(_index),
              child: _sections[_index].builder(widget.profile),
            ),
          ),
        ],
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem({
    required this.section,
    required this.selected,
    required this.onTap,
  });
  final _Section section;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 2),
    child: Semantics(
      container: true,
      button: true,
      selected: selected,
      label: section.label,
      onTap: onTap,
      child: ExcludeSemantics(
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: onTap,
          child: Ink(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
            decoration: BoxDecoration(
              color: selected
                  ? AppColors.gold.withValues(alpha: 0.14)
                  : Colors.transparent,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Row(
              children: [
                Icon(
                  section.icon,
                  size: 20,
                  color: selected ? AppColors.gold : AppColors.muted,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    section.label,
                    style: TextStyle(
                      color: selected ? AppColors.gold : AppColors.text,
                      fontWeight: selected ? FontWeight.w700 : FontWeight.w400,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
