import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';
import '../../core/theme.dart';

/// Kelola Paket Perjalanan (F-02): kategori tetap, harga per orang, durasi saran.
class PackagesScreen extends StatefulWidget {
  const PackagesScreen({super.key});

  @override
  State<PackagesScreen> createState() => _PackagesScreenState();
}

class _PackagesScreenState extends State<PackagesScreen> {
  int _generation = 0;
  String? _kategori;

  Future<void> _edit([TravelPackage? p]) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _PackageForm(item: p),
    );
    if (saved == true && mounted) setState(() => _generation++);
  }

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Paket Perjalanan',
      subtitle: 'Harga paket per orang; tarif bus ditambahkan saat booking.',
      actions: [
        FilledButton.icon(
          onPressed: _edit,
          icon: const Icon(Icons.add),
          label: const Text('Tambah Paket'),
        ),
      ],
      child: AsyncView<List<TravelPackage>>(
        key: ValueKey('$_generation-$_kategori'),
        load: () => AppScope.of(context).api.packages(kategori: _kategori),
        builder: (context, items, reload) => ListView(
          children: [
            Wrap(
              spacing: 8,
              children: [
                ChoiceChip(
                  label: const Text('Semua'),
                  selected: _kategori == null,
                  onSelected: (_) => setState(() => _kategori = null),
                ),
                for (final k in kategoriTetap)
                  ChoiceChip(
                    label: Text(k),
                    selected: _kategori == k,
                    onSelected: (_) => setState(() => _kategori = k),
                  ),
              ],
            ),
            const SizedBox(height: 14),
            DataCard(
              columns: const [
                'Nama Paket',
                'Kategori',
                'Rute',
                'Durasi',
                'Harga / orang',
                'Status',
              ],
              empty: 'Belum ada paket pada filter ini.',
              rows: [
                for (final p in items)
                  DataRow(
                    onSelectChanged: (_) => _edit(p),
                    cells: [
                      DataCell(
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 240),
                          child: Text(p.nama, overflow: TextOverflow.ellipsis),
                        ),
                      ),
                      DataCell(Text(p.kategori)),
                      DataCell(
                        ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 200),
                          child: Text(p.rute, overflow: TextOverflow.ellipsis),
                        ),
                      ),
                      DataCell(Text('${p.durasiHari} hari')),
                      DataCell(Text(formatRupiah(p.hargaPaket))),
                      DataCell(StatusChip(p.aktif ? 'Aktif' : 'Nonaktif')),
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

class _PackageForm extends StatefulWidget {
  const _PackageForm({this.item});
  final TravelPackage? item;

  @override
  State<_PackageForm> createState() => _PackageFormState();
}

class _PackageFormState extends State<_PackageForm> {
  final _form = GlobalKey<FormState>();
  late final _nama = TextEditingController(text: widget.item?.nama);
  late final _rute = TextEditingController(text: widget.item?.rute);
  late final _deskripsi = TextEditingController(text: widget.item?.deskripsi);
  late final _durasi = TextEditingController(
    text: widget.item?.durasiHari.toString(),
  );
  late final _harga = TextEditingController(
    text: widget.item?.hargaPaket.toString(),
  );
  late String _kategori = widget.item?.kategori ?? kategoriTetap.first;
  late bool _aktif = widget.item?.aktif ?? true;
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_nama, _rute, _deskripsi, _durasi, _harga]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final input = <String, Object?>{
      'nama': _nama.text.trim(),
      'kategori': _kategori,
      'rute': _rute.text.trim(),
      'deskripsi': _deskripsi.text.trim(),
      'durasiHari': int.parse(_durasi.text.trim()),
      'hargaPaket': int.parse(_harga.text.trim()),
      'aktif': _aktif,
    };
    setState(() => _busy = true);
    try {
      final api = AppScope.of(context).api;
      if (widget.item == null) {
        await api.createPackage(input);
      } else {
        await api.updatePackage(widget.item!.id, input);
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showError(context, e);
      }
    }
  }

  String? _required(String? v) =>
      (v == null || v.trim().isEmpty) ? 'Wajib diisi' : null;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.item == null ? 'Tambah Paket' : 'Ubah Paket'),
      content: SizedBox(
        width: 520,
        child: Form(
          key: _form,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const SizedBox(height: 6),
                TextFormField(
                  controller: _nama,
                  decoration: const InputDecoration(labelText: 'Nama paket'),
                  validator: _required,
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _kategori,
                  decoration: const InputDecoration(labelText: 'Kategori'),
                  items: [
                    for (final k in kategoriTetap)
                      DropdownMenuItem(value: k, child: Text(k)),
                  ],
                  onChanged: (v) => setState(() => _kategori = v ?? _kategori),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _rute,
                  decoration: const InputDecoration(labelText: 'Rute / tujuan'),
                  validator: _required,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _deskripsi,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: 'Deskripsi'),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextFormField(
                        controller: _durasi,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Durasi saran (hari)',
                        ),
                        validator: (v) {
                          final n = int.tryParse((v ?? '').trim());
                          return (n == null || n < 1 || n > 60)
                              ? 'Isi 1–60'
                              : null;
                        },
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: TextFormField(
                        controller: _harga,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Harga per orang (Rp)',
                        ),
                        validator: (v) {
                          final n = int.tryParse((v ?? '').trim());
                          return (n == null || n < 1)
                              ? 'Isi angka lebih dari 0'
                              : null;
                        },
                      ),
                    ),
                  ],
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Aktif (tampil ke customer)'),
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
