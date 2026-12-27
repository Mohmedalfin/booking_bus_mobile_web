import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:booking_bus_mobile/core/ui/async_view.dart';

const _interval = Duration(seconds: 15);

Widget _host(Widget child) => MaterialApp(home: Scaffold(body: child));

void main() {
  testWidgets('penyegaran berkala diam-diam: tanpa spinner dan data terbarui', (
    tester,
  ) async {
    var calls = 0;
    await tester.pumpWidget(
      _host(
        AsyncView<int>(
          refreshInterval: _interval,
          load: () async => ++calls,
          builder: (context, data, reload) => Text('nilai $data'),
        ),
      ),
    );
    await tester.pump();
    expect(find.text('nilai 1'), findsOneWidget);

    await tester.pump(_interval);
    // Selama penyegaran tidak boleh muncul spinner pengganti isi.
    expect(find.byType(CircularProgressIndicator), findsNothing);
    await tester.pump();
    expect(find.text('nilai 2'), findsOneWidget);
    expect(calls, 2);
  });

  testWidgets('penyegaran gagal mempertahankan data yang sudah tampil', (
    tester,
  ) async {
    var calls = 0;
    await tester.pumpWidget(
      _host(
        AsyncView<int>(
          refreshInterval: _interval,
          load: () async {
            calls++;
            if (calls > 1) throw StateError('jaringan putus');
            return calls;
          },
          builder: (context, data, reload) => Text('nilai $data'),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(_interval);
    await tester.pump();
    expect(calls, 2);
    expect(find.text('nilai 1'), findsOneWidget);
    expect(find.text('Coba lagi'), findsNothing);
  });

  testWidgets('tanpa refreshInterval tidak ada penyegaran', (tester) async {
    var calls = 0;
    await tester.pumpWidget(
      _host(
        AsyncView<int>(
          load: () async => ++calls,
          builder: (context, data, reload) => Text('nilai $data'),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(minutes: 5));
    expect(calls, 1);
  });

  testWidgets('tidak menyegarkan saat tertutup halaman lain', (tester) async {
    var calls = 0;
    late BuildContext hostContext;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) {
            hostContext = context;
            return Scaffold(
              body: AsyncView<int>(
                refreshInterval: _interval,
                load: () async => ++calls,
                builder: (context, data, reload) => Text('nilai $data'),
              ),
            );
          },
        ),
      ),
    );
    await tester.pump();
    unawaited(
      Navigator.of(hostContext).push(
        MaterialPageRoute<void>(
          builder: (_) => const Scaffold(body: Text('atas')),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.pump(_interval * 2);
    expect(calls, 1);

    Navigator.of(hostContext).pop();
    await tester.pumpAndSettle();
    await tester.pump(_interval);
    await tester.pump();
    expect(calls, 2);
  });

  testWidgets('muat ulang eksplisit saat penyegaran berjalan tidak tertelan', (
    tester,
  ) async {
    final gates = <Completer<int>>[];
    Future<void> Function()? reloadFn;
    await tester.pumpWidget(
      _host(
        AsyncView<int>(
          refreshInterval: _interval,
          load: () {
            final c = Completer<int>();
            gates.add(c);
            return c.future;
          },
          builder: (context, data, reload) {
            reloadFn = reload;
            return Text('nilai $data');
          },
        ),
      ),
    );
    gates[0].complete(1);
    await tester.pump();
    expect(find.text('nilai 1'), findsOneWidget);

    await tester.pump(_interval); // penyegaran diam-diam dimulai, belum selesai
    expect(gates.length, 2);
    unawaited(reloadFn!()); // mis. setelah aksi pengguna
    gates[1].complete(2); // hasil lama selesai dulu
    await tester.pump();
    await tester.pump();
    expect(gates.length, 3, reason: 'muat ulang eksplisit harus berjalan lagi');
    gates[2].complete(3);
    await tester.pump();
    await tester.pump();
    expect(find.text('nilai 3'), findsOneWidget);
  });
}
