import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/catalog_photo.dart';
import 'package_detail_screen.dart';

/// CU-04: paket pada satu kategori. Harga "mulai dari" tanpa biaya tambahan (BR-PRC-12).
class CategoryPackagesScreen extends StatefulWidget {
  const CategoryPackagesScreen({super.key, required this.category});
  final Category category;

  @override
  State<CategoryPackagesScreen> createState() => _CategoryPackagesScreenState();
}

class _CategoryPackagesScreenState extends State<CategoryPackagesScreen> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.category.name)),
      body: AsyncView<List<TravelPackage>>(
        load: () async => (await AppScope.of(
          context,
        ).api.packages(categoryId: widget.category.id)).items,
        builder: (context, packages, reload) {
          final q = _query.trim().toLowerCase();
          final shown = packages
              .where(
                (p) =>
                    q.isEmpty ||
                    p.name.toLowerCase().contains(q) ||
                    p.routeScope.toLowerCase().contains(q),
              )
              .toList();
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                TextField(
                  onChanged: (v) => setState(() => _query = v),
                  decoration: const InputDecoration(
                    hintText: 'Cari paket',
                    prefixIcon: Icon(Icons.search),
                  ),
                ),
                const SizedBox(height: 12),
                if (packages.isEmpty)
                  const Padding(
                    padding: EdgeInsets.all(24),
                    child: Center(
                      child: Text('Belum ada paket pada kategori ini.'),
                    ),
                  )
                else if (shown.isEmpty)
                  const Padding(
                    padding: EdgeInsets.all(24),
                    child: Center(child: Text('Paket tidak ditemukan.')),
                  ),
                for (final p in shown) _PackageCard(package: p),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _PackageCard extends StatelessWidget {
  const _PackageCard({required this.package});
  final TravelPackage package;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => PackageDetailScreen(packageId: package.id),
            ),
          ),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(
              children: [
                CatalogPhoto(
                  photoKey: package.photoKey,
                  width: 112,
                  height: 84,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        package.name,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Row(
                        children: [
                          const Icon(
                            Icons.place_outlined,
                            size: 14,
                            color: AppColors.muted,
                          ),
                          const SizedBox(width: 4),
                          Expanded(
                            child: Text(
                              package.routeScope,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: AppColors.muted,
                                fontSize: 13,
                              ),
                            ),
                          ),
                        ],
                      ),
                      if (package.startingDailyRate != null) ...[
                        const SizedBox(height: 4),
                        Text.rich(
                          TextSpan(
                            children: [
                              TextSpan(
                                text: formatRupiah(package.startingDailyRate!),
                                style: const TextStyle(
                                  color: AppColors.gold,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const TextSpan(
                                text: ' mulai dari /hari',
                                style: TextStyle(
                                  color: AppColors.muted,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                const Icon(Icons.chevron_right, color: AppColors.muted),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
