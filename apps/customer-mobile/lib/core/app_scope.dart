import 'package:flutter/widgets.dart';
import 'package:mahendra_api/mahendra_api.dart';

import 'auth/auth_service.dart';

/// Dependensi aplikasi untuk seluruh pohon widget (tanpa paket state-management tambahan).
class AppScope extends InheritedWidget {
  const AppScope({
    super.key,
    required this.auth,
    required this.api,
    required super.child,
  });

  final AuthService auth;
  final CustomerApi api;

  static AppScope of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<AppScope>();
    assert(scope != null, 'AppScope tidak ditemukan');
    return scope!;
  }

  @override
  bool updateShouldNotify(AppScope oldWidget) =>
      auth != oldWidget.auth || api != oldWidget.api;
}
