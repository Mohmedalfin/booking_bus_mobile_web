import 'package:flutter/material.dart';

import '../../core/app_scope.dart';
import '../../core/download.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';

/// AD laporan: rekap pesanan dan penerimaan, ekspor PDF/XLSX (periode tanggal WIB).
class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});

  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  String _report = 'bookings';
  String? _status;
  late DateTimeRange _range = () {
    final today = toWib(DateTime.now());
    return DateTimeRange(
      start: DateTime(today.year, today.month, 1),
      end: DateTime(today.year, today.month, today.day),
    );
  }();
  bool _busy = false;

  Future<void> _pick() async {
    final picked = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2024),
      lastDate: DateTime(2100),
      initialDateRange: _range,
    );
    if (picked != null) setState(() => _range = picked);
  }

  Future<void> _export(String format) async {
    setState(() => _busy = true);
    try {
      final file = await AppScope.of(context).api.exportReport(
        report: _report,
        from: ymd(_range.start),
        to: ymd(_range.end),
        format: format,
        status: _status,
      );
      saveBytes(
        file.bytes,
        'laporan-$_report-${ymd(_range.start)}_${ymd(_range.end)}.$format',
        file.contentType,
      );
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Text('Laporan', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 16),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'bookings', label: Text('Rekap pesanan')),
            ButtonSegment(value: 'receipts', label: Text('Penerimaan')),
          ],
          selected: {_report},
          onSelectionChanged: (s) => setState(() {
            _report = s.first;
            _status = null;
          }),
        ),
        const SizedBox(height: 16),
        Wrap(
          spacing: 12,
          runSpacing: 12,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            OutlinedButton.icon(
              onPressed: _pick,
              icon: const Icon(Icons.event),
              label: Text('${ymd(_range.start)} s.d. ${ymd(_range.end)}'),
            ),
            if (_report == 'bookings')
              SizedBox(
                width: 220,
                child: DropdownButtonFormField<String?>(
                  initialValue: _status,
                  decoration: const InputDecoration(
                    labelText: 'Status',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                  items: [
                    const DropdownMenuItem(value: null, child: Text('Semua')),
                    for (final e in bookingStatusLabels.entries)
                      DropdownMenuItem(value: e.key, child: Text(e.value)),
                  ],
                  onChanged: (v) => setState(() => _status = v),
                ),
              ),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          'Dasar periode: ${_report == 'bookings' ? 'tanggal submit pesanan' : 'tanggal bayar'} (WIB).',
          style: Theme.of(context).textTheme.bodySmall,
        ),
        const SizedBox(height: 16),
        Row(
          children: [
            FilledButton.icon(
              onPressed: _busy ? null : () => _export('pdf'),
              icon: const Icon(Icons.picture_as_pdf),
              label: const Text('Unduh PDF'),
            ),
            const SizedBox(width: 12),
            OutlinedButton.icon(
              onPressed: _busy ? null : () => _export('xlsx'),
              icon: const Icon(Icons.table_chart),
              label: const Text('Unduh Excel'),
            ),
            if (_busy)
              const Padding(
                padding: EdgeInsets.only(left: 16),
                child: SizedBox(
                  height: 18,
                  width: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
          ],
        ),
      ],
    );
  }
}
