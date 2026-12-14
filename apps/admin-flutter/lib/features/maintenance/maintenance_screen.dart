import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';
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
        return PageFrame(
          title: 'Maintenance Bus',
          subtitle: 'Periode bus tidak dapat dipesan.',
          actions: [
            FilledButton.icon(
              onPressed: data.$2.isEmpty ? null : () => _add(data.$2),
              icon: const Icon(Icons.add),
              label: const Text('Tambah Jadwal'),
            ),
          ],
          child: ListView(
            children: [
              DataCard(
                columns: const ['Bus', 'Mulai', 'Selesai', 'Keterangan', ''],
                empty: 'Belum ada jadwal maintenance.',
                rows: [
                  for (final m in data.$1)
                    DataRow(
                      cells: [
                        DataCell(Text(names[m.busId] ?? m.busId)),
                        DataCell(Text(formatDay(m.mulai))),
                        DataCell(Text(formatDay(m.selesai))),
                        DataCell(
                          ConstrainedBox(
                            constraints: const BoxConstraints(maxWidth: 280),
                            child: Text(
                              m.keterangan,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                        DataCell(
                          IconButton(
                            tooltip: 'Hapus jadwal',
                            onPressed: () =>
                                _delete(m, names[m.busId] ?? m.busId),
                            icon: const Icon(Icons.delete_outline),
                          ),
                        ),
                      ],
                    ),
                ],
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
    if (picked == null) return;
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
    return AlertDialog(
      title: const Text('Tambah Jadwal Maintenance'),
      content: SizedBox(
        width: 440,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 6),
            DropdownButtonFormField<String>(
              initialValue: _busId,
              decoration: const InputDecoration(labelText: 'Bus'),
              items: [
                for (final b in widget.buses)
                  DropdownMenuItem(value: b.id, child: Text(b.nama)),
              ],
              onChanged: (v) => setState(() => _busId = v ?? _busId),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () => _pick(start: true),
              icon: const Icon(Icons.event),
              label: Text(
                _from == null ? 'Tanggal mulai' : formatDay(ymd(_from!)),
              ),
            ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: _from == null ? null : () => _pick(start: false),
              icon: const Icon(Icons.event),
              label: Text(
                _to == null ? 'Tanggal selesai' : formatDay(ymd(_to!)),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _note,
              maxLength: 300,
              decoration: const InputDecoration(
                labelText: 'Keterangan (mis. servis rutin)',
              ),
            ),
            if (_error != null)
              Text(_error!, style: const TextStyle(color: Color(0xFFEC6B61))),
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
    );
  }
}
