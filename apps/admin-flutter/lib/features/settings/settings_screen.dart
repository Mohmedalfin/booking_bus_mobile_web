import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/ui/async_view.dart';
import '../catalog/form_helpers.dart';

/// AD-11: rekening tujuan transfer dan kebijakan booking (nilai berasal dari PO, bukan dari kode).
class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        Text('Pengaturan', style: Theme.of(context).textTheme.headlineSmall),
        const SizedBox(height: 16),
        const _InstructionsCard(),
        const SizedBox(height: 16),
        const _PolicyCard(),
      ],
    );
  }
}

class _InstructionsCard extends StatefulWidget {
  const _InstructionsCard();

  @override
  State<_InstructionsCard> createState() => _InstructionsCardState();
}

class _InstructionsCardState extends State<_InstructionsCard> {
  int _generation = 0;

  Future<void> _edit(PaymentInstructions? current) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _InstructionsDialog(current: current),
    );
    if (saved == true && mounted) {
      showInfo(context, 'Rekening tujuan disimpan.');
      setState(() => _generation++);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: AsyncView<PaymentInstructions?>(
          key: ValueKey(_generation),
          load: AppScope.of(context).api.paymentInstructions,
          builder: (context, current, reload) => Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Rekening tujuan transfer',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  FilledButton(
                    onPressed: () => _edit(current),
                    child: Text(current == null ? 'Isi rekening' : 'Ubah'),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (current == null)
                const Text(
                  'Belum diisi. Customer akan melihat "rekening belum tersedia" pada layar unggah bukti.',
                )
              else ...[
                Text('${current.bankName} · ${current.accountNumber}'),
                Text('a.n. ${current.accountHolder}'),
                if (current.note != null) Text(current.note!),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _InstructionsDialog extends StatefulWidget {
  const _InstructionsDialog({this.current});
  final PaymentInstructions? current;

  @override
  State<_InstructionsDialog> createState() => _InstructionsDialogState();
}

class _InstructionsDialogState extends State<_InstructionsDialog> {
  final _form = GlobalKey<FormState>();
  late final _bank = TextEditingController(text: widget.current?.bankName);
  late final _number = TextEditingController(
    text: widget.current?.accountNumber,
  );
  late final _holder = TextEditingController(
    text: widget.current?.accountHolder,
  );
  late final _note = TextEditingController(text: widget.current?.note);
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_bank, _number, _holder, _note]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.savePaymentInstructions(
        expectedVersion: widget.current?.version,
        bankName: _bank.text.trim(),
        accountNumber: _number.text.trim(),
        accountHolder: _holder.text.trim(),
        note: _note.text.trim(),
        // Metode lain diatur terpisah; teruskan agar tidak terhapus saat menyimpan rekening utama.
        extraAccounts: widget.current?.extraAccounts ?? const [],
        qris: widget.current?.qris,
        cashNote: widget.current?.cashNote,
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        showError(context, e);
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Rekening tujuan transfer'),
      content: SizedBox(
        width: 420,
        child: Form(
          key: _form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                controller: _bank,
                decoration: const InputDecoration(labelText: 'Nama bank'),
                validator: requiredField,
              ),
              TextFormField(
                controller: _number,
                decoration: const InputDecoration(labelText: 'Nomor rekening'),
                validator: (v) =>
                    RegExp(r'^[0-9 -]{5,40}$').hasMatch((v ?? '').trim())
                    ? null
                    : 'Hanya angka, spasi atau tanda hubung (min. 5)',
              ),
              TextFormField(
                controller: _holder,
                decoration: const InputDecoration(labelText: 'Atas nama'),
                validator: requiredField,
              ),
              TextFormField(
                controller: _note,
                decoration: const InputDecoration(
                  labelText: 'Catatan untuk customer (opsional)',
                ),
                maxLength: 300,
              ),
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context),
          child: const Text('Batal'),
        ),
        FilledButton(
          onPressed: _busy ? null : _save,
          child: const Text('Simpan'),
        ),
      ],
    );
  }
}

class _PolicyCard extends StatefulWidget {
  const _PolicyCard();

  @override
  State<_PolicyCard> createState() => _PolicyCardState();
}

class _PolicyCardState extends State<_PolicyCard> {
  int _generation = 0;

  Future<void> _newVersion(PolicyOverview overview) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _PolicyDialog(active: overview.active),
    );
    if (saved == true && mounted) {
      showInfo(context, 'Versi kebijakan baru diaktifkan.');
      setState(() => _generation++);
    }
  }

  static String _dp(PolicyVersion p) => p.dpType == 'PERCENT'
      ? '${p.dpValue}% (dibulatkan ${formatRupiah(p.dpRoundingUnit!)})'
      : formatRupiah(p.dpValue);

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: AsyncView<PolicyOverview>(
          key: ValueKey(_generation),
          load: AppScope.of(context).api.policy,
          builder: (context, overview, reload) {
            final a = overview.active;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Kebijakan booking',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    FilledButton(
                      onPressed: () => _newVersion(overview),
                      child: const Text('Buat versi baru'),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                if (a == null)
                  const Text(
                    'Belum ada kebijakan aktif. Pesanan baru tidak dapat dihitung sampai kebijakan diisi.',
                  )
                else ...[
                  Text('Versi aktif: ${a.note}'),
                  Text('Tahan DP: ${a.holdMinutes} menit'),
                  Text(
                    'Jeda sebelum/sesudah: ${a.bufferBeforeMinutes}/${a.bufferAfterMinutes} menit',
                  ),
                  Text(
                    'Minimal pemesanan: ${a.minLeadTimeHours} jam sebelum berangkat',
                  ),
                  Text('DP: ${_dp(a)}'),
                  Text('Pelunasan: ${a.balanceDueHours} jam sebelum berangkat'),
                ],
                const SizedBox(height: 8),
                Text('Riwayat versi: ${overview.history.length}'),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _PolicyDialog extends StatefulWidget {
  const _PolicyDialog({this.active});
  final PolicyVersion? active;

  @override
  State<_PolicyDialog> createState() => _PolicyDialogState();
}

class _PolicyDialogState extends State<_PolicyDialog> {
  final _form = GlobalKey<FormState>();
  late final _note = TextEditingController();
  late final _hold = TextEditingController(
    text: '${widget.active?.holdMinutes ?? ''}',
  );
  late final _before = TextEditingController(
    text: '${widget.active?.bufferBeforeMinutes ?? ''}',
  );
  late final _after = TextEditingController(
    text: '${widget.active?.bufferAfterMinutes ?? ''}',
  );
  late final _lead = TextEditingController(
    text: '${widget.active?.minLeadTimeHours ?? ''}',
  );
  late final _balance = TextEditingController(
    text: '${widget.active?.balanceDueHours ?? ''}',
  );
  late String _dpType = widget.active?.dpType ?? 'PERCENT';
  late final _dpValue = TextEditingController(text: widget.active?.dpValue);
  late final _rounding = TextEditingController(
    text: widget.active?.dpRoundingUnit ?? '1000',
  );
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [
      _note,
      _hold,
      _before,
      _after,
      _lead,
      _balance,
      _dpValue,
      _rounding,
    ]) {
      c.dispose();
    }
    super.dispose();
  }

  String? _int(String? v, {int min = 0, int? max}) {
    final n = int.tryParse((v ?? '').trim());
    if (n == null || n < min) return 'Isi angka ≥ $min';
    if (max != null && n > max) return 'Maksimal $max';
    return null;
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.activatePolicy(
        expectedActiveId: widget.active?.id,
        note: _note.text.trim(),
        holdMinutes: int.parse(_hold.text.trim()),
        bufferBeforeMinutes: int.parse(_before.text.trim()),
        bufferAfterMinutes: int.parse(_after.text.trim()),
        minLeadTimeHours: int.parse(_lead.text.trim()),
        dpRule: _dpType == 'PERCENT'
            ? {
                'type': 'PERCENT',
                'percent': int.parse(_dpValue.text.trim()),
                'roundingUnit': _rounding.text.trim(),
              }
            : {'type': 'FIXED', 'amount': _dpValue.text.trim()},
        balanceDueHours: int.parse(_balance.text.trim()),
        // Struktur aturan pembatalan menunggu DEC-06; nilai aktif diteruskan apa adanya.
        cancellationRule:
            widget.active?.cancellationRule ??
            const {'note': 'menunggu DEC-06'},
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        showError(context, e);
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final percent = _dpType == 'PERCENT';
    return AlertDialog(
      title: const Text('Versi kebijakan baru'),
      content: SizedBox(
        width: 460,
        child: Form(
          key: _form,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'Versi lama tidak diubah (riwayat tetap); pesanan yang sudah ada memakai snapshot harga/kebijakannya.',
                ),
                TextFormField(
                  controller: _note,
                  decoration: const InputDecoration(
                    labelText: 'Catatan perubahan (dasar keputusan PO)',
                  ),
                  validator: requiredField,
                ),
                TextFormField(
                  controller: _hold,
                  decoration: const InputDecoration(
                    labelText: 'Batas bayar DP (menit)',
                  ),
                  keyboardType: TextInputType.number,
                  validator: (v) => _int(v, min: 1),
                ),
                TextFormField(
                  controller: _before,
                  decoration: const InputDecoration(
                    labelText: 'Jeda sebelum berangkat (menit)',
                  ),
                  keyboardType: TextInputType.number,
                  validator: (v) => _int(v),
                ),
                TextFormField(
                  controller: _after,
                  decoration: const InputDecoration(
                    labelText: 'Jeda setelah selesai (menit)',
                  ),
                  keyboardType: TextInputType.number,
                  validator: (v) => _int(v),
                ),
                TextFormField(
                  controller: _lead,
                  decoration: const InputDecoration(
                    labelText: 'Minimal pemesanan sebelum berangkat (jam)',
                  ),
                  keyboardType: TextInputType.number,
                  validator: (v) => _int(v),
                ),
                DropdownButtonFormField<String>(
                  initialValue: _dpType,
                  decoration: const InputDecoration(labelText: 'Aturan DP'),
                  items: const [
                    DropdownMenuItem(
                      value: 'PERCENT',
                      child: Text('Persentase'),
                    ),
                    DropdownMenuItem(
                      value: 'FIXED',
                      child: Text('Nominal tetap'),
                    ),
                  ],
                  onChanged: (v) => setState(() {
                    _dpType = v!;
                    _dpValue.clear();
                  }),
                ),
                TextFormField(
                  controller: _dpValue,
                  decoration: InputDecoration(
                    labelText: percent ? 'Persen DP (1–99)' : 'Nominal DP (Rp)',
                  ),
                  keyboardType: TextInputType.number,
                  validator: percent
                      ? (v) => _int(v, min: 1, max: 99)
                      : rupiahField,
                ),
                if (percent)
                  TextFormField(
                    controller: _rounding,
                    decoration: const InputDecoration(
                      labelText: 'Pembulatan DP (Rp)',
                    ),
                    keyboardType: TextInputType.number,
                    validator: rupiahField,
                  ),
                TextFormField(
                  controller: _balance,
                  decoration: const InputDecoration(
                    labelText:
                        'Pelunasan paling lambat (jam sebelum berangkat)',
                  ),
                  keyboardType: TextInputType.number,
                  validator: (v) => _int(v),
                ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context),
          child: const Text('Batal'),
        ),
        FilledButton(
          onPressed: _busy ? null : _save,
          child: const Text('Aktifkan versi'),
        ),
      ],
    );
  }
}
