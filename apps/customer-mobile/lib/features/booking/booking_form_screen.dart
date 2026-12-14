import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import 'booking_review_screen.dart';

/// Form Booking: data pemesan (dari profil), jadwal terpilih (hanya baca), titik jemput,
/// tujuan, catatan. Lanjut memanggil kutipan harga server.
class BookingFormScreen extends StatefulWidget {
  const BookingFormScreen({
    super.key,
    required this.package,
    required this.search,
    required this.option,
  });
  final TravelPackage package;
  final TripSearch search;
  final AvailableBus option;

  @override
  State<BookingFormScreen> createState() => _BookingFormScreenState();
}

class _BookingFormScreenState extends State<BookingFormScreen> {
  final _form = GlobalKey<FormState>();
  final _pickup = TextEditingController();
  final _destination = TextEditingController();
  final _notes = TextEditingController();
  final _participants = TextEditingController();
  bool _busy = false;
  Profile? _profile;

  @override
  void initState() {
    super.initState();
    _destination.text = widget.package.rute;
    // Data pemesan hanya tampilan; kegagalan memuat tidak menghalangi pemesanan.
    Future<void>.microtask(() async {
      try {
        // ignore: use_build_context_synchronously
        final me = await AppScope.of(context).api.me();
        if (mounted) setState(() => _profile = me);
      } catch (_) {}
    });
  }

  @override
  void dispose() {
    for (final c in [_pickup, _destination, _notes, _participants]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _continue() async {
    if (!_form.currentState!.validate()) return;
    final search = widget.search.withParticipants(
      int.parse(_participants.text.trim()),
    );
    setState(() => _busy = true);
    try {
      final quote = await AppScope.of(
        context,
      ).api.quote(search, widget.option.bus.id);
      if (!mounted) return;
      if (!quote.tersedia) {
        showError(
          context,
          const ApiException(
            code: 'SCHEDULE_CONFLICT',
            message: 'Bus tidak tersedia',
          ),
        );
        return;
      }
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => BookingReviewScreen(
            search: search,
            busId: widget.option.bus.id,
            quote: quote,
            profile: _profile,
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
    final s = widget.search;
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
                    _InfoRow('Nama Paket', widget.package.nama),
                    _InfoRow('Nama Bus', bus.nama),
                    _InfoRow(
                      'Tanggal',
                      formatDayRange(s.tanggalBerangkat, s.tanggalPulang),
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
                      _ReadonlyField('Nama', _profile!.nama),
                      if (_profile!.noHp != null)
                        _ReadonlyField('Nomor HP', _profile!.noHp!),
                      _ReadonlyField('Email', _profile!.email),
                      if (_profile!.instansi != null)
                        _ReadonlyField('Instansi', _profile!.instansi!),
                    ],
                    TextFormField(
                      controller: _participants,
                      keyboardType: TextInputType.number,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                      decoration: InputDecoration(
                        labelText: 'Jumlah peserta',
                        helperText: 'Maksimal ${bus.kapasitas} (kapasitas bus)',
                        border: const OutlineInputBorder(),
                      ),
                      validator: (v) {
                        final n = int.tryParse((v ?? '').trim());
                        if (n == null || n < 1) {
                          return 'Masukkan jumlah peserta';
                        }
                        if (n > bus.kapasitas) {
                          return 'Melebihi kapasitas bus (${bus.kapasitas})';
                        }
                        return null;
                      },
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
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _busy ? null : _continue,
                child: _busy
                    ? const SizedBox(
                        height: 18,
                        width: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Text('Lanjut ke Ringkasan'),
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
