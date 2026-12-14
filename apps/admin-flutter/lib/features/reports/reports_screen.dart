import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/download.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';

/// Laporan per periode: ringkasan + ekspor PDF/Excel (F-10).
/// Booking dihitung per tanggal dibuat, pendapatan per tanggal verifikasi (WIB).
class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});

  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  late DateTime _from = DateTime(todayWib().year, todayWib().month, 1);
  late DateTime _to = todayWib();
  String _jenis = 'booking';
  int _generation = 0;
  bool _exporting = false;

  Future<void> _pick({required bool start}) async {
    final picked = await showDatePicker(
      context: context,
      initialDate: start ? _from : _to,
      firstDate: DateTime(2024),
      lastDate: DateTime(todayWib().year + 1, 12, 31),
      helpText: start ? 'Dari tanggal' : 'Sampai tanggal',
    );
    if (picked == null) return;
    setState(() {
      if (start) {
        _from = picked;
        if (_to.isBefore(picked)) _to = picked;
      } else {
        _to = picked;
        if (_from.isAfter(picked)) _from = picked;
      }
      _generation++;
    });
  }

  Future<void> _export(String format) async {
    setState(() => _exporting = true);
    try {
      final file = await AppScope.of(context).api.exportReport(
        format: format,
        jenis: _jenis,
        from: ymd(_from),
        to: ymd(_to),
      );
      saveBytes(
        file.bytes,
        'laporan-$_jenis-${ymd(_from)}_${ymd(_to)}.$format',
        file.contentType,
      );
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Laporan',
      subtitle: 'Pilih periode untuk melihat ringkasan dan mengekspor laporan.',
      child: ListView(
        children: [
          Wrap(
            spacing: 12,
            runSpacing: 12,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              OutlinedButton.icon(
                onPressed: () => _pick(start: true),
                icon: const Icon(Icons.event),
                label: Text('Dari ${formatDay(ymd(_from))}'),
              ),
              OutlinedButton.icon(
                onPressed: () => _pick(start: false),
                icon: const Icon(Icons.event),
                label: Text('Sampai ${formatDay(ymd(_to))}'),
              ),
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(
                    value: 'booking',
                    label: Text('Laporan Booking'),
                  ),
                  ButtonSegment(
                    value: 'pendapatan',
                    label: Text('Laporan Pendapatan'),
                  ),
                ],
                selected: {_jenis},
                onSelectionChanged: (s) => setState(() => _jenis = s.first),
              ),
              FilledButton.icon(
                onPressed: _exporting ? null : () => _export('pdf'),
                icon: const Icon(Icons.picture_as_pdf_outlined),
                label: const Text('Ekspor PDF'),
              ),
              FilledButton.icon(
                onPressed: _exporting ? null : () => _export('xlsx'),
                icon: const Icon(Icons.table_chart_outlined),
                label: const Text('Ekspor Excel'),
              ),
            ],
          ),
          const SizedBox(height: 20),
          SizedBox(
            height: 420,
            child: AsyncView<ReportSummary>(
              key: ValueKey(_generation),
              load: () =>
                  AppScope.of(context).api.reportSummary(ymd(_from), ymd(_to)),
              builder: (context, s, reload) => Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  LayoutBuilder(
                    builder: (context, c) => GridView(
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: c.maxWidth > 900 ? 3 : 1,
                        mainAxisSpacing: 14,
                        crossAxisSpacing: 14,
                        mainAxisExtent: 96,
                      ),
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      children: [
                        StatCard(
                          label: 'Booking pada periode',
                          value: '${s.jumlahBooking}',
                        ),
                        StatCard(
                          label: 'Pembayaran diterima',
                          value: '${s.jumlahPembayaranDiterima}',
                          accent: AppColors.success,
                        ),
                        StatCard(
                          label: 'Pendapatan terverifikasi',
                          value: formatRupiah(s.pendapatanTerverifikasi),
                          accent: AppColors.success,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Wrap(
                    spacing: 24,
                    runSpacing: 10,
                    children: [
                      for (final e in s.bookingPerStatus.entries)
                        Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            StatusChip(e.key),
                            const SizedBox(width: 8),
                            Text(
                              '${e.value}',
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 16,
                              ),
                            ),
                          ],
                        ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Text(
                    s.basis,
                    style: const TextStyle(
                      color: AppColors.muted,
                      fontSize: 12,
                    ),
                  ),
                  const Text(
                    'Pendapatan terverifikasi adalah rekap penerimaan, bukan laba.',
                    style: TextStyle(color: AppColors.muted, fontSize: 12),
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
