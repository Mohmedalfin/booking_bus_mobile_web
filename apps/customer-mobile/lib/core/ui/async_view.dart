import 'dart:async';

import 'package:flutter/material.dart';

import 'messages.dart';

/// Selang penyegaran otomatis (detik) untuk tampilan yang perlu terasa real-time;
/// atur saat build dengan `--dart-define=POLL_SECONDS=...` (0 = mati).
const _pollSeconds = int.fromEnvironment('POLL_SECONDS', defaultValue: 15);
const Duration? pollInterval = _pollSeconds > 0
    ? Duration(seconds: _pollSeconds)
    : null;

/// Memuat data dengan state loading / error+retry / empty (AGENTS §6).
///
/// Bila [refreshInterval] diisi, data disegarkan diam-diam (tanpa spinner, data lama
/// tetap tampil bila gagal) selama layar aktif, aplikasi di latar depan, dan tidak
/// tertutup halaman/dialog lain. Ini yang membuat tampilan terasa real-time.
class AsyncView<T> extends StatefulWidget {
  const AsyncView({
    super.key,
    required this.load,
    required this.builder,
    this.isEmpty,
    this.emptyMessage = 'Belum ada data.',
    this.refreshInterval,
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
  final Duration? refreshInterval;

  @override
  State<AsyncView<T>> createState() => _AsyncViewState<T>();
}

class _AsyncViewState<T> extends State<AsyncView<T>>
    with WidgetsBindingObserver {
  T? _data;
  bool _hasData = false;
  Object? _error;
  bool _loading = true;
  bool _inflight = false;
  bool _rerun = false;
  Timer? _timer;
  AppLifecycleState _lifecycle = AppLifecycleState.resumed;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _lifecycle =
        WidgetsBinding.instance.lifecycleState ?? AppLifecycleState.resumed;
    _fetch();
    final interval = widget.refreshInterval;
    if (interval != null) {
      _timer = Timer.periodic(interval, (_) => _silentRefresh());
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _lifecycle = state;
    if (state == AppLifecycleState.resumed) _silentRefresh();
  }

  void _silentRefresh() {
    if (!mounted || widget.refreshInterval == null) return;
    if (_lifecycle != AppLifecycleState.resumed) return;
    if (ModalRoute.of(context)?.isCurrent == false) return;
    _fetch(silent: true);
  }

  /// Tidak pernah melempar: error disimpan sebagai state agar UI menampilkan retry.
  Future<void> _fetch({bool silent = false}) async {
    if (_inflight) {
      // Muat ulang eksplisit (mis. setelah aksi) tidak boleh tertelan penyegaran lama.
      if (!silent) _rerun = true;
      return;
    }
    _inflight = true;
    if (!silent && !_loading) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final data = await widget.load();
      if (!mounted) return;
      setState(() {
        _data = data;
        _hasData = true;
        _error = null;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      // Penyegaran diam-diam yang gagal tidak boleh menimpa data yang sudah tampil.
      if (!(silent && _hasData)) {
        setState(() {
          _error = error;
          _loading = false;
        });
      }
    } finally {
      _inflight = false;
    }
    if (_rerun && mounted) {
      _rerun = false;
      await _fetch();
    }
  }

  Future<void> _reload() => _fetch();

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    final error = _error;
    if (error != null) {
      return ErrorRetry(message: messageFor(error), onRetry: _reload);
    }
    // T boleh nullable (mis. rekening belum diisi); data null yang sah bukan error.
    final data = _data as T;
    if (widget.isEmpty?.call(data) ?? false) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(widget.emptyMessage, textAlign: TextAlign.center),
        ),
      );
    }
    return widget.builder(context, data, _reload);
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
