import 'package:flutter/material.dart';
import 'package:mahendra_api/mahendra_api.dart';

import '../../core/app_scope.dart';
import '../../core/theme.dart';
import '../../core/ui/async_view.dart';
import '../../core/ui/catalog_photo.dart';
import '../catalog/category_packages_screen.dart';
import '../my_bookings/booking_detail_screen.dart';

IconData _categoryIcon(String kategori) =>
    switch (CatalogPhoto.categorySlug(kategori)) {
      'study-tour' => Icons.school_outlined,
      'city-tour' => Icons.location_city_outlined,
      'family-gathering' => Icons.family_restroom,
      'ziarah' => Icons.mosque_outlined,
      _ => Icons.directions_bus_outlined,
    };

/// CU-02: beranda berisi kategori perjalanan dari data admin dan pesanan aktif.
class CategoriesScreen extends StatelessWidget {
  const CategoriesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return AsyncView<List<String>>(
      load: () => AppScope.of(context).api.categories(),
      isEmpty: (c) => c.isEmpty,
      emptyMessage: 'Belum ada kategori perjalanan.',
      builder: (context, categories, reload) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
          children: [
            const _Banner(),
            const SizedBox(height: 18),
            Text(
              'Kategori Perjalanan',
              style: Theme.of(context).textTheme.titleSmall?.copyWith(
                color: AppColors.gold,
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 10),
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 12,
              crossAxisSpacing: 12,
              childAspectRatio: 1.5,
              children: [for (final c in categories) _CategoryTile(c)],
            ),
            const SizedBox(height: 14),
            const _ActiveBookingCard(),
          ],
        ),
      ),
    );
  }
}

class _Banner extends StatelessWidget {
  const _Banner();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        gradient: const LinearGradient(
          colors: [Color(0xFF4A3A06), Color(0xFF9A7508), Color(0xFFC79A10)],
          stops: [0, .7, 1],
        ),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Pilih kategori perjalanan Anda',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                    color: Colors.white,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 6),
                const Text(
                  'Pilih paket, tanggal, lalu bus yang tersedia. Total dihitung otomatis oleh sistem.',
                  style: TextStyle(color: Color(0xFFF3E6BD), fontSize: 12),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          const Icon(Icons.directions_bus, size: 44, color: Color(0xFF2A2205)),
        ],
      ),
    );
  }
}

class _CategoryTile extends StatelessWidget {
  const _CategoryTile(this.category);
  final String category;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      label: category,
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => CategoryPackagesScreen(category: category),
          ),
        ),
        child: Stack(
          fit: StackFit.expand,
          children: [
            ExcludeSemantics(
              child: CatalogPhoto(
                photoKey: CatalogPhoto.categoryPhotoKey(category),
                radius: 16,
                fallbackIcon: _categoryIcon(category),
              ),
            ),
            DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(16),
                gradient: const LinearGradient(
                  begin: Alignment.bottomCenter,
                  end: Alignment.topCenter,
                  colors: [Color(0xCC000000), Color(0x20000000)],
                  stops: [0, .7],
                ),
              ),
            ),
            Positioned(
              left: 12,
              right: 8,
              bottom: 10,
              child: Row(
                children: [
                  Icon(
                    _categoryIcon(category),
                    color: AppColors.gold,
                    size: 20,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: ExcludeSemantics(
                      child: Text(
                        category,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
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

/// Pesanan aktif pertama; kegagalan memuat sengaja disembunyikan agar beranda tetap terpakai.
class _ActiveBookingCard extends StatelessWidget {
  const _ActiveBookingCard();

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<ListPage<Booking>>(
      future: AppScope.of(context).api.bookings(),
      builder: (context, snapshot) {
        final active = (snapshot.data?.items ?? const <Booking>[])
            .where(
              (b) =>
                  b.status == 'Pending' ||
                  b.status == 'DP Dibayar' ||
                  b.status == 'Lunas',
            )
            .toList();
        if (active.isEmpty) return const SizedBox.shrink();
        final b = active.first;
        return Card(
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 16,
              vertical: 4,
            ),
            leading: const Icon(Icons.schedule, color: AppColors.gold),
            title: Text('Pesanan aktif: ${active.length}'),
            subtitle: Text('${b.kodeBooking} · ${b.status}'),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => BookingDetailScreen(bookingId: b.id),
              ),
            ),
          ),
        );
      },
    );
  }
}
