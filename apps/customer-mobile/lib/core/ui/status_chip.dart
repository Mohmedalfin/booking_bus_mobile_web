import 'package:flutter/material.dart';

import '../theme.dart';

/// Label gabungan BR-ST-11 dengan warna konsisten; teks tetap terbaca tanpa warna.
class StatusChip extends StatelessWidget {
  const StatusChip(this.label, {super.key});
  final String label;

  static Color _color(String label) => switch (label) {
    'Lunas' => AppColors.success,
    'Selesai' => AppColors.muted,
    'DP Dibayar' || 'Berjalan' => AppColors.info,
    'Dibatalkan' || 'Kedaluwarsa' => AppColors.danger,
    _ => AppColors.gold,
  };

  @override
  Widget build(BuildContext context) {
    final color = _color(label);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color,
          fontWeight: FontWeight.w700,
          fontSize: 12,
        ),
      ),
    );
  }
}
