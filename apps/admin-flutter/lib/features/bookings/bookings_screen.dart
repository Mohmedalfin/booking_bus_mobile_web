import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';
import 'booking_detail.dart';

/// Kelola Booking: statistik per status, pencarian (kode/nama), tabel data.
class BookingsScreen extends StatefulWidget {
  const BookingsScreen({super.key});

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> {
  static const _maxPages = 10; // 500 booking per muat; skala satu PO.
  int _generation = 0;
  String _query = '';
  String? _status;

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

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Kelola Booking',
      subtitle: 'Pantau seluruh pemesanan customer.',
      actions: [
        IconButton(
          tooltip: 'Muat ulang',
          onPressed: () => setState(() => _generation++),
          icon: const Icon(Icons.refresh),
        ),
      ],
      child: AsyncView<List<AdminBooking>>(
        key: ValueKey(_generation),
        load: _loadAll,
        builder: (context, all, reload) {
          int count(String s) => all.where((b) => b.booking.status == s).length;
          final q = _query.trim().toLowerCase();
          final shown = all.where((b) {
            if (_status != null && b.booking.status != _status) return false;
            return q.isEmpty ||
                b.booking.kodeBooking.toLowerCase().contains(q) ||
                b.namaCustomer.toLowerCase().contains(q);
          }).toList();
          return ListView(
            children: [
              LayoutBuilder(
                builder: (context, c) => GridView(
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: c.maxWidth > 1100
                        ? 5
                        : (c.maxWidth > 700 ? 3 : 2),
                    mainAxisSpacing: 14,
                    crossAxisSpacing: 14,
                    mainAxisExtent: 96,
                  ),
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  children: [
                    StatCard(label: 'Total Booking', value: '${all.length}'),
                    StatCard(label: 'Pending', value: '${count('Pending')}'),
                    StatCard(
                      label: 'DP Dibayar',
                      value: '${count('DP Dibayar')}',
                      accent: AppColors.info,
                    ),
                    StatCard(
                      label: 'Lunas',
                      value: '${count('Lunas')}',
                      accent: AppColors.success,
                    ),
                    StatCard(
                      label: 'Selesai',
                      value: '${count('Selesai')}',
                      accent: AppColors.muted,
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 18),
              Row(
                children: [
                  SizedBox(
                    width: 360,
                    child: TextField(
                      onChanged: (v) => setState(() => _query = v),
                      decoration: const InputDecoration(
                        labelText: 'Cari booking',
                        hintText: 'Kode booking atau nama customer',
                        prefixIcon: Icon(Icons.search),
                      ),
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        ChoiceChip(
                          label: const Text('Semua'),
                          selected: _status == null,
                          onSelected: (_) => setState(() => _status = null),
                        ),
                        for (final s in bookingStatuses)
                          ChoiceChip(
                            label: Text(s),
                            selected: _status == s,
                            onSelected: (_) => setState(() => _status = s),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              DataCard(
                columns: const [
                  'Kode',
                  'Customer',
                  'Paket',
                  'Bus',
                  'Berangkat',
                  'Total',
                  'Status',
                ],
                empty: 'Tidak ada booking yang cocok.',
                rows: [
                  for (final b in shown)
                    DataRow(
                      onSelectChanged: (_) async {
                        final changed = await showBookingDetail(
                          context,
                          bookingId: b.booking.id,
                        );
                        if (changed == true && mounted) {
                          setState(() => _generation++);
                        }
                      },
                      cells: [
                        DataCell(Text(b.booking.kodeBooking)),
                        DataCell(Text(b.namaCustomer)),
                        DataCell(
                          ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 220),
                            child: Text(
                              b.booking.namaPaket,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                        DataCell(Text(b.booking.namaBus)),
                        DataCell(Text(formatDay(b.booking.tanggalBerangkat))),
                        DataCell(Text(formatRupiah(b.booking.totalHarga))),
                        DataCell(StatusChip(b.booking.status)),
                      ],
                    ),
                ],
              ),
              const SizedBox(height: 24),
            ],
          );
        },
      ),
    );
  }
}
