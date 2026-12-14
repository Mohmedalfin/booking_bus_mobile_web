import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../my_bookings/booking_detail_screen.dart';
import '../payment/payment_screen.dart';

/// Ringkasan Booking: rincian harga dari server (snapshot). Submit mengirim `expectedTotal`;
/// bila harga berubah server menolak 409 dan pengguna melihat pesannya. Tombol dikunci saat
/// proses agar tidak terkirim ganda; server tetap menjamin satu bus per hari.
class BookingReviewScreen extends StatefulWidget {
  const BookingReviewScreen({
    super.key,
    required this.search,
    required this.busId,
    required this.quote,
    required this.profile,
    required this.pickup,
    required this.destination,
    required this.notes,
  });
  final TripSearch search;
  final String busId;
  final Quote quote;
  final Profile? profile;
  final String pickup;
  final String destination;
  final String notes;

  @override
  State<BookingReviewScreen> createState() => _BookingReviewScreenState();
}

class _BookingReviewScreenState extends State<BookingReviewScreen> {
  bool _busy = false;

  Future<void> _submit() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final booking = await AppScope.of(context).api.createBooking(
        widget.search,
        busId: widget.busId,
        titikJemput: widget.pickup,
        tujuan: widget.destination,
        catatan: widget.notes,
        expectedTotal: widget.quote.rincianHarga.totalHarga,
      );
      if (!mounted) return;
      final navigator = Navigator.of(context);
      // Booking sudah tersimpan (Pending): detail jadi dasar, pembayaran di atasnya.
      navigator.pushAndRemoveUntil(
        MaterialPageRoute<void>(
          builder: (_) =>
              BookingDetailScreen(bookingId: booking.id, justSubmitted: true),
        ),
        (route) => route.isFirst,
      );
      navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => PaymentScreen(bookingId: booking.id),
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
    final r = widget.quote.rincianHarga;
    final s = widget.search;
    final me = widget.profile;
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
                    _Row('Nama Customer', me.nama),
                    if (me.noHp != null) _Row('Nomor HP', me.noHp!),
                    _Row('Email', me.email),
                    const Divider(height: 20),
                  ],
                  _Row('Paket', r.namaPaket),
                  _Row('Bus', r.namaBus),
                  _Row('Berangkat', formatDay(s.tanggalBerangkat)),
                  _Row('Kembali', formatDay(s.tanggalPulang)),
                  _Row('Lama sewa', '${r.jumlahHari} hari'),
                  _Row('Jumlah Peserta', '${r.jumlahPeserta}'),
                  if (widget.pickup.isNotEmpty)
                    _Row('Penjemputan', widget.pickup),
                  if (widget.destination.isNotEmpty)
                    _Row('Tujuan', widget.destination),
                  if (widget.notes.isNotEmpty) _Row('Catatan', widget.notes),
                  _Row('Status', 'Pending (menunggu pembayaran)'),
                  const Divider(height: 20),
                  _Row(
                    'Harga Paket (${formatRupiah(r.hargaPaket)} × ${r.jumlahPeserta} orang)',
                    formatRupiah(r.subtotalPaket),
                  ),
                  _Row(
                    'Harga Bus (${formatRupiah(r.tarifPerhari)} × ${r.jumlahHari} hari)',
                    formatRupiah(r.subtotalBus),
                  ),
                  const Divider(height: 20),
                  _Row('Total', formatRupiah(r.totalHarga), bold: true),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          Text(
            'Setelah pesanan diajukan, bus ditahan untuk Anda. Selesaikan pembayaran '
            'dan unggah bukti sebelum batas waktu, atau pesanan dibatalkan otomatis.',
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
