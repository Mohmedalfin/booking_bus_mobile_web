import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/download.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';

/// AD-verifikasi pembayaran (BR-PAY-17): admin mencocokkan bukti dengan mutasi bank.
class PaymentsScreen extends StatefulWidget {
  const PaymentsScreen({super.key});

  @override
  State<PaymentsScreen> createState() => _PaymentsScreenState();
}

class _PaymentsScreenState extends State<PaymentsScreen> {
  String _status = 'PENDING_REVIEW';
  PaymentProof? _selected;
  int _generation = 0;

  void _refresh() => setState(() {
    _generation++;
    _selected = null;
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        SizedBox(
          width: 380,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.all(16),
                child: SegmentedButton<String>(
                  showSelectedIcon: false,
                  segments: const [
                    ButtonSegment(
                      value: 'PENDING_REVIEW',
                      label: Text('Menunggu'),
                    ),
                    ButtonSegment(value: 'APPROVED', label: Text('Disetujui')),
                    ButtonSegment(value: 'REJECTED', label: Text('Ditolak')),
                  ],
                  selected: {_status},
                  onSelectionChanged: (s) => setState(() {
                    _status = s.first;
                    _selected = null;
                    _generation++;
                  }),
                ),
              ),
              Expanded(
                child: AsyncView<ListPage<PaymentProof>>(
                  key: ValueKey('$_status-$_generation'),
                  load: () => AppScope.of(context).api.proofs(status: _status),
                  isEmpty: (p) => p.items.isEmpty,
                  emptyMessage: _status == 'PENDING_REVIEW'
                      ? 'Tidak ada bukti yang menunggu verifikasi.'
                      : 'Tidak ada data.',
                  builder: (context, page, reload) => ListView(
                    children: [
                      for (final p in page.items)
                        ListTile(
                          selected: _selected?.id == p.id,
                          title: Text(
                            '${p.kind == 'DP' ? 'DP' : 'Pelunasan'} · ${formatRupiah(p.declaredAmount)}',
                          ),
                          subtitle: Text(
                            '${p.senderName ?? 'Pengirim tidak diisi'}\n${formatDateTime(p.submittedAt)}',
                          ),
                          isThreeLine: true,
                          onTap: () => setState(() => _selected = p),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        const VerticalDivider(width: 1),
        Expanded(
          child: _selected == null
              ? const Center(child: Text('Pilih bukti untuk ditinjau.'))
              : ProofReviewPanel(
                  key: ValueKey(_selected!.id),
                  proof: _selected!,
                  onDone: _refresh,
                ),
        ),
      ],
    );
  }
}

class ProofReviewPanel extends StatefulWidget {
  const ProofReviewPanel({
    super.key,
    required this.proof,
    required this.onDone,
  });
  final PaymentProof proof;
  final VoidCallback onDone;

  @override
  State<ProofReviewPanel> createState() => _ProofReviewPanelState();
}

class _ProofReviewPanelState extends State<ProofReviewPanel> {
  final _amount = TextEditingController();
  late final Future<Booking> _booking = AppScope.of(
    context,
  ).api.booking(widget.proof.bookingId);
  late final Future<BinaryResponse> _file = AppScope.of(
    context,
  ).api.proofFile(widget.proof.id);
  bool _busy = false;

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  Future<void> _approve(Booking booking) async {
    final invoice = booking.invoice(widget.proof.kind);
    final typed = _amount.text.trim();
    if (!isRupiahAmount(typed)) {
      showError(
        context,
        const ApiException(
          code: 'INVALID_AMOUNT',
          message: 'Nominal tidak valid',
        ),
      );
      return;
    }
    // Admin harus mengetik nominal sesuai mutasi bank; tidak diisi otomatis agar tidak sekadar distempel.
    if (invoice != null && typed != invoice.amount) {
      showError(
        context,
        const ApiException(
          code: 'PROOF_AMOUNT_MISMATCH',
          message: 'Nominal berbeda',
        ),
      );
      return;
    }
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Setujui pembayaran?'),
        content: Text(
          'Dana ${formatRupiah(typed)} untuk ${booking.code} akan dicatat sebagai diterima.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Setujui'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = true);
    try {
      final result = await AppScope.of(context).api.approveProof(
        widget.proof.id,
        expectedVersion: widget.proof.version,
        verifiedAmount: typed,
      );
      if (!mounted) return;
      if (result.needsReconciliation) {
        await showDialog<void>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Perlu rekonsiliasi'),
            content: Text(
              'Dana dicatat tetapi tidak dialokasikan (${reasonLabels[result.reasonCode] ?? result.reasonCode}). '
              'Tindak lanjuti di menu Rekonsiliasi.',
            ),
            actions: [
              FilledButton(
                onPressed: () => Navigator.pop(context),
                child: const Text('Mengerti'),
              ),
            ],
          ),
        );
      } else {
        showInfo(
          context,
          result.outcome == 'DP_CONFIRMED'
              ? 'DP terverifikasi, pesanan terkonfirmasi.'
              : 'Pelunasan tercatat.',
        );
      }
      widget.onDone();
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reject() async {
    final note = await askText(
      context,
      title: 'Tolak bukti',
      label: 'Alasan (dilihat customer)',
      maxLength: 1000,
    );
    if (note == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.rejectProof(
        widget.proof.id,
        expectedVersion: widget.proof.version,
        note: note,
      );
      if (mounted) showInfo(context, 'Bukti ditolak.');
      widget.onDone();
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.proof;
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        FutureBuilder<Booking>(
          future: _booking,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const LinearProgressIndicator();
            }
            if (snapshot.hasError) {
              return ErrorRetry(
                message: 'Gagal memuat pesanan.',
                onRetry: () => setState(() {}),
              );
            }
            final b = snapshot.requireData;
            final invoice = b.invoice(p.kind);
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${b.code} · ${b.packageName}',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                Text('${b.contactName} · ${b.contactPhone}'),
                Text(
                  'Status pesanan: ${bookingStatusLabels[b.effectiveStatus] ?? b.effectiveStatus} (${b.displayStatus})',
                ),
                if (b.holdExpiresAt != null &&
                    b.effectiveStatus == 'AWAITING_DP')
                  Text('Hold DP sampai ${formatDateTime(b.holdExpiresAt!)}'),
                const SizedBox(height: 12),
                Text(
                  'Tagihan ${p.kind == 'DP' ? 'DP' : 'pelunasan'}: ${invoice == null ? '-' : formatRupiah(invoice.amount)} (${invoice?.status ?? '-'})',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                Text(
                  'Nominal dilaporkan customer: ${formatRupiah(p.declaredAmount)}${p.senderName == null ? '' : ' · pengirim ${p.senderName}'}',
                ),
                Text(
                  'Diunggah ${formatDateTime(p.submittedAt)} · ${formatSize(p.sizeBytes)}',
                ),
              ],
            );
          },
        ),
        const SizedBox(height: 16),
        FutureBuilder<BinaryResponse>(
          future: _file,
          builder: (context, snapshot) {
            if (snapshot.connectionState != ConnectionState.done) {
              return const LinearProgressIndicator();
            }
            if (snapshot.hasError) {
              return const Text('File bukti tidak dapat dimuat.');
            }
            final file = snapshot.requireData;
            if (file.contentType.startsWith('image/')) {
              return ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 420),
                child: Image.memory(
                  file.bytes,
                  fit: BoxFit.contain,
                  errorBuilder: (_, _, _) =>
                      const Text('Gambar tidak dapat ditampilkan.'),
                ),
              );
            }
            return OutlinedButton.icon(
              icon: const Icon(Icons.picture_as_pdf),
              onPressed: () =>
                  saveBytes(file.bytes, 'bukti-${p.id}.pdf', file.contentType),
              label: const Text('Unduh PDF bukti'),
            );
          },
        ),
        const SizedBox(height: 20),
        if (p.isPending)
          FutureBuilder<Booking>(
            future: _booking,
            builder: (context, snapshot) {
              final booking = snapshot.data;
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Cocokkan dengan mutasi rekening, lalu ketik nominal yang masuk:',
                  ),
                  const SizedBox(height: 8),
                  SizedBox(
                    width: 280,
                    child: TextField(
                      controller: _amount,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(
                        labelText: 'Nominal terverifikasi (Rp)',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      FilledButton(
                        onPressed: (_busy || booking == null)
                            ? null
                            : () => _approve(booking),
                        child: const Text('Setujui'),
                      ),
                      const SizedBox(width: 12),
                      OutlinedButton(
                        onPressed: _busy ? null : _reject,
                        child: const Text('Tolak'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Nominal harus sama persis dengan invoice. Jika berbeda, tolak dengan catatan.',
                  ),
                ],
              );
            },
          )
        else
          Text(
            'Status: ${p.status == 'APPROVED' ? 'Disetujui' : 'Ditolak'}${p.reviewNote == null ? '' : ' — ${p.reviewNote}'}',
          ),
      ],
    );
  }
}

String formatSize(int bytes) => bytes >= 1024 * 1024
    ? '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB'
    : '${(bytes / 1024).ceil()} KB';
