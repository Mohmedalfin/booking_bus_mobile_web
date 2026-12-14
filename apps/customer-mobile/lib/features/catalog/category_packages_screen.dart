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
  final String category;

  @override
  State<CategoryPackagesScreen> createState() => _CategoryPackagesScreenState();
}

class _CategoryPackagesScreenState extends State<CategoryPackagesScreen> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.category)),
      body: AsyncView<List<TravelPackage>>(
        load: () =>
            AppScope.of(context).api.packages(kategori: widget.category),
        builder: (context, packages, reload) {
          final q = _query.trim().toLowerCase();
          final shown = packages
              .where(
                (p) =>
                    q.isEmpty ||
                    p.nama.toLowerCase().contains(q) ||
                    p.rute.toLowerCase().contains(q),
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

  void _open(BuildContext context) => Navigator.of(context).push(
    MaterialPageRoute<void>(
      builder: (_) => PackageDetailScreen(packageId: package.id),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final description = package.deskripsi;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Card(
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            CatalogPhoto(
              photoKey: package.fotoKey,
              width: double.infinity,
              height: 150,
              radius: 0,
            ),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    package.nama,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 6,
                    children: [
                      _Chip(
                        icon: Icons.school_outlined,
                        label: package.kategori,
                      ),
                      _Chip(
                        icon: Icons.payments_outlined,
                        label: '${formatRupiah(package.hargaPaket)} /orang',
                      ),
                      _Chip(
                        icon: Icons.schedule,
                        label: '${package.durasiHari} hari',
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      const Icon(Icons.place, size: 16, color: AppColors.gold),
                      const SizedBox(width: 6),
                      Expanded(
                        child: Text(
                          package.rute,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 13),
                        ),
                      ),
                    ],
                  ),
                  if (description.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(
                      description,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 13,
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: Semantics(
                      container: true,
                      button: true,
                      label: 'Pilih Paket ${package.nama}',
                      onTap: () => _open(context),
                      child: ExcludeSemantics(
                        child: FilledButton(
                          onPressed: () => _open(context),
                          child: const Text('Pilih Paket'),
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({required this.icon, required this.label});
  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
    decoration: BoxDecoration(
      color: const Color(0xFF2B2410),
      borderRadius: BorderRadius.circular(20),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: AppColors.gold),
        const SizedBox(width: 6),
        Text(label, style: const TextStyle(fontSize: 12)),
      ],
    ),
  );
}
