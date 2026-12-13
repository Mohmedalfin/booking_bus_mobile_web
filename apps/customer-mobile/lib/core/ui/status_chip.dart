import 'package:flutter/material.dart';

/// Label gabungan BR-ST-11 dengan warna konsisten; teks tetap terbaca tanpa warna.
class StatusChip extends StatelessWidget {
  const StatusChip(this.label, {super.key});
  final String label;

  static Color _color(String label) => switch (label) {
    'Lunas' || 'Selesai' => const Color(0xFF1B7F3B),
    'DP Dibayar' => const Color(0xFF0B63B5),
    'Dibatalkan' || 'Kedaluwarsa' => const Color(0xFF8A1C1C),
    _ => const Color(0xFF8A5A00),
  };

  @override
  Widget build(BuildContext context) {
    final color = _color(label);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color,
          fontWeight: FontWeight.w600,
          fontSize: 12,
        ),
      ),
    );
  }
}
