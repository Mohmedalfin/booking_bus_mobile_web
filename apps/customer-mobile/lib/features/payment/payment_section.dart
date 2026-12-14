import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import 'payment_screen.dart';

/// Bagian pembayaran pada detail pesanan: riwayat bukti beserta catatan admin, dan tombol
/// bayar / unggah ulang selama pesanan masih dapat dibayar (Pending atau DP Dibayar) dan
/// tidak ada bukti yang sedang diperiksa.
class PaymentSection extends StatefulWidget {
  const PaymentSection({
    super.key,
    required this.booking,
    required this.onChanged,
  });
  final Booking booking;
  final Future<void> Function() onChanged;

  @override
  State<PaymentSection> createState() => _PaymentSectionState();
}

class _PaymentSectionState extends State<PaymentSection> {
  late Future<List<Payment>> _payments = _load();

  Future<List<Payment>> _load() =>
      AppScope.of(context).api.payments(widget.booking.id);

  void _refresh() {
    final next = _load();
    setState(() {
      _payments = next;
    });
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Pembayaran', style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 4),
        Text(
          'Terbayar ${formatRupiah(b.totalDibayar)} · sisa tagihan ${formatRupiah(b.sisaTagihan)}',
        ),
        if (b.menungguPembayaran)
          Text(
            'Batas pembayaran ${formatDateTime(b.batasBayar)}',
            style: const TextStyle(color: AppColors.muted, fontSize: 13),
          ),
        if (b.menungguPelunasan && b.batasPelunasan != null)
          Text(
            'Lunasi sebelum ${formatDate(b.batasPelunasan!)}. Jika tidak, pesanan dibatalkan dan DP tidak dikembalikan.',
            style: const TextStyle(color: AppColors.gold, fontSize: 13),
          ),
        if (b.status == 'Dibatalkan' && b.danaPembatalan != null)
          Text(
            b.danaPembatalan == 'HANGUS'
                ? 'Pesanan dibatalkan; pembayaran yang sudah masuk tidak dikembalikan.'
                : 'Pesanan dibatalkan oleh PO; pembayaran Anda akan dikembalikan oleh admin (proses manual).',
            style: const TextStyle(color: AppColors.muted, fontSize: 13),
          ),
        const SizedBox(height: 8),
        FutureBuilder<List<Payment>>(
          future: _payments,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const LinearProgressIndicator();
            }
            if (snapshot.hasError) {
              return ErrorRetry(
                message: 'Gagal memuat bukti pembayaran.',
                onRetry: _refresh,
              );
            }
            final payments = snapshot.requireData;
            final waiting = payments.any((p) => p.menunggu);
            final rejected = payments.isNotEmpty && payments.first.ditolak;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final p in payments) _ProofTile(payment: p),
                if (b.dapatDibayar && !waiting)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: OutlinedButton.icon(
                      icon: const Icon(Icons.payments_outlined),
                      label: Text(
                        rejected
                            ? 'Unggah ulang bukti'
                            : (b.menungguPelunasan
                                  ? 'Bayar pelunasan'
                                  : 'Bayar sekarang'),
                      ),
                      onPressed: () async {
                        await Navigator.of(context).push<void>(
                          MaterialPageRoute<void>(
                            builder: (_) => PaymentScreen(bookingId: b.id),
                          ),
                        );
                        if (mounted) {
                          _refresh();
                          await widget.onChanged();
                        }
                      },
                    ),
                  ),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _ProofTile extends StatelessWidget {
  const _ProofTile({required this.payment});
  final Payment payment;

  @override
  Widget build(BuildContext context) {
    final (label, color) = switch (payment.status) {
      'Diterima' => ('Terverifikasi', AppColors.success),
      'Ditolak' => ('Ditolak', AppColors.danger),
      _ => ('Menunggu verifikasi admin', AppColors.gold),
    };
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Semantics(
        container: true,
        label:
            'Bukti ${payment.jenis == 'DP' ? 'DP' : 'pelunasan'} ${payment.metode} ${formatRupiah(payment.nominal)}: $label${payment.catatanAdmin == null ? '' : '. Catatan admin: ${payment.catatanAdmin}'}',
        child: ExcludeSemantics(
          child: Text.rich(
            TextSpan(
              children: [
                TextSpan(
                  text:
                      'Bukti ${payment.jenis == 'DP' ? 'DP' : 'pelunasan'} ${payment.metode} (${formatRupiah(payment.nominal)}): ',
                ),
                TextSpan(
                  text: label,
                  style: TextStyle(color: color, fontWeight: FontWeight.w600),
                ),
                if (payment.catatanAdmin != null)
                  TextSpan(text: '\nCatatan admin: ${payment.catatanAdmin}'),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Memilih berkas (JPG/PNG/PDF ≤ 5 MB) lalu mengunggah. Nominal ditetapkan server.
class UploadProofScreen extends StatefulWidget {
  const UploadProofScreen({
    super.key,
    required this.booking,
    required this.metode,
    required this.jenis,
    required this.nominal,
  });
  final Booking booking;

  /// `DP` atau `Pelunasan`; nominal hanya ditampilkan, server yang menetapkan.
  final String jenis;
  final int nominal;

  /// `Transfer` atau `QRIS`.
  final String metode;

  @override
  State<UploadProofScreen> createState() => _UploadProofScreenState();
}

class _UploadProofScreenState extends State<UploadProofScreen> {
  PlatformFile? _file;
  bool _busy = false;
  String? _fileError;

  Future<void> _choose() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['jpg', 'jpeg', 'png', 'pdf'],
      withData: true,
    );
    final file = result?.files.single;
    if (file == null) return;
    setState(() {
      _file = file;
      _fileError = file.size > maxProofBytes
          ? 'Ukuran file maksimal 5 MB.'
          : null;
    });
  }

  Future<void> _upload() async {
    final file = _file;
    if (file == null || file.bytes == null || _fileError != null) return;
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.uploadProof(
        widget.booking.id,
        metode: widget.metode,
        jenis: widget.jenis,
        bytes: file.bytes!,
        filename: file.name,
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Bukti terkirim. Menunggu verifikasi admin.'),
        ),
      );
      Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final file = _file;
    return Scaffold(
      appBar: AppBar(title: const Text('Unggah bukti pembayaran')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Nominal yang harus dibayar',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          Text(
            formatRupiah(widget.nominal),
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 4),
          Text(
            'Pembayaran: ${widget.jenis == 'DP' ? 'DP' : 'Pelunasan'} · ${widget.metode}',
          ),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            onPressed: _busy ? null : _choose,
            icon: const Icon(Icons.attach_file),
            label: Text(
              file == null
                  ? 'Pilih file (JPG, PNG, PDF · maks. 5 MB)'
                  : '${file.name} · ${formatSize(file.size)}',
            ),
          ),
          if (_fileError != null)
            Text(
              _fileError!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: (_busy || file == null || _fileError != null)
                ? null
                : _upload,
            child: _busy
                ? const SizedBox(
                    height: 18,
                    width: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Text('Kirim bukti'),
          ),
        ],
      ),
    );
  }
}
