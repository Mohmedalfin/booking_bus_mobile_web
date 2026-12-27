import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/invoice_share.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/status_chip.dart';
import '../payment/payment_section.dart';

/// Detail pesanan: status, rincian harga, pembayaran (unggah bukti), invoice, pembatalan.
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
      await AppScope.of(context).api.cancel(booking.id, alasan: reason);
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  Future<void> _downloadInvoice(Booking booking) async {
    final api = AppScope.of(context).api;
    try {
      final pdf = await api.invoicePdf(booking.id);
      await shareInvoicePdf(
        bytes: pdf.bytes,
        fileName: 'invoice-${booking.kodeBooking}.pdf',
      );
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
        refreshInterval: pollInterval,
        load: () => AppScope.of(context).api.booking(widget.bookingId),
        builder: (context, b, reload) => RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (widget.justSubmitted) _SubmittedBanner(booking: b),
              _SummaryCard(booking: b),
              const SizedBox(height: 12),
              _PriceCard(booking: b),
              const SizedBox(height: 12),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: PaymentSection(booking: b, onChanged: reload),
                ),
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () => _downloadInvoice(b),
                icon: const Icon(Icons.download),
                label: const Text('Unduh invoice'),
              ),
              if (b.menungguPelunasan) ...[
                const SizedBox(height: 12),
                const Text(
                  'Pembatalan setelah DP dilakukan oleh admin PO. Hubungi admin bila ada kendala; DP yang sudah dibayar tidak dikembalikan jika pembatalan dari Anda.',
                  style: TextStyle(color: AppColors.muted, fontSize: 13),
                ),
              ],
              if (b.menungguPembayaran) ...[
                const SizedBox(height: 16),
                OutlinedButton(
                  onPressed: () => _cancel(b),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.danger,
                    side: const BorderSide(color: AppColors.danger, width: 1.5),
                  ),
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

class _SubmittedBanner extends StatelessWidget {
  const _SubmittedBanner({required this.booking});
  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final hold = booking.batasBayar;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Card(
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: AppColors.success.withValues(alpha: 0.5)),
        ),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            children: [
              const CircleAvatar(
                radius: 28,
                backgroundColor: Color(0x3352C08A),
                child: Icon(Icons.check, color: AppColors.success, size: 32),
              ),
              const SizedBox(height: 10),
              Text(
                'Booking terkirim',
                style: Theme.of(
                  context,
                ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 6),
              const Text(
                'Pesanan diajukan. Bayar DP atau lunas sebelum batas waktu agar bus tetap ditahan.',
                textAlign: TextAlign.center,
                style: TextStyle(color: AppColors.muted),
              ),
              const SizedBox(height: 6),
              Text(
                'Bayar sebelum ${formatDateTime(hold)}',
                style: const TextStyle(
                  color: AppColors.gold,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.booking});
  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final b = booking;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    b.kodeBooking,
                    style: const TextStyle(
                      color: AppColors.gold,
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                StatusChip(b.status),
              ],
            ),
            const SizedBox(height: 10),
            Text(
              '${b.namaPaket} · ${b.namaBus}',
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500),
            ),
            const SizedBox(height: 6),
            Text(
              '${formatDayRange(b.tanggalBerangkat, b.tanggalPulang)} (${b.jumlahHari} hari)',
              style: const TextStyle(color: AppColors.muted),
            ),
            const SizedBox(height: 6),
            Text(
              '${b.jumlahPeserta} peserta · ${b.titikJemput ?? '-'} → ${b.tujuan ?? '-'}',
              style: const TextStyle(color: AppColors.muted),
            ),
            if (b.status == 'Dibatalkan' && b.alasanBatal != null) ...[
              const SizedBox(height: 6),
              Text(
                'Alasan pembatalan: ${b.alasanBatal}',
                style: const TextStyle(color: AppColors.danger),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _PriceCard extends StatelessWidget {
  const _PriceCard({required this.booking});
  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final b = booking;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Rincian harga',
              style: TextStyle(
                color: AppColors.gold,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 10),
            _PriceLine(
              'Harga paket (${formatRupiah(b.rincianHarga.hargaPaket)} × ${b.rincianHarga.jumlahPeserta} orang)',
              b.rincianHarga.subtotalPaket,
            ),
            _PriceLine(
              'Harga bus (${formatRupiah(b.rincianHarga.tarifPerhari)} × ${b.rincianHarga.jumlahHari} hari)',
              b.rincianHarga.subtotalBus,
            ),
            const Divider(height: 20),
            Row(
              children: [
                const Expanded(
                  child: Text(
                    'Total',
                    style: TextStyle(
                      color: AppColors.gold,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Text(
                  formatRupiah(b.totalHarga),
                  style: const TextStyle(
                    color: AppColors.gold,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _PriceLine extends StatelessWidget {
  const _PriceLine(this.label, this.amount);
  final String label;
  final int amount;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 3),
    child: Row(
      children: [
        Expanded(
          child: Text(label, style: const TextStyle(color: AppColors.muted)),
        ),
        Text(formatRupiah(amount)),
      ],
    ),
  );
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
