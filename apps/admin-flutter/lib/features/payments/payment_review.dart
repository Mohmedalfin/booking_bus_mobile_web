import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/download.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/detail_dialog.dart';
import '../../core/ui/widgets.dart';

/// Tinjau satu bukti pembayaran. Mengembalikan true bila status berubah.
Future<bool?> showPaymentReview(
  BuildContext context, {
  required Payment payment,
  required String kodeBooking,
  required String namaCustomer,
}) => showDialog<bool>(
  context: context,
  builder: (dialogContext) => DetailDialog(
    child: PaymentReviewContent(
      payment: payment,
      kodeBooking: kodeBooking,
      namaCustomer: namaCustomer,
      onFinished: (changed) => Navigator.pop(dialogContext, changed),
    ),
  ),
);

typedef _ReviewData = (AdminBooking, BinaryResponse?);

/// Dapat mengganti isi modal Booking tanpa membuat route dialog kedua.
class PaymentReviewContent extends StatefulWidget {
  const PaymentReviewContent({
    super.key,
    required this.payment,
    required this.kodeBooking,
    required this.namaCustomer,
    required this.onFinished,
    this.fromBooking = false,
    this.onClose,
  });
  final Payment payment;
  final String kodeBooking;
  final String namaCustomer;
  final ValueChanged<bool> onFinished;
  final bool fromBooking;
  final VoidCallback? onClose;

  @override
  State<PaymentReviewContent> createState() => _PaymentReviewContentState();
}

class _PaymentReviewContentState extends State<PaymentReviewContent> {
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

  Future<void> _approve() async {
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
      if (mounted) widget.onFinished(true);
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showError(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final payment = widget.payment;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !_busy) widget.onFinished(false);
      },
      child: AsyncView<_ReviewData>(
        load: _load,
        builder: (context, data, reload) {
          final booking = data.$1.booking;
          final canApprove =
              booking.status == 'Pending' || booking.status == 'DP Dibayar';
          return DetailDialogContent(
            title: 'Verifikasi ${widget.kodeBooking}',
            subtitle: widget.namaCustomer,
            status: StatusChip(payment.status),
            onClose: widget.onClose ?? () => widget.onFinished(false),
            onBack: widget.fromBooking ? () => widget.onFinished(false) : null,
            busy: _busy,
            body: LayoutBuilder(
              builder: (context, constraints) {
                final proof = _ProofView(
                  proof: data.$2,
                  kode: widget.kodeBooking,
                  onRetry: reload,
                );
                final summary = _PaymentSummary(
                  payment: payment,
                  booking: booking,
                );
                if (constraints.maxWidth < 720) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [summary, const SizedBox(height: 20), proof],
                  );
                }
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(flex: 3, child: proof),
                    const SizedBox(width: 24),
                    Expanded(flex: 2, child: summary),
                  ],
                );
              },
            ),
            actions: [
              if (payment.menunggu) ...[
                OutlinedButton(
                  onPressed: _busy ? null : _reject,
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.danger,
                    side: const BorderSide(color: AppColors.danger),
                  ),
                  child: const Text('Tolak'),
                ),
                FilledButton(
                  onPressed: _busy || !canApprove ? null : _approve,
                  child: const Text('Setujui'),
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}

class _PaymentSummary extends StatelessWidget {
  const _PaymentSummary({required this.payment, required this.booking});

  final Payment payment;
  final Booking booking;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: AppColors.surfaceHigh,
      borderRadius: BorderRadius.circular(12),
    ),
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Nominal bukti', style: TextStyle(color: AppColors.muted)),
          const SizedBox(height: 4),
          Text(
            formatRupiah(payment.nominal),
            style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 12),
          const Divider(),
          const SizedBox(height: 8),
          DetailField('Jenis', payment.jenis == 'DP' ? 'DP' : 'Pelunasan'),
          DetailField('Metode', payment.metode),
          DetailField('Total booking', formatRupiah(booking.totalHarga)),
          DetailField(
            'Sisa tagihan',
            formatRupiah(booking.sisaTagihan),
            bold: true,
          ),
          DetailField('Status booking', booking.status),
          DetailField('Diunggah', formatDateTime(payment.dibuatPada)),
          if (payment.catatanAdmin != null)
            DetailField('Catatan admin', payment.catatanAdmin!),
          if (booking.status == 'Dibatalkan' && payment.menunggu) ...[
            const SizedBox(height: 8),
            const Text(
              'Booking sudah dibatalkan. Tolak bukti dan hubungi customer untuk pengembalian dana secara manual.',
              style: TextStyle(color: AppColors.danger),
            ),
          ],
        ],
      ),
    ),
  );
}

class _ProofView extends StatelessWidget {
  const _ProofView({
    required this.proof,
    required this.kode,
    required this.onRetry,
  });

  final BinaryResponse? proof;
  final String kode;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final p = proof;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text(
          'Bukti pembayaran',
          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 10),
        if (p == null)
          _ProofError(
            message: 'Berkas bukti tidak dapat dimuat.',
            onRetry: onRetry,
          )
        else if (isImageContentType(p.contentType))
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: ColoredBox(
              color: AppColors.background,
              child: Semantics(
                image: true,
                label: 'Gambar bukti pembayaran $kode',
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 380),
                  child: Image.memory(
                    p.bytes,
                    fit: BoxFit.contain,
                    errorBuilder: (_, _, _) => _ProofError(
                      message: 'Gambar bukti tidak dapat ditampilkan.',
                      onRetry: onRetry,
                    ),
                  ),
                ),
              ),
            ),
          )
        else
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              onPressed: () =>
                  saveBytes(p.bytes, 'bukti-$kode.pdf', p.contentType),
              icon: const Icon(Icons.picture_as_pdf_outlined),
              label: const Text('Unduh bukti (PDF)'),
            ),
          ),
      ],
    );
  }
}

class _ProofError extends StatelessWidget {
  const _ProofError({required this.message, required this.onRetry});

  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(message, style: const TextStyle(color: AppColors.danger)),
        TextButton(onPressed: onRetry, child: const Text('Coba lagi')),
      ],
    ),
  );
}
