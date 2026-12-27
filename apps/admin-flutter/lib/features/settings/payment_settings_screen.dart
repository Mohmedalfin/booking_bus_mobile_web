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
      subtitle:
          'Kelola informasi tujuan pembayaran yang ditampilkan ke customer.',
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

  void _removeAccount(_Account account) {
    setState(() => _accounts.remove(account));
    WidgetsBinding.instance.addPostFrameCallback((_) => account.dispose());
  }

  Widget _accountFields(_Account account) => LayoutBuilder(
    builder: (context, constraints) {
      final wide = constraints.maxWidth >= 720;
      final width = wide
          ? (constraints.maxWidth - 84) / 3
          : constraints.maxWidth;
      return Wrap(
        spacing: 12,
        runSpacing: 12,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          SizedBox(
            width: width,
            child: TextField(
              enabled: !_busy,
              controller: account.bank,
              decoration: const InputDecoration(labelText: 'Bank'),
            ),
          ),
          SizedBox(
            width: width,
            child: TextField(
              enabled: !_busy,
              controller: account.no,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(labelText: 'Nomor rekening'),
            ),
          ),
          SizedBox(
            width: width,
            child: TextField(
              enabled: !_busy,
              controller: account.owner,
              decoration: const InputDecoration(labelText: 'Atas nama'),
            ),
          ),
          IconButton(
            tooltip: 'Hapus rekening',
            onPressed: _busy ? null : () => _removeAccount(account),
            icon: const Icon(Icons.delete_outline, color: AppColors.danger),
          ),
        ],
      );
    },
  );

  @override
  Widget build(BuildContext context) => ListView(
    padding: const EdgeInsets.only(bottom: 24),
    children: [
      Align(
        alignment: Alignment.topLeft,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 1100),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _PaymentSection(
                title: 'Transfer Bank',
                subtitle: '${_accounts.length} dari $_maxAccounts rekening',
                action: TextButton.icon(
                  onPressed: _busy || _accounts.length >= _maxAccounts
                      ? null
                      : () => setState(() => _accounts.add(_Account())),
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('Tambah rekening'),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (_accounts.isEmpty)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 8),
                        child: Text(
                          'Belum ada rekening. Tambahkan rekening tujuan transfer.',
                          style: TextStyle(color: AppColors.muted),
                        ),
                      ),
                    for (var index = 0; index < _accounts.length; index++) ...[
                      if (index > 0) ...[
                        const SizedBox(height: 16),
                        const Divider(),
                        const SizedBox(height: 16),
                      ],
                      KeyedSubtree(
                        key: ObjectKey(_accounts[index]),
                        child: _accountFields(_accounts[index]),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 16),
              LayoutBuilder(
                builder: (context, constraints) {
                  final sections = [
                    _PaymentSection(
                      title: 'QRIS',
                      subtitle: 'Informasi merchant dan gambar pembayaran',
                      child: Column(
                        children: [
                          TextField(
                            enabled: !_busy,
                            controller: _qrisKey,
                            decoration: const InputDecoration(
                              labelText: 'Kunci gambar QRIS',
                              helperText:
                                  'Kosongkan bila QRIS tidak digunakan.',
                              helperMaxLines: 2,
                            ),
                          ),
                          const SizedBox(height: 16),
                          TextField(
                            enabled: !_busy,
                            controller: _qrisLabel,
                            decoration: const InputDecoration(
                              labelText: 'Nama merchant / label',
                            ),
                          ),
                        ],
                      ),
                    ),
                    _PaymentSection(
                      title: 'Tunai',
                      subtitle: 'Petunjuk pembayaran di kantor',
                      child: TextField(
                        enabled: !_busy,
                        controller: _cash,
                        minLines: 3,
                        maxLines: 5,
                        maxLength: 500,
                        decoration: const InputDecoration(
                          labelText: 'Keterangan bayar tunai (opsional)',
                          helperText:
                              'Informasi pembayaran tunai ditampilkan kepada customer.',
                          helperMaxLines: 2,
                        ),
                      ),
                    ),
                  ];
                  if (constraints.maxWidth < 840) {
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        sections[0],
                        const SizedBox(height: 16),
                        sections[1],
                      ],
                    );
                  }
                  return IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Expanded(child: sections[0]),
                        const SizedBox(width: 16),
                        Expanded(child: sections[1]),
                      ],
                    ),
                  );
                },
              ),
              if (_error != null) ...[
                const SizedBox(height: 12),
                Text(_error!, style: const TextStyle(color: AppColors.danger)),
              ],
              if (_busy) ...[
                const SizedBox(height: 16),
                const LinearProgressIndicator(minHeight: 2),
              ],
              const SizedBox(height: 16),
              Align(
                alignment: Alignment.centerRight,
                child: FilledButton.icon(
                  onPressed: _busy ? null : _save,
                  style: const ButtonStyle(
                    visualDensity: VisualDensity.standard,
                  ),
                  icon: const Icon(Icons.save_outlined, size: 18),
                  label: Text(_busy ? 'Menyimpan...' : 'Simpan'),
                ),
              ),
            ],
          ),
        ),
      ),
    ],
  );
}

class _PaymentSection extends StatelessWidget {
  const _PaymentSection({
    required this.title,
    required this.subtitle,
    required this.child,
    this.action,
  });

  final String title;
  final String subtitle;
  final Widget child;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            runSpacing: 8,
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    subtitle,
                    style: const TextStyle(
                      color: AppColors.muted,
                      fontSize: 13,
                    ),
                  ),
                ],
              ),
              ?action,
            ],
          ),
          const SizedBox(height: 16),
          child,
        ],
      ),
    ),
  );
}
