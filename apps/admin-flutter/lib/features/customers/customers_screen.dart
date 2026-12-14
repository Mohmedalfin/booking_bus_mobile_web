import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/widgets.dart';

/// Data Customer: pencarian, detail dengan riwayat booking, nonaktifkan akun.
class CustomersScreen extends StatefulWidget {
  const CustomersScreen({super.key});

  @override
  State<CustomersScreen> createState() => _CustomersScreenState();
}

class _CustomersScreenState extends State<CustomersScreen> {
  final _search = TextEditingController();
  String _query = '';
  int _generation = 0;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return PageFrame(
      title: 'Data Customer',
      subtitle: 'Akun customer yang terdaftar melalui aplikasi.',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 380,
            child: TextField(
              controller: _search,
              textInputAction: TextInputAction.search,
              onSubmitted: (v) => setState(() {
                _query = v.trim();
                _generation++;
              }),
              decoration: InputDecoration(
                labelText: 'Cari customer',
                hintText: 'Nama atau email, lalu Enter',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _query.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'Hapus pencarian',
                        onPressed: () => setState(() {
                          _search.clear();
                          _query = '';
                          _generation++;
                        }),
                        icon: const Icon(Icons.close),
                      ),
              ),
            ),
          ),
          const SizedBox(height: 14),
          Expanded(
            child: AsyncView<List<Profile>>(
              key: ValueKey(_generation),
              load: () async => (await AppScope.of(
                context,
              ).api.customers(cari: _query, limit: 50)).items,
              builder: (context, items, reload) => ListView(
                children: [
                  DataCard(
                    columns: const ['Nama', 'Email', 'Nomor HP', 'Instansi'],
                    empty: 'Tidak ada customer yang cocok.',
                    rows: [
                      for (final c in items)
                        DataRow(
                          onSelectChanged: (_) async {
                            final changed = await showDialog<bool>(
                              context: context,
                              builder: (_) => _CustomerDetail(id: c.uid),
                            );
                            if (changed == true && mounted) {
                              setState(() => _generation++);
                            }
                          },
                          cells: [
                            DataCell(Text(c.nama)),
                            DataCell(Text(c.email)),
                            DataCell(Text(c.noHp ?? '-')),
                            DataCell(Text(c.instansi ?? '-')),
                          ],
                        ),
                    ],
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

class _CustomerDetail extends StatefulWidget {
  const _CustomerDetail({required this.id});
  final String id;

  @override
  State<_CustomerDetail> createState() => _CustomerDetailState();
}

class _CustomerDetailState extends State<_CustomerDetail> {
  int _generation = 0;
  bool _changed = false;

  Future<void> _toggle(CustomerAccount c) async {
    final next = !c.aktif;
    final ok = await confirm(
      context,
      title: next ? 'Aktifkan akun?' : 'Nonaktifkan akun?',
      message: next
          ? 'Customer dapat masuk dan memesan lagi.'
          : 'Customer tidak dapat masuk atau memesan. Booking yang sudah ada tidak berubah.',
      action: next ? 'Aktifkan' : 'Nonaktifkan',
    );
    if (!ok || !mounted) return;
    try {
      await AppScope.of(context).api.setCustomerActive(widget.id, aktif: next);
      _changed = true;
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.pop(context, _changed);
      },
      child: Dialog(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720, maxHeight: 640),
          child: AsyncView<CustomerAccount>(
            key: ValueKey(_generation),
            load: () => AppScope.of(context).api.customer(widget.id),
            builder: (context, c, reload) => Column(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(24, 20, 12, 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          c.profile.nama,
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                      ),
                      StatusChip(c.aktif ? 'Aktif' : 'Nonaktif'),
                      IconButton(
                        tooltip: 'Tutup',
                        onPressed: () => Navigator.pop(context, _changed),
                        icon: const Icon(Icons.close),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.symmetric(horizontal: 24),
                    children: [
                      InfoRow('Email', c.profile.email),
                      InfoRow('Nomor HP', c.profile.noHp ?? '-'),
                      InfoRow('Instansi', c.profile.instansi ?? '-'),
                      InfoRow('Alamat', c.profile.alamat ?? '-'),
                      InfoRow('Bergabung', formatDateTime(c.dibuatPada)),
                      const SizedBox(height: 14),
                      const Text(
                        'Riwayat Booking',
                        style: TextStyle(
                          color: AppColors.gold,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      if (c.riwayat.isEmpty)
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 12),
                          child: Text(
                            'Belum ada booking.',
                            style: TextStyle(color: AppColors.muted),
                          ),
                        ),
                      for (final b in c.riwayat)
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text('${b.kodeBooking} · ${b.namaPaket}'),
                          subtitle: Text(
                            '${formatDayRange(b.tanggalBerangkat, b.tanggalPulang)} · ${formatRupiah(b.totalHarga)}',
                          ),
                          trailing: StatusChip(b.status),
                        ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.all(20),
                  child: Align(
                    alignment: Alignment.centerRight,
                    child: OutlinedButton(
                      onPressed: () => _toggle(c),
                      style: c.aktif
                          ? OutlinedButton.styleFrom(
                              foregroundColor: AppColors.danger,
                              side: const BorderSide(color: AppColors.danger),
                            )
                          : null,
                      child: Text(
                        c.aktif ? 'Nonaktifkan Akun' : 'Aktifkan Akun',
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
