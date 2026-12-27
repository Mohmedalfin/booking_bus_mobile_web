import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mahendra_admin/features/profile/profile_screen.dart';
import 'package:mahendra_admin/features/settings/payment_settings_screen.dart';
import 'package:mahendra_api/mahendra_api.dart';

import 'support/fakes.dart';

void main() {
  testWidgets(
    'hapus rekening mempertahankan isian rekening lain saat disimpan',
    (tester) async {
      tester.view.physicalSize = const Size(1440, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      final info = {
        'transfer': [
          {
            'bank': 'Bank Satu',
            'noRekening': '11111',
            'atasNama': 'Pemilik Satu',
          },
          {
            'bank': 'Bank Dua',
            'noRekening': '22222',
            'atasNama': 'Pemilik Dua',
          },
        ],
        'qris': null,
        'cash': null,
      };
      Map<String, dynamic>? saved;
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: PaymentSettingsScreen()),
          api: fakeApi((request) {
            if (request.method == 'PUT') {
              saved = jsonDecode(request.body) as Map<String, dynamic>;
            }
            return ok(info);
          }),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byTooltip('Hapus rekening').first);
      await tester.pumpAndSettle();
      expect(find.widgetWithText(TextField, 'Bank Satu'), findsNothing);
      expect(find.widgetWithText(TextField, 'Bank Dua'), findsOneWidget);
      final save = find.widgetWithText(FilledButton, 'Simpan');
      await tester.ensureVisible(save);
      await tester.pumpAndSettle();
      await tester.tap(save);
      await tester.pumpAndSettle();
      expect(saved!['transfer'], [info['transfer']!.last]);
      expect(find.text('Info pembayaran disimpan.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'form pembayaran sempit memvalidasi rekening dan membatasi jumlahnya',
    (tester) async {
      tester.view.physicalSize = const Size(768, 1000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      var saved = false;
      await tester.pumpWidget(
        testApp(
          auth: FakeAuth(user: adminUser),
          home: const Scaffold(body: PaymentSettingsScreen()),
          api: fakeApi((request) {
            saved = saved || request.method == 'PUT';
            return ok({'transfer': [], 'qris': null, 'cash': null});
          }),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Tambah rekening'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.widgetWithText(TextField, 'Bank'),
        'Bank Demo',
      );
      final save = find.widgetWithText(FilledButton, 'Simpan');
      await tester.ensureVisible(save);
      await tester.pumpAndSettle();
      await tester.tap(save);
      await tester.pumpAndSettle();
      expect(saved, isFalse);
      expect(
        find.text('Lengkapi bank, nomor rekening, dan atas nama.'),
        findsOneWidget,
      );
      for (var i = 1; i < 5; i++) {
        await tester.ensureVisible(find.text('Tambah rekening'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Tambah rekening'));
        await tester.pumpAndSettle();
      }
      expect(
        tester
            .widget<TextButton>(
              find.widgetWithText(TextButton, 'Tambah rekening'),
            )
            .onPressed,
        isNull,
      );
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets(
    'profil menampilkan identitas panjang dan data kosong pada dua lebar',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      const name = 'Muhammad Alfin Maulana Administrator Mahendra';
      const email = 'administrator.operasional.mahendra@example.test';
      for (final width in [1440.0, 768.0]) {
        tester.view.physicalSize = Size(width, 1000);
        await tester.pumpWidget(
          testApp(
            auth: FakeAuth(user: adminUser),
            api: fakeApi((_) => null),
            home: Scaffold(
              body: ProfileScreen(
                profile: Profile.fromJson({
                  ...profileJson(),
                  'nama': name,
                  'email': email,
                }),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text(name), findsOneWidget);
        expect(find.text(email), findsOneWidget);
        expect(find.text('Belum diisi'), findsNWidgets(3));
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox.shrink());
      }
    },
  );
}
