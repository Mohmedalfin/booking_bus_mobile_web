import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/download.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/admin_list_header.dart';
import '../../core/ui/admin_table.dart';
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
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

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
      actions: [
        IconButton(
          tooltip: 'Muat ulang',
          onPressed: () => setState(() => _generation++),
          icon: const Icon(Icons.refresh),
        ),
      ],
      child: ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: _ReportDateButton(
                          label: 'Dari tanggal',
                          value: formatDay(ymd(_from)),
                          onPressed: _exporting
                              ? null
                              : () => _pick(start: true),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: _ReportDateButton(
                          label: 'Sampai tanggal',
                          value: formatDay(ymd(_to)),
                          onPressed: _exporting
                              ? null
                              : () => _pick(start: false),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 16,
                    runSpacing: 12,
                    children: [
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          for (final type in const [
                            ('booking', 'Laporan Booking'),
                            ('pendapatan', 'Laporan Pendapatan'),
                          ])
                            ChoiceChip(
                              label: Text(type.$2),
                              selected: _jenis == type.$1,
                              showCheckmark: false,
                              selectedColor: AppColors.gold.withValues(
                                alpha: 0.13,
                              ),
                              side: BorderSide(
                                color: _jenis == type.$1
                                    ? AppColors.gold.withValues(alpha: 0.55)
                                    : AppColors.border,
                              ),
                              labelStyle: TextStyle(
                                color: _jenis == type.$1
                                    ? AppColors.gold
                                    : AppColors.text,
                              ),
                              onSelected: _exporting
                                  ? null
                                  : (_) => setState(() => _jenis = type.$1),
                            ),
                        ],
                      ),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          FilledButton.icon(
                            onPressed: _exporting ? null : () => _export('pdf'),
                            style: const ButtonStyle(
                              visualDensity: VisualDensity.standard,
                            ),
                            icon: const Icon(
                              Icons.picture_as_pdf_outlined,
                              size: 18,
                            ),
                            label: const Text('Ekspor PDF'),
                          ),
                          OutlinedButton.icon(
                            onPressed: _exporting
                                ? null
                                : () => _export('xlsx'),
                            style: OutlinedButton.styleFrom(
                              visualDensity: VisualDensity.standard,
                              foregroundColor: AppColors.text,
                              side: const BorderSide(color: AppColors.border),
                            ),
                            icon: const Icon(
                              Icons.table_chart_outlined,
                              size: 18,
                            ),
                            label: const Text('Ekspor Excel'),
                          ),
                        ],
                      ),
                    ],
                  ),
                  if (_exporting) ...[
                    const SizedBox(height: 12),
                    const LinearProgressIndicator(minHeight: 2),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: 20),
          AsyncView<ReportSummary>(
            key: ValueKey(_generation),
            load: () =>
                AppScope.of(context).api.reportSummary(ymd(_from), ymd(_to)),
            builder: (context, summary, _) {
              final query = _search.text.trim().toLowerCase();
              final statuses = summary.bookingPerStatus.entries
                  .where((entry) => entry.key.toLowerCase().contains(query))
                  .toList();
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final cards = [
                        StatCard(
                          label: 'Booking pada periode',
                          value: '${summary.jumlahBooking}',
                          icon: Icons.receipt_long_outlined,
                        ),
                        StatCard(
                          label: 'Pembayaran diterima',
                          value: '${summary.jumlahPembayaranDiterima}',
                          icon: Icons.fact_check_outlined,
                        ),
                        StatCard(
                          label: 'Pendapatan terverifikasi',
                          value: formatRupiah(summary.pendapatanTerverifikasi),
                          icon: Icons.payments_outlined,
                        ),
                      ];
                      if (constraints.maxWidth < 900) {
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            for (
                              var index = 0;
                              index < cards.length;
                              index++
                            ) ...[
                              if (index > 0) const SizedBox(height: 12),
                              cards[index],
                            ],
                          ],
                        );
                      }
                      return IntrinsicHeight(
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            for (
                              var index = 0;
                              index < cards.length;
                              index++
                            ) ...[
                              if (index > 0) const SizedBox(width: 12),
                              Expanded(child: cards[index]),
                            ],
                          ],
                        ),
                      );
                    },
                  ),
                  const SizedBox(height: 16),
                  Card(
                    clipBehavior: Clip.antiAlias,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        AdminListHeader(
                          title: 'Rekap status booking',
                          count:
                              'Periode ${formatDayRange(ymd(_from), ymd(_to))}',
                          searchLabel: 'Cari status booking',
                          searchHint: 'Pending, Lunas, atau status lainnya',
                          controller: _search,
                          onSearch: (_) => setState(() {}),
                        ),
                        const Divider(),
                        if (statuses.isEmpty)
                          const Padding(
                            padding: EdgeInsets.all(28),
                            child: Text(
                              'Tidak ada status yang cocok.',
                              textAlign: TextAlign.center,
                              style: TextStyle(color: AppColors.muted),
                            ),
                          )
                        else
                          AdminTable(
                            minWidth: 520,
                            columns: const [
                              DataColumn(
                                label: Flexible(
                                  child: Text('Status', softWrap: true),
                                ),
                                columnWidth: FlexColumnWidth(1.2),
                              ),
                              DataColumn(
                                label: Flexible(
                                  child: Text('Jumlah booking', softWrap: true),
                                ),
                                columnWidth: FixedColumnWidth(140),
                                numeric: true,
                              ),
                              DataColumn(
                                label: Flexible(
                                  child: Text('Proporsi', softWrap: true),
                                ),
                                columnWidth: FlexColumnWidth(1.8),
                              ),
                            ],
                            rows: [
                              for (final entry in statuses)
                                DataRow(
                                  cells: [
                                    DataCell(StatusChip(entry.key)),
                                    DataCell(
                                      Text(
                                        '${entry.value}',
                                        textAlign: TextAlign.right,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                    ),
                                    DataCell(
                                      _StatusProportion(
                                        status: entry.key,
                                        count: entry.value,
                                        total: summary.jumlahBooking,
                                      ),
                                    ),
                                  ],
                                ),
                            ],
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    summary.basis,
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
              );
            },
          ),
        ],
      ),
    );
  }
}

class _ReportDateButton extends StatelessWidget {
  const _ReportDateButton({
    required this.label,
    required this.value,
    required this.onPressed,
  });

  final String label;
  final String value;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => OutlinedButton(
    onPressed: onPressed,
    style: OutlinedButton.styleFrom(
      foregroundColor: AppColors.text,
      side: const BorderSide(color: AppColors.border),
      alignment: Alignment.centerLeft,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      visualDensity: VisualDensity.standard,
    ),
    child: Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                label,
                style: const TextStyle(
                  color: AppColors.muted,
                  fontSize: 12,
                  fontWeight: FontWeight.w400,
                ),
              ),
              const SizedBox(height: 3),
              Text(value),
            ],
          ),
        ),
        const SizedBox(width: 8),
        const Icon(Icons.event_outlined, color: AppColors.muted, size: 20),
      ],
    ),
  );
}

class _StatusProportion extends StatelessWidget {
  const _StatusProportion({
    required this.status,
    required this.count,
    required this.total,
  });

  final String status;
  final int count;
  final int total;

  @override
  Widget build(BuildContext context) {
    final proportion = total > 0 ? (count / total).clamp(0.0, 1.0) : 0.0;
    return Row(
      children: [
        Expanded(
          child: LinearProgressIndicator(
            value: proportion,
            minHeight: 5,
            borderRadius: BorderRadius.circular(4),
            color: StatusChip.colorOf(status),
            backgroundColor: AppColors.border,
            semanticsLabel: 'Proporsi $status',
            semanticsValue: '${(proportion * 100).toStringAsFixed(1)}%',
          ),
        ),
        const SizedBox(width: 12),
        SizedBox(
          width: 52,
          child: Text(
            '${(proportion * 100).toStringAsFixed(1)}%',
            textAlign: TextAlign.right,
            style: const TextStyle(color: AppColors.muted, fontSize: 13),
          ),
        ),
      ],
    );
  }
}
