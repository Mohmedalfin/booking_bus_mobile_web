import 'package:flutter/material.dart';

import '../theme.dart';

const _assetPrefix = 'asset:';

/// Foto katalog. Kunci `asset:nama.jpg` dimuat dari `assets/photos`; kunci lain
/// (Storage belum dipakai) atau foto kosong jatuh ke penanda ikon.
class CatalogPhoto extends StatelessWidget {
  const CatalogPhoto({
    super.key,
    required this.photoKey,
    this.width,
    this.height,
    this.radius = 12,
    this.fallbackIcon = Icons.directions_bus,
  });

  final String? photoKey;
  final double? width;
  final double? height;
  final double radius;
  final IconData fallbackIcon;

  /// Foto kategori mengikuti nama tetap kategori ("Study Tour" → cat-study-tour.jpg).
  static String categoryPhotoKey(String kategori) =>
      'asset:cat-${categorySlug(kategori)}.jpg';

  static String categorySlug(String kategori) =>
      kategori.trim().toLowerCase().replaceAll(RegExp(r'\s+'), '-');

  @override
  Widget build(BuildContext context) {
    final key = photoKey;
    final Widget child = (key != null && key.startsWith(_assetPrefix))
        ? Image.asset(
            'assets/photos/${key.substring(_assetPrefix.length)}',
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => _fallback(),
          )
        : _fallback();
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: SizedBox(width: width, height: height, child: child),
    );
  }

  Widget _fallback() => ColoredBox(
    color: AppColors.surfaceHigh,
    child: Center(child: Icon(fallbackIcon, color: AppColors.muted, size: 32)),
  );
}
