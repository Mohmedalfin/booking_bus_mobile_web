import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/ui/async_view.dart';

/// AD armada: daftar, tambah, ubah status operasional/terbit (kontrol versi optimistik).
class FleetScreen extends StatefulWidget {
  const FleetScreen({super.key});

  @override
  State<FleetScreen> createState() => _FleetScreenState();
}

class _FleetScreenState extends State<FleetScreen> {
  int _generation = 0;

  Future<void> _create() async {
    final created = await showDialog<bool>(
      context: context,
      builder: (_) => const _CreateBusDialog(),
    );
    if (created == true) setState(() => _generation++);
  }

  Future<void> _patch(AdminBus bus, Map<String, Object?> changes) async {
    try {
      await AppScope.of(
        context,
      ).api.updateBus(bus.id, expectedVersion: bus.version, changes: changes);
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AsyncView<List<AdminBus>>(
      key: ValueKey(_generation),
      load: AppScope.of(context).api.buses,
      isEmpty: (b) => b.isEmpty,
      emptyMessage: 'Belum ada armada. Tambahkan bus pertama.',
      builder: (context, buses, reload) => ListView(
        padding: const EdgeInsets.all(24),
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  'Armada',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
              ),
              FilledButton.icon(
                onPressed: _create,
                icon: const Icon(Icons.add),
                label: const Text('Tambah bus'),
              ),
            ],
          ),
          const SizedBox(height: 12),
          for (final b in buses)
            Card(
              child: ListTile(
                title: Text('${b.code} · ${b.name}'),
                subtitle: Text(
                  '${b.type} · ${b.capacity} kursi${b.plateNumber == null ? '' : ' · ${b.plateNumber}'}',
                ),
                trailing: Wrap(
                  spacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    FilterChip(
                      label: Text(
                        b.operationalStatus == 'ACTIVE' ? 'Aktif' : 'Nonaktif',
                      ),
                      selected: b.operationalStatus == 'ACTIVE',
                      onSelected: (v) => _patch(b, {
                        'operationalStatus': v ? 'ACTIVE' : 'INACTIVE',
                      }),
                    ),
                    FilterChip(
                      label: Text(b.isPublished ? 'Terbit' : 'Draft'),
                      selected: b.isPublished,
                      onSelected: (v) => _patch(b, {'isPublished': v}),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _CreateBusDialog extends StatefulWidget {
  const _CreateBusDialog();

  @override
  State<_CreateBusDialog> createState() => _CreateBusDialogState();
}

class _CreateBusDialogState extends State<_CreateBusDialog> {
  final _form = GlobalKey<FormState>();
  final _code = TextEditingController();
  final _name = TextEditingController();
  final _type = TextEditingController(text: 'Big Bus');
  final _capacity = TextEditingController();
  final _plate = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_code, _name, _type, _capacity, _plate]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.createBus(
        code: _code.text.trim().toUpperCase(),
        name: _name.text.trim(),
        type: _type.text.trim(),
        capacity: int.parse(_capacity.text.trim()),
        plateNumber: _plate.text.trim().isEmpty ? null : _plate.text.trim(),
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
    String? required(String? v) =>
        (v == null || v.trim().isEmpty) ? 'Wajib diisi' : null;
    return AlertDialog(
      title: const Text('Tambah bus'),
      content: SizedBox(
        width: 380,
        child: Form(
          key: _form,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextFormField(
                controller: _code,
                decoration: const InputDecoration(
                  labelText: 'Kode (A–Z, 0–9, -)',
                ),
                validator: required,
              ),
              TextFormField(
                controller: _name,
                decoration: const InputDecoration(labelText: 'Nama'),
                validator: required,
              ),
              TextFormField(
                controller: _type,
                decoration: const InputDecoration(labelText: 'Tipe'),
                validator: required,
              ),
              TextFormField(
                controller: _capacity,
                decoration: const InputDecoration(labelText: 'Kapasitas'),
                keyboardType: TextInputType.number,
                validator: (v) => (int.tryParse((v ?? '').trim()) ?? 0) < 1
                    ? 'Masukkan angka ≥ 1'
                    : null,
              ),
              TextFormField(
                controller: _plate,
                decoration: const InputDecoration(
                  labelText: 'Nomor polisi (opsional)',
                ),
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
