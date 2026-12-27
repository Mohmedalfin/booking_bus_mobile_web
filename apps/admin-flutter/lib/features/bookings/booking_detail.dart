import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/download.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/detail_dialog.dart';
import '../../core/ui/widgets.dart';
import '../payments/payment_review.dart';

/// Detail booking untuk admin. Mengembalikan true bila ada perubahan status.
Future<bool?> showBookingDetail(
  BuildContext context, {
  required String bookingId,
}) => showDialog<bool>(
  context: context,
  builder: (_) => _BookingDetailDialog(bookingId: bookingId),
);

typedef _Data = (AdminBooking, List<Payment>);

class _BookingDetailDialog extends StatefulWidget {
  const _BookingDetailDialog({required this.bookingId});
  final String bookingId;

  @override
  State<_BookingDetailDialog> createState() => _BookingDetailDialogState();
}

class _BookingDetailDialogState extends State<_BookingDetailDialog> {
  int _generation = 0;
  bool _changed = false;
  bool _busy = false;
  (AdminBooking, Payment)? _review;

  Future<_Data> _load() async {
    final api = AppScope.of(context).api;
    return (
      await api.booking(widget.bookingId),
      await api.bookingPayments(widget.bookingId),
    );
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() => _busy = true);
    try {
      await action();
      _changed = true;
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cancel(Booking b) async {
    if (b.totalDibayar > 0) {
      // DEC-R06: pembatalan oleh PO berarti dana dikembalikan; prosesnya manual di luar sistem.
      final ok = await confirm(
        context,
        title: 'Pembayaran sudah masuk',
        message:
            'Sudah terbayar ${formatRupiah(b.totalDibayar)}. Pembatalan oleh PO berarti dana dikembalikan ke customer (proses manual di luar sistem). Lanjutkan?',
        action: 'Lanjutkan',
      );
      if (!ok || !mounted) return;
    }
    final reason = await askText(
      context,
      title: 'Batalkan booking',
      label: 'Alasan pembatalan (wajib)',
    );
    if (reason == null || !mounted) return;
    await _run(
      () => AppScope.of(
        context,
      ).api.cancelBooking(widget.bookingId, alasan: reason),
    );
  }

  Future<void> _complete() async {
    final ok = await confirm(
      context,
      title: 'Tandai selesai?',
      message:
          'Perjalanan ditandai selesai. Hanya bisa setelah tanggal pulang terlewat dan tidak dapat dibatalkan.',
      action: 'Tandai selesai',
    );
    if (!ok || !mounted) return;
    await _run(
      () => AppScope.of(context).api.completeBooking(widget.bookingId),
    );
  }

  Future<void> _invoice(Booking b) async {
    try {
      final pdf = await AppScope.of(context).api.invoicePdf(b.id);
      saveBytes(pdf.bytes, 'invoice-${b.kodeBooking}.pdf', pdf.contentType);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  void _openPayment(AdminBooking entry, Payment payment) {
    setState(() => _review = (entry, payment));
  }

  void _returnFromPayment(bool changed) {
    setState(() {
      _review = null;
      if (changed) {
        _changed = true;
        _generation++;
      }
    });
  }

  @override
  Widget build(BuildContext context) => DetailDialog(
    child: _review != null
        ? PaymentReviewContent(
            payment: _review!.$2,
            kodeBooking: _review!.$1.booking.kodeBooking,
            namaCustomer: _review!.$1.namaCustomer,
            fromBooking: true,
            onFinished: _returnFromPayment,
            onClose: () => Navigator.pop(context, _changed),
          )
        : PopScope(
            canPop: false,
            onPopInvokedWithResult: (didPop, _) {
              if (!didPop && !_busy) Navigator.pop(context, _changed);
            },
            child: AsyncView<_Data>(
              key: ValueKey(_generation),
              load: _load,
              builder: (context, data, _) {
                final entry = data.$1;
                final booking = entry.booking;
                final canCancel = const [
                  'Pending',
                  'DP Dibayar',
                  'Lunas',
                ].contains(booking.status);
                return DetailDialogContent(
                  title: booking.kodeBooking,
                  subtitle: entry.namaCustomer,
                  status: StatusChip(booking.status),
                  onClose: () => Navigator.pop(context, _changed),
                  busy: _busy,
                  body: LayoutBuilder(
                    builder: (context, constraints) {
                      final trip = _TripDetails(entry: entry);
                      final price = _PriceSummary(booking: booking);
                      final history = _PaymentHistory(
                        payments: data.$2,
                        onOpen: (p) => _openPayment(entry, p),
                      );
                      if (constraints.maxWidth < 720) {
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            trip,
                            const SizedBox(height: 20),
                            price,
                            const SizedBox(height: 20),
                            history,
                          ],
                        );
                      }
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            flex: 3,
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                trip,
                                const SizedBox(height: 20),
                                history,
                              ],
                            ),
                          ),
                          const SizedBox(width: 24),
                          Expanded(flex: 2, child: price),
                        ],
                      );
                    },
                  ),
                  leadingAction: OutlinedButton.icon(
                    onPressed: _busy ? null : () => _invoice(booking),
                    icon: const Icon(Icons.download),
                    label: const Text('Invoice PDF'),
                  ),
                  actions: [
                    if (canCancel)
                      OutlinedButton(
                        onPressed: _busy ? null : () => _cancel(booking),
                        style: OutlinedButton.styleFrom(
                          foregroundColor: AppColors.danger,
                          side: const BorderSide(color: AppColors.danger),
                        ),
                        child: const Text('Batalkan'),
                      ),
                    if (booking.status == 'Lunas')
                      FilledButton(
                        onPressed: _busy ? null : _complete,
                        child: const Text('Tandai Selesai'),
                      ),
                  ],
                );
              },
            ),
          ),
  );
}

class _TripDetails extends StatelessWidget {
  const _TripDetails({required this.entry});

  final AdminBooking entry;

  @override
  Widget build(BuildContext context) {
    final booking = entry.booking;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Section('Customer', [
          DetailField('Nama', entry.namaCustomer),
          DetailField('Nomor HP', entry.noHpCustomer ?? '-'),
        ]),
        const SizedBox(height: 16),
        _Section('Perjalanan', [
          DetailField('Paket', booking.namaPaket),
          DetailField('Bus', booking.namaBus),
          DetailField(
            'Tanggal',
            '${formatDayRange(booking.tanggalBerangkat, booking.tanggalPulang)} (${booking.jumlahHari} hari)',
          ),
          DetailField('Peserta', '${booking.jumlahPeserta} orang'),
          DetailField('Penjemputan', booking.titikJemput ?? '-'),
          DetailField('Tujuan', booking.tujuan ?? '-'),
          if (booking.catatan != null) DetailField('Catatan', booking.catatan!),
          if (booking.alasanBatal != null)
            DetailField('Alasan batal', booking.alasanBatal!),
        ]),
      ],
    );
  }
}

class _PriceSummary extends StatelessWidget {
  const _PriceSummary({required this.booking});

  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final price = booking.rincianHarga;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.surfaceHigh,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: _Section('Rincian Harga', [
          const Text('Total', style: TextStyle(color: AppColors.muted)),
          const SizedBox(height: 4),
          Text(
            formatRupiah(booking.totalHarga),
            style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 8),
          DetailField('Terbayar', formatRupiah(booking.totalDibayar)),
          DetailField(
            'Sisa tagihan',
            formatRupiah(booking.sisaTagihan),
            bold: true,
          ),
          if (booking.status == 'Pending')
            DetailField('Batas bayar', formatDateTime(booking.batasBayar)),
          if (booking.nominalDp != null)
            DetailField('DP', formatRupiah(booking.nominalDp!)),
          if (booking.status == 'DP Dibayar' && booking.batasPelunasan != null)
            DetailField('Batas pelunasan', formatDate(booking.batasPelunasan!)),
          if (booking.danaPembatalan != null)
            DetailField(
              'Dana',
              booking.danaPembatalan == 'HANGUS'
                  ? 'Hangus (tidak dikembalikan)'
                  : 'Dikembalikan ke customer (proses manual)',
            ),
          const SizedBox(height: 8),
          const Divider(),
          const SizedBox(height: 8),
          DetailField(
            'Harga paket',
            '${formatRupiah(price.hargaPaket)} × ${price.jumlahPeserta} = ${formatRupiah(price.subtotalPaket)}',
          ),
          DetailField(
            'Harga bus',
            '${formatRupiah(price.tarifPerhari)} × ${price.jumlahHari} = ${formatRupiah(price.subtotalBus)}',
          ),
        ]),
      ),
    );
  }
}

class _PaymentHistory extends StatelessWidget {
  const _PaymentHistory({required this.payments, required this.onOpen});

  final List<Payment> payments;
  final ValueChanged<Payment> onOpen;

  @override
  Widget build(BuildContext context) => _Section('Riwayat pembayaran', [
    if (payments.isEmpty)
      const Text(
        'Belum ada bukti pembayaran.',
        style: TextStyle(color: AppColors.muted),
      ),
    for (final payment in payments) ...[
      const Divider(),
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 10,
          runSpacing: 6,
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${payment.jenis == 'DP' ? 'DP' : 'Pelunasan'} · ${payment.metode} · ${formatRupiah(payment.nominal)}',
                ),
                Text(
                  formatDateTime(payment.dibuatPada),
                  style: const TextStyle(color: AppColors.muted, fontSize: 13),
                ),
                if (payment.catatanAdmin != null)
                  Text(
                    'Catatan: ${payment.catatanAdmin!}',
                    style: const TextStyle(color: AppColors.muted),
                  ),
              ],
            ),
            Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 6,
              children: [
                StatusChip(payment.status),
                TextButton(
                  onPressed: () => onOpen(payment),
                  child: Text(payment.menunggu ? 'Tinjau' : 'Lihat'),
                ),
              ],
            ),
          ],
        ),
      ),
    ],
  ]);
}

class _Section extends StatelessWidget {
  const _Section(this.title, this.children);
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Text(
        title,
        style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
      ),
      const SizedBox(height: 8),
      ...children,
    ],
  );
}
