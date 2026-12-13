import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/status_chip.dart';
import '../payment/payment_section.dart';

/// CU-06/07: detail pesanan, pembayaran (unggah bukti) dan pembatalan.
class BookingDetailScreen extends StatefulWidget {
  const BookingDetailScreen({
    super.key,
    required this.bookingId,
    this.justSubmitted = false,
  });
  final String bookingId;
  final bool justSubmitted;

  @override
  State<BookingDetailScreen> createState() => _BookingDetailScreenState();
}

class _BookingDetailScreenState extends State<BookingDetailScreen> {
  int _generation = 0;

  Future<void> _cancel(Booking booking) async {
    final reason = await showDialog<String>(
      context: context,
      builder: (context) => const _CancelDialog(),
    );
    if (reason == null || !mounted) return;
    try {
      await AppScope.of(context).api.cancel(
        booking.id,
        expectedVersion: booking.version,
        reason: reason,
      );
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Detail pesanan')),
      body: AsyncView<Booking>(
        key: ValueKey(_generation),
        load: () => AppScope.of(context).api.booking(widget.bookingId),
        builder: (context, b, reload) => RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (widget.justSubmitted)
                const Padding(
                  padding: EdgeInsets.only(bottom: 12),
                  child: Text(
                    'Pesanan diajukan. Bayar DP sebelum batas waktu agar bus tetap ditahan.',
                  ),
                ),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      b.code,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  StatusChip(b.displayStatus),
                ],
              ),
              const SizedBox(height: 8),
              Text('${b.packageName} · ${b.busName}'),
              Text(
                '${formatDateTime(b.tripStart)}\ns.d. ${formatDateTime(b.tripEnd)}',
              ),
              Text(
                '${b.participants} peserta · ${b.pickup} → ${b.destination}',
              ),
              const Divider(height: 24),
              for (final l in b.lines)
                Row(
                  children: [
                    Expanded(child: Text(l.label)),
                    Text(formatRupiah(l.lineTotal)),
                  ],
                ),
              const SizedBox(height: 4),
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Total',
                      style: TextStyle(fontWeight: FontWeight.w700),
                    ),
                  ),
                  Text(
                    formatRupiah(b.total),
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                ],
              ),
              Text(
                'Terbayar ${formatRupiah(b.appliedNet)} · sisa ${formatRupiah(b.outstanding)}',
              ),
              if (b.hasOpenReconciliation)
                const Padding(
                  padding: EdgeInsets.only(top: 8),
                  child: Text('Ada pembayaran yang sedang diperiksa admin.'),
                ),
              const Divider(height: 24),
              PaymentSection(booking: b, onChanged: reload),
              const Divider(height: 24),
              Text('Riwayat', style: Theme.of(context).textTheme.titleSmall),
              for (final h in b.history)
                Text(
                  '${formatDateTime(h.at)} — ${h.toStatus}${h.reason == null ? '' : ' (${h.reason})'}',
                ),
              if (b.canCancel) ...[
                const SizedBox(height: 16),
                OutlinedButton(
                  onPressed: () => _cancel(b),
                  child: const Text('Batalkan pesanan'),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Alasan wajib diisi; dialog tetap terbuka dengan pesan bila kosong. Controller dimiliki State
/// agar dibuang setelah animasi penutupan selesai.
class _CancelDialog extends StatefulWidget {
  const _CancelDialog();

  @override
  State<_CancelDialog> createState() => _CancelDialogState();
}

class _CancelDialogState extends State<_CancelDialog> {
  final _reason = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  void _submit() {
    final text = _reason.text.trim();
    if (text.isEmpty) {
      setState(() => _error = 'Alasan pembatalan wajib diisi');
      return;
    }
    Navigator.pop(context, text);
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Batalkan pesanan?'),
      content: TextField(
        controller: _reason,
        decoration: InputDecoration(
          labelText: 'Alasan pembatalan',
          errorText: _error,
        ),
        maxLength: 500,
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Kembali'),
        ),
        FilledButton(onPressed: _submit, child: const Text('Batalkan')),
      ],
    );
  }
}
