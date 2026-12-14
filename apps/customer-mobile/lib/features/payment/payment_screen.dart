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

/// Pilih metode pembayaran. Pembayaran manual: customer membayar di luar aplikasi lalu
/// mengunggah bukti; admin memverifikasi. Nominal = sisa tagihan dari server.
class PaymentScreen extends StatelessWidget {
  const PaymentScreen({super.key, required this.bookingId});
  final String bookingId;

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).api;
    return Scaffold(
      appBar: AppBar(title: const Text('Pembayaran')),
      body: AsyncView<(Booking, PaymentInstructions, List<Payment>)>(
        load: () async => (
          await api.booking(bookingId),
          await api.paymentInstructions(),
          await api.payments(bookingId),
        ),
        builder: (context, data, reload) => _PaymentBody(
          booking: data.$1,
          info: data.$2,
          waiting: data.$3.any((p) => p.menunggu),
        ),
      ),
    );
  }
}

class _PaymentBody extends StatefulWidget {
  const _PaymentBody({
    required this.booking,
    required this.info,
    required this.waiting,
  });
  final Booking booking;
  final PaymentInstructions info;
  final bool waiting;

  @override
  State<_PaymentBody> createState() => _PaymentBodyState();
}

class _PaymentBodyState extends State<_PaymentBody> {
  PaymentMethod? _method;

  /// BR-PAY-09: bila DP ditawarkan, DP dipilih lebih dulu; nominal tetap dari server.
  late bool _payDp = widget.booking.menawarkanDp;

  /// Jenis pembayaran yang dikirim ke server; nominalnya tidak dikirim klien.
  String get _jenis => _payDp ? 'DP' : 'Pelunasan';
  int get _amount =>
      _payDp ? widget.booking.nominalDp! : widget.booking.sisaTagihan;

  List<PaymentMethod> get _methods => [
    if (widget.info.transfer.isNotEmpty) PaymentMethod.bank,
    if (widget.info.qris != null) PaymentMethod.qris,
    if (widget.info.cashKeterangan != null) PaymentMethod.cash,
  ];

  Future<void> _pay() async {
    final method = _method;
    if (method == null || method == PaymentMethod.cash) return;
    final done = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => UploadProofScreen(
          booking: widget.booking,
          jenis: _jenis,
          nominal: _amount,
          metode: method == PaymentMethod.bank ? 'Transfer' : 'QRIS',
        ),
      ),
    );
    if (done == true && mounted) {
      await Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) =>
              BookingSuccessScreen(code: widget.booking.kodeBooking),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    if (!b.dapatDibayar || b.sisaTagihan <= 0) {
      return const _Notice(
        'Tidak ada tagihan yang perlu dibayar untuk pesanan ini.',
      );
    }
    if (widget.waiting) {
      return const _Notice(
        'Bukti pembayaran Anda sedang diverifikasi admin. Anda akan melihat statusnya di detail pesanan.',
      );
    }
    final methods = _methods;
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  b.menungguPelunasan ? 'Pelunasan' : 'Total Pembayaran',
                  style: const TextStyle(
                    color: AppColors.gold,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  formatRupiah(_amount),
                  style: const TextStyle(
                    fontSize: 26,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  'Pesanan ${b.kodeBooking}',
                  style: const TextStyle(color: AppColors.muted),
                ),
                const SizedBox(height: 4),
                Text(
                  b.menungguPelunasan
                      ? 'Lunasi sebelum ${formatDate(b.batasPelunasan!)}'
                      : 'Bayar sebelum ${formatDateTime(b.batasBayar)}',
                  style: const TextStyle(fontSize: 13),
                ),
                if (b.menungguPelunasan)
                  Text(
                    'DP terbayar ${formatRupiah(b.totalDibayar)} dari total ${formatRupiah(b.totalHarga)}',
                    style: const TextStyle(
                      color: AppColors.muted,
                      fontSize: 13,
                    ),
                  ),
                if (b.menawarkanDp) ...[
                  const SizedBox(height: 12),
                  const Text(
                    'Skema pembayaran',
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  _SchemeTile(
                    title: 'Bayar DP',
                    amount: b.nominalDp!,
                    note:
                        'Sisa ${formatRupiah(b.totalHarga - b.nominalDp!)} dilunasi paling lambat ${formatDate(b.batasPelunasan!)}',
                    selected: _payDp,
                    onTap: () => setState(() => _payDp = true),
                  ),
                  _SchemeTile(
                    title: 'Bayar Lunas',
                    amount: b.sisaTagihan,
                    note: 'Selesai dalam satu kali pembayaran',
                    selected: !_payDp,
                    onTap: () => setState(() => _payDp = false),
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
                      info: widget.info,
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
            info: widget.info,
            amount: _amount,
          ),
        ],
        const SizedBox(height: 16),
        SizedBox(
          width: double.infinity,
          child: FilledButton(
            onPressed: (_method == null || _method == PaymentMethod.cash)
                ? null
                : _pay,
            child: const Text('Bayar'),
          ),
        ),
        const SizedBox(height: 8),
        Text(
          _method == PaymentMethod.cash
              ? 'Pembayaran tunai tidak diproses lewat aplikasi. Hubungi admin PO untuk konfirmasi.'
              : 'Setelah membayar, unggah bukti pembayaran. Admin akan memverifikasinya.',
          textAlign: TextAlign.center,
          style: const TextStyle(color: AppColors.muted, fontSize: 12),
        ),
      ],
    );
  }
}

class _SchemeTile extends StatelessWidget {
  const _SchemeTile({
    required this.title,
    required this.amount,
    required this.note,
    required this.selected,
    required this.onTap,
  });
  final String title;
  final int amount;
  final String note;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Semantics(
      container: true,
      button: true,
      selected: selected,
      label: '$title ${formatRupiah(amount)}. $note',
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
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '$title · ${formatRupiah(amount)}',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                      Text(
                        note,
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

class _Notice extends StatelessWidget {
  const _Notice(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Text(text, textAlign: TextAlign.center),
    ),
  );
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
        info.transfer.map((a) => a.bank).join(' · '),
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
  final int amount;

  @override
  Widget build(BuildContext context) {
    final children = switch (method) {
      PaymentMethod.bank => [
        const Text(
          'Transfer ke salah satu rekening',
          style: TextStyle(color: AppColors.gold, fontWeight: FontWeight.w700),
        ),
        for (final a in info.transfer) _AccountRow(account: a),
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
        Text(info.cashKeterangan!),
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
  final BankAccount account;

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
                account.bank,
                style: const TextStyle(color: AppColors.muted, fontSize: 13),
              ),
              Text(
                account.noRekening,
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w600,
                ),
              ),
              Text('a.n. ${account.atasNama}'),
            ],
          ),
        ),
        IconButton(
          tooltip: 'Salin nomor rekening',
          icon: const Icon(Icons.copy, size: 20),
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: account.noRekening));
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
