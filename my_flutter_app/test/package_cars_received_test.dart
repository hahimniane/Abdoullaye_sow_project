import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_detail_screen.dart';
import 'package:my_flutter_app/screens/receive_request_sheet.dart';
import 'package:my_flutter_app/services/lot_ledger.dart' show LotStaff;
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';

/// Received makes real car lines (docs/ONE_DOOR.md section 5): a Cars section
/// (VIN + price per car), the pieces editor hidden for a cars-only request,
/// the payload the server takes, every tracking code afterwards, and the
/// refusals it names.

Map<String, dynamic> _car(String id, String model, String vin) => {
  'id': id,
  'kind': 'car',
  'description': '2015 Toyota $model',
  'car': {
    'year': 2015,
    'make': 'Toyota',
    'model': model,
    'runs': true,
    'vin': vin,
  },
};

PackageRequest _request(
  List<Map<String, dynamic>> pieces, {
  Map<String, dynamic> extra = const {},
}) => PackageRequest.fromMap('r1', {
  'businessId': 'b1',
  'businessName': 'Cars Ltd',
  'code': 'R-CARAAAA',
  'token': 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
  'handoff': 'bring_in',
  'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
  'plannedDate': '2026-10-24',
  'sender': {'name': 'Fatou Diallo', 'phoneE164': '+19175551234', 'uid': 'u1'},
  'receiver': {'name': 'Mariama Bah', 'phoneE164': '+224621234567'},
  'destinationCountryId': 'guinea',
  'destinationCountryName': 'Guinea',
  'pieces': pieces,
  'status': 'confirmed',
  ...extra,
});

final _barrel = {'id': 'p1', 'kind': 'barrel', 'estimateCents': 12000};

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
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _type(WidgetTester tester, String key, String text) async {
  final finder = find.byKey(Key(key));
  await tester.ensureVisible(finder);
  await tester.enterText(finder, text);
  await tester.pumpAndSettle();
}

void main() {
  group('the Received cars (pure)', () {
    test('a car is not in the pieces editor, it has its own draft', () {
      final request = _request([
        _barrel,
        _car('p2', 'Camry', '1HGCM82633A004352'),
      ]);
      expect([for (final p in receivePrefillPieces(request)) p.id], ['p1']);
      final cars = receiveCarDraftsFrom(request);
      expect(cars.single.id, 'p2');
      expect(cars.single.name, '2015 Toyota Camry');
      // The customer's VIN prefills; no estimate, no price.
      expect(cars.single.vin, '1HGCM82633A004352');
      expect(cars.single.price, '');
    });

    test('a car needs a VIN of 6 to 17 characters and a price over \$0', () {
      const ok = ReceiveCarDraft(
        id: 'a',
        name: 'A',
        vin: 'ABC123',
        price: '900',
      );
      expect(receiveCarProblems([ok]), isEmpty);
      expect(
        receiveCarProblems([ok.copyWith(vin: 'ABC12')]),
        ['vin_required'],
      );
      expect(
        receiveCarProblems([ok.copyWith(vin: '12345678901234567')]),
        isEmpty,
      );
      expect(receiveCarProblems([ok.copyWith(price: '')]), ['price_required']);
      expect(receiveCarProblems([ok.copyWith(price: '0')]), ['price_required']);
      // Two cars of one request with one VIN.
      expect(
        receiveCarProblems([
          ok,
          const ReceiveCarDraft(
            id: 'b',
            name: 'B',
            vin: 'abc123',
            price: '500',
          ),
        ]),
        ['vin_duplicate'],
      );
    });

    test('checkReceive sends the package pieces, then each car', () {
      final check = checkReceive(
        [
          {
            'id': 'p1',
            'kind': 'barrel',
            'description': '',
            'priceCents': 12000,
          },
        ],
        cars: const [
          ReceiveCarDraft(
            id: 'p2',
            name: 'A',
            vin: ' 1hgcm82633a004352',
            price: '2500.50',
          ),
        ],
      );
      expect(check.reasons, isEmpty);
      expect(check.totalCents, 12000 + 250050);
      expect(check.payloadPieces.map((p) => p['id']), ['p1', 'p2']);
      expect(check.payloadPieces.last, {
        'id': 'p2',
        'kind': 'car',
        'vin': '1HGCM82633A004352',
        'priceCents': 250050,
      });
    });

    test('a cars-only request has no package line to check', () {
      final check = checkReceive(
        const [],
        cars: const [
          ReceiveCarDraft(id: 'p1', name: 'A', vin: 'ABC123', price: '800'),
        ],
      );
      expect(check.reasons, isEmpty);
      expect(check.pieces, isEmpty);
      expect(check.totalCents, 80000);
      final missing = checkReceive(
        const [],
        cars: const [ReceiveCarDraft(id: 'p1', name: 'A')],
      );
      expect(missing.reasons, ['vin_required', 'price_required']);
    });

    test('a collect fee on a cars-only request is inside the total', () {
      final check = checkReceive(
        const [],
        pickupFeeCents: 2000,
        cars: const [
          ReceiveCarDraft(id: 'p1', name: 'A', vin: 'ABC123', price: '800'),
        ],
      );
      expect(check.totalCents, 82000);
    });

    test('the payload holds the pieces then the cars', () {
      final check = checkReceive(
        const [],
        cars: const [
          ReceiveCarDraft(id: 'p1', name: 'A', vin: 'ABC123', price: '800'),
        ],
      );
      final payload = receivePayload(
        businessId: 'b1',
        requestId: 'r1',
        check: check,
      );
      expect(payload['pieces'], [
        {'id': 'p1', 'kind': 'car', 'vin': 'ABC123', 'priceCents': 80000},
      ]);
    });

    test('the answer names every line; an older server names one', () {
      final many = RequestReceived.fromResponse({
        'lineId': 'l1',
        'trackingCode': 'CL-PKG',
        'lines': [
          {
            'lineId': 'l1',
            'trackingCode': 'CL-PKG',
            'kind': 'package',
            'label': '1 barrel',
            'pieceIds': ['p1'],
          },
          {
            'lineId': 'l2',
            'trackingCode': 'CL-CAR',
            'kind': 'car',
            'label': '2015 Toyota Camry',
            'pieceIds': ['p2'],
          },
        ],
      });
      expect(many.trackingCodes, ['CL-PKG', 'CL-CAR']);
      expect(many.lines.last.isCar, isTrue);
      final old = RequestReceived.fromResponse({
        'lineId': 'l1',
        'trackingCode': 'CL-OLD',
      });
      expect(old.trackingCodes, ['CL-OLD']);
      expect(old.lines, isEmpty);
    });

    test('a stub per line for the labels', () {
      final result = RequestReceived.fromResponse({
        'lineId': 'l1',
        'trackingCode': 'CL-PKG',
        'lines': [
          {'lineId': 'l1', 'trackingCode': 'CL-PKG', 'kind': 'package'},
          {
            'lineId': 'l2',
            'trackingCode': 'CL-CAR',
            'kind': 'car',
            'label': '2015 Toyota Camry',
          },
        ],
      });
      final stubs = receivedLineStubs(
        result,
        packagePieces: [
          {'id': 'p1', 'kind': 'barrel', 'description': '', 'priceCents': 1},
        ],
      );
      expect(stubs.map((s) => s.trackingCode), ['CL-PKG', 'CL-CAR']);
      expect(stubs.last.fields['kind'], 'car');
      expect(stubs.last.fields['carModel'], '2015 Toyota Camry');
      expect(stubs.first.fields['kind'], isNot('car'));
      // One line from an older server: the single stub as before.
      final single = receivedLineStubs(
        RequestReceived.fromResponse({'lineId': 'l9', 'trackingCode': 'CL-9'}),
        packagePieces: const [],
      );
      expect(single.single.lineId, 'l9');
      expect(single.single.isCar, isFalse);
    });

    test('the request carries its lines from either side', () {
      final customer = _request(
        [_barrel],
        extra: {
          'lines': [
            {'trackingCode': 'CL-A', 'kind': 'package', 'label': 'x'},
            {'trackingCode': 'CL-B', 'kind': 'car', 'label': 'y'},
          ],
        },
      );
      expect(customer.trackingCodes, ['CL-A', 'CL-B']);
      final business = _request(
        [_barrel],
        extra: {
          'receivedLines': [
            {'lineId': 'l', 'trackingCode': 'CL-C', 'kind': 'car'},
          ],
        },
      );
      expect(business.trackingCodes, ['CL-C']);
      final old = _request([_barrel], extra: {'trackingCode': 'CL-D'});
      expect(old.trackingCodes, ['CL-D']);
    });

    test('the refusal names the VIN', () {
      final refusal = parseRequestRefusal('failed-precondition', {
        'reason': 'vin_already_loaded',
        'pieceId': 'p2',
        'vin': '1HGCM82633A004352',
      });
      expect(refusal.vin, '1HGCM82633A004352');
    });
  });

  group('the Received sheet', () {
    const staff = [LotStaff(id: 's1', name: 'Awa Camara')];

    Future<({FakePackageRequests fake, List<RequestReceived?> results})> open(
      WidgetTester tester,
      PackageRequest request, {
      Locale locale = const Locale('en'),
      double width = 430,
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

    testWidgets('a mixed request: Cars section, VIN prefilled, payload', (
      tester,
    ) async {
      final opened = await open(
        tester,
        _request([_barrel, _car('p2', 'Camry', '1HGCM82633A004352')]),
      );
      expect(find.byKey(const Key('receive-cars-title')), findsOneWidget);
      expect(find.text('2015 Toyota Camry'), findsOneWidget);
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('receive-car-vin:p2')))
            .controller!
            .text,
        '1HGCM82633A004352',
      );
      // The barrel is in the pieces editor; the car is not.
      expect(find.byKey(const Key('pieces-editor')), findsOneWidget);
      // The car has no price yet: nothing is sent.
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest'), isEmpty);
      expect(find.text('Enter a price for every piece.'), findsWidgets);
      await _type(tester, 'receive-car-price:p2', '2500');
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
          'kind': 'car',
          'vin': '1HGCM82633A004352',
          'priceCents': 250000,
        },
      ]);
    });

    testWidgets('a missing VIN is refused on the phone, nothing is sent', (
      tester,
    ) async {
      final opened = await open(
        tester,
        _request([_car('p2', 'Camry', '')]),
      );
      await _type(tester, 'receive-car-price:p2', '2500');
      await _type(tester, 'receive-car-vin:p2', 'ab12');
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest'), isEmpty);
      expect(find.text('Enter the VIN of each car.'), findsWidgets);
      await _type(tester, 'receive-car-vin:p2', 'ab1234');
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest').single['pieces'], [
        {'id': 'p2', 'kind': 'car', 'vin': 'AB1234', 'priceCents': 250000},
      ]);
    });

    testWidgets('the VIN error wraps instead of being cut with an ellipsis', (
      tester,
    ) async {
      await open(
        tester,
        _request([_car('p2', 'Camry', '')]),
        locale: const Locale('fr'),
      );
      final field = tester.widget<TextField>(
        find.byKey(const Key('receive-car-vin:p2')),
      );
      expect(field.decoration!.errorMaxLines, greaterThanOrEqualTo(3));
    });

    testWidgets('a cars-only request hides the pieces editor', (tester) async {
      await open(
        tester,
        _request([
          _car('p1', 'Camry', 'ABC123'),
          _car('p2', 'Corolla', 'ABC124'),
        ]),
      );
      expect(find.byKey(const Key('pieces-editor')), findsNothing);
      expect(find.byKey(const Key('receive-car-vin:p1')), findsOneWidget);
      expect(find.byKey(const Key('receive-car-vin:p2')), findsOneWidget);
    });

    testWidgets('two cars with one VIN: vin_duplicate', (tester) async {
      final opened = await open(
        tester,
        _request([
          _car('p1', 'Camry', 'ABC123'),
          _car('p2', 'Corolla', 'ABC123'),
        ]),
      );
      await _type(tester, 'receive-car-price:p1', '100');
      await _type(tester, 'receive-car-price:p2', '100');
      await _tap(tester, 'receive-save');
      expect(opened.fake.of('receivePackageRequest'), isEmpty);
      expect(find.text('Two of the cars have the same VIN.'), findsWidgets);
    });

    testWidgets('the server refuses a VIN already loaded: it names it', (
      tester,
    ) async {
      final opened = await open(
        tester,
        _request([_car('p1', 'Camry', 'ABC123')]),
      );
      opened.fake.refuse['receivePackageRequest'] =
          FakePackageRequests.failure('failed-precondition', {
            'reason': 'vin_already_loaded',
            'pieceId': 'p1',
            'vin': 'ABC123',
          });
      await _type(tester, 'receive-car-price:p1', '100');
      await _tap(tester, 'receive-save');
      expect(
        find.text(
          'The VIN ABC123 is already waiting or on a container. Check the '
          'VIN, or leave the car out if it did not come.',
        ),
        findsOneWidget,
      );
    });

    testWidgets('request_changed says to open it again', (tester) async {
      final opened = await open(
        tester,
        _request([_car('p1', 'Camry', 'ABC123')]),
      );
      opened.fake.refuse['receivePackageRequest'] =
          FakePackageRequests.failure('failed-precondition', {
            'reason': 'request_changed',
          });
      await _type(tester, 'receive-car-price:p1', '100');
      await _tap(tester, 'receive-save');
      expect(
        find.text('The request changed while you were receiving it. Open it again.'),
        findsOneWidget,
      );
    });

    testWidgets('the answer\'s lines come back to the caller', (tester) async {
      final opened = await open(
        tester,
        _request([_barrel, _car('p2', 'Camry', 'ABC123')]),
      );
      opened.fake.received = RequestReceived.fromResponse({
        'lineId': 'l1',
        'trackingCode': 'CL-PKG',
        'lines': [
          {'lineId': 'l1', 'trackingCode': 'CL-PKG', 'kind': 'package'},
          {'lineId': 'l2', 'trackingCode': 'CL-CAR', 'kind': 'car'},
        ],
      });
      await _type(tester, 'receive-car-price:p2', '100');
      await _tap(tester, 'receive-save');
      expect(opened.results.single?.trackingCodes, ['CL-PKG', 'CL-CAR']);
    });

    testWidgets('French wording', (tester) async {
      await open(
        tester,
        _request([_car('p1', 'Camry', '')]),
        locale: const Locale('fr'),
        width: 320,
      );
      await _tap(tester, 'receive-save');
      expect(find.text('Voitures'), findsOneWidget);
      expect(find.text('Saisissez le NIV de chaque voiture.'), findsWidgets);
      expect(tester.takeException(), isNull);
    });
  });

  group('the customer sees every code', () {
    Future<List<String>> open(
      WidgetTester tester,
      PackageRequest request,
    ) async {
      final tracked = <String>[];
      final fake = FakePackageRequests()..byToken = request;
      await _pump(
        tester,
        PackageRequestDetailScreen(
          token: 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
          service: fake,
          onTrack: (_, code) => tracked.add(code),
          onCall: (_) async {},
        ),
      );
      return tracked;
    }

    PackageRequest received(Map<String, dynamic> extra) => PackageRequest.fromMap(
      'r1',
      {
        'id': 'r1',
        'code': 'R-K7M4P',
        'status': 'received',
        'handoff': 'bring_in',
        'business': {'id': 'b1', 'name': 'Cars Ltd', 'phone': '+17185550000'},
        'destination': {'id': 'guinea', 'name': 'Guinea'},
        'pieces': [
          {'id': 'p1', 'kind': 'barrel'},
        ],
        ...extra,
      },
    );

    testWidgets('each line has its code and its Track button', (tester) async {
      final tracked = await open(
        tester,
        received({
          'trackingCode': 'CL-PKG',
          'lines': [
            {'trackingCode': 'CL-PKG', 'kind': 'package', 'label': '1 barrel'},
            {
              'trackingCode': 'CL-CAR',
              'kind': 'car',
              'label': '2015 Toyota Camry',
            },
          ],
        }),
      );
      expect(find.text('Tracking codes CL-PKG, CL-CAR'), findsOneWidget);
      await _tap(tester, 'request-track:CL-CAR');
      expect(tracked, ['CL-CAR']);
    });

    testWidgets('one code, as before', (tester) async {
      final tracked = await open(tester, received({'trackingCode': 'CL-ONE'}));
      expect(find.text('Tracking code CL-ONE'), findsOneWidget);
      await _tap(tester, 'request-track');
      expect(tracked, ['CL-ONE']);
    });
  });
}
