import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';

/// AD pesanan: filter (satu per kali sesuai kontrak API), detail, mulai/selesai/batal.
class BookingsScreen extends StatefulWidget {
  const BookingsScreen({super.key});

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> {
  String? _status;
  final _code = TextEditingController();
  String? _codeFilter;
  Booking? _selected;
  int _generation = 0;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  void _refresh() => setState(() {
    _generation++;
    _selected = null;
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        SizedBox(
          width: 460,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String?>(
                        initialValue: _status,
                        decoration: const InputDecoration(
                          labelText: 'Status',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        items: [
                          const DropdownMenuItem(
                            value: null,
                            child: Text('Semua'),
                          ),
                          for (final e in bookingStatusLabels.entries)
                            DropdownMenuItem(
                              value: e.key,
                              child: Text(e.value),
                            ),
                        ],
                        onChanged: (v) => setState(() {
                          _status = v;
                          _codeFilter = null;
                          _code.clear();
                          _generation++;
                          _selected = null;
                        }),
                      ),
                    ),
                    const SizedBox(width: 8),
                    SizedBox(
                      width: 150,
                      child: TextField(
                        controller: _code,
                        decoration: const InputDecoration(
                          labelText: 'Kode',
                          border: OutlineInputBorder(),
                          isDense: true,
                        ),
                        onSubmitted: (v) => setState(() {
                          _codeFilter = v.trim().isEmpty ? null : v.trim();
                          _status = null;
                          _generation++;
                          _selected = null;
                        }),
                      ),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: AsyncView<ListPage<Booking>>(
                  key: ValueKey('$_status-$_codeFilter-$_generation'),
                  load: () => AppScope.of(
                    context,
                  ).api.bookings(status: _status, code: _codeFilter),
                  isEmpty: (p) => p.items.isEmpty,
                  emptyMessage: 'Tidak ada pesanan.',
                  builder: (context, page, reload) => ListView(
                    children: [
                      for (final b in page.items)
                        ListTile(
                          selected: _selected?.id == b.id,
                          title: Text('${b.code} · ${b.packageName}'),
                          subtitle: Text(
                            '${b.contactName} · ${formatDate(b.tripStart)} – ${formatDate(b.tripEnd)}\n${formatRupiah(b.total)}',
                          ),
                          isThreeLine: true,
                          trailing: Text(
                            bookingStatusLabels[b.effectiveStatus] ??
                                b.effectiveStatus,
                          ),
                          onTap: () => setState(() => _selected = b),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        const VerticalDivider(width: 1),
        Expanded(
          child: _selected == null
              ? const Center(child: Text('Pilih pesanan.'))
              : BookingDetailPanel(
                  key: ValueKey(_selected!.id),
                  bookingId: _selected!.id,
                  onChanged: _refresh,
                ),
        ),
      ],
    );
  }
}

class BookingDetailPanel extends StatefulWidget {
  const BookingDetailPanel({
    super.key,
    required this.bookingId,
    required this.onChanged,
  });
  final String bookingId;
  final VoidCallback onChanged;

  @override
  State<BookingDetailPanel> createState() => _BookingDetailPanelState();
}

class _BookingDetailPanelState extends State<BookingDetailPanel> {
  Future<void> _run(Future<Object?> Function() action, String done) async {
    try {
      await action();
      if (!mounted) return;
      showInfo(context, done);
      widget.onChanged();
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).api;
    return AsyncView<Booking>(
      load: () => api.booking(widget.bookingId),
      builder: (context, b, reload) => ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Text(
            '${b.code} · ${bookingStatusLabels[b.effectiveStatus] ?? b.effectiveStatus}',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          Text(
            'Label customer: ${b.displayStatus} · pembayaran ${b.paymentStatus}',
          ),
          const SizedBox(height: 8),
          Text('${b.contactName} · ${b.contactPhone}'),
          Text(
            '${b.packageName} · ${b.busName} (${b.busType}) · ${b.participants} peserta',
          ),
          Text(
            '${formatDateTime(b.tripStart)} s.d. ${formatDateTime(b.tripEnd)}',
          ),
          Text('${b.pickup} → ${b.destination}'),
          const Divider(height: 24),
          for (final l in b.lines)
            Text('${l.label}: ${formatRupiah(l.lineTotal)}'),
          Text(
            'Total ${formatRupiah(b.total)} · terbayar ${formatRupiah(b.appliedNet)} · sisa ${formatRupiah(b.outstanding)}',
          ),
          if (b.hasOpenReconciliation)
            const Text('Ada kasus rekonsiliasi terbuka untuk pesanan ini.'),
          for (final i in b.invoices)
            Text('${i.code}: ${formatRupiah(i.amount)} (${i.status})'),
          const Divider(height: 24),
          Text('Riwayat', style: Theme.of(context).textTheme.titleSmall),
          for (final h in b.history)
            Text(
              '${formatDateTime(h.at)} — ${h.toStatus}${h.reason == null ? '' : ' (${h.reason})'}',
            ),
          const SizedBox(height: 16),
          Wrap(
            spacing: 8,
            children: [
              if (b.status == 'CONFIRMED')
                FilledButton(
                  onPressed: () => _run(
                    () => api.startTrip(b.id, expectedVersion: b.version),
                    'Perjalanan dimulai.',
                  ),
                  child: const Text('Mulai perjalanan'),
                ),
              if (b.status == 'IN_PROGRESS')
                FilledButton(
                  onPressed: () => _run(
                    () => api.completeTrip(b.id, expectedVersion: b.version),
                    'Perjalanan selesai.',
                  ),
                  child: const Text('Selesaikan perjalanan'),
                ),
              if (b.canCancel)
                OutlinedButton(
                  onPressed: () async {
                    final reason = await askText(
                      context,
                      title: 'Batalkan pesanan',
                      label: 'Alasan pembatalan',
                    );
                    if (reason == null) return;
                    await _run(
                      () => api.cancel(
                        b.id,
                        expectedVersion: b.version,
                        reason: reason,
                      ),
                      'Pesanan dibatalkan.',
                    );
                  },
                  child: const Text('Batalkan'),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
