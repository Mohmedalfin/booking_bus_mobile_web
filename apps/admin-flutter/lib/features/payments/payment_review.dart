import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/download.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';

/// Tinjau satu bukti pembayaran: bukti, nominal terhadap sisa tagihan, setujui/tolak.
/// Mengembalikan true bila status berubah.
Future<bool?> showPaymentReview(
  BuildContext context, {
  required Payment payment,
  required String kodeBooking,
  required String namaCustomer,
}) => showDialog<bool>(
  context: context,
  builder: (_) => _PaymentReviewDialog(
    payment: payment,
    kodeBooking: kodeBooking,
    namaCustomer: namaCustomer,
  ),
);

typedef _ReviewData = (AdminBooking, BinaryResponse?);

class _PaymentReviewDialog extends StatefulWidget {
  const _PaymentReviewDialog({
    required this.payment,
    required this.kodeBooking,
    required this.namaCustomer,
  });
  final Payment payment;
  final String kodeBooking;
  final String namaCustomer;

  @override
  State<_PaymentReviewDialog> createState() => _PaymentReviewDialogState();
}

class _PaymentReviewDialogState extends State<_PaymentReviewDialog> {
  bool _busy = false;

  Future<_ReviewData> _load() async {
    final api = AppScope.of(context).api;
    final booking = await api.booking(widget.payment.bookingId);
    BinaryResponse? proof;
    try {
      proof = await api.proof(widget.payment.id);
    } on ApiException {
      proof = null; // bukti tidak terbaca; admin tetap dapat menolak
    }
    return (booking, proof);
  }

  Future<void> _approve(AdminBooking booking) async {
    final ok = await confirm(
      context,
      title: 'Setujui pembayaran?',
      message: widget.payment.jenis == 'DP'
          ? 'DP ${formatRupiah(widget.payment.nominal)} untuk ${widget.kodeBooking} akan dicatat dan booking menjadi DP Dibayar (bus terkunci sampai pelunasan).'
          : 'Nominal ${formatRupiah(widget.payment.nominal)} untuk ${widget.kodeBooking} akan dicatat dan booking menjadi Lunas.',
      action: 'Setujui',
    );
    if (!ok || !mounted) return;
    await _run(
      () => AppScope.of(context).api.approvePayment(widget.payment.id),
    );
  }

  Future<void> _reject() async {
    final note = await askText(
      context,
      title: 'Tolak bukti pembayaran',
      label: 'Alasan penolakan (dilihat customer)',
    );
    if (note == null || !mounted) return;
    await _run(
      () => AppScope.of(
        context,
      ).api.rejectPayment(widget.payment.id, catatan: note),
    );
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showError(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.payment;
    return Dialog(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 760, maxHeight: 700),
        child: AsyncView<_ReviewData>(
          load: _load,
          builder: (context, data, reload) {
            final booking = data.$1.booking;
            final proof = data.$2;
            return Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 20, 12, 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Verifikasi ${widget.kodeBooking}',
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                      ),
                      StatusChip(p.status),
                      IconButton(
                        tooltip: 'Tutup',
                        onPressed: () => Navigator.pop(context, false),
                        icon: const Icon(Icons.close),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.symmetric(horizontal: 24),
                    children: [
                      InfoRow('Customer', widget.namaCustomer),
                      InfoRow('Jenis', p.jenis == 'DP' ? 'DP' : 'Pelunasan'),
                      InfoRow('Metode', p.metode),
                      InfoRow(
                        'Nominal bukti',
                        formatRupiah(p.nominal),
                        bold: true,
                      ),
                      InfoRow(
                        'Total booking',
                        formatRupiah(booking.totalHarga),
                      ),
                      InfoRow(
                        'Sisa tagihan',
                        formatRupiah(booking.sisaTagihan),
                      ),
                      InfoRow('Status booking', booking.status),
                      InfoRow('Diunggah', formatDateTime(p.dibuatPada)),
                      if (p.catatanAdmin != null)
                        InfoRow('Catatan admin', p.catatanAdmin!),
                      if (booking.status == 'Dibatalkan' && p.menunggu)
                        const Padding(
                          padding: EdgeInsets.only(top: 8),
                          child: Text(
                            'Booking sudah dibatalkan: pembayaran terlambat tidak dapat disetujui. '
                            'Tolak bukti dan hubungi customer untuk pengembalian dana secara manual.',
                            style: TextStyle(color: AppColors.danger),
                          ),
                        ),
                      const SizedBox(height: 14),
                      _ProofView(proof: proof, kode: widget.kodeBooking),
                      const SizedBox(height: 16),
                    ],
                  ),
                ),
                if (p.menunggu)
                  Padding(
                    padding: const EdgeInsets.all(20),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.end,
                      children: [
                        OutlinedButton(
                          onPressed: _busy ? null : _reject,
                          style: OutlinedButton.styleFrom(
                            foregroundColor: AppColors.danger,
                            side: const BorderSide(color: AppColors.danger),
                          ),
                          child: const Text('Tolak'),
                        ),
                        const SizedBox(width: 12),
                        FilledButton(
                          onPressed:
                              (_busy ||
                                  (booking.status != 'Pending' &&
                                      booking.status != 'DP Dibayar'))
                              ? null
                              : () => _approve(data.$1),
                          child: const Text('Setujui'),
                        ),
                      ],
                    ),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _ProofView extends StatelessWidget {
  const _ProofView({required this.proof, required this.kode});
  final BinaryResponse? proof;
  final String kode;

  @override
  Widget build(BuildContext context) {
    final p = proof;
    if (p == null) {
      return const Text(
        'Berkas bukti tidak dapat dimuat.',
        style: TextStyle(color: AppColors.danger),
      );
    }
    if (isImageContentType(p.contentType)) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            'Bukti pembayaran',
            style: TextStyle(
              color: AppColors.gold,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: Semantics(
              image: true,
              label: 'Gambar bukti pembayaran $kode',
              child: Image.memory(
                p.bytes,
                fit: BoxFit.contain,
                height: 360,
                errorBuilder: (_, _, _) =>
                    const Text('Gambar bukti tidak dapat ditampilkan.'),
              ),
            ),
          ),
        ],
      );
    }
    return OutlinedButton.icon(
      onPressed: () => saveBytes(p.bytes, 'bukti-$kode.pdf', p.contentType),
      icon: const Icon(Icons.picture_as_pdf_outlined),
      label: const Text('Unduh bukti (PDF)'),
    );
  }
}
