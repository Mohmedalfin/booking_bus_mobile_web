import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';

/// AD kalender per bus per tanggal WIB (busDays) + maintenance. Tidak menampilkan data pelanggan lain
/// selain kode pesanan.
class CalendarScreen extends StatefulWidget {
  const CalendarScreen({super.key});

  @override
  State<CalendarScreen> createState() => _CalendarScreenState();
}

class _CalendarScreenState extends State<CalendarScreen> {
  DateTime _month = DateTime(
    toWib(DateTime.now()).year,
    toWib(DateTime.now()).month,
  );
  String? _busId;
  int _generation = 0;

  void _shift(int delta) => setState(() {
    _month = DateTime(_month.year, _month.month + delta);
    _generation++;
  });

  void _reload() => setState(() => _generation++);

  Future<void> _addMaintenance(AdminBus bus) async {
    final range = await showDateRangePicker(
      context: context,
      firstDate: DateTime(_month.year, _month.month - 1),
      lastDate: DateTime(_month.year + 2),
      helpText: 'Periode maintenance ${bus.code} (WIB)',
    );
    if (range == null || !mounted) return;
    final reason = await askText(
      context,
      title: 'Alasan maintenance',
      label: 'Alasan',
    );
    if (reason == null || !mounted) return;
    try {
      // Rentang mencakup seluruh hari terakhir (sampai awal hari berikutnya, WIB).
      await AppScope.of(context).api.createMaintenance(
        bus.id,
        start: wibDayStart(range.start),
        end: wibDayStart(range.end.add(const Duration(days: 1))),
        reason: reason,
      );
      if (mounted) showInfo(context, 'Maintenance dijadwalkan.');
      _reload();
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  Future<void> _release(ScheduleDay day) async {
    final reason = await askText(
      context,
      title: 'Akhiri maintenance',
      label: 'Alasan',
    );
    if (reason == null || !mounted) return;
    try {
      await AppScope.of(
        context,
      ).api.releaseMaintenance(day.busId, day.maintenanceId!, reason: reason);
      if (mounted) showInfo(context, 'Maintenance diakhiri.');
      _reload();
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).api;
    return AsyncView<List<AdminBus>>(
      load: api.buses,
      isEmpty: (b) => b.isEmpty,
      emptyMessage: 'Belum ada armada.',
      builder: (context, buses, _) {
        final bus = buses.firstWhere(
          (b) => b.id == _busId,
          orElse: () => buses.first,
        );
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Wrap(
                spacing: 12,
                runSpacing: 8,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  IconButton(
                    onPressed: () => _shift(-1),
                    icon: const Icon(Icons.chevron_left),
                    tooltip: 'Bulan sebelumnya',
                  ),
                  Text(
                    ym(_month),
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  IconButton(
                    onPressed: () => _shift(1),
                    icon: const Icon(Icons.chevron_right),
                    tooltip: 'Bulan berikutnya',
                  ),
                  SizedBox(
                    width: 280,
                    child: DropdownButtonFormField<String>(
                      initialValue: bus.id,
                      decoration: const InputDecoration(
                        labelText: 'Bus',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                      items: [
                        for (final b in buses)
                          DropdownMenuItem(
                            value: b.id,
                            child: Text('${b.code} · ${b.name}'),
                          ),
                      ],
                      onChanged: (v) => setState(() {
                        _busId = v;
                        _generation++;
                      }),
                    ),
                  ),
                  FilledButton.icon(
                    onPressed: () => _addMaintenance(bus),
                    icon: const Icon(Icons.build_outlined),
                    label: const Text('Tambah maintenance'),
                  ),
                ],
              ),
            ),
            Expanded(
              child: AsyncView<List<ScheduleDay>>(
                key: ValueKey('${bus.id}-${ym(_month)}-$_generation'),
                load: () => api.calendar(ym(_month), busId: bus.id),
                builder: (context, days, reload) =>
                    _MonthGrid(month: _month, days: days, onRelease: _release),
              ),
            ),
          ],
        );
      },
    );
  }
}

class _MonthGrid extends StatelessWidget {
  const _MonthGrid({
    required this.month,
    required this.days,
    required this.onRelease,
  });
  final DateTime month;
  final List<ScheduleDay> days;
  final void Function(ScheduleDay) onRelease;

  static Color _color(BuildContext context, ScheduleDay? d) {
    if (d == null) return Colors.transparent;
    if (d.isMaintenance) return Colors.grey.shade400;
    return switch (d.state) {
      'HOLD' => Colors.amber.shade300,
      'ALLOCATED' => Colors.blue.shade300,
      'COMPLETED' => Colors.green.shade300,
      _ => Colors.grey.shade300,
    };
  }

  @override
  Widget build(BuildContext context) {
    final byDate = {for (final d in days) d.date: d};
    final first = DateTime(month.year, month.month);
    final count = DateTime(month.year, month.month + 1, 0).day;
    final offset = (first.weekday + 6) % 7; // Senin = 0
    const names = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    return SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              for (final n in names)
                Expanded(
                  child: Center(
                    child: Text(
                      n,
                      style: Theme.of(context).textTheme.labelMedium,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 4),
          GridView.count(
            crossAxisCount: 7,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            childAspectRatio: 1.5,
            children: [
              for (var i = 0; i < offset; i++) const SizedBox.shrink(),
              for (var day = 1; day <= count; day++)
                _DayCell(
                  label: '$day',
                  entry: byDate[ymd(DateTime(month.year, month.month, day))],
                  color: _color(
                    context,
                    byDate[ymd(DateTime(month.year, month.month, day))],
                  ),
                  onRelease: onRelease,
                ),
            ],
          ),
          const SizedBox(height: 12),
          const Wrap(
            spacing: 16,
            children: [
              _Legend('Hold DP', Colors.amber),
              _Legend('Dialokasikan', Colors.blue),
              _Legend('Selesai', Colors.green),
              _Legend('Maintenance', Colors.grey),
            ],
          ),
        ],
      ),
    );
  }
}

class _DayCell extends StatelessWidget {
  const _DayCell({
    required this.label,
    required this.entry,
    required this.color,
    required this.onRelease,
  });
  final String label;
  final ScheduleDay? entry;
  final Color color;
  final void Function(ScheduleDay) onRelease;

  @override
  Widget build(BuildContext context) {
    final e = entry;
    final text = e == null
        ? ''
        : (e.isMaintenance
              ? 'Maintenance'
              : (e.bookingCode ?? e.display ?? e.state));
    return Tooltip(
      message: e == null
          ? 'Tersedia'
          : '${e.date}: $text${e.reason == null ? '' : ' — ${e.reason}'}',
      child: InkWell(
        onTap: e != null && e.isMaintenance && e.maintenanceId != null
            ? () => onRelease(e)
            : null,
        child: Container(
          margin: const EdgeInsets.all(2),
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(
            color: color,
            border: Border.all(color: Theme.of(context).dividerColor),
            borderRadius: BorderRadius.circular(4),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: const TextStyle(fontWeight: FontWeight.w600)),
              Expanded(
                child: Text(
                  text,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Legend extends StatelessWidget {
  const _Legend(this.label, this.color);
  final String label;
  final MaterialColor color;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Container(width: 14, height: 14, color: color.shade300),
      const SizedBox(width: 6),
      Text(label),
    ],
  );
}
