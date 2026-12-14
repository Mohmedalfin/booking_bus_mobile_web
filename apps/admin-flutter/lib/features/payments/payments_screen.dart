import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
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
  int _filter = 0;
  int _generation = 0;

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Verifikasi Pembayaran',
      subtitle:
          'Periksa bukti yang diunggah customer, lalu setujui atau tolak.',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            children: [
              for (var i = 0; i < _filters.length; i++)
                ChoiceChip(
                  label: Text(_filters[i].$1),
                  selected: _filter == i,
                  onSelected: (_) => setState(() {
                    _filter = i;
                    _generation++;
                  }),
                ),
            ],
          ),
          const SizedBox(height: 14),
          Expanded(
            child: AsyncView<ListPage<AdminPayment>>(
              key: ValueKey('$_filter-$_generation'),
              load: () => AppScope.of(
                context,
              ).api.payments(status: _filters[_filter].$2),
              builder: (context, page, reload) => DataCard(
                columns: const [
                  'Kode Booking',
                  'Customer',
                  'Jenis',
                  'Metode',
                  'Nominal',
                  'Diunggah',
                  'Status',
                ],
                empty: 'Tidak ada bukti pada filter ini.',
                rows: [
                  for (final p in page.items)
                    DataRow(
                      onSelectChanged: (_) async {
                        final changed = await showPaymentReview(
                          context,
                          payment: p.payment,
                          kodeBooking: p.kodeBooking,
                          namaCustomer: p.namaCustomer,
                        );
                        if (changed == true && mounted) {
                          setState(() => _generation++);
                        }
                      },
                      cells: [
                        DataCell(Text(p.kodeBooking)),
                        DataCell(Text(p.namaCustomer)),
                        DataCell(
                          Text(p.payment.jenis == 'DP' ? 'DP' : 'Pelunasan'),
                        ),
                        DataCell(Text(p.payment.metode)),
                        DataCell(Text(formatRupiah(p.payment.nominal))),
                        DataCell(Text(formatDateTime(p.payment.dibuatPada))),
                        DataCell(StatusChip(p.payment.status)),
                      ],
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
