import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mahendra_admin/features/catalog/buses_screen.dart';
import 'package:mahendra_admin/features/catalog/packages_screen.dart';
import 'package:mahendra_admin/features/maintenance/maintenance_screen.dart';
import 'package:mahendra_api/mahendra_api.dart';

import 'support/fakes.dart';

void main() {
  for (final (screen, action) in <(Widget, String)>[
    (const BusesScreen(), 'Tambah Bus'),
    (const PackagesScreen(), 'Tambah Paket'),
    (const MaintenanceScreen(), 'Tambah Jadwal'),
  ]) {
    testWidgets(
      '$action menjaga tombol terlihat saat isi digulir dan validasi gagal',
      (tester) async {
        tester.view.physicalSize = const Size(768, 620);
        tester.view.devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        var writes = 0;
        await tester.pumpWidget(
          testApp(
            auth: FakeAuth(user: adminUser),
            home: Scaffold(body: screen),
            api: fakeApi((request) {
              if (request.method != 'GET') writes++;
              return ok(
                request.url.path.endsWith('/buses') ? [busJson()] : <Object>[],
              );
            }),
          ),
        );
        await tester.pumpAndSettle();
        await tester.tap(find.text(action));
        await tester.pumpAndSettle();
        expect(find.byType(Dialog), findsOneWidget);
        final save = find.widgetWithText(FilledButton, 'Simpan');
        final footerY = tester.getTopLeft(save).dy;
        final lastField = find
            .descendant(
              of: find.byType(Dialog),
              matching: find.byType(TextField),
            )
            .last;
        await tester.ensureVisible(lastField);
        await tester.pumpAndSettle();
        expect(tester.getTopLeft(save).dy, footerY);
        expect(save.hitTestable(), findsOneWidget);
        expect(find.byTooltip('Tutup').hitTestable(), findsOneWidget);
        await tester.tap(save);
        await tester.pumpAndSettle();
        expect(find.byType(Dialog), findsOneWidget);
        expect(writes, 0);
        await tester.tap(find.widgetWithText(TextButton, 'Batal'));
        await tester.pumpAndSettle();
        expect(find.byType(Dialog), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets(
    'simpan bus mengunci isian dan penutupan lalu dapat dicoba lagi saat gagal',
    (tester) async {
      tester.view.physicalSize = const Size(1000, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final response = Completer<http.Response>();
      var writes = 0;
      final client = MockClient((request) async {
        if (request.method == 'GET') {
          return http.Response(
            jsonEncode({
              'data': [busJson()],
            }),
            200,
          );
        }
        writes++;
        return response.future;
      });
      addTearDown(client.close);
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: BusesScreen()),
          api: AdminApi(
            ApiClient(
              baseUrl: 'http://api.test/api/v1',
              tokenProvider: () async => 'fake-token',
              httpClient: client,
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final edit = find.byTooltip('Ubah bus Bus Satu');
      await tester.ensureVisible(edit);
      await tester.tap(edit);
      await tester.pumpAndSettle();
      final save = find.widgetWithText(FilledButton, 'Simpan');
      await tester.tap(save);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 100));
      expect(writes, 1);
      expect(tester.widget<FilledButton>(save).onPressed, isNull);
      expect(
        tester
            .widget<IconButton>(find.widgetWithIcon(IconButton, Icons.close))
            .onPressed,
        isNull,
      );
      expect(
        tester.widget<TextFormField>(find.byType(TextFormField).first).enabled,
        isFalse,
      );
      await tester.sendKeyEvent(LogicalKeyboardKey.escape);
      await tester.tapAt(const Offset(5, 5));
      await tester.pump();
      expect(find.byType(Dialog), findsOneWidget);
      response.complete(
        http.Response(
          jsonEncode({
            'error': {'code': 'INTERNAL_ERROR', 'message': 'Gagal simpan'},
          }),
          500,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(Dialog), findsOneWidget);
      expect(tester.widget<FilledButton>(save).onPressed, isNotNull);
      expect(
        tester.widget<TextFormField>(find.byType(TextFormField).first).enabled,
        isTrue,
      );
      expect(writes, 1);
      await tester.tap(find.byTooltip('Tutup'));
      await tester.pumpAndSettle();
      expect(find.byType(Dialog), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );
}
