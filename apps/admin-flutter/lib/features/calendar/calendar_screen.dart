import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';
import '../bookings/booking_detail.dart';

/// Kalender Armada: satu bus per tampilan, per bulan (F-08). Sumber: dokumen `busDays`.
class CalendarScreen extends StatefulWidget {
  const CalendarScreen({super.key});

  @override
  State<CalendarScreen> createState() => _CalendarScreenState();
}

class _CalendarScreenState extends State<CalendarScreen> {
  late DateTime _month = DateTime(todayWib().year, todayWib().month);
  String? _busId;
  int _generation = 0;

  void _shift(int delta) => setState(() {
    _month = DateTime(_month.year, _month.month + delta);
  });

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Kalender Armada',
      subtitle: 'Ketersediaan harian per bus: booking dan maintenance.',
      child: AsyncView<List<Bus>>(
        load: () => AppScope.of(context).api.buses(),
        isEmpty: (b) => b.isEmpty,
        emptyMessage: 'Belum ada bus.',
        builder: (context, buses, _) {
          final busId = _busId ?? buses.first.id;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  SizedBox(
                    width: 300,
                    child: DropdownButtonFormField<String>(
                      initialValue: busId,
                      decoration: const InputDecoration(labelText: 'Bus'),
                      items: [
                        for (final b in buses)
                          DropdownMenuItem(value: b.id, child: Text(b.nama)),
                      ],
                      onChanged: (v) => setState(() => _busId = v),
                    ),
                  ),
                  const SizedBox(width: 20),
                  IconButton(
                    tooltip: 'Bulan sebelumnya',
                    onPressed: () => _shift(-1),
                    icon: const Icon(Icons.chevron_left),
                  ),
                  SizedBox(
                    width: 170,
                    child: Text(
                      formatMonth(_month),
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Bulan berikutnya',
                    onPressed: () => _shift(1),
                    icon: const Icon(Icons.chevron_right),
                  ),
                  const SizedBox(width: 12),
                  const Wrap(
                    spacing: 8,
                    children: [
                      StatusChip('Tersedia'),
                      StatusChip('Terbooking'),
                      StatusChip('Maintenance'),
                    ],
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Expanded(
                child: AsyncView<CalendarMonth>(
                  key: ValueKey('$busId-${ym(_month)}-$_generation'),
                  load: () =>
                      AppScope.of(context).api.calendar(busId, ym(_month)),
                  builder: (context, cal, reload) => _Grid(
                    month: _month,
                    cal: cal,
                    onBookingChanged: () => setState(() => _generation++),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _Grid extends StatelessWidget {
  const _Grid({
    required this.month,
    required this.cal,
    required this.onBookingChanged,
  });
  final DateTime month;
  final CalendarMonth cal;
  final VoidCallback onBookingChanged;

  static const _weekdays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

  @override
  Widget build(BuildContext context) {
    final byDay = {for (final d in cal.days) d.tanggal: d};
    final offset = DateTime(month.year, month.month, 1).weekday - 1;
    final cells = <Widget>[
      for (var i = 0; i < offset; i++) const SizedBox.shrink(),
      for (final d in cal.days)
        _DayCell(
          day: d,
          onTap: d.bookingId == null
              ? null
              : () async {
                  final changed = await showBookingDetail(
                    context,
                    bookingId: d.bookingId!,
                  );
                  if (changed == true) onBookingChanged();
                },
        ),
    ];
    assert(byDay.length == cal.days.length);
    return Column(
      children: [
        Row(
          children: [
            for (final w in _weekdays)
              Expanded(
                child: Center(
                  child: Text(
                    w,
                    style: const TextStyle(
                      color: AppColors.muted,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Expanded(
          child: GridView.count(
            crossAxisCount: 7,
            mainAxisSpacing: 6,
            crossAxisSpacing: 6,
            childAspectRatio: 1.45,
            children: cells,
          ),
        ),
      ],
    );
  }
}

class _DayCell extends StatelessWidget {
  const _DayCell({required this.day, required this.onTap});
  final CalendarDay day;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final color = StatusChip.colorOf(day.status);
    final number = parseDay(day.tanggal).day;
    final detail = switch (day.status) {
      'Terbooking' => '${day.kodeBooking ?? ''} · ${day.namaCustomer ?? ''}',
      'Maintenance' => day.keterangan ?? 'Maintenance',
      _ => '',
    };
    return Semantics(
      container: true,
      button: onTap != null,
      onTap: onTap,
      label:
          '${formatDay(day.tanggal)}: ${day.status}${detail.isEmpty ? '' : ', $detail'}',
      child: ExcludeSemantics(
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: onTap,
          child: Ink(
            padding: const EdgeInsets.all(8),
            decoration: BoxDecoration(
              color: color.withValues(
                alpha: day.status == 'Tersedia' ? 0.06 : 0.18,
              ),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: color.withValues(alpha: 0.4)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '$number',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                if (detail.isNotEmpty)
                  Expanded(
                    child: Text(
                      detail,
                      overflow: TextOverflow.ellipsis,
                      maxLines: 2,
                      style: TextStyle(color: color, fontSize: 11),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
