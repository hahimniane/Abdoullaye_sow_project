import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/business_requests_screen.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/screens/package_request_settings_screen.dart';
import 'package:my_flutter_app/screens/receive_request_sheet.dart';
import 'package:my_flutter_app/screens/waiting_packages_screen.dart';
import 'package:my_flutter_app/services/lot_ledger.dart' show LotStaff;
import 'package:my_flutter_app/services/package_request_service.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/estimate_steps.dart';

/// The business side of package requests as staff meet it: Requests with
/// its two piles, the estimate editor and its lock, Expected in the Waiting
/// list, the Received sheet, and the owner's settings - in English and on a
/// narrow French phone. Firebase is the fake service.

// Thursday, Oct 22, 2026, noon in New York.
final _nowMs = DateTime.utc(2026, 10, 22, 16).millisecondsSinceEpoch;

PackageRequest _req(
  String id,
  String status, [
  Map<String, dynamic> extra = const {},
]) => PackageRequest.fromMap(id, {
  'businessId': 'b1',
  'businessName': 'Conakry Express',
  'code': 'R-${id.toUpperCase()}AAAA',
  'token': 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
  'handoff': 'bring_in',
  'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
  'plannedDate': '2026-10-24',
  'sender': {'name': 'Fatou Diallo', 'phoneE164': '+19175551234', 'uid': 'u1'},
  'receiver': {'name': 'Mariama Bah', 'phoneE164': '+224621234567'},
  'destinationCountryId': 'guinea',
  'destinationCountryName': 'Guinea',
  'pieces': [
    {'id': 'p1', 'kind': 'barrel', 'estimateCents': 12000},
    {'id': 'p2', 'kind': 'other', 'description': 'Flat-screen TV'},
  ],
  'status': status,
  'history': [
    {'atMs': _nowMs - 3600000, 'action': 'submitted', 'byName': 'Fatou Diallo'},
  ],
  'createdAt': DateTime.fromMillisecondsSinceEpoch(_nowMs - 3600000),
  ...extra,
});

Map<String, dynamic> _estimate(int version, int total) => {
  'version': version,
  'totalCents': total,
  'pieces': [
    {'id': 'p1', 'cents': 12000},
    {'id': 'p2', 'cents': total - 12000},
  ],
};

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  double width = 430,
}) async {
  tester.view.physicalSize = Size(width, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: child,
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await revealEstimatePart(tester, finder, key: key);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _type(WidgetTester tester, String key, String text) async {
  final finder = find.byKey(Key(key));
  await revealEstimatePart(tester, finder, key: key);
  await tester.ensureVisible(finder);
  await tester.enterText(finder, text);
  await tester.pumpAndSettle();
}

void main() {
  group('Requests', () {
    final requests = [
      _req('a', 'new'),
      _req('b', 'new', {
        'lock': {'uid': 'u9', 'name': 'Mariama', 'untilMs': 1 << 50},
        'whatsappUnreachable': true,
        'pieces': [
          {
            'id': 'p1',
            'kind': 'box',
            'description': 'Clothes',
            'photoPaths': ['packageRequestPhotos/b1/u1/abcdefgh.jpg'],
          },
        ],
      }),
      _req('c', 'estimate_sent', {'estimate': _estimate(1, 16500)}),
      _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
    ];

    Future<FakePackageRequests> open(
      WidgetTester tester, {
      List<PackageRequest>? list,
      String focus = '',
      Locale locale = const Locale('en'),
      double width = 430,
    }) async {
      final fake = FakePackageRequests()..initialOpen = list ?? requests;
      await _pump(
        tester,
        BusinessRequestsScreen(
          businessId: 'b1',
          service: fake,
          canManageSettings: true,
          myUid: 'me',
          focusRequestId: focus,
        ),
        locale: locale,
        width: width,
      );
      return fake;
    }

    testWidgets('two piles with their counts; cards say how and when', (
      tester,
    ) async {
      await open(tester);
      expect(find.text('Needs estimate · 2'), findsOneWidget);
      expect(find.text('Waiting for customer · 1'), findsOneWidget);
      // Staff read how it comes about the customer (owner 12/22), not in
      // the customer's own words ("Bring it in").
      expect(
        find.text('Customer drops it off · Brings it Sat, Oct 24'),
        findsWidgets,
      );
      expect(find.textContaining('Bring it in'), findsNothing);
      expect(find.text('Mariama is writing the estimate'), findsOneWidget);
      expect(find.text('Customer not reachable on WhatsApp'), findsOneWidget);
      // Said the way a line's pieces are (phase 1's containerPiecesSummary).
      expect(
        find.textContaining('1 barrel, Flat-screen TV · Guinea'),
        findsOneWidget,
      );
      // The confirmed one is Expected, in the Waiting list - not here.
      expect(find.byKey(const ValueKey('request-card:d')), findsNothing);
    });

    testWidgets('Customer agreed by phone confirms the shown version', (
      tester,
    ) async {
      final fake = await open(tester);
      await _tap(tester, 'requests-chip-waiting');
      expect(find.text(r'Estimate $165.00'), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey('request-agreed-by-phone:c')));
      await tester.pumpAndSettle();
      expect(find.text('Customer agreed by phone?'), findsOneWidget);
      await tester.tap(
        find.widgetWithText(FilledButton, 'Customer agreed by phone'),
      );
      await tester.pumpAndSettle();
      expect(fake.of('confirmPackageRequestByPhone').single, {
        'requestId': 'c',
        'version': 1,
      });
      expect(find.text('Confirmed for the customer.'), findsOneWidget);
    });

    // docs/REQUEST_REMINDERS.md §3: a company that ships both ways sees at
    // once how each request travels.
    for (final (locale, sea, air) in const [
      (Locale('en'), 'SEA', 'AIR'),
      (Locale('fr'), 'MER', 'AVION'),
    ]) {
      testWidgets('every row says SEA or AIR, big ($locale)', (tester) async {
        await open(
          tester,
          locale: locale,
          list: [
            _req('a', 'new', {'shipMode': 'sea'}),
            _req('b', 'new', {'shipMode': 'air'}),
            _req('e', 'new'),
          ],
        );
        expect(
          find.byKey(const Key('request-mode-label:sea')),
          findsNWidgets(2),
        );
        expect(find.byKey(const Key('request-mode-label:air')), findsOneWidget);
        expect(find.text(sea), findsNWidgets(2));
        expect(find.text(air), findsOneWidget);
        // At least as big as the request's code on the row.
        final code = tester.widget<Text>(find.textContaining('R-AAAAA'));
        final label = tester.widget<Text>(find.text(air));
        expect(
          label.style!.fontSize!,
          greaterThanOrEqualTo(code.style!.fontSize!),
        );
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('empty piles', (tester) async {
      await open(tester, list: const []);
      expect(find.text('Nothing to estimate'), findsOneWidget);
      await _tap(tester, 'requests-chip-waiting');
      expect(find.text('No estimate waiting for an answer'), findsOneWidget);
    });

    testWidgets('a notification opens its request', (tester) async {
      await open(tester, focus: 'c');
      expect(find.byKey(const Key('estimate-screen')), findsOneWidget);
    });

    testWidgets('fits a narrow French phone', (tester) async {
      await open(tester, locale: const Locale('fr'), width: 320);
      expect(find.text('À estimer · 2'), findsOneWidget);
      expect(find.text('En attente du client · 1'), findsOneWidget);
      expect(find.text('Mariama rédige l’estimation'), findsOneWidget);
      expect(
        find.textContaining('Le client le dépose sur place'),
        findsWidgets,
      );
      expect(find.textContaining('Je le dépose'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a collection reads as a pickup from the customer', (
      tester,
    ) async {
      final collect = _req('a', 'new', {
        'handoff': 'collect',
        'pickup': {
          'address': '9 Elm St, Bronx',
          'date': '2026-10-25',
          'window': 'evening',
          'note': '',
        },
      });
      await open(tester, list: [collect]);
      expect(find.textContaining('Pickup from the customer'), findsOneWidget);
      expect(find.textContaining('Collect from me'), findsNothing);
      await open(tester, list: [collect], locale: const Locale('fr'));
      expect(find.textContaining('Collecte chez le client'), findsOneWidget);
      expect(find.textContaining('Venez le chercher'), findsNothing);
    });
  });

  group('the estimate editor', () {
    Future<FakePackageRequests> open(
      WidgetTester tester,
      PackageRequest request, {
      FakePackageRequests? service,
      Locale locale = const Locale('en'),
      double width = 430,
    }) async {
      final fake = service ?? FakePackageRequests();
      fake.initialDocs[request.id] = request;
      await _pump(
        tester,
        PackageEstimateScreen(
          businessId: 'b1',
          requestId: request.id,
          service: fake,
          myUid: 'me',
          nowMs: () => _nowMs,
          onCall: (_) async {},
        ),
        locale: locale,
        width: width,
      );
      return fake;
    }

    for (final (locale, air) in const [
      (Locale('en'), 'AIR'),
      (Locale('fr'), 'AVION'),
    ]) {
      testWidgets('the header says AIR beside the code ($locale)', (
        tester,
      ) async {
        await open(
          tester,
          _req('a', 'new', {'shipMode': 'air'}),
          locale: locale,
          width: 360,
        );
        expect(find.byKey(const Key('request-mode-label:air')), findsOneWidget);
        expect(find.text(air), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('the header says SEA when no mode was stored', (tester) async {
      await open(tester, _req('a', 'new'));
      expect(find.byKey(const Key('request-mode-label:sea')), findsOneWidget);
      expect(find.text('SEA'), findsOneWidget);
    });

    testWidgets('three boxes are priced each or all together', (tester) async {
      final boxes = _req('a', 'new', {
        'pieces': [
          {'id': 'p1', 'kind': 'barrel', 'estimateCents': 12000},
          {
            'id': 'p2',
            'kind': 'box',
            'boxSize': 'large',
            'description': '3 × Large box',
          },
        ],
      });
      final fake = await open(tester, boxes);
      // The choice names the count, and a business thinks per box first.
      expect(find.text('Each'), findsOneWidget);
      expect(find.text('All 3 together'), findsOneWidget);
      expect(find.text('Price for 1 (\$)'), findsOneWidget);
      expect(find.byKey(const Key('estimate-row-mode:p1')), findsNothing);
      await _type(tester, 'estimate-price:p2', '40');
      expect(
        tester.widget<Text>(find.byKey(const Key('estimate-row-sum:p2'))).data,
        '3 × \$40.00 = \$120.00',
      );
      // The same number for the whole line: nothing is multiplied.
      await tester.tap(find.text('All 3 together'));
      await tester.pumpAndSettle();
      expect(find.text('Price for all 3 (\$)'), findsOneWidget);
      // docs/BUSINESS_REQUEST_SIMPLE.md: the sum line says "All 3 = ...".
      expect(
        tester.widget<Text>(find.byKey(const Key('estimate-row-sum:p2'))).data,
        'All 3 = \$40.00',
      );
      await tester.tap(find.text('Each'));
      await tester.pumpAndSettle();
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate').single['pieces'], [
        {'id': 'p1', 'cents': 12000},
        {'id': 'p2', 'cents': 12000},
      ]);
    });

    testWidgets('a saved line total reopens per box when it divides', (
      tester,
    ) async {
      final boxes = _req('a', 'estimate_sent', {
        'pieces': [
          {'id': 'p1', 'kind': 'barrel', 'estimateCents': 12000},
          {
            'id': 'p2',
            'kind': 'box',
            'boxSize': 'large',
            'description': '3 × Large box',
            'estimateCents': 12000,
          },
        ],
        'estimate': _estimate(1, 24000),
        'version': 1,
      });
      await open(tester, boxes);
      await openChangePrice(tester);
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('estimate-price:p2')))
            .controller!
            .text,
        '40',
      );
      expect(find.text('Price for 1 (\$)'), findsOneWidget);
    });

    for (final (locale, phone, value, goods) in const [
      (
        Locale('en'),
        'Phone (iPhone 13) · second hand · bought for \$600',
        'Price it on the value.',
        'Clothes',
      ),
      (
        Locale('fr'),
        'Téléphone (iPhone 13) · d’occasion · acheté \$600',
        'Fixez le prix selon la valeur.',
        'Vêtements',
      ),
    ]) {
      testWidgets('an air package is read line by line, in the reader\'s '
          'language (${locale.languageCode})', (tester) async {
        await open(
          tester,
          _req('a', 'new', {
            'pieces': [
              {
                'id': 'p1',
                'kind': 'box',
                'description': 'the words of the customer',
                'inside': {
                  'electronics': [
                    {
                      'id': 'phone',
                      'quantity': 1,
                      'paidCents': 60000,
                      'model': 'iPhone 13',
                      'condition': 'used',
                    },
                  ],
                  'goods': ['clothes'],
                },
              },
            ],
          }),
          locale: locale,
          width: 375,
        );
        expect(find.text(phone), findsOneWidget);
        expect(find.text(value), findsOneWidget);
        expect(find.text(goods), findsOneWidget);
        expect(
          find.text(
            locale.languageCode == 'fr'
                ? 'Voir le prix d’aujourd’hui'
                : 'See today’s price',
          ),
          findsOneWidget,
        );
        expect(find.text('the words of the customer'), findsNothing);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('the choice reads in French on a narrow phone', (tester) async {
      final boxes = _req('a', 'new', {
        'pieces': [
          {
            'id': 'p1',
            'kind': 'box',
            'boxSize': 'large',
            'description': '3 × Grande boîte',
          },
        ],
      });
      await open(tester, boxes, locale: const Locale('fr'), width: 320);
      expect(find.text('Chacun'), findsOneWidget);
      expect(find.text('Les 3 ensemble'), findsOneWidget);
      expect(find.text('Prix pour 1 (\$)'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('takes the lock, prefills the barrel, sends every price', (
      tester,
    ) async {
      final fake = await open(tester, _req('a', 'new'));
      expect(fake.of('startPackageEstimate').single['takeover'], isFalse);
      expect(find.byKey(const Key('estimate-lock-mine')), findsOneWidget);
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('estimate-price:p1')))
            .controller!
            .text,
        '120',
      );
      // A piece with no price is refused at the field.
      await _tap(tester, 'estimate-send');
      expect(find.text('Enter a price.'), findsOneWidget);
      expect(fake.of('sendPackageEstimate'), isEmpty);
      await _type(tester, 'estimate-price:p2', '45');
      await _type(tester, 'estimate-note', 'See you Saturday');
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate').single, {
        'businessId': 'b1',
        'requestId': 'a',
        'baseVersion': 0,
        'pieces': [
          {'id': 'p1', 'cents': 12000},
          {'id': 'p2', 'cents': 4500},
        ],
        'note': 'See you Saturday',
      });
      expect(find.text('Estimate sent.'), findsOneWidget);
      // History names who did what.
      expect(find.text('Sent by the customer'), findsOneWidget);
    });

    testWidgets('a total that went up asks the customer again', (tester) async {
      final fake = FakePackageRequests()
        ..grant = const RequestLockGrant(
          lock: RequestLock(uid: 'me', name: 'Me', untilMs: 1 << 50),
          version: 1,
        )
        ..sent = const EstimateSent(
          version: 2,
          status: 'estimate_sent',
          totalCents: 20000,
          reconfirmRequired: true,
        );
      await open(
        tester,
        _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
        service: fake,
      );
      await _type(tester, 'estimate-price:p2', '80');
      // Every higher price says why (docs/REQUEST_FIXES.md §2), as on the
      // website; nothing goes out without it.
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate'), isEmpty);
      await _tap(tester, 'estimate-raise-reason');
      await tester.tap(find.text('Bigger or heavier than I thought').last);
      await tester.pumpAndSettle();
      await _tap(tester, 'estimate-send');
      final sent = fake.of('sendPackageEstimate').single;
      expect(sent['baseVersion'], 1);
      expect(sent['raise'], {'reason': 'bigger'});
      expect(
        find.text(
          'Estimate sent. The total went up, so the customer must confirm again.',
        ),
        findsOneWidget,
      );
    });

    testWidgets('someone else\'s live lock leaves it read only', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..refuse['startPackageEstimate'] =
            FakePackageRequests.failure('failed-precondition', {
              'reason': 'estimate_locked',
              'lockedByName': 'Mariama',
              'untilMs': _nowMs + 10 * 60000,
            });
      await open(tester, _req('a', 'new'), service: fake);
      expect(find.byKey(const Key('estimate-lock-other')), findsOneWidget);
      expect(
        find.textContaining('Mariama is writing the estimate until'),
        findsOneWidget,
      );
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('estimate-price:p2')))
            .enabled,
        isFalse,
      );
      expect(find.byKey(const Key('estimate-take-over')), findsNothing);
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate'), isEmpty);
    });

    testWidgets('a lapsed lock can be taken over', (tester) async {
      final fake = FakePackageRequests()
        ..refuse['startPackageEstimate'] = FakePackageRequests.failure(
          'failed-precondition',
          {
            'reason': 'estimate_locked',
            'lockedByName': 'Mariama',
            'untilMs': _nowMs - 1,
          },
        );
      await open(tester, _req('a', 'new'), service: fake);
      expect(
        find.text('Mariama stopped writing. You can take over.'),
        findsOneWidget,
      );
      fake.refuse.clear();
      await _tap(tester, 'estimate-take-over');
      expect(fake.of('startPackageEstimate').last['takeover'], isTrue);
      expect(find.byKey(const Key('estimate-lock-mine')), findsOneWidget);
    });

    testWidgets('a version that moves under the editor asks for a refresh', (
      tester,
    ) async {
      final fake = await open(
        tester,
        _req('c', 'estimate_sent', {'estimate': _estimate(1, 16500)}),
      );
      fake.grant = const RequestLockGrant(
        lock: RequestLock(uid: 'me', name: 'Me', untilMs: 1 << 50),
        version: 1,
      );
      fake
          .doc('c')
          .add(_req('c', 'estimate_sent', {'estimate': _estimate(2, 17000)}));
      await tester.pumpAndSettle();
      await openChangePrice(tester);
      expect(find.byKey(const Key('estimate-stale')), findsOneWidget);
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate'), isEmpty);
      await _tap(tester, 'estimate-refresh');
      expect(find.byKey(const Key('estimate-stale')), findsNothing);
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('estimate-price:p2')))
            .controller!
            .text,
        '50',
      );
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate').single['baseVersion'], 2);
    });

    testWidgets('the server\'s stale answer also asks for a refresh', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..refuse['sendPackageEstimate'] = FakePackageRequests.failure(
          'failed-precondition',
          {'reason': 'estimate_stale', 'currentVersion': 2},
        );
      await open(tester, _req('a', 'new'), service: fake);
      await _type(tester, 'estimate-price:p2', '45');
      await _tap(tester, 'estimate-send');
      expect(find.byKey(const Key('estimate-stale')), findsOneWidget);
    });

    testWidgets('Decline needs a reason', (tester) async {
      final fake = await open(tester, _req('a', 'new'));
      await _tap(tester, 'estimate-decline');
      await _tap(tester, 'request-reason-confirm');
      expect(find.text('Give a reason.'), findsOneWidget);
      await tester.enterText(find.byKey(const Key('request-reason')), 'No TVs');
      await _tap(tester, 'request-reason-confirm');
      expect(fake.of('declinePackageRequest').single, {
        'requestId': 'a',
        'reason': 'No TVs',
      });
      expect(find.text('Request declined.'), findsOneWidget);
    });

    testWidgets('a closed request is read only', (tester) async {
      final fake = await open(tester, _req('a', 'received'));
      expect(find.byKey(const Key('estimate-closed')), findsOneWidget);
      expect(fake.of('startPackageEstimate'), isEmpty);
      expect(find.byKey(const Key('estimate-send')), findsNothing);
    });

    testWidgets('fits a narrow French phone, a collection', (tester) async {
      await open(
        tester,
        _req('a', 'new', {
          'handoff': 'collect',
          'pickup': {
            'address': '9 Elm St, Bronx',
            'date': '2026-10-25',
            'window': 'evening',
            'note': '',
          },
        }),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.text('Envoyer l’estimation sur WhatsApp'), findsOneWidget);
      await openMoreOptions(tester);
      expect(find.text('Frais de collecte (\$, facultatif)'), findsOneWidget);
      await _tap(tester, 'estimate-send');
      expect(find.text('Indiquez un prix.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    // docs/PRICE_CLARITY.md: list price vs quoted, Free, a quoted line's
    // normal price, one price for everything.
    group('price clarity', () {
      testWidgets(
        'the normal price label is not cut on a phone (owner 12/19)',
        (tester) async {
          for (final locale in const [Locale('en'), Locale('fr')]) {
            await open(tester, _req('a', 'new'), locale: locale, width: 375);
            final field = find.byKey(const Key('estimate-normal:p2'));
            await turnOnOption(tester, 'estimate-normal-on');
            expect(field, findsOneWidget);
            expect(tester.getSize(field).width, greaterThan(280));
            expect(tester.takeException(), isNull);
          }
        },
      );

      // Owner 12/22: still cut on a small phone. The label wraps, never "...".
      testWidgets('the normal price label wraps whole on a 320 px phone', (
        tester,
      ) async {
        for (final (locale, label) in const [
          (Locale('en'), r'Normal price ($, optional)'),
          (Locale('fr'), r'Prix normal ($, facultatif)'),
        ]) {
          await open(tester, _req('a', 'new'), locale: locale, width: 320);
          await turnOnOption(tester, 'estimate-normal-on');
          final text = find.descendant(
            of: find.byKey(const Key('estimate-normal:p2')),
            matching: find.text(label),
          );
          expect(text, findsOneWidget);
          final paragraph = tester.renderObject<RenderParagraph>(
            find.descendant(of: text, matching: find.byType(RichText)),
          );
          expect(paragraph.didExceedMaxLines, isFalse);
          expect(tester.takeException(), isNull);
        }
      });

      testWidgets('tags each line; a normal price shows the discount', (
        tester,
      ) async {
        final fake = await open(tester, _req('a', 'new'));
        expect(find.byKey(const Key('estimate-list:p1')), findsOneWidget);
        expect(find.textContaining('From your price list'), findsOneWidget);
        expect(
          find.byKey(const Key('estimate-needs-price:p2')),
          findsOneWidget,
        );
        expect(find.text('Needs your price'), findsOneWidget);
        // Only a quoted line asks for its normal price.
        await turnOnOption(tester, 'estimate-normal-on');
        expect(find.byKey(const Key('estimate-normal:p1')), findsNothing);
        await _type(tester, 'estimate-price:p2', '45');
        await _type(tester, 'estimate-normal:p2', '60');
        expect(
          find.byKey(const Key('estimate-discount-preview')),
          findsOneWidget,
        );
        await _tap(tester, 'estimate-send');
        final pieces = fake.of('sendPackageEstimate').single['pieces'];
        expect(pieces, [
          {'id': 'p1', 'cents': 12000},
          {'id': 'p2', 'cents': 4500, 'normalCents': 6000},
        ]);
      });

      testWidgets('\$0 is refused; Free sends the line free', (tester) async {
        final fake = await open(tester, _req('a', 'new'));
        await _type(tester, 'estimate-price:p2', '0');
        await _tap(tester, 'estimate-send');
        expect(fake.of('sendPackageEstimate'), isEmpty);
        expect(
          find.text(
            'Every line needs a price. Tick Free for a line you give for free.',
          ),
          findsWidgets,
        );
        await _tap(tester, 'estimate-free:p2');
        expect(find.byKey(const Key('estimate-price:p2')), findsNothing);
        expect(find.byKey(const Key('estimate-free-label:p2')), findsOneWidget);
        await _tap(tester, 'estimate-send');
        final pieces = fake.of('sendPackageEstimate').single['pieces'];
        expect((pieces as List).last, {'id': 'p2', 'cents': 0, 'free': true});
      });

      testWidgets('a normal price under the price is refused', (tester) async {
        final fake = await open(tester, _req('a', 'new'));
        await _type(tester, 'estimate-price:p2', '45');
        await _type(tester, 'estimate-normal:p2', '30');
        await _tap(tester, 'estimate-send');
        expect(fake.of('sendPackageEstimate'), isEmpty);
        expect(
          find.text('The normal price cannot be lower than your price.'),
          findsWidgets,
        );
      });

      testWidgets('one price for everything: blank refused, then sent', (
        tester,
      ) async {
        final fake = await open(tester, _req('a', 'new'));
        await _tap(tester, 'estimate-one-total');
        expect(find.byKey(const Key('estimate-price:p1')), findsNothing);
        expect(find.byKey(const Key('estimate-total')), findsOneWidget);
        expect(
          find.text('Shared equally between the items on the receipt.'),
          findsOneWidget,
        );
        await _tap(tester, 'estimate-send');
        expect(fake.of('sendPackageEstimate'), isEmpty);
        expect(find.text('Enter the price for everything.'), findsWidgets);
        await _type(tester, 'estimate-total', '150');
        await _tap(tester, 'estimate-send');
        final sent = fake.of('sendPackageEstimate').single;
        expect(sent['oneTotal'], isTrue);
        expect(sent['itemsCents'], 15000);
      });

      testWidgets('one request piece has no one-price switch', (tester) async {
        await open(
          tester,
          _req('a', 'new', {
            'pieces': [
              {'id': 'p1', 'kind': 'barrel', 'estimateCents': 12000},
            ],
          }),
        );
        expect(find.byKey(const Key('estimate-one-total')), findsNothing);
      });

      testWidgets('French, narrow phone', (tester) async {
        await open(
          tester,
          _req('a', 'new'),
          locale: const Locale('fr'),
          width: 320,
        );
        await openMoreOptions(tester);
        expect(find.text('Un seul prix pour le tout'), findsOneWidget);
        await turnOnOption(tester, 'estimate-free-on');
        expect(find.text('Offert'), findsNWidgets(2));
        await _tap(tester, 'estimate-one-total');
        await _tap(tester, 'estimate-send');
        expect(tester.takeException(), isNull);
      });
    });
  });

  group('Expected in the Waiting list', () {
    Widget list(
      List<PackageRequest> expected, {
      List<String>? received,
      List<String>? cancelled,
    }) => Scaffold(
      body: WaitingPackagesList(
        lines: const [],
        staff: const [],
        anyAtAll: false,
        searching: false,
        onTap: null,
        onPrint: null,
        expected: expected,
        onReceived: (r) => received?.add(r.id),
        onCancelRequest: (r) => cancelled?.add(r.id),
      ),
    );

    testWidgets('above In the shop, with Received and Cancel', (tester) async {
      final received = <String>[];
      final cancelled = <String>[];
      await _pump(
        tester,
        list(
          [
            _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
            _req('e', 'confirmed', {
              'handoff': 'collect',
              'pickup': {
                'address': '9 Elm',
                'date': '2026-10-27',
                'window': 'morning',
              },
              'payment': {'timing': 'card', 'paidCents': 24000},
              'cardOrder': {'orderId': 'o1', 'shipmentId': 's1'},
            }),
          ],
          received: received,
          cancelled: cancelled,
        ),
      );
      expect(find.text('Expected · 2'), findsOneWidget);
      expect(find.text('In the shop · 0'), findsOneWidget);
      expect(find.text('Planned Sat, Oct 24 · Bronx shop'), findsOneWidget);
      expect(find.text('Collect Tue, Oct 27, Morning · 9 Elm'), findsOneWidget);
      expect(find.text('Paid online'), findsOneWidget);
      // What is expected reads as the line it becomes (phase 1's summary),
      // never the legacy "N × description".
      expect(
        find.textContaining('1 barrel, Flat-screen TV · Guinea'),
        findsNWidgets(2),
      );
      expect(find.textContaining(' × '), findsNothing);
      expect(find.text('Picked up · Received'), findsOneWidget);
      // A card-paid order is cancelled through its card order, not here.
      expect(find.byKey(const ValueKey('expected-cancel:e')), findsNothing);
      await _tap(tester, 'expected-received:d');
      await tester.tap(find.byKey(const ValueKey('expected-cancel:d')));
      await tester.pumpAndSettle();
      expect(received, ['d']);
      expect(cancelled, ['d']);
    });

    testWidgets('fits a narrow French phone', (tester) async {
      await _pump(
        tester,
        list([_req('d', 'confirmed')]),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.text('Attendus · 1'), findsOneWidget);
      expect(find.text('En boutique · 0'), findsOneWidget);
      expect(find.text('Annuler la demande'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('Received', () {
    const staff = [LotStaff(id: 's1', name: 'Awa Camara')];

    Future<({FakePackageRequests fake, List<RequestReceived?> results})> open(
      WidgetTester tester,
      PackageRequest request, {
      Locale locale = const Locale('en'),
      double width = 430,
      bool shipsByAir = false,
      String priceMode = 'piece',
    }) async {
      final fake = FakePackageRequests();
      final results = <RequestReceived?>[];
      await _pump(
        tester,
        Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              key: const Key('open-receive'),
              onPressed: () async => results.add(
                await showReceiveRequestSheet(
                  context,
                  businessId: 'b1',
                  request: request,
                  service: fake,
                  staff: staff,
                  shipsByAir: shipsByAir,
                  priceMode: priceMode,
                ),
              ),
              child: const Text('open'),
            ),
          ),
        ),
        locale: locale,
        width: width,
      );
      await _tap(tester, 'open-receive');
      return (fake: fake, results: results);
    }

    String totalShown(WidgetTester tester) =>
        tester.widget<Text>(find.byKey(const Key('pieces-total-amount'))).data!;

    testWidgets('prices from the estimate, a payment, then the line', (
      tester,
    ) async {
      final opened = await open(
        tester,
        _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
      );
      // Phase 1's pieces editor, on the request's pieces.
      expect(find.byKey(const Key('pieces-editor')), findsOneWidget);
      expect(totalShown(tester), r'$165.00');
      await _type(tester, 'piece-price-1', '50');
      expect(totalShown(tester), r'$170.00');
      await _tap(tester, 'wpk-money-received');
      await _tap(tester, 'receive-save');
      expect(
        find.text('Say which staff member received the payment.'),
        findsNothing,
      );
      expect(opened.fake.of('receivePackageRequest'), isEmpty);
      await _tap(tester, 'wpk-money-received-by');
      await tester.tap(find.text('Awa Camara'));
      await tester.pumpAndSettle();
      await _tap(tester, 'receive-save');
      final body = opened.fake.of('receivePackageRequest').single;
      expect(body['pieces'], [
        {
          'id': 'p1',
          'kind': 'barrel',
          'description': '',
          'sizeIn': null,
          'priceCents': 12000,
        },
        {
          'id': 'p2',
          'kind': 'other',
          'description': 'Flat-screen TV',
          'sizeIn': null,
          'priceCents': 5000,
        },
      ]);
      expect(body['payment'], {
        'amountCents': 17000,
        'method': 'cash',
        'receivedByStaffId': 's1',
      });
      expect(opened.results.single?.trackingCode, 'CL-K7M4P2');
    });

    // One price for the whole package (docs/PACKAGE_ONE_PRICE.md).
    testWidgets('one price: opens on the estimate total and shares it', (
      tester,
    ) async {
      final opened = await open(
        tester,
        _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
        priceMode: 'package',
      );
      expect(find.byKey(const Key('piece-price-0')), findsNothing);
      expect(find.byKey(const Key('piece-price-1')), findsNothing);
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('pieces-package-price')))
            .controller!
            .text,
        '165',
      );
      // No fee on this request: the price field is the total, no second
      // "Total" line.
      expect(find.byKey(const Key('pieces-total')), findsNothing);
      await _type(tester, 'pieces-package-price', '100');
      await _tap(tester, 'receive-save');
      final body = opened.fake.of('receivePackageRequest').single;
      expect(
        [for (final p in body['pieces'] as List) (p as Map)['priceCents']],
        [5000, 5000],
      );
    });

    testWidgets('one price: blank is refused at the price field', (
      tester,
    ) async {
      final opened = await open(
        tester,
        _req('d', 'confirmed'),
        priceMode: 'package',
      );
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest'), isEmpty);
      expect(find.byKey(const Key('receive-price-required')), findsNothing);
      // Said once, at the price field (not also under the pieces).
      expect(
        find.text('Enter the package\'s price: more than \$0.'),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('pieces-package-price-block')),
        findsOneWidget,
      );
    });

    // "Ships by: Sea · Air" (docs/AIR_PACKAGES.md §7).
    testWidgets('offers Ships by only to a business that ships by air', (
      tester,
    ) async {
      final opened = await open(
        tester,
        _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
      );
      expect(find.byKey(const Key('ship-mode-choice')), findsNothing);
      expect(find.byKey(const Key('proof-weight')), findsNothing);
      await _tap(tester, 'receive-save');
      final body = opened.fake.of('receivePackageRequest').single;
      expect(body.containsKey('shipMode'), isFalse);
      expect(body.containsKey('photoPaths'), isFalse);
    });

    testWidgets('Sea hides the proof fields, Air shows and sends them', (
      tester,
    ) async {
      final opened = await open(
        tester,
        _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
        shipsByAir: true,
      );
      expect(find.byKey(const Key('ship-mode-choice')), findsOneWidget);
      expect(find.byKey(const Key('proof-weight')), findsNothing);
      await _tap(tester, 'ship-mode-air');
      expect(find.byKey(const Key('proof-weight')), findsOneWidget);
      await _type(tester, 'proof-weight', '12');
      await _tap(tester, 'receive-save');
      final body = opened.fake.of('receivePackageRequest').single;
      expect(body['shipMode'], 'air');
      expect(body['weightLb'], 12);
    });

    testWidgets('sends sea with no proof when Sea stays chosen', (
      tester,
    ) async {
      final opened = await open(
        tester,
        _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
        shipsByAir: true,
      );
      await _tap(tester, 'receive-save');
      final body = opened.fake.of('receivePackageRequest').single;
      expect(body['shipMode'], 'sea');
      expect(body.containsKey('weightLb'), isFalse);
    });

    testWidgets('adds a piece the customer brought and drops one that did '
        'not come', (tester) async {
      final opened = await open(
        tester,
        _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
      );
      // The TV did not come.
      await _tap(tester, 'piece-remove-1');
      // A box of shoes came on top.
      await _tap(tester, 'pieces-add');
      await _tap(tester, 'piece-kind-1-box');
      await _type(tester, 'piece-description-1', 'Shoes');
      await _type(tester, 'piece-price-1', '25');
      expect(totalShown(tester), r'$145.00');
      await _tap(tester, 'receive-save');
      final body = opened.fake.of('receivePackageRequest').single;
      expect(body['pieces'], [
        {
          'id': 'p1',
          'kind': 'barrel',
          'description': '',
          'sizeIn': null,
          'priceCents': 12000,
        },
        {
          'id': '',
          'kind': 'box',
          'description': 'Shoes',
          'sizeIn': null,
          'priceCents': 2500,
        },
      ]);
    });

    testWidgets("a collection's pickup fee is its own field, beside the "
        'prices', (tester) async {
      // Owner decision 2026-10-18: never spread into the piece prices.
      final opened = await open(
        tester,
        _req('d', 'confirmed', {
          'handoff': 'collect',
          'estimate': {..._estimate(1, 16500), 'pickupFeeCents': 1000},
        }),
      );
      expect(totalShown(tester), r'$175.00');
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('piece-price-0')))
            .controller!
            .text,
        '120',
      );
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('pieces-pickup-fee')))
            .controller!
            .text,
        '10',
      );
      expect(find.byKey(const Key('pieces-pickup-fee-row')), findsOneWidget);
      expect(find.textContaining('include the pickup fee'), findsNothing);
      await _type(tester, 'pieces-pickup-fee', '20');
      expect(totalShown(tester), r'$185.00');
      await _type(tester, 'pieces-pickup-fee', '-1');
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest'), isEmpty);
      expect(find.text('Enter a valid pickup fee.'), findsWidgets);
      await _type(tester, 'pieces-pickup-fee', '20');
      await _tap(tester, 'receive-save');
      final body = opened.fake.of('receivePackageRequest').single;
      expect(body['pickupFeeCents'], 2000);
      expect(
        [for (final p in body['pieces'] as List) (p as Map)['priceCents']],
        [12000, 4500],
      );
    });

    testWidgets('a request brought in has no pickup fee field and sends '
        'none', (tester) async {
      final opened = await open(
        tester,
        _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
      );
      expect(find.byKey(const Key('pieces-pickup-fee')), findsNothing);
      expect(find.byKey(const Key('pieces-pickup-fee-row')), findsNothing);
      await _tap(tester, 'receive-save');
      final body = opened.fake.of('receivePackageRequest').single;
      expect(body.containsKey('pickupFeeCents'), isFalse);
    });

    testWidgets('a piece with no price is refused (every piece is priced)', (
      tester,
    ) async {
      final opened = await open(tester, _req('d', 'confirmed'));
      // Only the barrel has a price: the TV has none.
      expect(find.text('Enter a price for every piece.'), findsOneWidget);
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest'), isEmpty);
      // The unpriced piece says so on its card, its field marked required.
      expect(find.byKey(const Key('piece-error-1')), findsOneWidget);
      expect(find.text('Price *'), findsNWidgets(2));
      // $0 is a price on a piece: the bundle is priced on the barrel.
      await _type(tester, 'piece-price-1', '0');
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest'), hasLength(1));
    });

    testWidgets('pieces that all come to \$0 are refused', (tester) async {
      final opened = await open(tester, _req('d', 'confirmed'));
      await _type(tester, 'piece-price-0', '0');
      await _type(tester, 'piece-price-1', '0');
      expect(
        find.text("Enter the package's price: more than \$0."),
        findsWidgets,
      );
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest'), isEmpty);
      await _type(tester, 'piece-price-1', '25');
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest'), hasLength(1));
    });

    testWidgets('a card-paid order takes no payment', (tester) async {
      await open(
        tester,
        _req('e', 'confirmed', {
          'estimate': _estimate(1, 24000),
          'payment': {'timing': 'card', 'paidCents': 24000},
        }),
      );
      expect(
        find.text(r'Paid online by card: $240.00. No payment to take.'),
        findsOneWidget,
      );
      expect(find.byKey(const Key('wpk-money-received')), findsNothing);
    });

    testWidgets('fits a narrow French phone', (tester) async {
      await open(
        tester,
        _req('d', 'confirmed', {'estimate': _estimate(1, 16500)}),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.text('Reçu · imprimer les étiquettes'), findsOneWidget);
      expect(find.text('Le destinataire paie à l’arrivée'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('owner settings', () {
    Future<FakePackageRequests> open(
      WidgetTester tester, {
      bool canEdit = true,
      PackageRequestSettings settings = const PackageRequestSettings(
        requestSlug: 'conakry',
      ),
      Locale locale = const Locale('en'),
      double width = 430,
      List<String>? shared,
    }) async {
      final fake = FakePackageRequests()..settings = settings;
      await _pump(
        tester,
        PackageRequestSettingsScreen(
          businessId: 'b1',
          canEdit: canEdit,
          service: fake,
          locations: (_) => Stream.value(const []),
          onShare: (link) async => shared?.add(link),
        ),
        locale: locale,
        width: width,
      );
      return fake;
    }

    testWidgets('saves accept, hours, pickup areas and Pay now', (
      tester,
    ) async {
      final fake = await open(tester);
      expect(find.text('https://laawoldigital.com/r/conakry'), findsOneWidget);
      await _tap(tester, 'settings-accept');
      await _tap(tester, 'settings-pickup');
      await _tap(tester, 'settings-save');
      expect(find.text('Say which areas you cover.'), findsWidgets);
      expect(fake.of('setPackageRequestSettings'), isEmpty);
      await _type(tester, 'settings-areas', 'Bronx, Harlem');
      await _tap(tester, 'settings-pay-now');
      await _tap(tester, 'settings-save');
      final body = fake.of('setPackageRequestSettings').single;
      expect(body['acceptRequests'], isTrue);
      expect(body['pickup'], {'enabled': true, 'areas': 'Bronx, Harlem'});
      expect(body['cardBarrelBooking'], isTrue);
      expect(body['payNow'], isTrue);
      expect(body.containsKey('requestSlug'), isFalse);
      final hours = (body['openingHours'] as Map)['default'] as Map;
      expect(hours['mon'], {'open': true, 'from': '09:00', 'to': '18:00'});
      expect(hours['sun'], {'open': false, 'from': '09:00', 'to': '18:00'});
      expect(find.text('Settings saved.'), findsOneWidget);
    });

    testWidgets('the link: share and QR', (tester) async {
      final shared = <String>[];
      final fake = await open(tester, shared: shared);
      await _tap(tester, 'settings-share');
      expect(shared, ['https://laawoldigital.com/r/conakry']);
      await _tap(tester, 'settings-qr');
      expect(fake.of('getPackageRequestLinkQr').single, {'businessId': 'b1'});
      expect(
        find.text('Print it for your counter. It opens your request form.'),
        findsOneWidget,
      );
    });

    testWidgets('a slug already changed once is locked', (tester) async {
      await open(
        tester,
        settings: const PackageRequestSettings(
          requestSlug: 'conakry',
          requestSlugEdits: 1,
        ),
      );
      expect(
        find.text('The link name was already changed once.'),
        findsOneWidget,
      );
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('settings-slug')))
            .enabled,
        isFalse,
      );
    });

    testWidgets('staff read the settings and cannot save', (tester) async {
      await open(tester, canEdit: false);
      expect(
        find.text('Only the owner can change these settings.'),
        findsOneWidget,
      );
      expect(find.byKey(const Key('settings-save')), findsNothing);
      expect(find.byKey(const Key('settings-slug')), findsNothing);
      // The link and its QR are for everyone at the counter.
      expect(find.byKey(const Key('settings-qr')), findsOneWidget);
    });

    testWidgets('before the first save there is no link yet', (tester) async {
      await open(tester, settings: const PackageRequestSettings());
      expect(find.text('Save once to get your link.'), findsOneWidget);
      expect(find.byKey(const Key('settings-copy')), findsNothing);
    });

    testWidgets('fits a narrow French phone', (tester) async {
      await open(tester, locale: const Locale('fr'), width: 320);
      expect(find.text('Accepter les demandes d’envoi'), findsOneWidget);
      expect(find.text('Heures d’ouverture'), findsOneWidget);
      expect(find.text('Adresse principale'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
