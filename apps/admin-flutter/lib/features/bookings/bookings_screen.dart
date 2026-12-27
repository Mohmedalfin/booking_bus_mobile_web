import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';
import 'booking_detail.dart';
import 'booking_table.dart';

/// Kelola Booking: statistik per status, pencarian (kode/nama), tabel data.
class BookingsScreen extends StatefulWidget {
  const BookingsScreen({super.key});

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> {
  static const _maxPages = 10; // 500 booking per muat; skala satu PO.
  final _search = TextEditingController();
  int _generation = 0;
  String? _status;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<List<AdminBooking>> _loadAll() async {
    final api = AppScope.of(context).api;
    final all = <AdminBooking>[];
    String? cursor;
    for (var i = 0; i < _maxPages; i++) {
      final page = await api.bookings(cursor: cursor);
      all.addAll(page.items);
      cursor = page.nextCursor;
      if (cursor == null) break;
    }
    return all;
  }

  Future<void> _openBooking(AdminBooking booking) async {
    final changed = await showBookingDetail(
      context,
      bookingId: booking.booking.id,
    );
    if (changed == true && mounted) setState(() => _generation++);
  }

  Widget _statusFilter(String label, int count, String? status) {
    final selected = _status == status;
    return ChoiceChip(
      selected: selected,
      onSelected: (_) => setState(() => _status = status),
      showCheckmark: false,
      selectedColor: AppColors.gold.withValues(alpha: 0.13),
      side: BorderSide(
        color: selected
            ? AppColors.gold.withValues(alpha: 0.55)
            : AppColors.border,
      ),
      label: Text.rich(
        TextSpan(
          text: '$label  ',
          style: TextStyle(color: selected ? AppColors.gold : AppColors.text),
          children: [
            TextSpan(
              text: '$count',
              style: TextStyle(
                color: selected ? AppColors.gold : AppColors.muted,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
        semanticsLabel: '$label: $count',
      ),
    );
  }

  @override
  Widget build(BuildContext context) => PageFrame(
    title: 'Kelola Booking',
    actions: [
      IconButton(
        tooltip: 'Muat ulang',
        onPressed: () => setState(() => _generation++),
        icon: const Icon(Icons.refresh),
      ),
    ],
    child: AsyncView<List<AdminBooking>>(
      key: ValueKey(_generation),
      refreshInterval: pollInterval,
      load: _loadAll,
      builder: (context, all, _) {
        final counts = <String, int>{};
        for (final booking in all) {
          counts.update(
            booking.booking.status,
            (count) => count + 1,
            ifAbsent: () => 1,
          );
        }
        final query = _search.text.trim().toLowerCase();
        final shown = all.where((booking) {
          if (_status != null && booking.booking.status != _status) {
            return false;
          }
          return query.isEmpty ||
              booking.booking.kodeBooking.toLowerCase().contains(query) ||
              booking.namaCustomer.toLowerCase().contains(query);
        }).toList();
        return ListView(
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                _statusFilter('Semua', all.length, null),
                for (final status in bookingStatuses)
                  _statusFilter(status, counts[status] ?? 0, status),
              ],
            ),
            const SizedBox(height: 12),
            Card(
              clipBehavior: Clip.antiAlias,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: LayoutBuilder(
                      builder: (context, constraints) => Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 16,
                        runSpacing: 12,
                        children: [
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text(
                                'Daftar booking',
                                style: TextStyle(
                                  fontSize: 16,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              Text(
                                shown.length == all.length
                                    ? '${all.length} booking'
                                    : '${shown.length} dari ${all.length} booking',
                                style: const TextStyle(
                                  color: AppColors.muted,
                                  fontSize: 13,
                                ),
                              ),
                            ],
                          ),
                          SizedBox(
                            width: math.min(320.0, constraints.maxWidth),
                            child: TextField(
                              controller: _search,
                              onChanged: (_) => setState(() {}),
                              decoration: const InputDecoration(
                                labelText: 'Cari booking',
                                hintText: 'Kode booking atau nama customer',
                                prefixIcon: Icon(Icons.search),
                                isDense: true,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const Divider(),
                  if (shown.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(28),
                      child: Text(
                        all.isEmpty
                            ? 'Belum ada booking.'
                            : 'Tidak ada booking yang cocok.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(color: AppColors.muted),
                      ),
                    )
                  else
                    BookingTable(bookings: shown, onOpen: _openBooking),
                ],
              ),
            ),
          ],
        );
      },
    ),
  );
}
