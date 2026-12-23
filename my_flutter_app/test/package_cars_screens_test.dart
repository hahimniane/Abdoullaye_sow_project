import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/data/car_catalog.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// One door in the app (docs/ONE_DOOR.md): a car is a piece of "Send a
/// package". The form's Car group, the comparison with businesses that do and
/// do not take cars, the single-business block, the payloads, and what a
/// business sees. Firebase is the fake service; the car list is the app's own
/// catalog.

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

Map<String, Object?> _option(
  String id,
  String name, {
  bool? takesCars,
  int barrel = 10000,
}) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': barrel,
  'bringIn': {
    'available': true,
    'locations': [
      {
        'id': 'loc1',
        'label': 'Bronx shop',
        'address': '1 Main St, Bronx',
        'hours': RequestWeekHours.standard().toMap(),
      },
    ],
  },
  'collect': {'available': false},
  'routes': {'sea': null, 'air': null},
  'takesCars': ?takesCars,
};

RequestOptions _response(
  List<Map<String, Object?>> options, {
  bool ask = false,
}) => RequestOptions.fromResponse({'options': options, 'askEnabled': ask});

final _cars = _option('yes', 'Cars Ltd', takesCars: true, barrel: 12000);
final _noCars = _option('no', 'Packages Only', takesCars: false, barrel: 9000);

PackageRequestFormScreen _form(
  FakePackageRequests fake, {
  bool startWithCar = false,
}) => PackageRequestFormScreen(
  service: fake,
  customer: _customer,
  startWithCar: startWithCar,
  clock: () => DateTime.utc(2026, 10, 22, 16),
  photoPicker: (_) async =>
      PickedRequestPhoto(Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3])),
  addressSuggestions: (_) async => const [],
);

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  double width = 430,
}) async {
  tester.view.physicalSize = Size(width, 7000);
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
  // Sea or Air is always asked (docs/SHIP_MODE_CHOICE.md): one tap.
  final sea = find.byKey(const Key('request-mode:sea'));
  if (sea.evaluate().isNotEmpty) {
    await tester.tap(sea);
    await tester.pumpAndSettle();
  }
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await reachRequestPart(tester, finder);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _type(WidgetTester tester, String key, String text) async {
  await reachRequestPart(tester, find.byKey(Key(key)));
  final field = find.descendant(
    of: find.byKey(Key(key)),
    matching: find.byType(TextField),
  );
  final target = field.evaluate().isEmpty ? find.byKey(Key(key)) : field.first;
  await tester.ensureVisible(target);
  await tester.enterText(target, text);
  await tester.pumpAndSettle();
}

Future<void> _pickDrop(WidgetTester tester, Key key, String text) async {
  final finder = find.byKey(key);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
  await tester.tap(find.text(text).last);
  await tester.pumpAndSettle();
}

/// Picks the first make, its first model and its latest year in car [i].
Future<String> _pickCar(WidgetTester tester, int i) async {
  final catalog = CarCatalog.instance;
  final make = catalog.getMakes().first;
  final model = catalog.getModels(make).first;
  final year = catalog.getYears(make, model).first;
  await _pickDrop(tester, ValueKey('request-car-make:$i:'), make);
  await _pickDrop(tester, ValueKey('request-car-model:$i:$make:'), model);
  await _pickDrop(tester, ValueKey('request-car-year:$i:$make:$model:'), year);
  // A car needs a photo before it can be sent.
  await _tap(tester, 'request-car-photo:$i');
  await tester.tap(find.text('Choose from photos'));
  await tester.pumpAndSettle();
  return '$year $make $model';
}

Future<void> _addBarrel(WidgetTester tester) =>
    _tap(tester, 'request-barrels:plus');

double _top(WidgetTester tester, String id) =>
    tester.getTopLeft(find.byKey(ValueKey('request-business:$id'))).dy;

Future<void> _pickDay(WidgetTester tester, String key, String day) async {
  await _tap(tester, key);
  await tester.tap(find.text(day));
  await tester.pumpAndSettle();
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();
}

PackageRequest _carRequest() => PackageRequest.fromMap('r1', {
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
  'pieces': [
    {'id': 'p1', 'kind': 'barrel', 'estimateCents': 12000},
    {
      'id': 'p2',
      'kind': 'car',
      'description': '2015 Toyota Camry',
      'car': {
        'year': 2015,
        'make': 'Toyota',
        'model': 'Camry',
        'runs': false,
        'vin': '1HGCM82633A004352',
        'transport': 'open',
      },
    },
  ],
  'status': 'new',
  'history': [
    {
      'atMs': DateTime.utc(2026, 10, 22, 15).millisecondsSinceEpoch,
      'action': 'submitted',
      'byName': 'Fatou Diallo',
    },
  ],
  'createdAt': DateTime.utc(2026, 10, 22, 15),
});

void main() {
  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
  });

  Future<void> loadCars(WidgetTester tester) async {
    await tester.runAsync(() => CarCatalog.instance.load());
  }

  group('the Car group', () {
    testWidgets('is hidden when no business takes cars', (tester) async {
      await loadCars(tester);
      final fake = FakePackageRequests()..options = _response([_noCars]);
      await _pump(tester, _form(fake));
      expect(find.byKey(const Key('request-add-car')), findsNothing);
      expect(find.byKey(const Key('request-car-tile')), findsNothing);
      expect(find.byKey(const Key('request-cars-hint')), findsNothing);
      // One question per screen (1.0.51): the items screen asks the question.
      expect(find.text('What are you sending?'), findsOneWidget);
    });

    testWidgets('shows when one does, and the form says so', (tester) async {
      await loadCars(tester);
      final fake = FakePackageRequests()..options = _response([_noCars, _cars]);
      await _pump(tester, _form(fake));
      // A Car picture among the others; its words once a car is picked.
      expect(find.byKey(const Key('request-car-tile')), findsOneWidget);
      expect(
        find.descendant(
          of: find.byKey(const Key('request-car-tile')),
          matching: find.text('Car'),
        ),
        findsOneWidget,
      );
      await _tap(tester, 'request-add-car');
      expect(
        find.text(
          'Price on request. You get the business’s price here in the app. '
          'You can add up to 3 cars, with your barrels and boxes.',
        ),
        findsOneWidget,
      );
    });

    testWidgets('a missing takesCars reads as no', (tester) async {
      await loadCars(tester);
      final fake = FakePackageRequests()
        ..options = _response([_option('x', 'Old Server')]);
      await _pump(tester, _form(fake));
      expect(find.byKey(const Key('request-add-car')), findsNothing);
    });

    testWidgets('add a car: pickers, VIN check, up to 3', (tester) async {
      await loadCars(tester);
      final fake = FakePackageRequests()..options = _response([_cars]);
      await _pump(tester, _form(fake));
      await _tap(tester, 'request-add-car');
      expect(find.byKey(const Key('request-car:0')), findsOneWidget);
      expect(find.byKey(const Key('request-cars:qty')), findsOneWidget);
      final name = await _pickCar(tester, 0);
      expect(find.text(name), findsWidgets);

      expect(find.text('Does it run and drive?'), findsOneWidget);
      expect(find.text('Yes, it drives'), findsOneWidget);
      expect(find.text('No, it does not drive'), findsOneWidget);
      expect(find.text('Transport (optional)'), findsOneWidget);

      await _type(tester, 'request-car-vin:0', 'abc');
      expect(
        find.text('A VIN has 17 letters and digits (no I, O or Q).'),
        findsOneWidget,
      );
      await _type(tester, 'request-car-vin:0', '1hgcm82633a004352');
      expect(
        find.text('A VIN has 17 letters and digits (no I, O or Q).'),
        findsNothing,
      );
      // Typed in capitals.
      expect(find.text('1HGCM82633A004352'), findsOneWidget);

      await _tap(tester, 'request-cars:plus');
      await _tap(tester, 'request-cars:plus');
      expect(find.byKey(const Key('request-car:2')), findsOneWidget);
      bool plusOn() =>
          tester
              .widget<InkWell>(find.byKey(const Key('request-cars:plus')))
              .onTap !=
          null;
      expect(
        plusOn(),
        isFalse,
        reason: 'three cars is the most a request holds',
      );
      // Removing one lets another in.
      await _tap(tester, 'request-remove-car:2');
      expect(find.byKey(const Key('request-car:2')), findsNothing);
      expect(plusOn(), isTrue);
    });

    testWidgets('Send a car opens with one car added', (tester) async {
      await loadCars(tester);
      final fake = FakePackageRequests()..options = _response([_noCars, _cars]);
      await _pump(tester, _form(fake, startWithCar: true));
      expect(find.byKey(const Key('request-car:0')), findsOneWidget);
      expect(find.byKey(const Key('request-car:1')), findsNothing);
    });

    testWidgets('Send a car adds nothing where nobody takes cars', (
      tester,
    ) async {
      await loadCars(tester);
      final fake = FakePackageRequests()..options = _response([_noCars]);
      await _pump(tester, _form(fake, startWithCar: true));
      expect(find.byKey(const Key('request-car:0')), findsNothing);
    });

    testWidgets('French wording', (tester) async {
      await loadCars(tester);
      final fake = FakePackageRequests()..options = _response([_cars]);
      await _pump(
        tester,
        _form(fake, startWithCar: true),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.text('Qu’envoyez-vous ?'), findsOneWidget);
      expect(find.text('Voiture'), findsWidgets);
      expect(find.text('Oui, elle roule'), findsOneWidget);
      expect(find.text('Non, elle ne roule pas'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('comparing businesses with a car', () {
    Future<FakePackageRequests> toCompare(
      WidgetTester tester, {
      bool barrel = true,
      bool ask = false,
      List<Map<String, Object?>>? options,
    }) async {
      await loadCars(tester);
      final fake = FakePackageRequests()
        ..options = _response(options ?? [_noCars, _cars], ask: ask);
      await _pump(tester, _form(fake));
      if (barrel) await _addBarrel(tester);
      await _tap(tester, 'request-add-car');
      await _pickCar(tester, 0);
      await _tap(tester, 'request-bring-in');
      return fake;
    }

    testWidgets(
      'a business without cars says so, is priced on the rest, and is last',
      (tester) async {
        await toCompare(tester);
        expect(
          find.byKey(const ValueKey('request-business:yes')),
          findsOneWidget,
        );
        expect(
          find.byKey(const ValueKey('request-business:no')),
          findsOneWidget,
        );
        // Packages Only is cheaper for the barrel ($90) but comes after the
        // business that takes the whole basket.
        expect(_top(tester, 'yes'), lessThan(_top(tester, 'no')));
        expect(find.text("Doesn't ship cars — packages only"), findsOneWidget);
        expect(
          tester
              .widget<Text>(find.byKey(const Key('request-row-total:no')))
              .data,
          r'$90.00',
        );
        final yes = tester
            .widget<Text>(find.byKey(const Key('request-row-total:yes')))
            .data!;
        expect(yes, contains(r'Barrel $120.00'));
        expect(yes, contains('The business will send a price for'));
      },
    );

    testWidgets('a car alone shows "Price on request"', (tester) async {
      await toCompare(tester, barrel: false, options: [_cars, _noCars]);
      // Cars only: Packages Only is not offered, Cars Ltd is the one.
      expect(find.byKey(const ValueKey('request-business:no')), findsNothing);
      expect(
        tester
            .widget<Text>(find.byKey(const Key('request-row-total:yes')))
            .data,
        'Price on request',
      );
      // Above Send, after the day.
      await _pickDay(tester, 'request-planned-day', '24');
      await _tap(tester, 'request-window:10:00-12:00');
      await tapRequestNext(tester);
      expect(
        find.text('The business sends you its price for the car first.'),
        findsOneWidget,
      );
    });

    testWidgets('one business without cars is blocked until the car goes', (
      tester,
    ) async {
      await toCompare(tester);
      expect(find.byKey(const Key('request-car-blocked')), findsNothing);
      await _tap(tester, 'request-business:no');
      expect(find.byKey(const Key('request-car-blocked')), findsOneWidget);
      expect(
        find.text(
          'This business does not ship cars. Remove the car or choose '
          'another business.',
        ),
        findsOneWidget,
      );
      // Blocked: Next waits until the car goes (1.0.52).
      expect(requestButtonEnabled('request-compare-next'), isFalse);
      await _tap(tester, 'request-remove-cars');
      expect(find.byKey(const Key('request-car-blocked')), findsNothing);
      expect(requestButtonEnabled('request-compare-next'), isTrue);
      expect(find.byKey(const Key('request-car:0')), findsNothing);
      // The barrel stays and now both businesses price it.
      expect(find.byKey(const ValueKey('request-business:no')), findsOneWidget);
    });

    testWidgets('choosing the business that takes cars is not blocked', (
      tester,
    ) async {
      await toCompare(tester);
      await _tap(tester, 'request-business:yes');
      expect(find.byKey(const Key('request-car-blocked')), findsNothing);
    });

    testWidgets('the request holds the car exactly as the contract says', (
      tester,
    ) async {
      final fake = await toCompare(tester);
      await _tap(tester, 'request-business:yes');
      final name = await _pickCarName();
      await _tap(tester, 'request-car-runs-no:0');
      await _type(tester, 'request-car-vin:0', '1hgcm82633a004352');
      await _pickDrop(
        tester,
        const ValueKey('request-car-transport:0:'),
        'Enclosed transport',
      );
      await _pickDay(tester, 'request-planned-day', '24');
      await _tap(tester, 'request-window:10:00-12:00');
      await _type(tester, 'request-receiver-name', 'Mariama Bah');
      await _type(tester, 'request-receiver-phone', '621234567');
      // The review lists the car.
      expect(find.byKey(const Key('request-cars-list')), findsOneWidget);
      expect(
        find.text(
          '$name · Runs: No · VIN 1HGCM82633A004352 · Enclosed transport',
        ),
        findsWidgets,
      );
      await _tap(tester, 'request-send');
      final sent = fake.of('submitPackageRequest').single;
      final catalog = CarCatalog.instance;
      final make = catalog.getMakes().first;
      final model = catalog.getModels(make).first;
      final year = int.parse(catalog.getYears(make, model).first);
      expect(sent['businessId'], 'yes');
      expect(sent['pieces'], [
        {'kind': 'barrel'},
        {
          'kind': 'car',
          'car': {
            'year': year,
            'make': make,
            'model': model,
            'runs': false,
            'vin': '1HGCM82633A004352',
            'transport': 'enclosed',
          },
          // The car's photo, uploaded into the business's folder.
          'photoPaths': [startsWith('packageRequestPhotos/yes/')],
        },
      ]);
      expect(fake.of('uploadPhoto').single, {
        'businessId': 'yes',
        'type': 'image/jpeg',
      });
      expect(find.byKey(const Key('request-sent-title')), findsOneWidget);
      expect(find.byKey(const Key('request-cars-list')), findsOneWidget);
    });

    testWidgets('an incomplete car is flagged, nothing is sent', (
      tester,
    ) async {
      await loadCars(tester);
      final fake = FakePackageRequests()..options = _response([_cars]);
      await _pump(tester, _form(fake));
      await _tap(tester, 'request-add-car');
      // Next stops on the items screen: the car is flagged there, never at
      // Send (simulator 12/23).
      await tapRequestNext(tester);
      expect(find.byKey(const Key('request-bring-in')), findsNothing);
      expect(fake.of('submitPackageRequest'), isEmpty);
      expect(find.text('Choose the make.'), findsOneWidget);
    });

    testWidgets('a car with no photo is flagged; with one it is sent', (
      tester,
    ) async {
      await loadCars(tester);
      final fake = FakePackageRequests()..options = _response([_cars]);
      await _pump(tester, _form(fake));
      await _tap(tester, 'request-add-car');
      // Make, model and year, but no photo.
      final catalog = CarCatalog.instance;
      final make = catalog.getMakes().first;
      final model = catalog.getModels(make).first;
      final year = catalog.getYears(make, model).first;
      await _pickDrop(tester, const ValueKey('request-car-make:0:'), make);
      await _pickDrop(tester, ValueKey('request-car-model:0:$make:'), model);
      await _pickDrop(
        tester,
        ValueKey('request-car-year:0:$make:$model:'),
        year,
      );
      expect(find.text('Photo of the car'), findsOneWidget);
      expect(
        find.text(
          'One photo is needed, up to 5. A picture from the seller works '
          'too. Only the business sees them.',
        ),
        findsOneWidget,
      );
      // Next stays on the items screen: the photo is asked for there.
      await tapRequestNext(tester);
      expect(find.byKey(const Key('request-bring-in')), findsNothing);
      expect(fake.of('submitPackageRequest'), isEmpty);
      expect(fake.of('uploadPhoto'), isEmpty);
      expect(
        find.byKey(const Key('request-car-photo-error:0')),
        findsOneWidget,
      );
      expect(find.text('Add a photo of the car.'), findsOneWidget);

      await _tap(tester, 'request-car-photo:0');
      await tester.tap(find.text('Choose from photos'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('request-car-photo-error:0')), findsNothing);
      await _tap(tester, 'request-bring-in');
      await _pickDay(tester, 'request-planned-day', '24');
      await _tap(tester, 'request-window:10:00-12:00');
      await _type(tester, 'request-receiver-name', 'Mariama Bah');
      await _type(tester, 'request-receiver-phone', '621234567');
      await _tap(tester, 'request-send');
      expect(fake.of('uploadPhoto').single, {
        'businessId': 'yes',
        'type': 'image/jpeg',
      });
      final piece =
          (fake.of('submitPackageRequest').single['pieces'] as List).single
              as Map;
      expect(piece['kind'], 'car');
      expect(piece['photoPaths'], hasLength(1));
    });

    testWidgets('an ask leaves the car out of the businesses without cars', (
      tester,
    ) async {
      final second = _option('yes2', 'Cars Two', takesCars: true);
      final fake = await toCompare(
        tester,
        ask: true,
        options: [_cars, _noCars, second],
      );
      // Several asked: no day, straight on to the people.
      await tapRequestNext(tester);
      expect(find.byKey(const Key('ask-send')), findsOneWidget);
      expect(
        find.textContaining(
          RegExp(r'^The car goes only to Cars (Ltd|Two) and Cars (Ltd|Two)\.$'),
        ),
        findsOneWidget,
      );
      expect(find.textContaining('Packages Only and'), findsNothing);
      await _type(tester, 'request-receiver-name', 'Mariama Bah');
      await _type(tester, 'request-receiver-phone', '621234567');
      await _tap(tester, 'ask-send');
      final sent = fake.of('submitPackageRequest').single;
      expect(sent['ask'], isTrue);
      final by = sent['piecesByBusiness'] as Map;
      List<Object?> kinds(String id) => [
        for (final p in by[id] as List) (p as Map)['kind'],
      ];
      expect(kinds('yes'), ['barrel', 'car']);
      expect(kinds('yes2'), ['barrel', 'car']);
      expect(kinds('no'), ['barrel']);
    });
  });

  group('what a business sees', () {
    testWidgets('the estimate shows the car and that it needs a price', (
      tester,
    ) async {
      final fake = FakePackageRequests();
      final request = _carRequest();
      fake.initialDocs[request.id] = request;
      await _pump(
        tester,
        PackageEstimateScreen(
          businessId: 'b1',
          requestId: request.id,
          service: fake,
          myUid: 'me',
          nowMs: () => DateTime.utc(2026, 10, 22, 16).millisecondsSinceEpoch,
          onCall: (_) async {},
        ),
      );
      expect(find.text('2015 Toyota Camry'), findsOneWidget);
      expect(
        tester.widget<Text>(find.byKey(const Key('estimate-car:p2'))).data,
        'Runs: No · VIN 1HGCM82633A004352 · Open transport',
      );
      expect(find.byKey(const Key('estimate-needs-price:p2')), findsOneWidget);
      expect(find.byKey(const Key('estimate-price:p2')), findsOneWidget);
    });
  });
}

Future<String> _pickCarName() async {
  final catalog = CarCatalog.instance;
  final make = catalog.getMakes().first;
  final model = catalog.getModels(make).first;
  return '${catalog.getYears(make, model).first} $make $model';
}
