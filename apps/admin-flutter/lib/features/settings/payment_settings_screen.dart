import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';

/// Info tujuan pembayaran yang dilihat customer (rekening, QRIS, tunai).
/// Hanya tampilan; tidak ada gateway pembayaran.
class PaymentSettingsScreen extends StatelessWidget {
  const PaymentSettingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Info Pembayaran',
      subtitle: 'Ditampilkan ke customer pada layar Pembayaran.',
      child: AsyncView<PaymentInstructions>(
        load: () => AppScope.of(context).api.paymentInstructions(),
        builder: (context, info, reload) => _Form(initial: info),
      ),
    );
  }
}

class _Account {
  _Account([BankAccount? a])
    : bank = TextEditingController(text: a?.bank),
      no = TextEditingController(text: a?.noRekening),
      owner = TextEditingController(text: a?.atasNama);
  final TextEditingController bank;
  final TextEditingController no;
  final TextEditingController owner;

  void dispose() {
    bank.dispose();
    no.dispose();
    owner.dispose();
  }

  bool get blank =>
      bank.text.trim().isEmpty &&
      no.text.trim().isEmpty &&
      owner.text.trim().isEmpty;
}

class _Form extends StatefulWidget {
  const _Form({required this.initial});
  final PaymentInstructions initial;

  @override
  State<_Form> createState() => _FormState();
}

class _FormState extends State<_Form> {
  static const _maxAccounts = 5;
  late final List<_Account> _accounts = [
    for (final a in widget.initial.transfer) _Account(a),
  ];
  late final _qrisKey = TextEditingController(
    text: widget.initial.qris?.imageKey,
  );
  late final _qrisLabel = TextEditingController(
    text: widget.initial.qris?.label,
  );
  late final _cash = TextEditingController(text: widget.initial.cashKeterangan);
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final a in _accounts) {
      a.dispose();
    }
    _qrisKey.dispose();
    _qrisLabel.dispose();
    _cash.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final filled = _accounts.where((a) => !a.blank).toList();
    for (final a in filled) {
      if (a.bank.text.trim().isEmpty ||
          a.no.text.trim().length < 3 ||
          a.owner.text.trim().isEmpty) {
        setState(
          () => _error = 'Lengkapi bank, nomor rekening, dan atas nama.',
        );
        return;
      }
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await AppScope.of(context).api.savePaymentInstructions(
        transfer: [
          for (final a in filled)
            BankAccount(
              bank: a.bank.text.trim(),
              noRekening: a.no.text.trim(),
              atasNama: a.owner.text.trim(),
            ),
        ],
        qris: _qrisKey.text.trim().isEmpty
            ? null
            : QrisInfo(
                imageKey: _qrisKey.text.trim(),
                label: _qrisLabel.text.trim(),
              ),
        cashKeterangan: _cash.text,
      );
      if (mounted) showInfo(context, 'Info pembayaran disimpan.');
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListView(
      children: [
        Align(
          alignment: Alignment.topLeft,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Transfer Bank',
                          style: TextStyle(
                            color: AppColors.gold,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 12),
                        for (var i = 0; i < _accounts.length; i++)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: Row(
                              children: [
                                Expanded(
                                  flex: 2,
                                  child: TextField(
                                    controller: _accounts[i].bank,
                                    decoration: const InputDecoration(
                                      labelText: 'Bank',
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  flex: 3,
                                  child: TextField(
                                    controller: _accounts[i].no,
                                    decoration: const InputDecoration(
                                      labelText: 'Nomor rekening',
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  flex: 3,
                                  child: TextField(
                                    controller: _accounts[i].owner,
                                    decoration: const InputDecoration(
                                      labelText: 'Atas nama',
                                    ),
                                  ),
                                ),
                                IconButton(
                                  tooltip: 'Hapus rekening',
                                  onPressed: () => setState(() {
                                    _accounts.removeAt(i).dispose();
                                  }),
                                  icon: const Icon(Icons.delete_outline),
                                ),
                              ],
                            ),
                          ),
                        if (_accounts.length < _maxAccounts)
                          TextButton.icon(
                            onPressed: () =>
                                setState(() => _accounts.add(_Account())),
                            icon: const Icon(Icons.add),
                            label: const Text('Tambah rekening'),
                          ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'QRIS',
                          style: TextStyle(
                            color: AppColors.gold,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _qrisKey,
                          decoration: const InputDecoration(
                            labelText: 'Kunci gambar QRIS',
                            helperText:
                                'Kosongkan bila tidak memakai QRIS. Unggah gambar langsung menyusul bersama Storage.',
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _qrisLabel,
                          decoration: const InputDecoration(
                            labelText: 'Nama merchant / label',
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Tunai',
                          style: TextStyle(
                            color: AppColors.gold,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 12),
                        TextField(
                          controller: _cash,
                          maxLines: 2,
                          maxLength: 500,
                          decoration: const InputDecoration(
                            labelText: 'Keterangan bayar tunai (opsional)',
                            helperText:
                                'Hanya informasi; pembayaran tunai tidak diproses lewat aplikasi.',
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 10),
                  Text(
                    _error!,
                    style: const TextStyle(color: AppColors.danger),
                  ),
                ],
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _busy ? null : _save,
                  child: const Text('Simpan'),
                ),
                const SizedBox(height: 24),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
