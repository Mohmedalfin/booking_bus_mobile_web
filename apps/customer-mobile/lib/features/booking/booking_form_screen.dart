import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/ui/async_view.dart';
import '../../core/theme.dart';
import '../../core/ui/messages.dart';
import 'booking_review_screen.dart';

/// CU-05: tanggal/jam (WIB), peserta, rute, biaya opsional → ketersediaan + kutipan server.
class BookingFormScreen extends StatefulWidget {
  const BookingFormScreen({
    super.key,
    required this.package,
    required this.option,
  });
  final TravelPackage package;
  final BusOption option;

  @override
  State<BookingFormScreen> createState() => _BookingFormScreenState();
}

class _BookingFormScreenState extends State<BookingFormScreen> {
  final _form = GlobalKey<FormState>();
  final _participants = TextEditingController();
  final _pickup = TextEditingController();
  final _destination = TextEditingController();
  final _notes = TextEditingController();
  DateTime? _startDay;
  TimeOfDay _startTime = const TimeOfDay(hour: 6, minute: 0);
  DateTime? _endDay;
  TimeOfDay _endTime = const TimeOfDay(hour: 20, minute: 0);
  final _optionalFees = <String>{};
  bool _busy = false;
  List<String> _blocked = const [];

  Profile? _profile;

  @override
  void initState() {
    super.initState();
    _destination.text = widget.package.routeScope;
    // Data pemesan diambil dari profil akun; hanya tampilan, kegagalan tidak menghalangi.
    Future<void>.microtask(() async {
      try {
        final me = await AppScope.of(context).api.me();
        if (mounted) setState(() => _profile = me);
      } catch (_) {}
    });
  }

  @override
  void dispose() {
    for (final c in [_participants, _pickup, _destination, _notes]) {
      c.dispose();
    }
    super.dispose();
  }

  DateTime _instant(DateTime day, TimeOfDay time) =>
      wibToInstant(day.year, day.month, day.day, time.hour, time.minute);

  Future<void> _pickDay({required bool start}) async {
    final today = toWib(DateTime.now());
    final initial =
        (start ? _startDay : _endDay) ??
        DateTime(
          today.year,
          today.month,
          today.day,
        ).add(const Duration(days: 2));
    final picked = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime(today.year, today.month, today.day),
      lastDate: DateTime(today.year + 2),
    );
    if (picked == null) return;
    setState(() {
      if (start) {
        _startDay = picked;
        if (_endDay != null && _endDay!.isBefore(picked)) _endDay = picked;
      } else {
        _endDay = picked;
      }
    });
  }

  Future<void> _pickTime({required bool start}) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: start ? _startTime : _endTime,
    );
    if (picked != null) {
      setState(() => start ? _startTime = picked : _endTime = picked);
    }
  }

  List<String> get _feeIds => [
    for (final f in widget.option.fees)
      if (!f.mandatory && _optionalFees.contains(f.feeId)) f.feeId,
  ];

  Future<void> _continue() async {
    if (!_form.currentState!.validate()) return;
    if (_startDay == null || _endDay == null) {
      showError(
        context,
        const ApiException(
          code: 'VALIDATION_ERROR',
          message: 'Tanggal wajib diisi',
        ),
      );
      return;
    }
    final request = TripRequest(
      packageId: widget.package.id,
      busId: widget.option.bus.id,
      tripStart: _instant(_startDay!, _startTime),
      tripEnd: _instant(_endDay!, _endTime),
      participants: int.parse(_participants.text.trim()),
      selectedFeeIds: _feeIds,
    );
    if (!request.tripEnd.isAfter(request.tripStart)) {
      showError(
        context,
        const ApiException(
          code: 'INVALID_INTERVAL',
          message: 'Waktu selesai harus setelah mulai',
        ),
      );
      return;
    }
    setState(() {
      _busy = true;
      _blocked = const [];
    });
    final api = AppScope.of(context).api;
    try {
      final availability = await api.availability(
        request.busId,
        start: request.tripStart,
        end: request.tripEnd,
        participants: request.participants,
      );
      if (!availability.available) {
        if (mounted) setState(() => _blocked = availability.reasons);
        return;
      }
      final quote = await api.quote(request);
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => BookingReviewScreen(
            package: widget.package,
            option: widget.option,
            request: request,
            quote: quote,
            pickup: _pickup.text.trim(),
            destination: _destination.text.trim(),
            notes: _notes.text.trim(),
          ),
        ),
      );
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bus = widget.option.bus;
    return Scaffold(
      appBar: AppBar(title: const Text('Form Booking')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: _form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: AppColors.gold.withValues(alpha: 0.6),
                  ),
                  color: AppColors.surface,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Detail Pemilihan',
                      style: TextStyle(
                        color: AppColors.gold,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 8),
                    _InfoRow('Nama Paket', widget.package.name),
                    _InfoRow('Nama Bus', bus.name),
                    _InfoRow(
                      'Harga Bus',
                      '${formatRupiah(widget.option.dailyRate)} /hari',
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Data Pemesan',
                      style: TextStyle(
                        color: AppColors.gold,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 12),
                    if (_profile != null) ...[
                      _ReadonlyField('Nama', _profile!.name),
                      if (_profile!.phone != null)
                        _ReadonlyField('Nomor HP', _profile!.phone!),
                      _ReadonlyField('Email', _profile!.email),
                      if (_profile!.institution != null)
                        _ReadonlyField('Instansi', _profile!.institution!),
                    ],
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _participants,
                      keyboardType: TextInputType.number,
                      decoration: InputDecoration(
                        labelText: 'Jumlah peserta (maks. ${bus.capacity})',
                        border: const OutlineInputBorder(),
                      ),
                      validator: (v) {
                        final n = int.tryParse((v ?? '').trim());
                        if (n == null || n < 1)
                          return 'Masukkan jumlah peserta';
                        if (n > bus.capacity) {
                          return 'Melebihi kapasitas bus (${bus.capacity})';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    _DateRow(
                      label: 'Berangkat',
                      day: _startDay,
                      time: _startTime,
                      onDay: () => _pickDay(start: true),
                      onTime: () => _pickTime(start: true),
                    ),
                    const SizedBox(height: 8),
                    _DateRow(
                      label: 'Kembali',
                      day: _endDay,
                      time: _endTime,
                      onDay: () => _pickDay(start: false),
                      onTime: () => _pickTime(start: false),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Waktu dalam WIB.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _pickup,
                      decoration: const InputDecoration(
                        labelText: 'Lokasi penjemputan',
                        border: OutlineInputBorder(),
                      ),
                      validator: (v) => (v == null || v.trim().isEmpty)
                          ? 'Wajib diisi'
                          : null,
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _destination,
                      decoration: const InputDecoration(
                        labelText: 'Tujuan',
                        border: OutlineInputBorder(),
                      ),
                      validator: (v) => (v == null || v.trim().isEmpty)
                          ? 'Wajib diisi'
                          : null,
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _notes,
                      maxLines: 2,
                      decoration: const InputDecoration(
                        labelText: 'Catatan (opsional)',
                        border: OutlineInputBorder(),
                      ),
                    ),
                  ],
                ),
              ),
              if (widget.option.fees.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  'Biaya tambahan',
                  style: Theme.of(context).textTheme.titleSmall,
                ),
                for (final fee in widget.option.fees)
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: fee.mandatory || _optionalFees.contains(fee.feeId),
                    onChanged: fee.mandatory
                        ? null
                        : (v) => setState(
                            () => v == true
                                ? _optionalFees.add(fee.feeId)
                                : _optionalFees.remove(fee.feeId),
                          ),
                    title: Text(
                      '${fee.name}${fee.mandatory ? ' (wajib)' : ''}',
                    ),
                    subtitle: Text(formatRupiah(fee.amount)),
                  ),
              ],
              if (_blocked.isNotEmpty) ...[
                const SizedBox(height: 12),
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.errorContainer,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Bus belum dapat dipesan:',
                        style: TextStyle(fontWeight: FontWeight.w600),
                      ),
                      for (final r in _blocked) Text('• ${reasonLabel(r)}'),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _busy ? null : _continue,
                child: _busy
                    ? const SizedBox(
                        height: 18,
                        width: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Cek ketersediaan & hitung harga'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ReadonlyField extends StatelessWidget {
  const _ReadonlyField(this.label, this.value);
  final String label;
  final String value;

  /// Data kontak diambil dari profil akun; ubah lewat menu Profil.
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 12),
    child: TextFormField(
      key: ValueKey('$label:$value'),
      initialValue: value,
      readOnly: true,
      decoration: InputDecoration(labelText: label),
    ),
  );
}

class _InfoRow extends StatelessWidget {
  const _InfoRow(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 2),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 96,
          child: Text(
            label,
            style: const TextStyle(color: AppColors.muted, fontSize: 13),
          ),
        ),
        Expanded(child: Text(value, style: const TextStyle(fontSize: 13))),
      ],
    ),
  );
}

class _DateRow extends StatelessWidget {
  const _DateRow({
    required this.label,
    required this.day,
    required this.time,
    required this.onDay,
    required this.onTime,
  });
  final String label;
  final DateTime? day;
  final TimeOfDay time;
  final VoidCallback onDay;
  final VoidCallback onTime;

  @override
  Widget build(BuildContext context) {
    final dayText = day == null
        ? 'Pilih tanggal'
        : formatDate(
            DateTime.utc(day!.year, day!.month, day!.day).subtract(wibOffset),
          );
    return Row(
      children: [
        SizedBox(width: 80, child: Text(label)),
        Expanded(
          child: OutlinedButton.icon(
            onPressed: onDay,
            icon: const Icon(Icons.event, size: 18),
            label: Text(dayText),
          ),
        ),
        const SizedBox(width: 8),
        OutlinedButton(onPressed: onTime, child: Text(time.format(context))),
      ],
    );
  }
}
