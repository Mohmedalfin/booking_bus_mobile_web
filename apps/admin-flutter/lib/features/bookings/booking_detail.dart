import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/download.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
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

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.pop(context, _changed);
      },
      child: Dialog(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 820, maxHeight: 720),
          child: AsyncView<_Data>(
            key: ValueKey(_generation),
            load: _load,
            builder: (context, data, reload) {
              final a = data.$1;
              final b = a.booking;
              final r = b.rincianHarga;
              return Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(24, 20, 12, 8),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            b.kodeBooking,
                            style: Theme.of(context).textTheme.titleLarge
                                ?.copyWith(color: AppColors.gold),
                          ),
                        ),
                        StatusChip(b.status),
                        IconButton(
                          tooltip: 'Tutup',
                          onPressed: () => Navigator.pop(context, _changed),
                          icon: const Icon(Icons.close),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: ListView(
                      padding: const EdgeInsets.symmetric(horizontal: 24),
                      children: [
                        _Section('Customer', [
                          InfoRow('Nama', a.namaCustomer),
                          InfoRow('Nomor HP', a.noHpCustomer ?? '-'),
                        ]),
                        _Section('Perjalanan', [
                          InfoRow('Paket', b.namaPaket),
                          InfoRow('Bus', b.namaBus),
                          InfoRow(
                            'Tanggal',
                            '${formatDayRange(b.tanggalBerangkat, b.tanggalPulang)} (${b.jumlahHari} hari)',
                          ),
                          InfoRow('Peserta', '${b.jumlahPeserta} orang'),
                          InfoRow('Penjemputan', b.titikJemput ?? '-'),
                          InfoRow('Tujuan', b.tujuan ?? '-'),
                          if (b.catatan != null) InfoRow('Catatan', b.catatan!),
                          if (b.alasanBatal != null)
                            InfoRow('Alasan batal', b.alasanBatal!),
                        ]),
                        _Section('Rincian Harga', [
                          InfoRow(
                            'Harga paket',
                            '${formatRupiah(r.hargaPaket)} × ${r.jumlahPeserta} = ${formatRupiah(r.subtotalPaket)}',
                          ),
                          InfoRow(
                            'Harga bus',
                            '${formatRupiah(r.tarifPerhari)} × ${r.jumlahHari} = ${formatRupiah(r.subtotalBus)}',
                          ),
                          InfoRow(
                            'Total',
                            formatRupiah(b.totalHarga),
                            bold: true,
                          ),
                          InfoRow('Terbayar', formatRupiah(b.totalDibayar)),
                          InfoRow('Sisa tagihan', formatRupiah(b.sisaTagihan)),
                          if (b.status == 'Pending')
                            InfoRow(
                              'Batas bayar',
                              formatDateTime(b.batasBayar),
                            ),
                          if (b.nominalDp != null)
                            InfoRow('DP (30%)', formatRupiah(b.nominalDp!)),
                          if (b.status == 'DP Dibayar' &&
                              b.batasPelunasan != null)
                            InfoRow(
                              'Batas pelunasan',
                              formatDate(b.batasPelunasan!),
                            ),
                          if (b.danaPembatalan != null)
                            InfoRow(
                              'Dana',
                              b.danaPembatalan == 'HANGUS'
                                  ? 'Hangus (tidak dikembalikan)'
                                  : 'Dikembalikan ke customer (proses manual)',
                            ),
                        ]),
                        _Section('Pembayaran', [
                          if (data.$2.isEmpty)
                            const Text(
                              'Belum ada bukti pembayaran.',
                              style: TextStyle(color: AppColors.muted),
                            ),
                          for (final p in data.$2)
                            ListTile(
                              contentPadding: EdgeInsets.zero,
                              title: Text(
                                '${p.jenis == 'DP' ? 'DP' : 'Pelunasan'} · ${p.metode} · ${formatRupiah(p.nominal)}',
                              ),
                              subtitle: Text(
                                '${formatDateTime(p.dibuatPada)}${p.catatanAdmin == null ? '' : '\nCatatan: ${p.catatanAdmin}'}',
                              ),
                              trailing: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  StatusChip(p.status),
                                  const SizedBox(width: 8),
                                  TextButton(
                                    onPressed: () async {
                                      final ch = await showPaymentReview(
                                        context,
                                        payment: p,
                                        kodeBooking: b.kodeBooking,
                                        namaCustomer: a.namaCustomer,
                                      );
                                      if (ch == true) {
                                        _changed = true;
                                        if (mounted) {
                                          setState(() => _generation++);
                                        }
                                      }
                                    },
                                    child: Text(
                                      p.menunggu ? 'Tinjau' : 'Lihat',
                                    ),
                                  ),
                                ],
                              ),
                            ),
                        ]),
                        const SizedBox(height: 12),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.all(20),
                    child: Row(
                      children: [
                        OutlinedButton.icon(
                          onPressed: () => _invoice(b),
                          icon: const Icon(Icons.download),
                          label: const Text('Invoice PDF'),
                        ),
                        const Spacer(),
                        if (b.status == 'Pending' ||
                            b.status == 'DP Dibayar' ||
                            b.status == 'Lunas')
                          OutlinedButton(
                            onPressed: _busy ? null : () => _cancel(b),
                            style: OutlinedButton.styleFrom(
                              foregroundColor: AppColors.danger,
                              side: const BorderSide(color: AppColors.danger),
                            ),
                            child: const Text('Batalkan'),
                          ),
                        if (b.status == 'Lunas') ...[
                          const SizedBox(width: 12),
                          FilledButton(
                            onPressed: _busy ? null : _complete,
                            child: const Text('Tandai Selesai'),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _Section extends StatelessWidget {
  const _Section(this.title, this.children);
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: const TextStyle(
            color: AppColors.gold,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 6),
        ...children,
      ],
    ),
  );
}
