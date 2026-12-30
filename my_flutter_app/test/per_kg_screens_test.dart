import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_ask_screen.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_per_kg.dart';
import 'package:my_flutter_app/services/package_request_service.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/estimate_steps.dart';

/// docs/PRICE_PER_KG.md in the app: the business prices R-3DXQF per kg
/// with a price for the phone and one for the tablet, and the customer
/// reads each line - in English and on a narrow French phone.

final _nowMs = DateTime.utc(2026, 12, 21, 17).millisecondsSinceEpoch;

PackageRequest _r3dxqf([Map<String, dynamic> extra = const {}]) =>
    PackageRequest.fromMap('r1', {
      'businessId': 'b1',
      'code': 'R-3DXQF',
      'status': 'new',
      'shipMode': 'air',
      'handoff': 'bring_in',
      'sender': {'name': 'Aissatou Bah', 'phoneE164': '+19175550000'},
      'receiver': {'name': 'Mamadou Bah', 'phoneE164': '+224621000000'},
      'destinationCountryId': 'guinea',
      'destinationCountryName': 'Guinea',
      'pieces': [
        {
          'id': 'p1',
          'kind': 'bag',
          'inside': {
            'electronics': [
              {
                'id': 'phone',
                'quantity': 1,
                'paidCents': 130000,
                'model': 'iPhone 18 Pro Max',
                'condition': 'new',
              },
              {
                'id': 'tablet',
                'quantity': 1,
                'paidCents': 30000,
                'model': 'Samsung',
                'condition': 'new',
              },
            ],
            'goods': ['clothes', 'shoes', 'beauty'],
            'weight': {'value': 2.2, 'unit': 'kg'},
          },
        },
      ],
      'createdAt': DateTime.fromMillisecondsSinceEpoch(_nowMs - 3600000),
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

Future<void> _type(WidgetTester tester, String key, String text) async {
  final finder = find.byKey(Key(key));
  await revealEstimatePart(tester, finder);
  await tester.ensureVisible(finder);
  await tester.enterText(finder, text);
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await revealEstimatePart(tester, finder);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<FakePackageRequests> _openEstimate(
  WidgetTester tester,
  PackageRequest request, {
  Locale locale = const Locale('en'),
  double width = 430,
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
    width: width,
  );
  return fake;
}

Map<String, Object?> _sent(FakePackageRequests fake) =>
    fake.calls.lastWhere((c) => c.$1 == 'sendPackageEstimate').$2;

void main() {
  group('the business prices it per kg', () {
    testWidgets('a price per kg and one price for each device', (tester) async {
      final fake = await _openEstimate(tester, _r3dxqf());
      expect(find.byKey(const Key('per-kg-mode')), findsOneWidget);
      expect(find.text('Price per kg'), findsWidgets);
      expect(find.text('Priced by weight'), findsOneWidget);
      // One "Price" box for the whole bag is gone.
      expect(find.byKey(const Key('estimate-price:p1')), findsNothing);
      expect(find.text('2.2 kg'), findsOneWidget);
      expect(find.text('Your price per kg'), findsOneWidget);
      expect(find.text('Price for: Phone (iPhone 18 Pro Max)'), findsOneWidget);
      expect(find.text('Price for: Tablet (Samsung)'), findsOneWidget);

      await _type(tester, 'per-kg-price', '15');
      await _type(tester, 'per-kg-device-price:p1|phone', '60');
      await _type(tester, 'per-kg-device-price:p1|tablet', '50');
      expect(find.text('Normal price (\$, optional)'), findsNWidgets(2));
      await _type(tester, 'per-kg-device-normal:p1|phone', '90');
      // "The customer reads" is under More options.
      await openMoreOptions(tester);
      expect(find.text(r'$15 per kg.'), findsOneWidget);
      expect(find.text(r'$90'), findsOneWidget);
      expect(find.text(r'2.2 kg at $15'), findsOneWidget);
      expect(find.text(r'$33'), findsOneWidget);
      expect(find.text('Phone'), findsOneWidget);
      expect(find.text(r'$60'), findsOneWidget);
      expect(find.text('Tablet'), findsOneWidget);
      expect(find.text(r'$50'), findsOneWidget);
      expect(
        tester.widget<Text>(find.byKey(const Key('per-kg-form-total'))).data,
        r'$143.00',
      );

      await _tap(tester, find.byKey(const Key('estimate-send')));
      final body = _sent(fake);
      expect(body['pieces'], isEmpty);
      expect(body['perKg'], {
        'cents': 1500,
        'devices': [
          {'pieceId': 'p1', 'id': 'phone', 'cents': 6000, 'normalCents': 9000},
          {'pieceId': 'p1', 'id': 'tablet', 'cents': 5000},
        ],
        'remember': true,
      });
      expect(tester.takeException(), isNull);
    });

    testWidgets('a normal price under the price is not sent', (tester) async {
      final fake = await _openEstimate(tester, _r3dxqf());
      await _type(tester, 'per-kg-price', '15');
      await _type(tester, 'per-kg-device-price:p1|phone', '60');
      await _type(tester, 'per-kg-device-price:p1|tablet', '50');
      await _type(tester, 'per-kg-device-normal:p1|phone', '40');
      await _tap(tester, find.byKey(const Key('estimate-send')));
      expect(fake.calls.where((c) => c.$1 == 'sendPackageEstimate'), isEmpty);
      expect(
        find.text('The normal price cannot be lower than your price.'),
        findsWidgets,
      );
    });

    testWidgets('letters never reach a money box', (tester) async {
      await _openEstimate(tester, _r3dxqf());
      await _type(tester, 'per-kg-price', r'1a5$.5.0');
      final field = tester.widget<TextField>(
        find.byKey(const Key('per-kg-price')),
      );
      expect(field.controller!.text, '15.50');
    });

    testWidgets('a device without a price is not sent', (tester) async {
      final fake = await _openEstimate(tester, _r3dxqf());
      await _type(tester, 'per-kg-price', '15');
      await _type(tester, 'per-kg-device-price:p1|phone', '60');
      await _tap(tester, find.byKey(const Key('estimate-send')));
      expect(fake.calls.where((c) => c.$1 == 'sendPackageEstimate'), isEmpty);
      expect(find.byKey(const Key('per-kg-error')), findsOneWidget);
      expect(
        find.text('Enter the price for each phone or device.'),
        findsWidgets,
      );
    });

    testWidgets('One price still sends one price for the bag', (tester) async {
      final fake = await _openEstimate(tester, _r3dxqf());
      await _tap(tester, find.text('One price'));
      expect(find.byKey(const Key('per-kg-editor')), findsNothing);
      await _type(tester, 'estimate-price:p1', '143');
      await _tap(tester, find.byKey(const Key('estimate-send')));
      final body = _sent(fake);
      expect(body['pieces'], [
        {'id': 'p1', 'cents': 14300},
      ]);
      expect(body.containsKey('perKg'), isFalse);
    });

    testWidgets('the remembered price fills the box', (tester) async {
      final fake = FakePackageRequests()
        ..grant = const RequestLockGrant(
          lock: RequestLock(uid: 'me', name: 'Me', untilMs: 1 << 50),
          version: 0,
          perKgPrice: KgPrice(
            cents: 1200,
            lower: KgLower(fromTenths: 200, cents: 1000),
          ),
        );
      fake.initialDocs['r1'] = _r3dxqf();
      await _pump(
        tester,
        PackageEstimateScreen(
          businessId: 'b1',
          requestId: 'r1',
          service: fake,
          myUid: 'me',
          nowMs: () => _nowMs,
          onCall: (_) async {},
        ),
      );
      final field = tester.widget<TextField>(
        find.byKey(const Key('per-kg-price')),
      );
      expect(field.controller!.text, '12');
      final from = tester.widget<TextField>(
        find.byKey(const Key('per-kg-lower-from')),
      );
      expect(from.controller!.text, '20');
    });

    testWidgets('French, narrow phone: nothing cut, words in French', (
      tester,
    ) async {
      await _openEstimate(
        tester,
        _r3dxqf(),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.text('Prix par kg'), findsWidgets);
      expect(find.text('Un seul prix'), findsOneWidget);
      expect(find.text('Votre prix par kg'), findsOneWidget);
      expect(
        find.text('Prix pour : Téléphone (iPhone 18 Pro Max)'),
        findsOneWidget,
      );
      expect(find.text('Prix pour : Tablette (Samsung)'), findsOneWidget);
      await _type(tester, 'per-kg-price', '15');
      await openMoreOptions(tester);
      expect(find.textContaining('par kg.'), findsWidgets);
      expect(find.textContaining('2,2 kg à'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('an old air request without inside can be priced per kg', (
      tester,
    ) async {
      await _openEstimate(
        tester,
        PackageRequest.fromMap('r2', {
          'businessId': 'b1',
          'status': 'new',
          'shipMode': 'air',
          'handoff': 'bring_in',
          'pieces': [
            {'id': 'p1', 'kind': 'box', 'description': 'Clothes'},
          ],
        }),
      );
      // A box with nothing said inside still goes on the scale.
      expect(find.byKey(const Key('per-kg-mode')), findsOneWidget);
    });

    testWidgets('by sea there is no price per kg', (tester) async {
      await _openEstimate(
        tester,
        PackageRequest.fromMap('r3', {
          'businessId': 'b1',
          'status': 'new',
          'shipMode': 'sea',
          'handoff': 'bring_in',
          'pieces': [
            {'id': 'p1', 'kind': 'box', 'description': 'Clothes'},
          ],
        }),
      );
      expect(find.byKey(const Key('per-kg-mode')), findsNothing);
      expect(find.byKey(const Key('estimate-price:p1')), findsOneWidget);
    });
  });

  group('the customer reads each line', () {
    // What getPackageRequestByToken sends with perKgAware.
    final view = {
      'version': 1,
      'totalCents': 26000,
      'pieces': [
        {'id': 'p1', 'cents': null, 'byWeight': true},
      ],
      'perKg': {
        'cents': 1500,
        'lower': null,
        'tenths': null,
        'devicesCents': 11000,
        'devices': [
          {'id': 'phone', 'quantity': 1, 'cents': 6000, 'normalCents': 9000},
          {'id': 'tablet', 'quantity': 1, 'cents': 5000},
        ],
        'weighedIds': ['p1'],
        'fixedCents': 11000,
      },
      'note': '',
    };

    Future<void> table(WidgetTester tester, Locale locale, double width) =>
        _pump(
          tester,
          Scaffold(
            body: SingleChildScrollView(
              child: RequestPriceTable(
                request: _r3dxqf({'estimate': view, 'status': 'estimate_sent'}),
                explain: true,
              ),
            ),
          ),
          locale: locale,
          width: width,
        );

    testWidgets('weight not known: the price per kg, never a fake total', (
      tester,
    ) async {
      await table(tester, const Locale('en'), 430);
      expect(find.text('By weight'), findsOneWidget);
      expect(find.text('Price'), findsOneWidget);
      expect(find.text(r'$15 per kg'), findsOneWidget);
      expect(find.text('If it is 10 kg'), findsOneWidget);
      expect(find.text(r'$260'), findsOneWidget);
      expect(find.text('If it is 25 kg'), findsOneWidget);
      expect(find.text(r'$485'), findsOneWidget);
      expect(find.text('Phone'), findsOneWidget);
      expect(find.text(r'$60'), findsOneWidget);
      // The phone's discount: its normal price crossed out before it.
      final normal = tester.widget<Text>(
        find.byKey(const Key('per-kg-device-normal:0')),
      );
      expect(normal.data, r'$90');
      expect(normal.style!.decoration, TextDecoration.lineThrough);
      expect(find.byKey(const Key('per-kg-device-normal:1')), findsNothing);
      expect(find.text('Tablet'), findsOneWidget);
      expect(find.text(r'$50'), findsOneWidget);
      expect(
        find.text(r'These totals include $110 for the devices'),
        findsOneWidget,
      );
      expect(
        find.text('The company weighs your bag, then you know the total.'),
        findsOneWidget,
      );
      expect(find.text(r'$260.00'), findsNothing);
    });

    testWidgets('weight known: the kilos, each device, the total', (
      tester,
    ) async {
      final known = {
        ...view,
        'totalCents': 14300,
        'perKg': {...view['perKg'] as Map<String, Object?>, 'tenths': 22},
      };
      await _pump(
        tester,
        Scaffold(
          body: SingleChildScrollView(
            child: RequestPriceTable(
              request: _r3dxqf({'estimate': known, 'status': 'estimate_sent'}),
              explain: true,
            ),
          ),
        ),
      );
      expect(find.text(r'2.2 kg at $15'), findsOneWidget);
      expect(find.text(r'$33'), findsOneWidget);
      expect(find.text('Total for your weight'), findsOneWidget);
      expect(find.text(r'$143'), findsOneWidget);
      expect(
        find.text('The company weighs your bag. The final price comes after.'),
        findsOneWidget,
      );
    });

    testWidgets('French, narrow phone', (tester) async {
      await table(tester, const Locale('fr'), 320);
      expect(find.text('Au poids'), findsOneWidget);
      expect(find.text('Pour 10 kg'), findsOneWidget);
      expect(find.text('Téléphone'), findsOneWidget);
      expect(find.text('Tablette'), findsOneWidget);
      expect(find.text('Même prix pour tous les poids'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('an ask offer shows its price per kg and each device', (
      tester,
    ) async {
      final offer = AskOffer.fromMap({
        'requestId': 'c1',
        'businessId': 'b1',
        'businessName': 'Keetah Wayz',
        'state': 'priced',
        'totalCents': 26000,
        'perKg': view['perKg'],
      });
      await _pump(
        tester,
        Scaffold(
          body: SingleChildScrollView(
            child: AskOfferCard(
              offer: offer,
              highlights: const AskHighlights(),
              collect: false,
              locale: 'en',
              canChoose: false,
              onChoose: () {},
              answerField: (_) => TextEditingController(),
              onAnswer: (_) {},
            ),
          ),
        ),
      );
      expect(find.text(r'$15 per kg'), findsOneWidget);
      expect(find.text(r'$260.00'), findsNothing);
      expect(find.text('Phone'), findsOneWidget);
      expect(find.text('Tablet'), findsOneWidget);
    });
  });
}
