import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/data/car_catalog.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_detail_screen.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/country_waitlist.dart';
import 'package:my_flutter_app/services/package_cars.dart';
import 'package:my_flutter_app/services/package_request_compare.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart'
    show requestReasonText;

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// Cars-only businesses (docs/ONE_DOOR.md section 9): a business that never
/// set up "Send a package" but ships cars. Shown only for a basket with a
/// car, priced and sent the cars alone, ranked after those that take
/// everything, blocked with one notice for a single pick, and a hand-over
/// the business arranges when it has no hours.

const _main = {'id': 'main', 'label': 'Main yard', 'address': '1 Yard Rd'};

Map<String, Object?> _option(
  String id,
  String name, {
  bool? takesCars,
  bool carsOnly = false,
  bool arrange = false,
  int? barrel = 10000,
}) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': barrel,
  'bringIn': {
    'available': true,
    'locations': arrange
        ? <Object?>[]
        : [
            {
              'id': 'loc1',
              'label': 'Bronx shop',
              'address': '1 Main St, Bronx',
              'hours': RequestWeekHours.standard().toMap(),
            },
          ],
    if (carsOnly) 'mainLocation': _main,
  },
  'collect': {'available': false},
  'routes': {'sea': null, 'air': null},
  'takesCars': ?takesCars,
  if (carsOnly) 'carsOnly': true,
  if (arrange) 'handoffToArrange': true,
  if (carsOnly) 'slug': '',
};

RequestOptions _response(
  List<Map<String, Object?>> options, {
  bool ask = false,
}) => RequestOptions.fromResponse({'options': options, 'askEnabled': ask});

RequestOption _opt(Map<String, Object?> map) => RequestOption.fromMap(map);

final _takesAll = _option('all', 'Takes All', takesCars: true, barrel: 12000);
final _packages = _option(
  'pkg',
  'Packages Only',
  takesCars: false,
  barrel: 9000,
);
final _carsOnly = _option(
  'co',
  'Cars Only Co',
  takesCars: true,
  carsOnly: true,
  barrel: null,
);
final _arrange = _option(
  'ar',
  'Arrange Co',
  takesCars: true,
  carsOnly: true,
  arrange: true,
  barrel: null,
);

const _camry = BasketCar(
  make: 'Toyota',
  model: 'Camry',
  year: '2015',
  photoCount: 1,
);

List<ComparisonRow> _rows(List<RequestOption> options, RequestBasket basket) =>
    comparisonRows(
      options: options,
      mode: 'sea',
      basket: basket,
      catalog: const RequestCatalog(barrel: true),
      handoff: requestHandoffBringIn,
    );

void main() {
  group('the option', () {
    test('reads carsOnly, the arranged hand-over and its main address', () {
      final option = _opt(_arrange);
      expect(option.carsOnly, isTrue);
      expect(option.handoffToArrange, isTrue);
      expect(option.slug, '');
      expect(option.barrelPriceCents, isNull);
      // No hours of its own: the main address is the one place, and the
      // option still offers a bring-in.
      expect(option.locations.single.id, 'main');
      expect(option.bringInAvailable, isTrue);
      expect(_opt(_takesAll).carsOnly, isFalse);
      expect(_opt(_takesAll).handoffToArrange, isFalse);
    });

    test('a cars-only business with a hand-over listed stays in the list', () {
      final options = _response([_carsOnly, _arrange]);
      expect(options.options.map((o) => o.businessId), ['co', 'ar']);
    });
  });

  group('the comparison', () {
    final all = _opt(_takesAll);
    final pkg = _opt(_packages);
    final only = _opt(_carsOnly);
    const barrel = RequestBasket(barrels: 1);
    const car = RequestBasket(cars: [_camry]);
    const both = RequestBasket(barrels: 1, cars: [_camry]);

    test('is shown only when the basket has a car', () {
      expect(_rows([all, only], barrel).map((r) => r.option.businessId), [
        'all',
      ]);
      expect(_rows([all, only], car).map((r) => r.option.businessId), [
        'all',
        'co',
      ]);
      expect(_rows([all, only], both).map((r) => r.option.businessId), [
        'all',
        'co',
      ]);
    });

    test('is priced the car alone and says what it leaves behind', () {
      final row = _rows([only], both).single;
      expect(row.carsOnlyBusiness, isTrue);
      expect(row.packagesLeftOut, 1);
      expect(row.hasCar, isTrue);
      expect(row.basket.pieces, hasLength(1));
      expect(_rows([only], car).single.packagesLeftOut, 0);
      expect(_rows([all], both).single.packagesLeftOut, 0);
    });

    test('ranks after a business that takes everything', () {
      final rows = _rows([only, all], both);
      final shown = arrangeRows(rows);
      expect(shown.map((r) => r.option.businessId), ['all', 'co']);
      // Also behind a business that leaves the car behind? Neither: each
      // leaves something, so the order among them is the usual one.
      final mixed = arrangeRows(_rows([only, pkg, all], both));
      expect(mixed.first.option.businessId, 'all');
    });

    test('a cars-only business is not sent the packages', () {
      const catalog = RequestCatalog(barrel: true);
      final drafts = basketDrafts(both, catalog, only, 'sea');
      expect(drafts.map((d) => d.kind), ['car']);
      final asked = basketDrafts(
        both,
        catalog,
        only,
        'sea',
        omitCarsForNonTakers: true,
      );
      expect(asked.map((d) => d.kind), ['car']);
      expect(basketDrafts(both, catalog, all, 'sea').map((d) => d.kind), [
        'barrel',
        'car',
      ]);
      expect(
        basketDrafts(
          both,
          catalog,
          pkg,
          'sea',
          omitCarsForNonTakers: true,
        ).map((d) => d.kind),
        ['barrel'],
      );
    });

    test('one pick with packages in the basket is blocked', () {
      expect(
        singleBusinessPackagesProblem(carsOnly: true, nonCarPieces: 1),
        'packages_not_offered',
      );
      expect(
        singleBusinessPackagesProblem(carsOnly: true, nonCarPieces: 0),
        '',
      );
      expect(
        singleBusinessPackagesProblem(carsOnly: false, nonCarPieces: 2),
        '',
      );
    });
  });

  group('the hand-over', () {
    final arrange = _opt(_arrange);

    RequestDraft draft({
      bool arrangeHandover = true,
      String plannedDate = '',
    }) => RequestDraft(
      businessId: 'ar',
      destinationCountryId: 'guinea',
      handoff: requestHandoffBringIn,
      locationId: 'main',
      plannedDate: plannedDate,
      arrangeHandover: arrangeHandover,
      senderName: 'Fatou Diallo',
      senderPhone: '+19175551234',
      receiverName: 'Mariama Bah',
      receiverPhone: '+224621234567',
      pieces: [RequestPieceDraft.car(_camry)],
      idempotencyKey: 'app_abcdefghijklmnopqrstuvwx',
      shipMode: 'sea',
      channel: 'app',
      foundVia: 'laawol',
    );

    test('arrangesHandover is for a bring-in to a business with no hours', () {
      expect(arrangesHandover(arrange, requestHandoffBringIn), isTrue);
      expect(arrangesHandover(arrange, requestHandoffCollect), isFalse);
      expect(arrangesHandover(_opt(_takesAll), requestHandoffBringIn), isFalse);
      expect(arrangesHandover(null, requestHandoffBringIn), isFalse);
    });

    test('no day or time is asked for', () {
      final reasons = validateRequestDraft(
        draft(),
        option: arrange,
        today: DateTime(2026, 10, 22),
        requireWindow: true,
      );
      expect(reasons, isEmpty);
      // The same draft to a business with hours still needs a day.
      expect(
        validateRequestDraft(
          draft(arrangeHandover: false),
          option: _opt(_takesAll),
          today: DateTime(2026, 10, 22),
        ),
        contains('location_invalid'),
      );
    });

    test('the payload sends the main location and no day or time', () {
      final payload = submitRequestPayload(draft());
      expect(payload['locationId'], 'main');
      expect(payload.containsKey('plannedDate'), isFalse);
      expect(payload.containsKey('plannedWindow'), isFalse);
      expect(payload['handoff'], 'bring_in');
    });

    test('a normal bring-in still sends its day', () {
      final payload = submitRequestPayload(
        draft(arrangeHandover: false, plannedDate: '2026-10-24'),
      );
      expect(payload['plannedDate'], '2026-10-24');
    });
  });

  group('the country waitlist', () {
    test('a cars-only row counts as shipping there, as on the website', () {
      // The website's needsWaitlist takes every option the server lists,
      // cars-only ones included: the country is served (for cars), and the
      // one notice tells a packages basket to choose another business.
      final options = _response([_carsOnly]);
      expect(needsWaitlist(options, 'guinea'), isFalse);
      expect(needsWaitlist(options, 'senegal'), isTrue);
    });
  });

  group('the words', () {
    testWidgets('packages_not_offered and the new refusals, EN and FR', (
      tester,
    ) async {
      for (final locale in const [Locale('en'), Locale('fr')]) {
        late AppLocalizations l10n;
        await tester.pumpWidget(
          MaterialApp(
            locale: locale,
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: Builder(
              builder: (context) {
                l10n = AppLocalizations.of(context)!;
                return const SizedBox();
              },
            ),
          ),
        );
        for (final reason in [
          'packages_not_offered',
          'vin_required',
          'vin_duplicate',
          'vin_already_loaded',
          'request_changed',
        ]) {
          expect(requestReasonText(l10n, reason), isNotNull, reason: reason);
        }
        if (locale.languageCode == 'en') {
          expect(
            requestReasonText(l10n, 'packages_not_offered'),
            'This business ships cars only. Remove the other items or choose '
            'another business.',
          );
        } else {
          expect(
            requestReasonText(l10n, 'packages_not_offered'),
            contains('voitures uniquement'),
          );
          expect(l10n.odrShipsCarsOnly, 'Expédie des voitures uniquement');
        }
      }
    });
  });

  group('the form', () {
    Future<void> loadCars(WidgetTester tester) async {
      await tester.runAsync(() => CarCatalog.instance.load());
    }

    Future<void> pump(WidgetTester tester, Widget child) async {
      tester.view.physicalSize = const Size(430, 7000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          locale: const Locale('en'),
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

    Future<void> tap(WidgetTester tester, String key) async {
      final finder = find.byKey(Key(key));
      await reachRequestPart(tester, finder);
      await tester.ensureVisible(finder);
      await tester.pumpAndSettle();
      await tester.tap(finder);
      await tester.pumpAndSettle();
    }

    Future<void> type(WidgetTester tester, String key, String text) async {
      await reachRequestPart(tester, find.byKey(Key(key)));
      final field = find.descendant(
        of: find.byKey(Key(key)),
        matching: find.byType(TextField),
      );
      final target = field.evaluate().isEmpty
          ? find.byKey(Key(key))
          : field.first;
      await tester.ensureVisible(target);
      await tester.enterText(target, text);
      await tester.pumpAndSettle();
    }

    Future<void> pickDrop(WidgetTester tester, Key key, String text) async {
      final finder = find.byKey(key);
      await tester.ensureVisible(finder);
      await tester.pumpAndSettle();
      await tester.tap(finder);
      await tester.pumpAndSettle();
      await tester.tap(find.text(text).last);
      await tester.pumpAndSettle();
    }

    Future<void> pickCar(WidgetTester tester) async {
      final catalog = CarCatalog.instance;
      final make = catalog.getMakes().first;
      final model = catalog.getModels(make).first;
      final year = catalog.getYears(make, model).first;
      await pickDrop(tester, const ValueKey('request-car-make:0:'), make);
      await pickDrop(tester, ValueKey('request-car-model:0:$make:'), model);
      await pickDrop(
        tester,
        ValueKey('request-car-year:0:$make:$model:'),
        year,
      );
      // A car needs a photo before it can be sent.
      await tap(tester, 'request-car-photo:0');
      await tester.tap(find.text('Choose from photos'));
      await tester.pumpAndSettle();
    }

    double top(WidgetTester tester, String id) =>
        tester.getTopLeft(find.byKey(ValueKey('request-business:$id'))).dy;

    PackageRequestFormScreen form(FakePackageRequests fake) =>
        PackageRequestFormScreen(
          service: fake,
          customer: const RequestCustomer(
            uid: 'u1',
            name: 'Fatou Diallo',
            phone: '+19175551234',
          ),
          clock: () => DateTime.utc(2026, 10, 22, 16),
          photoPicker: (_) async => PickedRequestPhoto(
            Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3]),
          ),
          addressSuggestions: (_) async => const [],
        );

    Future<FakePackageRequests> toCompare(
      WidgetTester tester,
      List<Map<String, Object?>> options, {
      bool barrel = true,
      bool car = true,
      bool ask = false,
    }) async {
      await loadCars(tester);
      final fake = FakePackageRequests()
        ..options = _response(options, ask: ask);
      await pump(tester, form(fake));
      if (barrel) await tap(tester, 'request-barrels:plus');
      if (car) {
        await tap(tester, 'request-add-car');
        await pickCar(tester);
      }
      await tap(tester, 'request-bring-in');
      return fake;
    }

    testWidgets('shown only when the basket has a car', (tester) async {
      await toCompare(tester, [_takesAll, _carsOnly], car: false);
      expect(
        find.byKey(const ValueKey('request-business:all')),
        findsOneWidget,
      );
      expect(find.byKey(const ValueKey('request-business:co')), findsNothing);
      await tap(tester, 'request-add-car');
      await pickCar(tester);
      await tap(tester, 'request-bring-in');
      expect(find.byKey(const ValueKey('request-business:co')), findsOneWidget);
    });

    testWidgets('says "Ships cars only" with packages and ranks last', (
      tester,
    ) async {
      await toCompare(tester, [_carsOnly, _takesAll]);
      expect(find.text('Ships cars only'), findsOneWidget);
      expect(find.byKey(const Key('request-row-cars-only:co')), findsOneWidget);
      expect(top(tester, 'all'), lessThan(top(tester, 'co')));
    });

    testWidgets('a car alone: no note', (tester) async {
      await toCompare(tester, [_carsOnly, _takesAll], barrel: false);
      expect(find.text('Ships cars only'), findsNothing);
      expect(find.byKey(const ValueKey('request-business:co')), findsOneWidget);
    });

    testWidgets('one pick with packages: one notice, Remove the other items', (
      tester,
    ) async {
      await toCompare(tester, [_carsOnly, _takesAll]);
      expect(find.byKey(const Key('request-packages-blocked')), findsNothing);
      await tap(tester, 'request-business:co');
      expect(find.byKey(const Key('request-packages-blocked')), findsOneWidget);
      expect(
        find.text(
          'This business ships cars only. Remove the other items or choose '
          'another business.',
        ),
        findsOneWidget,
      );
      expect(find.text('Remove the other items'), findsOneWidget);
      await tap(tester, 'request-remove-other-items');
      expect(find.byKey(const Key('request-packages-blocked')), findsNothing);
      // The car stays, the barrel is gone, nothing says "cars only" now.
      expect(find.text('Ships cars only'), findsNothing);
      await reachRequestPart(tester, find.byKey(const Key('request-car:0')));
      expect(find.byKey(const Key('request-car:0')), findsOneWidget);
      expect(find.byKey(const Key('request-barrels:qty')), findsNothing);
    });

    testWidgets('choosing the business that takes everything is not blocked', (
      tester,
    ) async {
      await toCompare(tester, [_carsOnly, _takesAll]);
      await tap(tester, 'request-business:all');
      expect(find.byKey(const Key('request-packages-blocked')), findsNothing);
    });

    testWidgets('an ask sends the cars-only business the car alone', (
      tester,
    ) async {
      final fake = await toCompare(tester, [
        _carsOnly,
        _takesAll,
        _packages,
      ], ask: true);
      expect(find.byKey(const Key('request-packages-blocked')), findsNothing);
      // Several asked: no day, straight on to the people (1.0.52).
      await tapRequestNext(tester);
      expect(find.byKey(const Key('ask-send')), findsOneWidget);
      await type(tester, 'request-receiver-name', 'Mariama Bah');
      await type(tester, 'request-receiver-phone', '621234567');
      await tap(tester, 'ask-send');
      final sent = fake.of('submitPackageRequest').single;
      final by = sent['piecesByBusiness'] as Map;
      List<Object?> kinds(String id) => [
        for (final p in by[id] as List) (p as Map)['kind'],
      ];
      expect(kinds('co'), ['car']);
      expect(kinds('all'), ['barrel', 'car']);
      expect(kinds('pkg'), ['barrel']);
    });

    testWidgets('no hours: no day or time, the business arranges it', (
      tester,
    ) async {
      final fake = await toCompare(tester, [_arrange], barrel: false);
      await tap(tester, 'request-business:ar');
      // No day screen: Next goes straight on to the people (1.0.52).
      await tapRequestNext(tester);
      expect(find.text('Who sends? Who receives?'), findsOneWidget);
      expect(find.byKey(const Key('request-planned-day')), findsNothing);
      expect(find.byKey(const Key('request-arrange-handover')), findsOneWidget);
      // Said in its own card, and again in the last look's hand-over row.
      expect(
        find.descendant(
          of: find.byKey(const Key('request-arrange-handover')),
          matching: find.text(
            'The business will contact you to arrange the hand-over',
          ),
        ),
        findsOneWidget,
      );
      expect(
        find.descendant(
          of: find.byKey(const Key('last-look-row:handoff')),
          matching: find.text(
            'The business will contact you to arrange the hand-over',
          ),
        ),
        findsOneWidget,
      );
      await type(tester, 'request-receiver-name', 'Mariama Bah');
      await type(tester, 'request-receiver-phone', '621234567');
      await tap(tester, 'request-send');
      final sent = fake.of('submitPackageRequest').single;
      expect(sent['businessId'], 'ar');
      expect(sent['locationId'], 'main');
      expect(sent.containsKey('plannedDate'), isFalse);
      expect(sent.containsKey('plannedWindow'), isFalse);
      expect((sent['pieces'] as List).single, containsPair('kind', 'car'));
      expect(find.byKey(const Key('request-sent-title')), findsOneWidget);
      expect(find.byKey(const Key('request-sent-arrange')), findsOneWidget);
    });

    testWidgets('a business with hours still asks for a day', (tester) async {
      await toCompare(tester, [_takesAll], barrel: false);
      await tap(tester, 'request-business:all');
      await tapRequestNext(tester);
      expect(find.text('When do you bring it?'), findsOneWidget);
      expect(find.byKey(const Key('request-planned-day')), findsOneWidget);
      expect(find.byKey(const Key('request-arrange-handover')), findsNothing);
    });
  });

  group('the customer\'s request', () {
    testWidgets('says the business will arrange the hand-over', (tester) async {
      tester.view.physicalSize = const Size(430, 3200);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final request = PackageRequest.fromMap('r1', {
        'id': 'r1',
        'code': 'R-K7M4P',
        'status': 'new',
        'handoff': 'bring_in',
        'handoffToArrange': true,
        'business': {'id': 'ar', 'name': 'Arrange Co', 'phone': '+17185550000'},
        'destination': {'id': 'guinea', 'name': 'Guinea'},
        'location': _main,
        'pieces': [
          {
            'id': 'p1',
            'kind': 'car',
            'car': {'year': 2015, 'make': 'Toyota', 'model': 'Camry'},
          },
        ],
      });
      final fake = FakePackageRequests()..byToken = request;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: PackageRequestDetailScreen(
            token: 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
            service: fake,
            onCall: (_) async {},
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.text('The business will contact you to arrange the hand-over'),
        findsOneWidget,
      );
    });
  });
}
