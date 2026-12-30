import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/screens/package_request_detail_screen.dart';
import 'package:my_flutter_app/screens/receive_request_sheet.dart';
import 'package:my_flutter_app/services/estimate_display.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/estimate_steps.dart';

/// docs/DISCOUNT_FOR_EVERYTHING.md: a discount given because the customer
/// sends a lot belongs to the whole list. The shared cases are the server's
/// (`functions/test/fixtures/discount-for-everything-cases.json`).

const _token = 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE';
final _nowMs = DateTime.utc(2026, 12, 17, 16).millisecondsSinceEpoch;

Map<String, dynamic> _fixture() =>
    jsonDecode(
          File(
            'functions/test/fixtures/discount-for-everything-cases.json',
          ).readAsStringSync(),
        )
        as Map<String, dynamic>;

/// A request map the way the server sends it, from a fixture's request.
PackageRequest _requestFrom(
  Map<String, dynamic> fixtureRequest, {
  Map<String, dynamic> extra = const {},
}) => PackageRequest.fromMap('r1', {
  'businessId': 'b1',
  'businessName': 'Conakry Express',
  'code': 'R-AAAA',
  'token': _token,
  'handoff': 'bring_in',
  'plannedDate': '2026-12-20',
  'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
  'sender': {'name': 'Fatou Diallo', 'phoneE164': '+19175551234'},
  'receiver': {'name': 'Mariama Bah', 'phoneE164': '+224621234567'},
  'destinationCountryId': 'guinea',
  'destinationCountryName': 'Guinea',
  ...fixtureRequest,
  ...extra,
});

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  double width = 430,
}) async {
  tester.view.physicalSize = Size(width, 3200);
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

void main() {
  final cases = _fixture();

  group('shared server cases', () {
    for (final c in (cases['forAll'] as List).cast<Map<String, dynamic>>()) {
      test('for everything: ${c['name']}', () {
        final estimate = (c['estimate'] as Map).cast<String, Object?>();
        expect(discountIsForAll(estimate), c['forAll']);
        final oneTotal = estimate['oneTotal'] == true;
        expect([
          for (final row in estimate['pieces'] as List)
            normalPriceOfRow((row as Map).cast<String, Object?>(), oneTotal),
        ], (c['normal'] as List).cast<int>());
      });
    }

    for (final c in (cases['sendLess'] as List).cast<Map<String, dynamic>>()) {
      test('send less: ${c['name']}', () {
        final options = sendLessOf(c['options'])!;
        final kept = {
          for (final pick in c['picks'] as List)
            (pick as Map)['id'] as String: pick['quantity'] as int,
        };
        // The price shown before the tap is the one the server writes.
        expect(sendLessTotal(options, kept), c['totalCents']);
        expect(sendLessChanged(options, kept), isTrue);
      });
    }
  });

  group('send less arithmetic', () {
    final options = sendLessOf(
      (cases['sendLess'] as List)[1]['options'],
    )!; // p1 max 1 at $100, p2 max 2 at $160, fee $20

    test('keeping everything changes nothing; counts follow the buttons', () {
      expect(sendLessChanged(options, {'p1': 1, 'p2': 2}), isFalse);
      expect(sendLessCount(options, {'p1': 1, 'p2': 2}), 3);
      expect(sendLessCount(options, {'p1': 0, 'p2': 1}), 1);
    });

    test('only the pickup fee is left when everything is taken off', () {
      expect(sendLessTotal(options, {'p1': 0, 'p2': 0}), 2000);
    });

    test('a number past the row\'s own is held at the row\'s own', () {
      expect(sendLessTotal(options, {'p1': 5, 'p2': 9}), 28000);
    });

    test('nothing is offered when the server sends nothing', () {
      expect(sendLessOf(null), isNull);
      expect(sendLessOf({'rows': []}), isNull);
      expect(clarityOf({'pieces': [], 'forAll': true})?.forAll, isTrue);
      expect(clarityOf({'pieces': []})?.forAll, isFalse);
    });
  });

  group('Received prices (receivePrefillCents)', () {
    final request = _requestFrom(
      ((cases['sendLess'] as List)[0] as Map)['request']
          as Map<String, dynamic>,
    );

    test('with a piece missing the form opens at the normal prices', () {
      expect(requestForAllSavedCents(request), 6000);
      expect(receivePrefillCents(request)['p1'], 8500);
      expect(receivePrefillCents(request, partial: true)['p1'], 10000);
      expect(receivePrefillCents(request, partial: true)['p5'], 16000);
    });

    test('a discount not for everything holds whatever comes', () {
      final plain = _requestFrom(
        ((cases['sendLess'] as List)[0] as Map)['request']
            as Map<String, dynamic>,
        extra: {
          'estimate': {
            ...(((cases['sendLess'] as List)[0] as Map)['request']
                    as Map)['estimate']
                as Map<String, dynamic>,
            'forAll': false,
          },
        },
      );
      expect(receivePrefillCents(plain, partial: true)['p1'], 8500);
      expect(requestForAllSavedCents(plain), 0);
    });

    test('the tick starts on, off only after a discount sent without it', () {
      expect(estimateForAllDefault(request), isTrue);
      final unticked = _requestFrom(
        ((cases['sendLess'] as List)[0] as Map)['request']
            as Map<String, dynamic>,
        extra: {
          'estimate': {
            ...(((cases['sendLess'] as List)[0] as Map)['request']
                    as Map)['estimate']
                as Map<String, dynamic>,
            'forAll': false,
          },
        },
      );
      expect(estimateForAllDefault(unticked), isFalse);
      final none = PackageRequest.fromMap('r2', {'status': 'new'});
      expect(estimateForAllDefault(none), isTrue);
      // The last price had no discount: a new discount starts ticked.
      final full = PackageRequest.fromMap('r3', {
        'status': 'estimate_sent',
        'estimate': {
          'version': 1,
          'totalCents': 10000,
          'pieces': [
            {'id': 'p1', 'cents': 10000, 'listCents': 10000},
          ],
        },
      });
      expect(estimateForAllDefault(full), isTrue);
    });
  });

  group('the business estimate screen', () {
    PackageRequest barrels() => PackageRequest.fromMap('r1', {
      'businessId': 'b1',
      'code': 'R-AAAA',
      'handoff': 'bring_in',
      'plannedDate': '2026-12-20',
      'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
      'sender': {'name': 'Fatou Diallo', 'phoneE164': '+19175551234'},
      'destinationCountryId': 'guinea',
      'destinationCountryName': 'Guinea',
      'status': 'new',
      'pieces': [
        {
          'id': 'p1',
          'kind': 'barrel',
          'listCents': 10000,
          'estimateCents': 10000,
        },
      ],
    });

    Future<FakePackageRequests> open(
      WidgetTester tester,
      PackageRequest request, {
      Locale locale = const Locale('en'),
    }) async {
      final fake = FakePackageRequests()..initialDocs[request.id] = request;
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
      );
      return fake;
    }

    testWidgets('no tick without a discount', (tester) async {
      await open(tester, barrels());
      expect(find.byKey(const Key('estimate-for-all')), findsNothing);
    });

    testWidgets('a discount shows the tick, on, and sends forAll', (
      tester,
    ) async {
      final fake = await open(tester, barrels());
      final price = find.byKey(const Key('estimate-price:p1'));
      await tester.enterText(price, '85');
      await tester.pumpAndSettle();
      // docs/BUSINESS_REQUEST_SIMPLE.md: the discount is under More options.
      await openMoreOptions(tester);
      expect(find.byKey(const Key('estimate-for-all')), findsOneWidget);
      expect(find.text('Only if they send everything'), findsOneWidget);
      expect(
        tester
            .widget<CheckboxListTile>(find.byKey(const Key('estimate-for-all')))
            .value,
        isTrue,
      );
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate').single['forAll'], isTrue);
    });

    testWidgets('unticked sends no forAll; French reads', (tester) async {
      final fake = await open(tester, barrels(), locale: const Locale('fr'));
      await tester.enterText(find.byKey(const Key('estimate-price:p1')), '85');
      await tester.pumpAndSettle();
      await openMoreOptions(tester);
      expect(find.text('Seulement s’il envoie tout'), findsOneWidget);
      await _tap(tester, 'estimate-for-all');
      await _tap(tester, 'estimate-send');
      expect(
        fake.of('sendPackageEstimate').single.containsKey('forAll'),
        isFalse,
      );
    });
  });

  group('the customer estimate page', () {
    PackageRequest withSendLess({String status = 'estimate_sent'}) {
      final c = (cases['sendLess'] as List)[1] as Map<String, dynamic>;
      final request = c['request'] as Map<String, dynamic>;
      return _requestFrom(
        request,
        extra: {
          'status': status,
          'estimate': {
            ...(request['estimate'] as Map<String, dynamic>),
            'sendLess': c['options'],
          },
        },
      );
    }

    Future<FakePackageRequests> open(
      WidgetTester tester,
      PackageRequest request, {
      Locale locale = const Locale('en'),
    }) async {
      final fake = FakePackageRequests()..byToken = request;
      await _pump(
        tester,
        PackageRequestDetailScreen(
          token: _token,
          service: fake,
          onCall: (_) async {},
        ),
        locale: locale,
      );
      return fake;
    }

    testWidgets('says the price is for everything, with one button', (
      tester,
    ) async {
      await open(tester, withSendLess());
      expect(
        find.text('This price is for everything on your list.'),
        findsOneWidget,
      );
      expect(find.byKey(const Key('send-less-open')), findsOneWidget);
    });

    testWidgets('no block when the server offers nothing', (tester) async {
      final plain = _requestFrom(
        ((cases['sendLess'] as List)[1] as Map)['request']
            as Map<String, dynamic>,
      );
      await open(tester, plain);
      expect(find.byKey(const Key('send-less-open')), findsNothing);
    });

    testWidgets('minus shows the new price before anything is sent, then '
        'sends what was shown', (tester) async {
      final fake = await open(tester, withSendLess());
      await _tap(tester, 'send-less-open');
      // Nothing changed yet: no price, and Send is off.
      expect(find.byKey(const Key('send-less-new-price')), findsNothing);
      expect(
        tester
            .widget<FilledButton>(find.byKey(const Key('send-less-send')))
            .onPressed,
        isNull,
      );
      await _tap(tester, 'send-less-minus:p2');
      // One of two boxes: $160 / 2 = $80, plus $100 and the $20 fee.
      expect(
        tester.widget<Text>(find.byKey(const Key('send-less-new-price'))).data,
        r'$200.00',
      );
      expect(fake.of('confirmPackageEstimate'), isEmpty);
      await _tap(tester, 'send-less-minus:p1');
      expect(find.byKey(const Key('send-less-gone:p1')), findsOneWidget);
      await _tap(tester, 'send-less-plus:p1');
      await _tap(tester, 'send-less-send');
      expect(fake.of('confirmPackageEstimate').single, {
        'token': _token,
        'action': 'send_less',
        'version': 3,
        'pieces': [
          {'id': 'p1', 'quantity': 1},
          {'id': 'p2', 'quantity': 1},
        ],
        'expectTotalCents': 20000,
      });
    });

    testWidgets('a confirmed request can send less too', (tester) async {
      await open(tester, withSendLess(status: 'confirmed'));
      expect(find.byKey(const Key('send-less-open')), findsOneWidget);
    });

    testWidgets('tap targets are at least 44 px, and French reads', (
      tester,
    ) async {
      await open(tester, withSendLess(), locale: const Locale('fr'));
      expect(find.text('Ce prix est pour toute votre liste.'), findsOneWidget);
      await _tap(tester, 'send-less-open');
      expect(find.text('Qu’allez-vous envoyer ?'), findsOneWidget);
      for (final key in ['send-less-minus:p1', 'send-less-plus:p2']) {
        final size = tester.getSize(find.byKey(Key(key)));
        expect(size.width, greaterThanOrEqualTo(44));
        expect(size.height, greaterThanOrEqualTo(44));
      }
      expect(tester.takeException(), isNull);
    });

    testWidgets('the list-changed banner shows on the new price', (
      tester,
    ) async {
      final changed = _requestFrom(
        ((cases['sendLess'] as List)[1] as Map)['request']
            as Map<String, dynamic>,
        extra: {
          'estimate': {
            ...(((cases['sendLess'] as List)[1] as Map)['request']
                    as Map)['estimate']
                as Map<String, dynamic>,
            'forAll': false,
            'listChange': {
              'fromVersion': 2,
              'fromTotalCents': 25000,
              'savedCents': 3000,
            },
          },
        },
      );
      await open(tester, changed);
      expect(
        find.text(
          'You changed your list. The discount was for everything, so this is the normal price.',
        ),
        findsOneWidget,
      );
    });
  });

  group('Received', () {
    // Two barrels and a box; the discount is for everything.
    PackageRequest request() => PackageRequest.fromMap('r1', {
      'businessId': 'b1',
      'code': 'R-AAAA',
      'handoff': 'bring_in',
      'plannedDate': '2026-12-20',
      'sender': {'name': 'Fatou Diallo', 'phoneE164': '+19175551234'},
      'receiver': {'name': 'Mariama Bah'},
      'destinationCountryId': 'guinea',
      'destinationCountryName': 'Guinea',
      'status': 'confirmed',
      'pieces': [
        {
          'id': 'p1',
          'kind': 'barrel',
          'estimateCents': 9000,
          'listCents': 10000,
        },
        {
          'id': 'p2',
          'kind': 'box',
          'description': 'Big box',
          'estimateCents': 9000,
          'listCents': 10000,
        },
      ],
      'estimate': {
        'version': 1,
        'forAll': true,
        'totalCents': 18000,
        'pieces': [
          {'id': 'p1', 'cents': 9000, 'listCents': 10000},
          {'id': 'p2', 'cents': 9000, 'listCents': 10000},
        ],
      },
    });

    Future<void> open(WidgetTester tester, PackageRequest r) async {
      await _pump(
        tester,
        Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              key: const Key('open-receive'),
              onPressed: () => showReceiveRequestSheet(
                context,
                businessId: 'b1',
                request: r,
                service: FakePackageRequests(),
              ),
              child: const Text('open'),
            ),
          ),
        ),
      );
      await _tap(tester, 'open-receive');
    }

    String price(WidgetTester tester, int i) => tester
        .widget<TextField>(find.byKey(Key('piece-price-$i')))
        .controller!
        .text;

    testWidgets('everything came: the estimate prices, no notice', (
      tester,
    ) async {
      await open(tester, request());
      expect(price(tester, 0), '90');
      expect(price(tester, 1), '90');
      expect(find.byKey(const Key('receive-for-all-note')), findsNothing);
    });

    testWidgets('a piece left out: normal prices and Keep the discount', (
      tester,
    ) async {
      await open(tester, request());
      await _tap(tester, 'piece-remove-1');
      expect(find.byKey(const Key('receive-for-all-note')), findsOneWidget);
      expect(
        find.text('The discount was only for everything on the list.'),
        findsOneWidget,
      );
      expect(
        find.text('Some items did not come, so the price is back to normal.'),
        findsOneWidget,
      );
      expect(price(tester, 0), '100');
      await _tap(tester, 'receive-keep-discount');
      expect(price(tester, 0), '90');
      expect(
        find.text('Some items did not come. You kept the discount.'),
        findsOneWidget,
      );
    });

    testWidgets('one price for the package: a piece left out moves it to the '
        'normal price of what came, Keep the discount brings it back', (
      tester,
    ) async {
      // Found in review 2026-12-17: the one price stayed at the discounted
      // total of EVERY requested piece after one was taken off.
      String one() => tester
          .widget<TextField>(find.byKey(const Key('pieces-package-price')))
          .controller!
          .text;
      await _pump(
        tester,
        Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              key: const Key('open-receive'),
              onPressed: () => showReceiveRequestSheet(
                context,
                businessId: 'b1',
                request: request(),
                service: FakePackageRequests(),
                priceMode: 'package',
              ),
              child: const Text('open'),
            ),
          ),
        ),
      );
      await _tap(tester, 'open-receive');
      expect(one(), '180');
      await _tap(tester, 'piece-remove-1');
      expect(find.byKey(const Key('receive-for-all-note')), findsOneWidget);
      expect(one(), '100');
      await _tap(tester, 'receive-keep-discount');
      expect(one(), '90');
    });

    testWidgets('one price for the package: a price staff typed stays', (
      tester,
    ) async {
      await _pump(
        tester,
        Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              key: const Key('open-receive'),
              onPressed: () => showReceiveRequestSheet(
                context,
                businessId: 'b1',
                request: request(),
                service: FakePackageRequests(),
                priceMode: 'package',
              ),
              child: const Text('open'),
            ),
          ),
        ),
      );
      await _tap(tester, 'open-receive');
      await tester.enterText(
        find.byKey(const Key('pieces-package-price')),
        '150',
      );
      await tester.pumpAndSettle();
      await _tap(tester, 'piece-remove-1');
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('pieces-package-price')))
            .controller!
            .text,
        '150',
      );
    });

    testWidgets('a price staff typed is never touched', (tester) async {
      await open(tester, request());
      await tester.enterText(find.byKey(const Key('piece-price-0')), '77');
      await tester.pumpAndSettle();
      await _tap(tester, 'piece-remove-1');
      expect(find.byKey(const Key('receive-for-all-note')), findsOneWidget);
      expect(price(tester, 0), '77');
    });

    testWidgets('a discount not for everything shows no notice', (
      tester,
    ) async {
      final base = request();
      final plain = PackageRequest.fromMap('r1', {
        'businessId': 'b1',
        'handoff': 'bring_in',
        'destinationCountryId': 'guinea',
        'destinationCountryName': 'Guinea',
        'status': 'confirmed',
        'pieces': [
          {'id': 'p1', 'kind': 'barrel', 'estimateCents': 9000},
          {
            'id': 'p2',
            'kind': 'box',
            'description': 'Big box',
            'estimateCents': 9000,
          },
        ],
        'estimate': {...base.estimate!.raw, 'forAll': false},
      });
      await open(tester, plain);
      await _tap(tester, 'piece-remove-1');
      expect(find.byKey(const Key('receive-for-all-note')), findsNothing);
      expect(price(tester, 0), '90');
    });
  });

  testWidgets('send_less refusals read in both languages', (tester) async {
    late AppLocalizations en;
    late AppLocalizations fr;
    await _pump(
      tester,
      Builder(
        builder: (c) {
          en = AppLocalizations.of(c)!;
          return const SizedBox();
        },
      ),
    );
    await _pump(
      tester,
      Builder(
        builder: (c) {
          fr = AppLocalizations.of(c)!;
          return const SizedBox();
        },
      ),
      locale: const Locale('fr'),
    );
    expect(
      requestReasonText(en, 'price_changed'),
      'The price changed. Look at the new price first.',
    );
    expect(
      requestReasonText(fr, 'price_changed'),
      'Le prix a changé. Regardez d’abord le nouveau prix.',
    );
    expect(
      requestReasonText(en, 'send_less_unavailable'),
      'This list cannot be changed here. Message the business.',
    );
    expect(
      requestReasonText(en, 'nothing_changed'),
      'Nothing was taken off the list.',
    );
    expect(
      requestReasonText(fr, 'nothing_changed'),
      'Rien n’a été retiré de la liste.',
    );
  });
}
