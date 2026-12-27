import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../theme.dart';

/// Tabel admin yang memakai lebar panel dan dapat digeser saat ruang terbatas.
class AdminTable extends StatefulWidget {
  const AdminTable({
    super.key,
    required this.minWidth,
    required this.columns,
    required this.rows,
  });

  final double minWidth;
  final List<DataColumn> columns;
  final List<DataRow> rows;

  @override
  State<AdminTable> createState() => _AdminTableState();
}

class _AdminTableState extends State<AdminTable> {
  final _controller = ScrollController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final textScale = MediaQuery.textScalerOf(context).scale(13) / 13;
      final width = math.max(
        constraints.maxWidth,
        widget.minWidth * math.max(1.0, textScale),
      );
      return ScrollConfiguration(
        behavior: ScrollConfiguration.of(context).copyWith(scrollbars: false),
        child: Scrollbar(
          controller: _controller,
          thumbVisibility: width > constraints.maxWidth,
          scrollbarOrientation: ScrollbarOrientation.top,
          child: SingleChildScrollView(
            controller: _controller,
            scrollDirection: Axis.horizontal,
            child: SizedBox(
              width: width,
              child: DataTable(
                showCheckboxColumn: false,
                horizontalMargin: 16,
                columnSpacing: 20,
                headingRowHeight: math.max(46.0, 42.0 * textScale),
                headingRowColor: const WidgetStatePropertyAll(
                  AppColors.surfaceHigh,
                ),
                headingTextStyle: const TextStyle(
                  color: AppColors.muted,
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                ),
                dataTextStyle: const TextStyle(
                  color: AppColors.text,
                  fontSize: 14,
                ),
                dataRowMinHeight: 58,
                dataRowMaxHeight: double.infinity,
                columns: widget.columns,
                rows: widget.rows,
              ),
            ),
          ),
        ),
      );
    },
  );
}
