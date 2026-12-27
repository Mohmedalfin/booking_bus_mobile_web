import 'package:flutter/material.dart';

import '../theme.dart';

class DetailDialog extends StatelessWidget {
  const DetailDialog({super.key, required this.child, this.maxWidth = 960});

  final Widget child;
  final double maxWidth;

  @override
  Widget build(BuildContext context) => Dialog(
    insetPadding: const EdgeInsets.all(20),
    clipBehavior: Clip.antiAlias,
    child: ConstrainedBox(
      constraints: BoxConstraints(maxWidth: maxWidth, maxHeight: 740),
      child: child,
    ),
  );
}

/// Hanya isi detail yang bergulir; identitas dan aksi tetap terlihat.
class DetailDialogContent extends StatelessWidget {
  const DetailDialogContent({
    super.key,
    required this.title,
    this.subtitle,
    this.status,
    required this.onClose,
    required this.body,
    this.leadingAction,
    this.actions = const [],
    this.busy = false,
    this.onBack,
  });

  final String title;
  final String? subtitle;
  final Widget? status;
  final VoidCallback onClose;
  final Widget body;
  final Widget? leadingAction;
  final List<Widget> actions;
  final bool busy;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 14, 12, 14),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (onBack != null) ...[
              IconButton(
                tooltip: 'Kembali ke booking',
                onPressed: busy ? null : onBack,
                icon: const Icon(Icons.arrow_back),
              ),
              const SizedBox(width: 8),
            ],
            Expanded(
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final compact = constraints.maxWidth < 540;
                  final heading = Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title,
                        style: Theme.of(context).textTheme.titleLarge?.copyWith(
                          fontSize: 20,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      if (subtitle != null) ...[
                        const SizedBox(height: 4),
                        Text(
                          subtitle!,
                          style: const TextStyle(color: AppColors.muted),
                        ),
                      ],
                      if (compact && status != null) ...[
                        const SizedBox(height: 8),
                        status!,
                      ],
                    ],
                  );
                  return compact
                      ? heading
                      : Row(
                          children: [
                            Expanded(child: heading),
                            if (status != null) ...[
                              const SizedBox(width: 16),
                              status!,
                            ],
                          ],
                        );
                },
              ),
            ),
            const SizedBox(width: 8),
            IconButton(
              tooltip: 'Tutup',
              onPressed: busy ? null : onClose,
              icon: const Icon(Icons.close),
            ),
          ],
        ),
      ),
      const Divider(),
      Flexible(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: body,
        ),
      ),
      if (busy) const LinearProgressIndicator(minHeight: 2),
      if (leadingAction != null || actions.isNotEmpty) ...[
        if (!busy) const Divider(),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          child: Wrap(
            alignment: leadingAction == null
                ? WrapAlignment.end
                : WrapAlignment.spaceBetween,
            spacing: 12,
            runSpacing: 8,
            children: [
              ?leadingAction,
              if (actions.isNotEmpty)
                Wrap(
                  alignment: WrapAlignment.end,
                  spacing: 10,
                  runSpacing: 8,
                  children: actions,
                ),
            ],
          ),
        ),
      ],
    ],
  );
}

class DetailField extends StatelessWidget {
  const DetailField(this.label, this.value, {super.key, this.bold = false});

  final String label;
  final String value;
  final bool bold;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          flex: 2,
          child: Text(label, style: const TextStyle(color: AppColors.muted)),
        ),
        const SizedBox(width: 12),
        Expanded(
          flex: 3,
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
