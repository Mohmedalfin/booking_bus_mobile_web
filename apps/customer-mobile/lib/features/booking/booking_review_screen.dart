import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';
import '../my_bookings/booking_detail_screen.dart';

/// Ringkasan harga dari server. Kunci idempotensi dibuat sekali di layar ini, sehingga
/// ketukan ganda atau retry jaringan tidak membuat booking kedua.
class BookingReviewScreen extends StatefulWidget {
  const BookingReviewScreen({
    super.key,
    required this.package,
    required this.option,
    required this.request,
    required this.quote,
    required this.pickup,
    required this.destination,
    required this.notes,
  });
  final TravelPackage package;
  final BusOption option;
  final TripRequest request;
  final Quote quote;
  final String pickup;
  final String destination;
  final String notes;

  @override
  State<BookingReviewScreen> createState() => _BookingReviewScreenState();
}

class _BookingReviewScreenState extends State<BookingReviewScreen> {
  final _key = newIdempotencyKey();
  bool _busy = false;

  Future<void> _submit() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final booking = await AppScope.of(context).api.submit(
        widget.request,
        pickup: widget.pickup,
        destination: widget.destination,
        notes: widget.notes,
        quote: widget.quote,
        idempotencyKey: _key,
      );
      if (!mounted) return;
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute<void>(
          builder: (_) =>
              BookingDetailScreen(bookingId: booking.id, justSubmitted: true),
        ),
        (route) => route.isFirst,
      );
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = widget.quote;
    final r = widget.request;
    return Scaffold(
      appBar: AppBar(title: const Text('Ringkasan pesanan')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            widget.package.name,
            style: Theme.of(context).textTheme.titleMedium,
          ),
          Text('${widget.option.bus.name} · ${r.participants} peserta'),
          const SizedBox(height: 8),
          Text(
            '${formatDateTime(r.tripStart)}\ns.d. ${formatDateTime(r.tripEnd)}',
          ),
          Text('${q.dayCount} hari kalender (WIB)'),
          const Divider(height: 24),
          for (final line in q.lines)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '${line.label} (${line.quantity} × ${formatRupiah(line.unitAmount)})',
                    ),
                  ),
                  Text(formatRupiah(line.lineTotal)),
                ],
              ),
            ),
          const Divider(height: 24),
          _Row('Total', formatRupiah(q.total), bold: true),
          _Row('DP (dibayar sekarang)', formatRupiah(q.dpAmount)),
          _Row('Pelunasan', formatRupiah(q.balanceAmount)),
          _Row('Batas pelunasan', formatDateTime(q.balanceDueAt)),
          const SizedBox(height: 12),
          Text(
            'Setelah diajukan, bus ditahan ${q.holdMinutes} menit untuk pembayaran DP. '
            'Jika tidak dibayar, pesanan kedaluwarsa otomatis.',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _busy ? null : _submit,
            child: _busy
                ? const SizedBox(
                    height: 18,
                    width: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Ajukan pesanan'),
          ),
        ],
      ),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(this.label, this.value, {this.bold = false});
  final String label;
  final String value;
  final bool bold;

  @override
  Widget build(BuildContext context) {
    final style = bold ? const TextStyle(fontWeight: FontWeight.w700) : null;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        children: [
          Expanded(child: Text(label, style: style)),
          Text(value, style: style),
        ],
      ),
    );
  }
}
