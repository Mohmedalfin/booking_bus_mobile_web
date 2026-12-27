import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../catalog/bus_picker_screen.dart';

/// Pilih Tanggal: rentang sewa (inklusif, WIB, maks. [maxRentalDays] hari).
/// Jumlah peserta diisi kemudian di Form Booking.
/// Tanggal kembali terisi saran dari durasi paket, tetapi dapat diubah. Hanya bus yang
/// tersedia pada rentang ini yang ditampilkan di langkah berikutnya.
class TripDatesScreen extends StatefulWidget {
  const TripDatesScreen({super.key, required this.package, this.clock});
  final TravelPackage package;

  /// Hanya untuk test: "sekarang" yang tetap.
  final DateTime Function()? clock;

  @override
  State<TripDatesScreen> createState() => _TripDatesScreenState();
}

const maxRentalDays = 14;

class _TripDatesScreenState extends State<TripDatesScreen> {
  final _form = GlobalKey<FormState>();
  DateTime? _from;
  DateTime? _to;
  bool _busy = false;

  DateTime get _today => todayWib(widget.clock?.call());

  @override
  void dispose() {
    super.dispose();
  }

  int? get _days => (_from == null || _to == null)
      ? null
      : _to!.difference(_from!).inDays + 1;

  Future<void> _pickFrom() async {
    final today = _today;
    final picked = await showDatePicker(
      context: context,
      initialDate: _from ?? today.add(const Duration(days: 1)),
      firstDate: today,
      lastDate: DateTime(today.year + 2, today.month, today.day),
      helpText: 'Tanggal berangkat',
    );
    if (picked == null) return;
    setState(() {
      _from = picked;
      // Saran kembali mengikuti durasi paket, dibatasi maksimal sewa.
      final span = widget.package.durasiHari.clamp(1, maxRentalDays);
      _to = picked.add(Duration(days: span - 1));
    });
  }

  Future<void> _pickTo() async {
    final from = _from;
    if (from == null) return;
    final picked = await showDatePicker(
      context: context,
      initialDate: _to ?? from,
      firstDate: from,
      lastDate: from.add(const Duration(days: maxRentalDays - 1)),
      helpText: 'Tanggal kembali',
    );
    if (picked != null) setState(() => _to = picked);
  }

  Future<void> _search() async {
    if (!_form.currentState!.validate()) return;
    if (_from == null || _to == null) {
      showError(
        context,
        const ApiException(
          code: 'VALIDATION_ERROR',
          message: 'Tanggal wajib diisi',
        ),
      );
      return;
    }
    final search = TripSearch(
      packageId: widget.package.id,
      tanggalBerangkat: dayString(_from!),
      tanggalPulang: dayString(_to!),
    );
    setState(() => _busy = true);
    try {
      final availability = await AppScope.of(context).api.availability(search);
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => BusPickerScreen(
            package: widget.package,
            search: search,
            availability: availability,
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
    final days = _days;
    return Scaffold(
      appBar: AppBar(title: const Text('Pilih Tanggal')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Form(
          key: _form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: const Color(0xFF1F1A0A),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Paket dipilih',
                      style: TextStyle(
                        color: AppColors.gold,
                        fontWeight: FontWeight.w700,
                        fontSize: 12,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      widget.package.nama,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${formatRupiah(widget.package.hargaPaket)} /orang · saran ${widget.package.durasiHari} hari',
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: AppColors.surface,
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Jadwal perjalanan',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    _DateButton(
                      label: 'Tanggal berangkat',
                      value: _from == null
                          ? null
                          : formatDay(dayString(_from!)),
                      onTap: _pickFrom,
                    ),
                    const Divider(),
                    _DateButton(
                      label: 'Tanggal kembali',
                      value: _to == null ? null : formatDay(dayString(_to!)),
                      onTap: _from == null ? null : _pickTo,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      days == null
                          ? 'Maksimal $maxRentalDays hari. Tanggal dalam WIB.'
                          : 'Lama sewa: $days hari (termasuk hari berangkat dan kembali).',
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 12,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _busy ? null : _search,
                style: const ButtonStyle(visualDensity: VisualDensity.standard),
                child: _busy
                    ? const SizedBox(
                        height: 18,
                        width: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Cek Bus Tersedia'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DateButton extends StatelessWidget {
  const _DateButton({
    required this.label,
    required this.value,
    required this.onTap,
  });
  final String label;
  final String? value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    enabled: onTap != null,
    label: '$label: ${value ?? 'belum dipilih'}',
    onTap: onTap,
    child: ExcludeSemantics(
      child: TextButton(
        onPressed: onTap,
        style: TextButton.styleFrom(
          alignment: Alignment.centerLeft,
          minimumSize: const Size(48, 60),
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
          visualDensity: VisualDensity.standard,
          foregroundColor: AppColors.text,
          disabledForegroundColor: AppColors.muted,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    label,
                    style: const TextStyle(
                      color: AppColors.muted,
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    onTap == null
                        ? 'Pilih tanggal berangkat dulu'
                        : value ?? 'Pilih tanggal',
                  ),
                ],
              ),
            ),
            const SizedBox(width: 12),
            const Icon(Icons.event_outlined, size: 20, color: AppColors.muted),
          ],
        ),
      ),
    ),
  );
}
