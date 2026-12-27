import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/admin_table.dart';
import '../../core/ui/admin_list_header.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';
import 'payment_review.dart';

const _filters = <(String label, String? status)>[
  ('Menunggu', 'Menunggu'),
  ('Diterima', 'Diterima'),
  ('Ditolak', 'Ditolak'),
  ('Semua', null),
];

/// Antrean verifikasi bukti pembayaran (F-06 sisi admin).
class PaymentsScreen extends StatefulWidget {
  const PaymentsScreen({super.key});

  @override
  State<PaymentsScreen> createState() => _PaymentsScreenState();
}

class _PaymentsScreenState extends State<PaymentsScreen> {
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<List<AdminPayment>> _loadPayments() async {
    final entries = <AdminPayment>[];
    String? cursor;
    final status = _filters[_filter].$2;
    final api = AppScope.of(context).api;
    do {
      final page = await api.payments(status: status, cursor: cursor);
      entries.addAll(page.items);
      cursor = page.nextCursor;
    } while (cursor != null);
    return entries;
  }

  int _filter = 0;
  int _generation = 0;

  Future<void> _open(AdminPayment entry) async {
    final changed = await showPaymentReview(
      context,
      payment: entry.payment,
      kodeBooking: entry.kodeBooking,
      namaCustomer: entry.namaCustomer,
    );
    if (changed == true && mounted) setState(() => _generation++);
  }

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Verifikasi Pembayaran',
      actions: [
        IconButton(
          tooltip: 'Muat ulang',
          onPressed: () => setState(() => _generation++),
          icon: const Icon(Icons.refresh),
        ),
      ],
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 4,
            children: [
              for (var i = 0; i < _filters.length; i++)
                ChoiceChip(
                  label: Text(_filters[i].$1),
                  selected: _filter == i,
                  showCheckmark: false,
                  selectedColor: AppColors.gold.withValues(alpha: 0.13),
                  side: BorderSide(
                    color: _filter == i
                        ? AppColors.gold.withValues(alpha: 0.55)
                        : AppColors.border,
                  ),
                  labelStyle: TextStyle(
                    color: _filter == i ? AppColors.gold : AppColors.text,
                  ),
                  onSelected: (_) => setState(() {
                    _filter = i;
                    _generation++;
                  }),
                ),
            ],
          ),
          const SizedBox(height: 14),
          Expanded(
            child: AsyncView<List<AdminPayment>>(
              key: ValueKey('$_filter-$_generation'),
              refreshInterval: pollInterval,
              load: _loadPayments,
              builder: (context, entries, _) {
                final query = _search.text.trim().toLowerCase();
                final shown = entries
                    .where(
                      (entry) =>
                          entry.kodeBooking.toLowerCase().contains(query) ||
                          entry.namaCustomer.toLowerCase().contains(query),
                    )
                    .toList();
                return ListView(
                  padding: const EdgeInsets.only(bottom: 24),
                  children: [
                    Card(
                      clipBehavior: Clip.antiAlias,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          AdminListHeader(
                            title: 'Daftar bukti pembayaran',
                            count: shown.length == entries.length
                                ? '${entries.length} bukti'
                                : '${shown.length} dari ${entries.length} bukti',
                            searchLabel: 'Cari pembayaran',
                            searchHint: 'Kode booking atau nama customer',
                            controller: _search,
                            onSearch: (_) => setState(() {}),
                          ),
                          const Divider(),
                          if (shown.isEmpty)
                            Padding(
                              padding: const EdgeInsets.all(28),
                              child: Text(
                                query.isEmpty
                                    ? 'Tidak ada bukti pada filter ini.'
                                    : 'Tidak ada pembayaran yang cocok.',
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: AppColors.muted),
                              ),
                            )
                          else
                            AdminTable(
                              minWidth: 780,
                              columns: const [
                                DataColumn(
                                  label: Flexible(
                                    child: Text('Booking', softWrap: true),
                                  ),
                                  columnWidth: FlexColumnWidth(1.7),
                                ),
                                DataColumn(
                                  label: Flexible(
                                    child: Text('Pembayaran', softWrap: true),
                                  ),
                                  columnWidth: FlexColumnWidth(1.3),
                                ),
                                DataColumn(
                                  label: Flexible(
                                    child: Text('Nominal', softWrap: true),
                                  ),
                                  columnWidth: FlexColumnWidth(1.2),
                                  numeric: true,
                                ),
                                DataColumn(
                                  label: Flexible(
                                    child: Text('Diunggah', softWrap: true),
                                  ),
                                  columnWidth: FlexColumnWidth(1.45),
                                ),
                                DataColumn(
                                  label: Flexible(
                                    child: Text('Status', softWrap: true),
                                  ),
                                  columnWidth: FlexColumnWidth(1.05),
                                ),
                                DataColumn(
                                  label: Flexible(
                                    child: Text('Aksi', softWrap: true),
                                  ),
                                  columnWidth: FixedColumnWidth(100),
                                ),
                              ],
                              rows: [for (final entry in shown) _row(entry)],
                            ),
                        ],
                      ),
                    ),
                  ],
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  DataRow _row(AdminPayment entry) {
    final payment = entry.payment;
    return DataRow(
      key: ValueKey(entry.id),
      onSelectChanged: (_) => _open(entry),
      cells: [
        DataCell(_PaymentCell(entry.kodeBooking, entry.namaCustomer)),
        DataCell(
          _PaymentCell(
            payment.jenis == 'DP' ? 'DP' : 'Pelunasan',
            payment.metode,
          ),
        ),
        DataCell(
          Text(
            formatRupiah(payment.nominal),
            textAlign: TextAlign.right,
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
        ),
        DataCell(Text(formatDateTime(payment.dibuatPada))),
        DataCell(StatusChip(payment.status)),
        DataCell(
          TextButton(
            onPressed: () => _open(entry),
            style: TextButton.styleFrom(
              foregroundColor: payment.menunggu
                  ? AppColors.gold
                  : AppColors.muted,
              padding: const EdgeInsets.symmetric(horizontal: 6),
            ),
            child: Text(
              payment.menunggu ? 'Tinjau' : 'Lihat',
              textAlign: TextAlign.center,
            ),
          ),
        ),
      ],
    );
  }
}

class _PaymentCell extends StatelessWidget {
  const _PaymentCell(this.title, this.subtitle);

  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 10),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
        const SizedBox(height: 3),
        Text(
          subtitle,
          style: const TextStyle(color: AppColors.muted, fontSize: 13),
        ),
      ],
    ),
  );
}
