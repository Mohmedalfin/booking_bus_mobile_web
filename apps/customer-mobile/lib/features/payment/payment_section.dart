import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';

/// Pembayaran manual (BR-PAY-17): unggah bukti transfer lalu tunggu verifikasi admin.
/// Nominal ditetapkan server (invoice); klien hanya menampilkannya.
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
  late Future<List<PaymentProof>> _proofs = _load();

  Future<List<PaymentProof>> _load() =>
      AppScope.of(context).api.proofs(widget.booking.id);

  void _refresh() {
    final next = _load();
    setState(() {
      _proofs = next;
    });
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    final open = [
      for (final i in b.invoices)
        if (i.isOpen) i,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Pembayaran', style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 4),
        for (final i in b.invoices)
          Text(
            '${i.kind == 'DP' ? 'DP' : 'Pelunasan'}: ${formatRupiah(i.amount)} — ${_invoiceLabel(i)}',
          ),
        const SizedBox(height: 8),
        FutureBuilder<List<PaymentProof>>(
          future: _proofs,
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
            final proofs = snapshot.requireData;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final p in proofs) _ProofTile(proof: p),
                for (final invoice in open)
                  if (!proofs.any((p) => p.kind == invoice.kind && p.isPending))
                    Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: OutlinedButton.icon(
                        icon: const Icon(Icons.upload_file),
                        label: Text(
                          'Unggah bukti ${invoice.kind == 'DP' ? 'DP' : 'pelunasan'}',
                        ),
                        onPressed: () async {
                          final done = await Navigator.of(context).push<bool>(
                            MaterialPageRoute<bool>(
                              builder: (_) => UploadProofScreen(
                                booking: b,
                                invoice: invoice,
                              ),
                            ),
                          );
                          if (done == true) {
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

  String _invoiceLabel(InvoiceSummary i) => switch (i.status) {
    'PAID' => 'lunas',
    'OPEN' =>
      i.dueAt == null
          ? 'menunggu pembayaran'
          : 'bayar sebelum ${formatDateTime(i.dueAt!)}',
    'EXPIRED' => 'kedaluwarsa',
    _ => 'dibatalkan',
  };
}

class _ProofTile extends StatelessWidget {
  const _ProofTile({required this.proof});
  final PaymentProof proof;

  @override
  Widget build(BuildContext context) {
    final (label, color) = switch (proof.status) {
      'APPROVED' => ('Terverifikasi', const Color(0xFF1B7F3B)),
      'REJECTED' => ('Ditolak', const Color(0xFF8A1C1C)),
      _ => ('Menunggu verifikasi admin', const Color(0xFF8A5A00)),
    };
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Text.rich(
        TextSpan(
          children: [
            TextSpan(
              text:
                  'Bukti ${proof.kind == 'DP' ? 'DP' : 'pelunasan'} (${formatRupiah(proof.declaredAmount)}): ',
            ),
            TextSpan(
              text: label,
              style: TextStyle(color: color, fontWeight: FontWeight.w600),
            ),
            if (proof.reviewNote != null)
              TextSpan(text: '\nCatatan admin: ${proof.reviewNote}'),
          ],
        ),
      ),
    );
  }
}

/// Memilih berkas (JPG/PNG/PDF ≤ 5 MB), menampilkan nominal invoice, mengunggah.
class UploadProofScreen extends StatefulWidget {
  const UploadProofScreen({
    super.key,
    required this.booking,
    required this.invoice,
  });
  final Booking booking;
  final InvoiceSummary invoice;

  @override
  State<UploadProofScreen> createState() => _UploadProofScreenState();
}

class _UploadProofScreenState extends State<UploadProofScreen> {
  final _sender = TextEditingController();
  PlatformFile? _file;
  bool _busy = false;
  String? _fileError;

  @override
  void dispose() {
    _sender.dispose();
    super.dispose();
  }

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
        kind: widget.invoice.kind,
        bytes: file.bytes!,
        filename: file.name,
        amount: widget.invoice.amount,
        senderName: _sender.text.trim(),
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
      appBar: AppBar(title: const Text('Unggah bukti transfer')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Nominal yang harus ditransfer',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          Text(
            formatRupiah(widget.invoice.amount),
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 4),
          const Text('Nominal harus sama persis dengan invoice.'),
          const SizedBox(height: 12),
          const _BankInfo(),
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
          const SizedBox(height: 12),
          TextField(
            controller: _sender,
            maxLength: 120,
            decoration: const InputDecoration(
              labelText: 'Nama pengirim (opsional)',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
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

/// Rekening tujuan transfer dari server; admin PO yang mengisi (tidak ada nilai bawaan di klien).
class _BankInfo extends StatefulWidget {
  const _BankInfo();

  @override
  State<_BankInfo> createState() => _BankInfoState();
}

class _BankInfoState extends State<_BankInfo> {
  Future<PaymentInstructions?>? _future;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _future ??= AppScope.of(context).api.paymentInstructions();
  }

  void _retry() {
    final next = AppScope.of(context).api.paymentInstructions();
    setState(() {
      _future = next;
    });
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<PaymentInstructions?>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const LinearProgressIndicator();
        }
        if (snapshot.hasError) {
          return Row(
            children: [
              const Expanded(
                child: Text('Rekening tujuan belum dapat dimuat.'),
              ),
              TextButton(onPressed: _retry, child: const Text('Coba lagi')),
            ],
          );
        }
        final info = snapshot.data;
        if (info == null) {
          return const Text(
            'Rekening tujuan belum tersedia. Hubungi admin PO sebelum mentransfer.',
          );
        }
        return Card(
          margin: EdgeInsets.zero,
          child: Padding(
            padding: const EdgeInsets.all(12),
            // SelectionArea: nomor rekening dapat disalin dan tetap terbaca pembaca layar.
            child: SelectionArea(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Transfer ke ${info.bankName}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  Text(
                    info.accountNumber,
                    style: Theme.of(context).textTheme.titleLarge,
                  ),
                  Text('a.n. ${info.accountHolder}'),
                  if (info.note != null) Text(info.note!),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
