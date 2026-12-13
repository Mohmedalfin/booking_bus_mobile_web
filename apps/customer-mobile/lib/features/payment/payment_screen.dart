import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/catalog_photo.dart';
import '../booking/booking_success_screen.dart';
import 'payment_section.dart';

enum PaymentMethod { bank, qris, cash }

/// Pilih metode pembayaran untuk satu invoice (DP atau pelunasan). Pembayaran tetap manual:
/// customer membayar di luar aplikasi lalu mengunggah bukti; admin memverifikasi (BR-PAY-17).
/// Nominal berasal dari invoice server; klien hanya menampilkannya.
class PaymentScreen extends StatelessWidget {
  const PaymentScreen({super.key, required this.bookingId, this.invoiceKind});
  final String bookingId;

  /// `DP` atau `BALANCE`; null = invoice terbuka pertama.
  final String? invoiceKind;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).api;
    return Scaffold(
      appBar: AppBar(title: const Text('Pembayaran')),
      body: AsyncView<(Booking, PaymentInstructions?)>(
        load: () async =>
            (await api.booking(bookingId), await api.paymentInstructions()),
        builder: (context, data, reload) =>
            _PaymentBody(booking: data.$1, info: data.$2, kind: invoiceKind),
      ),
    );
  }
}

class _PaymentBody extends StatefulWidget {
  const _PaymentBody({
    required this.booking,
    required this.info,
    required this.kind,
  });
  final Booking booking;
  final PaymentInstructions? info;
  final String? kind;

  @override
  State<_PaymentBody> createState() => _PaymentBodyState();
}

class _PaymentBodyState extends State<_PaymentBody> {
  PaymentMethod? _method;

  InvoiceSummary? get _invoice {
    for (final i in widget.booking.invoices) {
      if (i.isOpen && (widget.kind == null || i.kind == widget.kind)) return i;
    }
    return null;
  }

  List<PaymentMethod> get _methods {
    final info = widget.info;
    if (info == null) return const [];
    return [
      if (info.accounts.isNotEmpty) PaymentMethod.bank,
      if (info.qris != null) PaymentMethod.qris,
      if (info.cashNote != null) PaymentMethod.cash,
    ];
  }

  Future<void> _pay(InvoiceSummary invoice) async {
    final method = _method;
    // Tanpa metode terkonfigurasi, bukti tetap dapat diunggah (rekening diinformasikan admin).
    if (method == PaymentMethod.cash) return;
    if (method == null && _methods.isNotEmpty) return;
    final done = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => UploadProofScreen(
          booking: widget.booking,
          invoice: invoice,
          methodLabel: method == PaymentMethod.bank ? 'Transfer Bank' : 'QRIS',
        ),
      ),
    );
    if (done == true && mounted) {
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => BookingSuccessScreen(code: widget.booking.code),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    final invoice = _invoice;
    if (invoice == null) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text(
            'Tidak ada tagihan yang perlu dibayar untuk pesanan ini.',
            textAlign: TextAlign.center,
          ),
        ),
      );
    }
    final methods = _methods;
    final isDp = invoice.kind == 'DP';
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Total Pembayaran',
                  style: TextStyle(
                    color: AppColors.gold,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  formatRupiah(invoice.amount),
                  style: const TextStyle(
                    fontSize: 26,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  isDp
                      ? 'Uang muka (DP) pesanan ${b.code}'
                      : 'Pelunasan ${b.code}',
                  style: const TextStyle(color: AppColors.muted),
                ),
                if (isDp) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Total pesanan ${formatRupiah(b.total)} · sisa pelunasan ${formatRupiah(b.balanceAmount)}',
                    style: const TextStyle(
                      color: AppColors.muted,
                      fontSize: 13,
                    ),
                  ),
                ],
                if (invoice.dueAt != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Bayar sebelum ${formatDateTime(invoice.dueAt!)}',
                    style: const TextStyle(fontSize: 13),
                  ),
                ],
                const SizedBox(height: 12),
                if (methods.isEmpty)
                  const Text(
                    'Metode pembayaran belum tersedia. Hubungi admin PO sebelum membayar.',
                  )
                else
                  for (final m in methods)
                    _MethodTile(
                      method: m,
                      info: widget.info!,
                      selected: _method == m,
                      onTap: () => setState(() => _method = m),
                    ),
              ],
            ),
          ),
        ),
        if (_method != null) ...[
          const SizedBox(height: 12),
          _MethodDetail(
            key: ValueKey(_method),
            method: _method!,
            info: widget.info!,
            amount: invoice.amount,
          ),
        ],
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            onPressed:
                (_method == PaymentMethod.cash ||
                    (_method == null && methods.isNotEmpty))
                ? null
                : () => _pay(invoice),
            child: const Text('Bayar'),
          ),
        ),
        const SizedBox(height: 8),
        Text(
          _method == PaymentMethod.cash
              ? 'Pembayaran tunai belum diproses lewat aplikasi. Hubungi admin PO untuk konfirmasi.'
              : 'Setelah membayar, unggah bukti pembayaran. Admin akan memverifikasinya.',
          textAlign: TextAlign.center,
          style: const TextStyle(color: AppColors.muted, fontSize: 12),
        ),
      ],
    );
  }
}

class _MethodTile extends StatelessWidget {
  const _MethodTile({
    required this.method,
    required this.info,
    required this.selected,
    required this.onTap,
  });
  final PaymentMethod method;
  final PaymentInstructions info;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final (icon, title, subtitle) = switch (method) {
      PaymentMethod.bank => (
        Icons.account_balance,
        'Transfer Bank',
        info.accounts.map((a) => a.bankName).join(' · '),
      ),
      PaymentMethod.qris => (
        Icons.qr_code_2,
        'QRIS',
        'Scan cepat menggunakan aplikasi e-wallet',
      ),
      PaymentMethod.cash => (
        Icons.payments_outlined,
        'Cash',
        'Bayar langsung saat keberangkatan',
      ),
    };
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Semantics(
        container: true,
        button: true,
        selected: selected,
        label: '$title. $subtitle',
        onTap: onTap,
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: onTap,
          child: Ink(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(12),
              border: Border.all(
                color: selected ? AppColors.gold : AppColors.border,
                width: selected ? 1.5 : 1,
              ),
            ),
            child: ExcludeSemantics(
              child: Row(
                children: [
                  Icon(icon, color: AppColors.gold),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          title,
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        Text(
                          subtitle,
                          style: const TextStyle(
                            color: AppColors.muted,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                  if (selected)
                    const Icon(Icons.check_circle, color: AppColors.gold),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _MethodDetail extends StatelessWidget {
  const _MethodDetail({
    super.key,
    required this.method,
    required this.info,
    required this.amount,
  });
  final PaymentMethod method;
  final PaymentInstructions info;
  final String amount;

  @override
  Widget build(BuildContext context) {
    final children = switch (method) {
      PaymentMethod.bank => [
        const Text(
          'Transfer ke salah satu rekening',
          style: TextStyle(color: AppColors.gold, fontWeight: FontWeight.w700),
        ),
        for (final a in info.accounts) _AccountRow(account: a),
      ],
      PaymentMethod.qris => [
        const Text(
          'Scan QRIS',
          style: TextStyle(color: AppColors.gold, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 8),
        Center(
          child: ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: ColoredBox(
              color: Colors.white,
              child: Padding(
                padding: const EdgeInsets.all(8),
                child: Semantics(
                  image: true,
                  label: 'Kode QRIS ${info.qris!.label}',
                  child: ExcludeSemantics(
                    child: CatalogPhoto(
                      photoKey: info.qris!.imageKey,
                      width: 200,
                      height: 200,
                      radius: 0,
                      fallbackIcon: Icons.qr_code_2,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
        const SizedBox(height: 8),
        Center(child: Text(info.qris!.label)),
        Center(
          child: Text(
            'Nominal ${formatRupiah(amount)}',
            style: const TextStyle(color: AppColors.muted),
          ),
        ),
      ],
      PaymentMethod.cash => [
        const Text(
          'Bayar langsung',
          style: TextStyle(color: AppColors.gold, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 6),
        Text(info.cashNote!),
      ],
    };
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        // SelectionArea: nomor rekening dapat disalin dan tetap terbaca pembaca layar.
        child: SelectionArea(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ...children,
              if (info.note != null && method != PaymentMethod.cash) ...[
                const SizedBox(height: 8),
                Text(
                  info.note!,
                  style: const TextStyle(color: AppColors.muted, fontSize: 13),
                ),
              ],
              if (method != PaymentMethod.cash) ...[
                const SizedBox(height: 8),
                Text(
                  'Nominal harus sama persis: ${formatRupiah(amount)}',
                  style: const TextStyle(fontSize: 13),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _AccountRow extends StatelessWidget {
  const _AccountRow({required this.account});
  final PaymentAccount account;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 10),
    child: Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                account.bankName,
                style: const TextStyle(color: AppColors.muted, fontSize: 13),
              ),
              Text(
                account.accountNumber,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w600,
                ),
              ),
              Text('a.n. ${account.accountHolder}'),
            ],
          ),
        ),
        IconButton(
          tooltip: 'Salin nomor rekening',
          icon: const Icon(Icons.copy, size: 20),
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: account.accountNumber));
            if (context.mounted) {
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Nomor rekening disalin')),
              );
            }
          },
        ),
      ],
    ),
  );
}
