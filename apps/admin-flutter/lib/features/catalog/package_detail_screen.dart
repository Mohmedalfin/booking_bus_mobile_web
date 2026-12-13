import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/ui/async_view.dart';
import 'catalog_screen.dart' show parseInclusions;
import 'form_helpers.dart';

/// Detail paket: ubah informasi dan atur tarif per bus (tarif berversi; harga final tetap dihitung server).
class PackageDetailScreen extends StatefulWidget {
  const PackageDetailScreen({super.key, required this.pkg});
  final AdminPackage pkg;

  @override
  State<PackageDetailScreen> createState() => _PackageDetailScreenState();
}

class _PackageDetailScreenState extends State<PackageDetailScreen> {
  late AdminPackage _pkg = widget.pkg;
  int _generation = 0;

  Future<void> _edit() async {
    final updated = await showDialog<AdminPackage>(
      context: context,
      builder: (_) => _EditPackageDialog(pkg: _pkg),
    );
    if (updated != null) setState(() => _pkg = updated);
  }

  Future<void> _editTariff(AdminBus bus, AdminTariff? tariff) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _TariffDialog(pkg: _pkg, bus: bus, tariff: tariff),
    );
    if (saved == true) setState(() => _generation++);
  }

  @override
  Widget build(BuildContext context) {
    final api = AppScope.of(context).api;
    return Scaffold(
      appBar: AppBar(title: Text(_pkg.name)),
      body: AsyncView<(List<AdminBus>, List<AdminTariff>)>(
        key: ValueKey(_generation),
        load: () async => (await api.buses(), await api.tariffs(_pkg.id)),
        builder: (context, data, reload) {
          final (buses, tariffs) = data;
          final byBus = {for (final t in tariffs) t.busId: t};
          return ListView(
            padding: const EdgeInsets.all(24),
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Informasi paket',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  OutlinedButton(onPressed: _edit, child: const Text('Ubah')),
                ],
              ),
              const SizedBox(height: 8),
              Text(_pkg.description),
              Text('Rute: ${_pkg.routeScope}'),
              Text(
                'Termasuk: ${_pkg.inclusions.isEmpty ? '—' : _pkg.inclusions.join(', ')}',
              ),
              const SizedBox(height: 24),
              Text(
                'Tarif per bus',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 4),
              const Text(
                'Harga akhir pesanan dihitung server dari tarif harian × hari kalender + biaya.',
              ),
              const SizedBox(height: 8),
              for (final b in buses)
                Card(
                  child: ListTile(
                    title: Text('${b.code} · ${b.name} (${b.capacity} kursi)'),
                    subtitle: Text(_tariffSummary(byBus[b.id])),
                    trailing: OutlinedButton(
                      onPressed: () => _editTariff(b, byBus[b.id]),
                      child: Text(
                        byBus[b.id] == null ? 'Atur tarif' : 'Ubah tarif',
                      ),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }

  static String _tariffSummary(AdminTariff? t) {
    if (t == null) return 'Belum ada tarif';
    final fees = t.fees.isEmpty
        ? 'tanpa biaya tambahan'
        : t.fees
              .map(
                (f) =>
                    '${f.name} ${formatRupiah(f.amount)}${f.mandatory ? ' (wajib)' : ''}',
              )
              .join(', ');
    return '${formatRupiah(t.dailyRate)}/hari · ${t.isActive ? 'aktif' : 'nonaktif'} · $fees';
  }
}

class _EditPackageDialog extends StatefulWidget {
  const _EditPackageDialog({required this.pkg});
  final AdminPackage pkg;

  @override
  State<_EditPackageDialog> createState() => _EditPackageDialogState();
}

class _EditPackageDialogState extends State<_EditPackageDialog> {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.pkg.name);
  late final _description = TextEditingController(text: widget.pkg.description);
  late final _route = TextEditingController(text: widget.pkg.routeScope);
  late final _inclusions = TextEditingController(
    text: widget.pkg.inclusions.join(', '),
  );
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_name, _description, _route, _inclusions]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      final updated = await AppScope.of(context).api.updatePackage(
        widget.pkg.id,
        expectedVersion: widget.pkg.version,
        changes: {
          'name': _name.text.trim(),
          'description': _description.text.trim(),
          'routeScope': _route.text.trim(),
          'inclusions': parseInclusions(_inclusions.text),
        },
      );
      if (mounted) Navigator.pop(context, updated);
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
      title: const Text('Ubah paket'),
      content: SizedBox(
        width: 440,
        child: Form(
          key: _form,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextFormField(
                  controller: _name,
                  decoration: const InputDecoration(labelText: 'Nama paket'),
                  validator: requiredField,
                ),
                TextFormField(
                  controller: _description,
                  decoration: const InputDecoration(labelText: 'Deskripsi'),
                  maxLines: 3,
                  validator: requiredField,
                ),
                TextFormField(
                  controller: _route,
                  decoration: const InputDecoration(labelText: 'Cakupan rute'),
                  validator: requiredField,
                ),
                TextFormField(
                  controller: _inclusions,
                  decoration: const InputDecoration(
                    labelText: 'Termasuk (pisahkan dengan koma)',
                  ),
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
          child: const Text('Simpan'),
        ),
      ],
    );
  }
}

class _FeeRow {
  _FeeRow({
    String name = '',
    String amount = '',
    this.basis = 'PER_TRIP',
    this.mandatory = true,
    this.feeId,
  }) : name = TextEditingController(text: name),
       amount = TextEditingController(text: amount);
  final TextEditingController name;
  final TextEditingController amount;
  String basis;
  bool mandatory;
  final String? feeId;

  void dispose() {
    name.dispose();
    amount.dispose();
  }
}

class _TariffDialog extends StatefulWidget {
  const _TariffDialog({required this.pkg, required this.bus, this.tariff});
  final AdminPackage pkg;
  final AdminBus bus;
  final AdminTariff? tariff;

  @override
  State<_TariffDialog> createState() => _TariffDialogState();
}

class _TariffDialogState extends State<_TariffDialog> {
  final _form = GlobalKey<FormState>();
  late final _rate = TextEditingController(
    text: widget.tariff?.dailyRate ?? '',
  );
  late bool _active = widget.tariff?.isActive ?? true;
  late final List<_FeeRow> _fees = [
    for (final f in widget.tariff?.fees ?? const <TariffFee>[])
      _FeeRow(
        name: f.name,
        amount: f.amount,
        basis: f.basis,
        mandatory: f.mandatory,
        feeId: f.feeId,
      ),
  ];
  // Controller baris yang dihapus dibuang saat dialog ditutup (bukan saat rebuild).
  final List<_FeeRow> _removed = [];
  bool _busy = false;

  @override
  void dispose() {
    _rate.dispose();
    for (final f in [..._fees, ..._removed]) {
      f.dispose();
    }
    super.dispose();
  }

  List<TariffFee> _collect() {
    final used = <String>{};
    return [
      for (final f in _fees)
        TariffFee(
          feeId: _uniqueFeeId(f, used),
          name: f.name.text.trim(),
          amount: f.amount.text.trim(),
          basis: f.basis,
          mandatory: f.mandatory,
        ),
    ];
  }

  String _uniqueFeeId(_FeeRow f, Set<String> used) {
    final base =
        f.feeId ??
        (slugify(f.name.text).isEmpty ? 'biaya' : slugify(f.name.text));
    var id = base.length > 40 ? base.substring(0, 40) : base;
    var n = 2;
    while (!used.add(id)) {
      id = '${base.length > 36 ? base.substring(0, 36) : base}-${n++}';
    }
    return id;
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.saveTariff(
        widget.pkg.id,
        widget.bus.id,
        expectedVersion: widget.tariff?.version,
        dailyRate: _rate.text.trim(),
        fees: _collect(),
        isActive: _active,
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
      title: Text('Tarif ${widget.bus.code} · ${widget.pkg.name}'),
      content: SizedBox(
        width: 560,
        child: Form(
          key: _form,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextFormField(
                  controller: _rate,
                  decoration: const InputDecoration(
                    labelText: 'Tarif harian (Rp)',
                  ),
                  keyboardType: TextInputType.number,
                  validator: rupiahField,
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Tarif aktif'),
                  value: _active,
                  onChanged: (v) => setState(() => _active = v),
                ),
                const Text('Biaya tambahan'),
                for (var i = 0; i < _fees.length; i++)
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        flex: 3,
                        child: TextFormField(
                          controller: _fees[i].name,
                          decoration: const InputDecoration(
                            labelText: 'Nama biaya',
                          ),
                          validator: requiredField,
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        flex: 2,
                        child: TextFormField(
                          controller: _fees[i].amount,
                          decoration: const InputDecoration(
                            labelText: 'Nominal (Rp)',
                          ),
                          keyboardType: TextInputType.number,
                          validator: (v) => rupiahField(v, allowZero: true),
                        ),
                      ),
                      const SizedBox(width: 8),
                      DropdownButton<String>(
                        value: _fees[i].basis,
                        items: const [
                          DropdownMenuItem(
                            value: 'PER_TRIP',
                            child: Text('Per perjalanan'),
                          ),
                          DropdownMenuItem(
                            value: 'PER_RENTAL_DAY',
                            child: Text('Per hari'),
                          ),
                        ],
                        onChanged: (v) => setState(() => _fees[i].basis = v!),
                      ),
                      Checkbox(
                        value: _fees[i].mandatory,
                        onChanged: (v) =>
                            setState(() => _fees[i].mandatory = v!),
                      ),
                      const Text('Wajib'),
                      IconButton(
                        tooltip: 'Hapus biaya',
                        onPressed: () =>
                            setState(() => _removed.add(_fees.removeAt(i))),
                        icon: const Icon(Icons.close),
                      ),
                    ],
                  ),
                TextButton.icon(
                  onPressed: () => setState(() => _fees.add(_FeeRow())),
                  icon: const Icon(Icons.add),
                  label: const Text('Tambah biaya'),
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
          child: const Text('Simpan tarif'),
        ),
      ],
    );
  }
}
