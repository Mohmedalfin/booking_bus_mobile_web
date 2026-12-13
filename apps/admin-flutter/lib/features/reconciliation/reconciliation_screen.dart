import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';

/// Kasus rekonsiliasi (pembayaran terlambat/batal/ganda). Penyelesaian hanya mencatat keputusan;
/// pengembalian dana mengikuti DEC-06 dan tidak dilakukan dari layar ini.
class ReconciliationScreen extends StatefulWidget {
  const ReconciliationScreen({super.key});

  @override
  State<ReconciliationScreen> createState() => _ReconciliationScreenState();
}

class _ReconciliationScreenState extends State<ReconciliationScreen> {
  String _status = 'OPEN';
  int _generation = 0;

  Future<void> _resolve(ReconciliationCase c) async {
    final text = await askText(
      context,
      title: 'Selesaikan kasus',
      label: 'Keputusan/tindak lanjut (min. 5 karakter)',
      maxLength: 2000,
    );
    if (text == null || !mounted) return;
    try {
      await AppScope.of(
        context,
      ).api.resolveCase(c.id, expectedVersion: c.version, resolution: text);
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.all(16),
          child: SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'OPEN', label: Text('Terbuka')),
              ButtonSegment(value: 'RESOLVED', label: Text('Selesai')),
            ],
            selected: {_status},
            onSelectionChanged: (s) => setState(() {
              _status = s.first;
              _generation++;
            }),
          ),
        ),
        Expanded(
          child: AsyncView<ListPage<ReconciliationCase>>(
            key: ValueKey('$_status-$_generation'),
            load: () => AppScope.of(context).api.cases(status: _status),
            isEmpty: (p) => p.items.isEmpty,
            emptyMessage: 'Tidak ada kasus.',
            builder: (context, page, reload) => ListView(
              children: [
                for (final c in page.items)
                  ListTile(
                    title: Text(reasonLabels[c.reasonCode] ?? c.reasonCode),
                    subtitle: Text(
                      'Pesanan ${c.bookingId ?? '-'} · ${formatDateTime(c.createdAt)}${c.resolution == null ? '' : '\n${c.resolution}'}',
                    ),
                    isThreeLine: c.resolution != null,
                    trailing: c.isOpen
                        ? FilledButton(
                            onPressed: () => _resolve(c),
                            child: const Text('Selesaikan'),
                          )
                        : null,
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
