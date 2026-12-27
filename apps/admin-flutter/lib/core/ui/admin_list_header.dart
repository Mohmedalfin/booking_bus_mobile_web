import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme.dart';

/// Header daftar mengikuti pola Kelola Booking.
class AdminListHeader extends StatelessWidget {
  const AdminListHeader({
    super.key,
    required this.title,
    required this.count,
    required this.searchLabel,
    required this.searchHint,
    required this.controller,
    required this.onSearch,
  });

  final String title;
  final String count;
  final String searchLabel;
  final String searchHint;
  final TextEditingController controller;
  final ValueChanged<String> onSearch;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.all(16),
    child: LayoutBuilder(
      builder: (context, constraints) => Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 16,
        runSpacing: 12,
        children: [
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
              Text(
                count,
                style: const TextStyle(color: AppColors.muted, fontSize: 13),
              ),
            ],
          ),
          SizedBox(
            width: math.min(320.0, constraints.maxWidth),
            child: TextField(
              controller: controller,
              onChanged: onSearch,
              decoration: InputDecoration(
                labelText: searchLabel,
                hintText: searchHint,
                prefixIcon: const Icon(Icons.search),
                isDense: true,
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
