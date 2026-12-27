import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/detail_dialog.dart';
import '../../core/ui/admin_list_header.dart';
import '../../core/ui/admin_table.dart';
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
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Widget _filter(String label, int count, String? category) {
    final selected = _kategori == category;
    return ChoiceChip(
      selected: selected,
      onSelected: (_) => setState(() => _kategori = category),
      showCheckmark: false,
      selectedColor: AppColors.gold.withValues(alpha: 0.13),
      side: BorderSide(
        color: selected
            ? AppColors.gold.withValues(alpha: 0.55)
            : AppColors.border,
      ),
      label: Text.rich(
        TextSpan(
          text: '$label  ',
          style: TextStyle(color: selected ? AppColors.gold : AppColors.text),
          children: [
            TextSpan(
              text: '$count',
              style: TextStyle(
                color: selected ? AppColors.gold : AppColors.muted,
                fontWeight: FontWeight.w700,
              ),
            ),
          ],
        ),
        semanticsLabel: '$label: $count',
      ),
    );
  }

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
      actions: [
        IconButton(
          tooltip: 'Muat ulang',
          onPressed: () => setState(() => _generation++),
          icon: const Icon(Icons.refresh),
        ),
        FilledButton.icon(
          onPressed: _edit,
          icon: const Icon(Icons.add),
          label: const Text('Tambah Paket'),
        ),
      ],
      child: AsyncView<List<TravelPackage>>(
        key: ValueKey(_generation),
        load: () => AppScope.of(context).api.packages(),
        builder: (context, items, _) {
          final query = _search.text.trim().toLowerCase();
          final shown = items.where((item) {
            if (_kategori != null && item.kategori != _kategori) return false;
            return item.nama.toLowerCase().contains(query) ||
                item.rute.toLowerCase().contains(query) ||
                item.kategori.toLowerCase().contains(query);
          }).toList();
          return ListView(
            padding: const EdgeInsets.only(bottom: 24),
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 4,
                children: [
                  _filter('Semua', items.length, null),
                  for (final category in kategoriTetap)
                    _filter(
                      category,
                      items.where((item) => item.kategori == category).length,
                      category,
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Card(
                clipBehavior: Clip.antiAlias,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    AdminListHeader(
                      title: 'Daftar paket',
                      count: shown.length == items.length
                          ? '${items.length} paket'
                          : '${shown.length} dari ${items.length} paket',
                      searchLabel: 'Cari paket',
                      searchHint: 'Nama, kategori, atau rute',
                      controller: _search,
                      onSearch: (_) => setState(() {}),
                    ),
                    const Divider(),
                    if (shown.isEmpty)
                      Padding(
                        padding: const EdgeInsets.all(28),
                        child: Text(
                          items.isEmpty
                              ? 'Belum ada paket. Tambahkan paket pertama.'
                              : 'Tidak ada paket yang cocok.',
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: AppColors.muted),
                        ),
                      )
                    else
                      AdminTable(
                        minWidth: 860,
                        columns: const [
                          DataColumn(
                            label: Flexible(
                              child: Text('Nama Paket', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1.7),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Kategori', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1.1),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Rute', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1.5),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Durasi', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(0.7),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Harga / orang', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1.2),
                            numeric: true,
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Status', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1),
                          ),
                          DataColumn(
                            label: SizedBox.shrink(),
                            columnWidth: FixedColumnWidth(72),
                          ),
                        ],
                        rows: [
                          for (final item in shown)
                            DataRow(
                              key: ValueKey(item.id),
                              onSelectChanged: (_) => _edit(item),
                              cells: [
                                DataCell(
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 10,
                                    ),
                                    child: Text(
                                      item.nama,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ),
                                DataCell(Text(item.kategori)),
                                DataCell(
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 10,
                                    ),
                                    child: Text(
                                      item.rute,
                                      style: const TextStyle(
                                        color: AppColors.muted,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ),
                                ),
                                DataCell(Text('${item.durasiHari} hari')),
                                DataCell(
                                  Text(
                                    formatRupiah(item.hargaPaket),
                                    textAlign: TextAlign.right,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                                DataCell(
                                  StatusChip(item.aktif ? 'Aktif' : 'Nonaktif'),
                                ),
                                DataCell(
                                  IconButton(
                                    tooltip: 'Ubah paket ${item.nama}',
                                    onPressed: () => _edit(item),
                                    icon: const Icon(
                                      Icons.chevron_right,
                                      color: AppColors.muted,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                        ],
                      ),
                  ],
                ),
              ),
            ],
          );
        },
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
    return PopScope(
      canPop: !_busy,
      child: DetailDialog(
        maxWidth: 640,
        child: DetailDialogContent(
          title: widget.item == null ? 'Tambah Paket' : 'Ubah Paket',
          subtitle: 'Kelola tujuan, durasi, dan harga paket perjalanan.',
          busy: _busy,
          onClose: () => Navigator.pop(context, false),
          body: Form(
            key: _form,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextFormField(
                  enabled: !_busy,
                  controller: _nama,
                  decoration: const InputDecoration(labelText: 'Nama paket'),
                  validator: _required,
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _kategori,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Kategori'),
                  items: [
                    for (final k in kategoriTetap)
                      DropdownMenuItem(value: k, child: Text(k)),
                  ],
                  onChanged: _busy
                      ? null
                      : (v) => setState(() => _kategori = v ?? _kategori),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  enabled: !_busy,
                  controller: _rute,
                  decoration: const InputDecoration(labelText: 'Rute / tujuan'),
                  validator: _required,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  enabled: !_busy,
                  controller: _deskripsi,
                  maxLines: 3,
                  decoration: const InputDecoration(labelText: 'Deskripsi'),
                ),
                const SizedBox(height: 12),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final fieldWidth = constraints.maxWidth < 480
                        ? constraints.maxWidth
                        : (constraints.maxWidth - 12) / 2;
                    return Wrap(
                      spacing: 12,
                      runSpacing: 12,
                      children: [
                        SizedBox(
                          width: fieldWidth,
                          child: TextFormField(
                            enabled: !_busy,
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
                        SizedBox(
                          width: fieldWidth,
                          child: TextFormField(
                            enabled: !_busy,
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
                    );
                  },
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Aktif (tampil ke customer)'),
                  value: _aktif,
                  activeThumbColor: AppColors.gold,
                  onChanged: _busy ? null : (v) => setState(() => _aktif = v),
                ),
              ],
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
        ),
      ),
    );
  }
}
