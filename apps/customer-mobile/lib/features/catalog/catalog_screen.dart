import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/ui/async_view.dart';
import 'package_detail_screen.dart';

typedef _CatalogData = ({
  List<Category> categories,
  List<TravelPackage> packages,
});

/// CU-03/04: daftar paket per kategori. Harga "mulai dari" tanpa biaya tambahan (BR-PRC-12).
class CatalogScreen extends StatefulWidget {
  const CatalogScreen({super.key});

  @override
  State<CatalogScreen> createState() => _CatalogScreenState();
}

class _CatalogScreenState extends State<CatalogScreen> {
  String? _categoryId;

  Future<_CatalogData> _load() async {
    final api = AppScope.of(context).api;
    final result = await Future.wait([
      api.categories(),
      api.packages(categoryId: _categoryId),
    ]);
    return (
      categories: result[0] as List<Category>,
      packages: (result[1] as ListPage<TravelPackage>).items,
    );
  }

  @override
  Widget build(BuildContext context) {
    return AsyncView<_CatalogData>(
      key: ValueKey(_categoryId),
      load: _load,
      isEmpty: (d) => d.packages.isEmpty && _categoryId == null,
      emptyMessage: 'Belum ada paket yang tersedia.',
      builder: (context, data, reload) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              'Pilih paket perjalanan',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 12),
            SizedBox(
              height: 40,
              child: ListView(
                scrollDirection: Axis.horizontal,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: const Text('Semua'),
                      selected: _categoryId == null,
                      onSelected: (_) => setState(() => _categoryId = null),
                    ),
                  ),
                  for (final c in data.categories)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: ChoiceChip(
                        label: Text(c.name),
                        selected: _categoryId == c.id,
                        onSelected: (_) => setState(() => _categoryId = c.id),
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            if (data.packages.isEmpty)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(
                  child: Text('Tidak ada paket pada kategori ini.'),
                ),
              ),
            for (final p in data.packages) _PackageTile(package: p),
          ],
        ),
      ),
    );
  }
}

class _PackageTile extends StatelessWidget {
  const _PackageTile({required this.package});
  final TravelPackage package;

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: ListTile(
        contentPadding: const EdgeInsets.all(14),
        title: Text(
          package.name,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        subtitle: Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text(
            [
              package.routeScope,
              if (package.startingDailyRate != null)
                'Mulai dari ${formatRupiah(package.startingDailyRate!)} / bus / hari',
            ].join('\n'),
          ),
        ),
        trailing: const Icon(Icons.chevron_right),
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => PackageDetailScreen(packageId: package.id),
          ),
        ),
      ),
    );
  }
}
