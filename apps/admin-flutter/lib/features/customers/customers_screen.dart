import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/format.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/detail_dialog.dart';
import '../../core/ui/admin_list_header.dart';
import '../../core/ui/admin_table.dart';
import '../../core/ui/widgets.dart';

/// Data Customer: pencarian, detail dengan riwayat booking, nonaktifkan akun.
class CustomersScreen extends StatefulWidget {
  const CustomersScreen({super.key});

  @override
  State<CustomersScreen> createState() => _CustomersScreenState();
}

class _CustomersScreenState extends State<CustomersScreen> {
  final _search = TextEditingController();
  int _generation = 0;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<List<Profile>> _loadCustomers() async {
    final api = AppScope.of(context).api;
    final customers = <Profile>[];
    int? offset = 0;
    do {
      final page = await api.customers(offset: offset!, limit: 50);
      customers.addAll(page.items);
      offset = page.nextOffset;
    } while (offset != null);
    return customers;
  }

  Future<void> _open(Profile customer) async {
    final changed = await showDialog<bool>(
      context: context,
      builder: (_) => _CustomerDetail(id: customer.uid),
    );
    if (changed == true && mounted) setState(() => _generation++);
  }

  @override
  Widget build(BuildContext context) => PageFrame(
    title: 'Data Customer',
    actions: [
      IconButton(
        tooltip: 'Muat ulang',
        onPressed: () => setState(() => _generation++),
        icon: const Icon(Icons.refresh),
      ),
    ],
    child: AsyncView<List<Profile>>(
      key: ValueKey(_generation),
      load: _loadCustomers,
      builder: (context, customers, _) {
        final query = _search.text.trim().toLowerCase();
        final shown = customers
            .where(
              (customer) =>
                  customer.nama.toLowerCase().contains(query) ||
                  customer.email.toLowerCase().contains(query) ||
                  (customer.noHp ?? '').toLowerCase().contains(query) ||
                  (customer.instansi ?? '').toLowerCase().contains(query),
            )
            .toList();
        return ListView(
          padding: const EdgeInsets.only(bottom: 24),
          children: [
            Card(
              clipBehavior: Clip.antiAlias,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  AdminListHeader(
                    title: 'Daftar customer',
                    count: shown.length == customers.length
                        ? '${customers.length} customer'
                        : '${shown.length} dari ${customers.length} customer',
                    searchLabel: 'Cari customer',
                    searchHint: 'Nama, email, nomor HP, atau instansi',
                    controller: _search,
                    onSearch: (_) => setState(() {}),
                  ),
                  const Divider(),
                  if (shown.isEmpty)
                    Padding(
                      padding: const EdgeInsets.all(28),
                      child: Text(
                        customers.isEmpty
                            ? 'Belum ada customer terdaftar.'
                            : 'Tidak ada customer yang cocok.',
                        textAlign: TextAlign.center,
                        style: const TextStyle(color: AppColors.muted),
                      ),
                    )
                  else
                    AdminTable(
                      minWidth: 720,
                      columns: const [
                        DataColumn(
                          label: Flexible(
                            child: Text('Customer', softWrap: true),
                          ),
                          columnWidth: FlexColumnWidth(2),
                        ),
                        DataColumn(
                          label: Flexible(
                            child: Text('Nomor HP', softWrap: true),
                          ),
                          columnWidth: FlexColumnWidth(1),
                        ),
                        DataColumn(
                          label: Flexible(
                            child: Text('Instansi', softWrap: true),
                          ),
                          columnWidth: FlexColumnWidth(1.5),
                        ),
                        DataColumn(
                          label: SizedBox.shrink(),
                          columnWidth: FixedColumnWidth(72),
                        ),
                      ],
                      rows: [
                        for (final customer in shown)
                          DataRow(
                            key: ValueKey(customer.uid),
                            onSelectChanged: (_) => _open(customer),
                            cells: [
                              DataCell(
                                Padding(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 10,
                                  ),
                                  child: Column(
                                    mainAxisSize: MainAxisSize.min,
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        customer.nama,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w700,
                                        ),
                                      ),
                                      const SizedBox(height: 3),
                                      Text(
                                        customer.email,
                                        style: const TextStyle(
                                          color: AppColors.muted,
                                          fontSize: 13,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                              DataCell(Text(customer.noHp ?? '-')),
                              DataCell(
                                Padding(
                                  padding: const EdgeInsets.symmetric(
                                    vertical: 10,
                                  ),
                                  child: Text(customer.instansi ?? '-'),
                                ),
                              ),
                              DataCell(
                                IconButton(
                                  tooltip: 'Lihat customer ${customer.nama}',
                                  onPressed: () => _open(customer),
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

class _CustomerDetail extends StatefulWidget {
  const _CustomerDetail({required this.id});
  final String id;

  @override
  State<_CustomerDetail> createState() => _CustomerDetailState();
}

class _CustomerDetailState extends State<_CustomerDetail> {
  int _generation = 0;
  bool _changed = false;
  bool _busy = false;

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
    setState(() => _busy = true);
    try {
      await AppScope.of(context).api.setCustomerActive(widget.id, aktif: next);
      _changed = true;
      if (mounted) setState(() => _generation++);
    } catch (e) {
      if (mounted) showError(context, e);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop && !_busy) Navigator.pop(context, _changed);
    },
    child: DetailDialog(
      maxWidth: 760,
      child: AsyncView<CustomerAccount>(
        key: ValueKey(_generation),
        load: () => AppScope.of(context).api.customer(widget.id),
        builder: (context, c, reload) => DetailDialogContent(
          title: c.profile.nama,
          subtitle: 'Detail customer',
          status: StatusChip(c.aktif ? 'Aktif' : 'Nonaktif'),
          busy: _busy,
          onClose: () => Navigator.pop(context, _changed),
          body: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              DetailField('Email', c.profile.email),
              DetailField('Nomor HP', c.profile.noHp ?? '-'),
              DetailField('Instansi', c.profile.instansi ?? '-'),
              DetailField('Alamat', c.profile.alamat ?? '-'),
              DetailField('Bergabung', formatDateTime(c.dibuatPada)),
              const SizedBox(height: 24),
              Text(
                'Riwayat Booking',
                style: Theme.of(
                  context,
                ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              const SizedBox(height: 8),
              if (c.riwayat.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    'Belum ada booking.',
                    style: TextStyle(color: AppColors.muted),
                  ),
                ),
              for (final b in c.riwayat) ...[
                const Divider(),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 12,
                        runSpacing: 8,
                        children: [
                          Text(
                            b.kodeBooking,
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          StatusChip(b.status),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(b.namaPaket),
                      const SizedBox(height: 4),
                      Text(
                        formatDayRange(b.tanggalBerangkat, b.tanggalPulang),
                        style: const TextStyle(color: AppColors.muted),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        formatRupiah(b.totalHarga),
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                ),
              ],
            ],
          ),
          actions: [
            OutlinedButton(
              onPressed: _busy ? null : () => _toggle(c),
              style: c.aktif
                  ? OutlinedButton.styleFrom(
                      foregroundColor: AppColors.danger,
                      side: const BorderSide(color: AppColors.danger),
                    )
                  : null,
              child: Text(c.aktif ? 'Nonaktifkan Akun' : 'Aktifkan Akun'),
            ),
          ],
        ),
      ),
    ),
  );
}
