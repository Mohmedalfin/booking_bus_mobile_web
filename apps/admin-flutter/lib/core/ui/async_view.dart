import 'package:flutter/material.dart';

import 'messages.dart';
import 'detail_dialog.dart';

/// Memuat data dengan state loading / error+retry / empty (AGENTS §6).
class AsyncView<T> extends StatefulWidget {
  const AsyncView({
    super.key,
    required this.load,
    required this.builder,
    this.isEmpty,
    this.emptyMessage = 'Belum ada data.',
  });

  final Future<T> Function() load;
  final Widget Function(
    BuildContext context,
    T data,
    Future<void> Function() reload,
  )
  builder;
  final bool Function(T data)? isEmpty;
  final String emptyMessage;

  @override
  State<AsyncView<T>> createState() => _AsyncViewState<T>();
}

class _AsyncViewState<T> extends State<AsyncView<T>> {
  late Future<T> _future = widget.load();

  Future<void> _reload() async {
    final next = widget.load();
    setState(() {
      _future = next;
    });
    await next.then<void>((_) {}, onError: (_) {});
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<T>(
      future: _future,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return ErrorRetry(
            message: messageFor(snapshot.error!),
            onRetry: _reload,
          );
        }
        // T boleh nullable (mis. rekening belum diisi); data null yang sah bukan error.
        final data = snapshot.data as T;
        if (widget.isEmpty?.call(data) ?? false) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(widget.emptyMessage),
            ),
          );
        }
        return widget.builder(context, data, _reload);
      },
    );
  }
}

class ErrorRetry extends StatelessWidget {
  const ErrorRetry({super.key, required this.message, required this.onRetry});
  final String message;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 12),
          FilledButton(onPressed: onRetry, child: const Text('Coba lagi')),
        ],
      ),
    ),
  );
}

void showError(BuildContext context, Object error) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(messageFor(error))));
}

void showInfo(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

/// Dialog satu isian wajib (alasan/catatan). Null bila dibatalkan atau kosong.
Future<String?> askText(
  BuildContext context, {
  required String title,
  required String label,
  int maxLength = 500,
}) async {
  final result = await showDialog<String>(
    context: context,
    builder: (context) =>
        _AskTextDialog(title: title, label: label, maxLength: maxLength),
  );
  return (result == null || result.isEmpty) ? null : result;
}

/// Dialog memiliki controller sendiri agar dispose terjadi setelah animasi
/// penutupan selesai (dispose manual setelah showDialog memicu error).
class _AskTextDialog extends StatefulWidget {
  const _AskTextDialog({
    required this.title,
    required this.label,
    required this.maxLength,
  });

  final String title;
  final String label;
  final int maxLength;

  @override
  State<_AskTextDialog> createState() => _AskTextDialogState();
}

class _AskTextDialogState extends State<_AskTextDialog> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return DetailDialog(
      maxWidth: 520,
      child: DetailDialogContent(
        title: widget.title,
        onClose: () => Navigator.pop(context),
        body: TextField(
          controller: _controller,
          maxLength: widget.maxLength,
          maxLines: 3,
          autofocus: true,
          decoration: InputDecoration(labelText: widget.label),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Batal'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, _controller.text.trim()),
            child: const Text('Kirim'),
          ),
        ],
      ),
    );
  }
}
