import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';
import '../../core/theme.dart';
import '../my_bookings/booking_detail_screen.dart';
import '../payment/payment_screen.dart';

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
  Profile? _profile;

  @override
  void initState() {
    super.initState();
    // Hanya tampilan data pemesan; kegagalan memuat tidak menghalangi pemesanan.
    Future<void>.microtask(() async {
      try {
        final me = await AppScope.of(context).api.me();
        if (mounted) setState(() => _profile = me);
      } catch (_) {}
    });
  }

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
      final navigator = Navigator.of(context);
      // Booking sudah tersimpan (Pending + hold): detail jadi dasar, pembayaran di atasnya.
      navigator.pushAndRemoveUntil(
        MaterialPageRoute<void>(
          builder: (_) =>
              BookingDetailScreen(bookingId: booking.id, justSubmitted: true),
        ),
        (route) => route.isFirst,
      );
      navigator.push(
        MaterialPageRoute<void>(
          builder: (_) =>
              PaymentScreen(bookingId: booking.id, invoiceKind: 'DP'),
        ),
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
    final me = _profile;
    return Scaffold(
      appBar: AppBar(title: const Text('Ringkasan Booking')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Detail Pemesanan',
                    style: TextStyle(
                      color: AppColors.gold,
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 10),
                  if (me != null) ...[
                    _Row('Nama Customer', me.name),
                    if (me.phone != null) _Row('Nomor HP', me.phone!),
                    _Row('Email', me.email),
                    const Divider(height: 20),
                  ],
                  _Row('Paket', widget.package.name),
                  _Row('Bus', widget.option.bus.name),
                  _Row('Berangkat', formatDateTime(r.tripStart)),
                  _Row('Kembali', formatDateTime(r.tripEnd)),
                  _Row('Lama sewa', '${q.dayCount} hari kalender (WIB)'),
                  _Row('Jumlah Peserta', '${r.participants}'),
                  if (widget.pickup.isNotEmpty)
                    _Row('Penjemputan', widget.pickup),
                  if (widget.destination.isNotEmpty)
                    _Row('Tujuan', widget.destination),
                  if (widget.notes.isNotEmpty) _Row('Catatan', widget.notes),
                  _Row('Metode Pembayaran', 'Dipilih di langkah berikutnya'),
                  _Row('Status', 'Pending (menunggu pembayaran DP)'),
                  const Divider(height: 20),
                  for (final line in q.lines)
                    _Row(
                      '${line.label} (${line.quantity} × ${formatRupiah(line.unitAmount)})',
                      formatRupiah(line.lineTotal),
                    ),
                  const Divider(height: 20),
                  _Row('Total', formatRupiah(q.total), bold: true),
                  _Row('DP (dibayar sekarang)', formatRupiah(q.dpAmount)),
                  _Row('Pelunasan', formatRupiah(q.balanceAmount)),
                  _Row('Batas pelunasan', formatDateTime(q.balanceDueAt)),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Text(
            'Setelah dilanjutkan, bus ditahan ${q.holdMinutes} menit untuk pembayaran DP. '
            'Jika tidak dibayar, pesanan kedaluwarsa otomatis.',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 16),
          SizedBox(
            width: double.infinity,
            child: FilledButton(
              onPressed: _busy ? null : _submit,
              child: _busy
                  ? const SizedBox(
                      height: 18,
                      width: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Text('Lanjut Pembayaran'),
            ),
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
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            flex: 5,
            child: Text(
              label,
              style:
                  style ??
                  const TextStyle(color: AppColors.muted, fontSize: 13),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            flex: 6,
            child: Text(value, style: style, textAlign: TextAlign.end),
          ),
        ],
      ),
    );
  }
}
