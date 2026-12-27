import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/admin_list_header.dart';
import '../../core/ui/admin_table.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/detail_dialog.dart';
import '../../core/ui/messages.dart';
import '../../core/ui/widgets.dart';

typedef _Data = (List<Maintenance>, List<Bus>);

/// Jadwal maintenance bus (F-09). Menutup tanggal agar tidak bisa dipesan.
class MaintenanceScreen extends StatefulWidget {
  const MaintenanceScreen({super.key});

  @override
  State<MaintenanceScreen> createState() => _MaintenanceScreenState();
}

class _MaintenanceScreenState extends State<MaintenanceScreen> {
  int _generation = 0;
  final _search = TextEditingController();

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<_Data> _load() async {
    final api = AppScope.of(context).api;
    return (await api.maintenance(), await api.buses());
  }

  Future<void> _add(List<Bus> buses) async {
    final saved = await showDialog<bool>(
      context: context,
      builder: (_) => _MaintenanceForm(buses: buses),
    );
    if (saved == true && mounted) setState(() => _generation++);
  }

  Future<void> _delete(Maintenance m, String namaBus) async {
    final ok = await confirm(
      context,
      title: 'Hapus maintenance?',
      message:
          '$namaBus, ${formatDayRange(m.mulai, m.selesai)} akan dibuka kembali untuk pemesanan.',
      action: 'Hapus',
    );
    if (!ok || !mounted) return;
    try {
      await AppScope.of(context).api.deleteMaintenance(m.id);
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AsyncView<_Data>(
      key: ValueKey(_generation),
      load: _load,
      builder: (context, data, reload) {
        final names = {for (final b in data.$2) b.id: b.nama};
        final query = _search.text.trim().toLowerCase();
        final shown = data.$1
            .where(
              (item) =>
                  (names[item.busId] ?? item.busId).toLowerCase().contains(
                    query,
                  ) ||
                  item.keterangan.toLowerCase().contains(query),
            )
            .toList();
        return PageFrame(
          title: 'Maintenance Bus',
          actions: [
            IconButton(
              tooltip: 'Muat ulang',
              onPressed: () => setState(() => _generation++),
              icon: const Icon(Icons.refresh),
            ),
            FilledButton.icon(
              onPressed: data.$2.isEmpty ? null : () => _add(data.$2),
              icon: const Icon(Icons.add),
              label: const Text('Tambah Jadwal'),
            ),
          ],
          child: ListView(
            padding: const EdgeInsets.only(bottom: 24),
            children: [
              Card(
                clipBehavior: Clip.antiAlias,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    AdminListHeader(
                      title: 'Daftar maintenance',
                      count: shown.length == data.$1.length
                          ? '${data.$1.length} jadwal'
                          : '${shown.length} dari ${data.$1.length} jadwal',
                      searchLabel: 'Cari maintenance',
                      searchHint: 'Nama bus atau keterangan',
                      controller: _search,
                      onSearch: (_) => setState(() {}),
                    ),
                    const Divider(),
                    if (shown.isEmpty)
                      Padding(
                        padding: const EdgeInsets.all(28),
                        child: Text(
                          data.$1.isEmpty
                              ? 'Belum ada jadwal maintenance.'
                              : 'Tidak ada maintenance yang cocok.',
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: AppColors.muted),
                        ),
                      )
                    else
                      AdminTable(
                        minWidth: 740,
                        columns: const [
                          DataColumn(
                            label: Flexible(child: Text('Bus', softWrap: true)),
                            columnWidth: FlexColumnWidth(1.5),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Mulai', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Selesai', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(1),
                          ),
                          DataColumn(
                            label: Flexible(
                              child: Text('Keterangan', softWrap: true),
                            ),
                            columnWidth: FlexColumnWidth(2),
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
                              cells: [
                                DataCell(
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 10,
                                    ),
                                    child: Text(
                                      names[item.busId] ?? item.busId,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ),
                                ),
                                DataCell(Text(formatDay(item.mulai))),
                                DataCell(Text(formatDay(item.selesai))),
                                DataCell(
                                  Padding(
                                    padding: const EdgeInsets.symmetric(
                                      vertical: 10,
                                    ),
                                    child: Text(
                                      item.keterangan,
                                      style: const TextStyle(
                                        color: AppColors.muted,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ),
                                ),
                                DataCell(
                                  IconButton(
                                    tooltip: 'Hapus jadwal',
                                    onPressed: () => _delete(
                                      item,
                                      names[item.busId] ?? item.busId,
                                    ),
                                    icon: const Icon(
                                      Icons.delete_outline,
                                      color: AppColors.danger,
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
          ),
        );
      },
    );
  }
}

class _MaintenanceForm extends StatefulWidget {
  const _MaintenanceForm({required this.buses});
  final List<Bus> buses;

  @override
  State<_MaintenanceForm> createState() => _MaintenanceFormState();
}

class _MaintenanceFormState extends State<_MaintenanceForm> {
  final _note = TextEditingController();
  late String _busId = widget.buses.first.id;
  DateTime? _from;
  DateTime? _to;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _pick({required bool start}) async {
    final today = todayWib();
    final picked = await showDatePicker(
      context: context,
      initialDate: (start ? _from : _to) ?? _from ?? today,
      firstDate: start ? today : (_from ?? today),
      lastDate: DateTime(today.year + 2),
      helpText: start ? 'Mulai maintenance' : 'Selesai maintenance',
    );
    if (picked == null || !mounted) return;
    setState(() {
      if (start) {
        _from = picked;
        if (_to != null && _to!.isBefore(picked)) _to = picked;
      } else {
        _to = picked;
      }
    });
  }

  Future<void> _save() async {
    if (_from == null || _to == null || _note.text.trim().isEmpty) {
      setState(
        () => _error = 'Tanggal mulai, selesai, dan keterangan wajib diisi.',
      );
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await AppScope.of(context).api.createMaintenance(
        busId: _busId,
        mulai: ymd(_from!),
        selesai: ymd(_to!),
        keterangan: _note.text.trim(),
      );
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = messageFor(e);
        });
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
          title: 'Tambah Jadwal Maintenance',
          subtitle: 'Tentukan armada dan periode perawatan.',
          busy: _busy,
          onClose: () => Navigator.pop(context, false),
          body: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              DropdownButtonFormField<String>(
                initialValue: _busId,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Bus'),
                items: [
                  for (final b in widget.buses)
                    DropdownMenuItem(value: b.id, child: Text(b.nama)),
                ],
                onChanged: _busy
                    ? null
                    : (v) => setState(() => _busId = v ?? _busId),
              ),
              const SizedBox(height: 16),
              LayoutBuilder(
                builder: (context, constraints) {
                  final from = _dateButton(
                    label: _from == null
                        ? 'Tanggal mulai'
                        : formatDay(ymd(_from!)),
                    onPressed: _busy ? null : () => _pick(start: true),
                  );
                  final to = _dateButton(
                    label: _to == null
                        ? 'Tanggal selesai'
                        : formatDay(ymd(_to!)),
                    onPressed: _busy || _from == null
                        ? null
                        : () => _pick(start: false),
                  );
                  if (constraints.maxWidth < 460) {
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [from, const SizedBox(height: 12), to],
                    );
                  }
                  return Row(
                    children: [
                      Expanded(child: from),
                      const SizedBox(width: 12),
                      Expanded(child: to),
                    ],
                  );
                },
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _note,
                enabled: !_busy,
                maxLength: 300,
                minLines: 2,
                maxLines: 4,
                decoration: const InputDecoration(
                  labelText: 'Keterangan (mis. servis rutin)',
                ),
              ),
              if (_error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    _error!,
                    style: const TextStyle(color: AppColors.danger),
                  ),
                ),
            ],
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

  Widget _dateButton({
    required String label,
    required VoidCallback? onPressed,
  }) => OutlinedButton.icon(
    onPressed: onPressed,
    style: OutlinedButton.styleFrom(
      foregroundColor: AppColors.text,
      side: const BorderSide(color: AppColors.border),
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      alignment: Alignment.centerLeft,
    ),
    icon: const Icon(
      Icons.calendar_today_outlined,
      size: 18,
      color: AppColors.gold,
    ),
    label: Text(label),
  );
}
