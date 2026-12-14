import 'package:flutter/material.dart';

import '../theme.dart';

/// Status booking/pembayaran dengan warna konsisten; teks tetap terbaca tanpa warna.
class StatusChip extends StatelessWidget {
  const StatusChip(this.label, {super.key});
  final String label;

  static Color colorOf(String label) => switch (label) {
    'Lunas' || 'Diterima' || 'Tersedia' || 'Aktif' => AppColors.success,
    'Selesai' || 'Nonaktif' => AppColors.muted,
    'Dibatalkan' || 'Ditolak' => AppColors.danger,
    'Maintenance' || 'DP Dibayar' => AppColors.info,
    _ => AppColors.gold, // Pending, Menunggu, Terbooking
  };

  @override
  Widget build(BuildContext context) {
    final color = colorOf(label);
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

/// Kartu statistik (dashboard dan ringkasan halaman).
class StatCard extends StatelessWidget {
  const StatCard({
    super.key,
    required this.label,
    required this.value,
    this.icon,
    this.accent = AppColors.gold,
  });
  final String label;
  final String value;
  final IconData? icon;
  final Color accent;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    label: '$label: $value',
    child: ExcludeSemantics(
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Row(
            children: [
              if (icon != null) ...[
                CircleAvatar(
                  radius: 22,
                  backgroundColor: accent.withValues(alpha: 0.14),
                  child: Icon(icon, color: accent),
                ),
                const SizedBox(width: 14),
              ],
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(height: 2),
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(
                        value,
                        style: const TextStyle(
                          fontSize: 24,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

/// Kerangka halaman: judul, aksi di kanan, isi bergulir dengan lebar maksimum.
class PageFrame extends StatelessWidget {
  const PageFrame({
    super.key,
    required this.title,
    required this.child,
    this.subtitle,
    this.actions = const [],
  });
  final String title;
  final String? subtitle;
  final List<Widget> actions;
  final Widget child;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(28, 24, 28, 0),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  if (subtitle != null)
                    Text(
                      subtitle!,
                      style: const TextStyle(color: AppColors.muted),
                    ),
                ],
              ),
            ),
            for (final a in actions) ...[const SizedBox(width: 10), a],
          ],
        ),
        const SizedBox(height: 18),
        Expanded(child: child),
      ],
    ),
  );
}

/// Tabel data dengan header tetap; baris dapat diklik. Dibuat dari [DataTable]
/// agar semantik tabel terbaca pembaca layar.
class DataCard extends StatelessWidget {
  const DataCard({
    super.key,
    required this.columns,
    required this.rows,
    this.empty = 'Belum ada data.',
  });
  final List<String> columns;
  final List<DataRow> rows;
  final String empty;

  @override
  Widget build(BuildContext context) {
    if (rows.isEmpty) {
      return Card(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Center(child: Text(empty)),
        ),
      );
    }
    return Card(
      clipBehavior: Clip.antiAlias,
      child: SingleChildScrollView(
        child: SizedBox(
          width: double.infinity,
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minWidth: 860),
              child: DataTable(
                showCheckboxColumn: false,
                headingRowColor: const WidgetStatePropertyAll(
                  AppColors.surfaceHigh,
                ),
                headingTextStyle: const TextStyle(
                  color: AppColors.gold,
                  fontWeight: FontWeight.w700,
                  fontSize: 13,
                ),
                dataRowMinHeight: 52,
                dataRowMaxHeight: 64,
                columns: [for (final c in columns) DataColumn(label: Text(c))],
                rows: rows,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Pasangan label/nilai untuk panel detail.
class InfoRow extends StatelessWidget {
  const InfoRow(this.label, this.value, {super.key, this.bold = false});
  final String label;
  final String value;
  final bool bold;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 150,
          child: Text(
            label,
            style: const TextStyle(color: AppColors.muted, fontSize: 13),
          ),
        ),
        Expanded(
          child: Text(
            value,
            style: TextStyle(
              fontWeight: bold ? FontWeight.w700 : FontWeight.w400,
            ),
          ),
        ),
      ],
    ),
  );
}

/// Konfirmasi ya/tidak untuk aksi yang tidak dapat dibatalkan.
Future<bool> confirm(
  BuildContext context, {
  required String title,
  required String message,
  String action = 'Ya, lanjutkan',
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: SizedBox(width: 420, child: Text(message)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(action),
          ),
        ],
      ),
    ) ??
    false;
