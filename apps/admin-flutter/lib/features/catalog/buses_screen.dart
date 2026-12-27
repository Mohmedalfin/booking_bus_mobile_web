import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/detail_dialog.dart';
import '../../core/ui/admin_list_header.dart';
import '../../core/ui/admin_table.dart';
import '../../core/ui/widgets.dart';

/// Kelola Bus: tabel, tambah, ubah, aktif/nonaktif (F-02). Tidak ada hapus permanen.
class BusesScreen extends StatefulWidget {
  const BusesScreen({super.key});

  @override
  State<BusesScreen> createState() => _BusesScreenState();
}

class _BusesScreenState extends State<BusesScreen> {
  int _generation = 0;
  final _search = TextEditingController();
  bool? _active;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Widget _filter(String label, int count, bool? active) {
    final selected = _active == active;
    return ChoiceChip(
      selected: selected,
      onSelected: (_) => setState(() => _active = active),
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
      actions: [
        IconButton(
          tooltip: 'Muat ulang',
          onPressed: () => setState(() => _generation++),
          icon: const Icon(Icons.refresh),
        ),
        FilledButton.icon(
          onPressed: _edit,
          icon: const Icon(Icons.add),
          label: const Text('Tambah Bus'),
        ),
      ],
      child: AsyncView<List<Bus>>(
        key: ValueKey(_generation),
        load: () => AppScope.of(context).api.buses(),
        builder: (context, buses, _) {
          final query = _search.text.trim().toLowerCase();
          final shown = buses.where((bus) {
            if (_active != null && bus.aktif != _active) return false;
            return bus.nama.toLowerCase().contains(query) ||
                bus.kelas.toLowerCase().contains(query) ||
                bus.fasilitas.any(
                  (facility) => facility.toLowerCase().contains(query),
                );
          }).toList();
          return ListView(
            padding: const EdgeInsets.only(bottom: 24),
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 4,
                children: [
                  _filter('Semua', buses.length, null),
                  _filter(
                    'Aktif',
                    buses.where((bus) => bus.aktif).length,
                    true,
                  ),
                  _filter(
                    'Nonaktif',
                    buses.where((bus) => !bus.aktif).length,
                    false,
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
                      title: 'Daftar bus',
                      count: shown.length == buses.length
                          ? '${buses.length} bus'
                          : '${shown.length} dari ${buses.length} bus',
                      searchLabel: 'Cari bus',
                      searchHint: 'Nama, kelas, atau fasilitas',
                      controller: _search,
                      onSearch: (_) => setState(() {}),
                    ),
                    const Divider(),
                    if (shown.isEmpty)
                      Padding(
                        padding: const EdgeInsets.all(28),
                        child: Text(
                          buses.isEmpty
                              ? 'Belum ada bus. Tambahkan armada pertama.'
                              : 'Tidak ada bus yang cocok.',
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
                              child: Text('Nama', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1.5),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Kelas', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Kapasitas', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(0.9),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Fasilitas', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1.7),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Tarif / hari', softWrap: true),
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
                          for (final bus in shown)
                            DataRow(
                              key: ValueKey(bus.id),
                              onSelectChanged: (_) => _edit(bus),
                              cells: [
                                DataCell(
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 10,
                                    ),
                                    child: Text(
                                      bus.nama,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ),
                                DataCell(Text(bus.kelas)),
                                DataCell(Text('${bus.kapasitas} kursi')),
                                DataCell(
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 10,
                                    ),
                                    child: Text(
                                      bus.fasilitas.isEmpty
                                          ? '-'
                                          : bus.fasilitas.join(', '),
                                      style: const TextStyle(
                                        color: AppColors.muted,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ),
                                ),
                                DataCell(
                                  Text(
                                    formatRupiah(bus.tarifPerhari),
                                    textAlign: TextAlign.right,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                                DataCell(
                                  StatusChip(bus.aktif ? 'Aktif' : 'Nonaktif'),
                                ),
                                DataCell(
                                  IconButton(
                                    tooltip: 'Ubah bus ${bus.nama}',
                                    onPressed: () => _edit(bus),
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
    return PopScope(
      canPop: !_busy,
      child: DetailDialog(
        maxWidth: 600,
        child: DetailDialogContent(
          title: widget.bus == null ? 'Tambah Bus' : 'Ubah Bus',
          subtitle: 'Kelola identitas, fasilitas, dan tarif armada.',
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
                  decoration: const InputDecoration(labelText: 'Nama bus'),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) ? 'Wajib diisi' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  enabled: !_busy,
                  controller: _kelas,
                  decoration: const InputDecoration(
                    labelText: 'Kelas (mis. Deluxe, Executive)',
                  ),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) ? 'Wajib diisi' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  enabled: !_busy,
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
                  enabled: !_busy,
                  controller: _fasilitas,
                  decoration: const InputDecoration(
                    labelText: 'Fasilitas (pisahkan dengan koma)',
                  ),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  enabled: !_busy,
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
