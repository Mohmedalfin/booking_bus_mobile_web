import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';

/// Kelola Bus: tabel, tambah, ubah, aktif/nonaktif (F-02). Tidak ada hapus permanen.
class BusesScreen extends StatefulWidget {
  const BusesScreen({super.key});

  @override
  State<BusesScreen> createState() => _BusesScreenState();
}

class _BusesScreenState extends State<BusesScreen> {
  int _generation = 0;

  Future<void> _edit([Bus? bus]) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _BusForm(bus: bus),
    );
    if (saved == true && mounted) setState(() => _generation++);
  }

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Data Bus',
      subtitle: 'Armada yang dapat dipesan customer.',
      actions: [
        FilledButton.icon(
          onPressed: _edit,
          icon: const Icon(Icons.add),
          label: const Text('Tambah Bus'),
        ),
      ],
      child: AsyncView<List<Bus>>(
        key: ValueKey(_generation),
        load: () => AppScope.of(context).api.buses(),
        builder: (context, buses, reload) => ListView(
          children: [
            DataCard(
              columns: const [
                'Nama',
                'Kelas',
                'Kapasitas',
                'Fasilitas',
                'Tarif / hari',
                'Status',
              ],
              empty: 'Belum ada bus. Tambahkan armada pertama.',
              rows: [
                for (final b in buses)
                  DataRow(
                    onSelectChanged: (_) => _edit(b),
                    cells: [
                      DataCell(Text(b.nama)),
                      DataCell(Text(b.kelas)),
                      DataCell(Text('${b.kapasitas} seat')),
                      DataCell(
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 240),
                          child: Text(
                            b.fasilitas.join(', '),
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                      ),
                      DataCell(Text(formatRupiah(b.tarifPerhari))),
                      DataCell(StatusChip(b.aktif ? 'Aktif' : 'Nonaktif')),
                    ],
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _BusForm extends StatefulWidget {
  const _BusForm({this.bus});
  final Bus? bus;

  @override
  State<_BusForm> createState() => _BusFormState();
}

class _BusFormState extends State<_BusForm> {
  final _form = GlobalKey<FormState>();
  late final _nama = TextEditingController(text: widget.bus?.nama);
  late final _kelas = TextEditingController(text: widget.bus?.kelas);
  late final _kapasitas = TextEditingController(
    text: widget.bus?.kapasitas.toString(),
  );
  late final _fasilitas = TextEditingController(
    text: widget.bus?.fasilitas.join(', '),
  );
  late final _tarif = TextEditingController(
    text: widget.bus?.tarifPerhari.toString(),
  );
  late bool _aktif = widget.bus?.aktif ?? true;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_nama, _kelas, _kapasitas, _fasilitas, _tarif]) {
      c.dispose();
    }
    super.dispose();
  }

  String? _positive(String? v) {
    final n = int.tryParse((v ?? '').trim());
    return (n == null || n < 1) ? 'Isi angka lebih dari 0' : null;
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final input = <String, Object?>{
      'nama': _nama.text.trim(),
      'kelas': _kelas.text.trim(),
      'kapasitas': int.parse(_kapasitas.text.trim()),
      'fasilitas': [
        for (final f in _fasilitas.text.split(','))
          if (f.trim().isNotEmpty) f.trim(),
      ],
      'tarifPerhari': int.parse(_tarif.text.trim()),
      'aktif': _aktif,
    };
    setState(() => _busy = true);
    try {
      final api = AppScope.of(context).api;
      if (widget.bus == null) {
        await api.createBus(input);
      } else {
        await api.updateBus(widget.bus!.id, input);
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showError(context, e);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.bus == null ? 'Tambah Bus' : 'Ubah Bus'),
      content: SizedBox(
        width: 480,
        child: Form(
          key: _form,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(height: 6),
                TextFormField(
                  controller: _nama,
                  decoration: const InputDecoration(labelText: 'Nama bus'),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) ? 'Wajib diisi' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _kelas,
                  decoration: const InputDecoration(
                    labelText: 'Kelas (mis. Deluxe, Executive)',
                  ),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) ? 'Wajib diisi' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _kapasitas,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Kapasitas (seat)',
                  ),
                  validator: (v) {
                    final n = int.tryParse((v ?? '').trim());
                    return (n == null || n < 1 || n > 100) ? 'Isi 1–100' : null;
                  },
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _fasilitas,
                  decoration: const InputDecoration(
                    labelText: 'Fasilitas (pisahkan dengan koma)',
                  ),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _tarif,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Tarif per hari (Rp)',
                  ),
                  validator: _positive,
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Aktif (dapat dipesan)'),
                  value: _aktif,
                  activeThumbColor: AppColors.gold,
                  onChanged: (v) => setState(() => _aktif = v),
                ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.pop(context, false),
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
