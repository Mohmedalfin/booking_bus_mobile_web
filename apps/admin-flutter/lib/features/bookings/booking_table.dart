import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/admin_table.dart';
import '../../core/ui/widgets.dart';

class BookingTable extends StatelessWidget {
  const BookingTable({
    super.key,
    required this.bookings,
    required this.onOpen,
    this.showTotal = true,
  });

  final List<AdminBooking> bookings;
  final ValueChanged<AdminBooking> onOpen;
  final bool showTotal;

  @override
  Widget build(BuildContext context) => AdminTable(
    minWidth: showTotal ? 860 : 720,
    columns: [
      const DataColumn(
        label: Flexible(child: Text('Kode', softWrap: true)),
        columnWidth: FlexColumnWidth(1.05),
      ),
      const DataColumn(
        label: Flexible(child: Text('Customer', softWrap: true)),
        columnWidth: FlexColumnWidth(1.15),
      ),
      const DataColumn(
        label: Flexible(child: Text('Perjalanan', softWrap: true)),
        columnWidth: FlexColumnWidth(1.85),
      ),
      const DataColumn(
        label: Flexible(child: Text('Berangkat', softWrap: true)),
        columnWidth: FlexColumnWidth(1.08),
      ),
      if (showTotal)
        const DataColumn(
          label: Flexible(child: Text('Total', softWrap: true)),
          columnWidth: FlexColumnWidth(1.22),
          numeric: true,
        ),
      const DataColumn(
        label: Flexible(child: Text('Status', softWrap: true)),
        columnWidth: FlexColumnWidth(1.05),
      ),
      const DataColumn(
        label: SizedBox.shrink(),
        columnWidth: FixedColumnWidth(72),
      ),
    ],
    rows: [for (final booking in bookings) _row(booking)],
  );

  DataRow _row(AdminBooking entry) {
    final booking = entry.booking;
    void open() => onOpen(entry);
    return DataRow(
      key: ValueKey(booking.id),
      onSelectChanged: (_) => open(),
      cells: [
        DataCell(
          Text(
            booking.kodeBooking,
            style: const TextStyle(fontWeight: FontWeight.w700),
          ),
        ),
        DataCell(
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Text(entry.namaCustomer),
          ),
        ),
        DataCell(
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  booking.namaPaket,
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
                const SizedBox(height: 3),
                Text(
                  booking.namaBus,
                  style: const TextStyle(color: AppColors.muted, fontSize: 13),
                ),
              ],
            ),
          ),
        ),
        DataCell(Text(formatDay(booking.tanggalBerangkat))),
        if (showTotal)
          DataCell(
            Text(
              formatRupiah(booking.totalHarga),
              textAlign: TextAlign.right,
              style: const TextStyle(fontWeight: FontWeight.w600),
            ),
          ),
        DataCell(StatusChip(booking.status)),
        DataCell(
          IconButton(
            tooltip: 'Buka detail ${booking.kodeBooking}',
            icon: const Icon(Icons.chevron_right, color: AppColors.muted),
            onPressed: open,
          ),
        ),
      ],
    );
  }
}
