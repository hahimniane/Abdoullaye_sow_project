import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/data/country_catalog.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// The start of "Send a package" in the app, the twin of the website's
/// (services/package_form_start.dart): big flag buttons, the chosen country
/// alone with "Change", "Another country" for every other one, the barrel
/// link's starting barrel, pictures on the items, and "Bring it in" moving on
/// with one tap.

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

Map<String, Object?> _option(
  String id,
  String country, {
  bool sea = true,
  bool air = false,
  bool collect = false,
  bool? takesCars,
}) => {
  'businessId': 'b_$id',
  'businessName': 'Biz $country',
  'country': {'id': id, 'name': country},
  'shipsBySea': sea,
  'shipsByAir': air,
  'barrelPriceCents': 20000,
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
  'collect': {'available': collect},
  'routes': {'sea': null, 'air': null},
  'takesCars': ?takesCars,
};

RequestOptions _response(
  List<Map<String, Object?>> options, {
  Map<String, Object?>? business,
}) => RequestOptions.fromResponse({
  'options': options,
  'business': business,
  'askEnabled': false,
});

/// Eight West African countries: more than the six buttons.
RequestOptions _eight() => _response([
  _option('senegal', 'Senegal'),
  _option('guinea', 'Guinea', air: true),
  _option('sierra-leone', 'Sierra Leone'),
  _option('liberia', 'Liberia'),
  _option('mali', 'Mali'),
  _option('ghana', 'Ghana'),
  _option('gambia', 'Gambia'),
  _option('nigeria', 'Nigeria'),
]);

Future<void> _pump(
  WidgetTester tester,
  FakePackageRequests fake, {
  String slug = '',
  bool startWithBarrel = false,
  Locale locale = const Locale('en'),
  double width = 430,
  double height = 4000,
}) async {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: PackageRequestFormScreen(
        service: fake,
        slug: slug,
        customer: _customer,
        startWithBarrel: startWithBarrel,
        clock: () => DateTime.utc(2026, 10, 22, 16),
        photoPicker: (_) async => null,
        addressSuggestions: (_) async => const [],
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await reachRequestPart(tester, finder);
  await tester.scrollUntilVisible(
    finder,
    200,
    scrollable: find.byType(Scrollable).first,
  );
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Finder _countryButtons() => find.byWidgetPredicate((w) {
  final key = w.key;
  return key is ValueKey<String> &&
      key.value.startsWith('request-country:') &&
      w is InkWell;
});

/// The barrels picked: a tile shows its count only once picked.
int _barrels(WidgetTester tester) {
  expect(find.byKey(const Key('request-barrels')), findsOneWidget);
  final qty = find.byKey(const Key('request-barrels:qty'));
  if (qty.evaluate().isEmpty) return 0;
  return int.parse(tester.widget<Text>(qty).data!);
}

void main() {
  group('the country buttons', () {
    testWidgets('at most six big flag buttons, A to Z, and "Another country" '
        'under them', (tester) async {
      await _pump(tester, FakePackageRequests()..options = _eight());
      expect(_countryButtons(), findsNWidgets(6));
      // The sheet's order: A to Z by the name shown.
      final ids = ['gambia', 'ghana', 'guinea', 'liberia', 'mali', 'nigeria'];
      for (final id in ids) {
        expect(find.byKey(Key('request-country:$id')), findsOneWidget);
      }
      expect(find.byKey(const Key('request-country:senegal')), findsNothing);
      expect(find.text('🇬🇳'), findsOneWidget);
      // Big targets.
      for (final id in ids) {
        expect(
          tester.getSize(find.byKey(Key('request-country:$id'))).height,
          greaterThanOrEqualTo(44),
        );
      }
      final another = find.byKey(const Key('request-country'));
      expect(another, findsOneWidget);
      expect(find.text('Another country'), findsOneWidget);
      expect(tester.getSize(another).height, greaterThanOrEqualTo(44));
      // Below the buttons, smaller than them.
      expect(
        tester.getTopLeft(another).dy,
        greaterThan(
          tester
              .getBottomLeft(find.byKey(const Key('request-country:nigeria')))
              .dy,
        ),
      );
      expect(find.text('How should it travel?'), findsNothing);
    });

    testWidgets('one tap picks the country; it stands alone with a tick and '
        'Change; Change brings the buttons back', (tester) async {
      await _pump(tester, FakePackageRequests()..options = _eight());
      await _tap(tester, 'request-country:guinea');
      expect(find.byKey(const Key('request-country-chosen')), findsOneWidget);
      expect(
        find.byKey(const Key('request-country-chosen-tick')),
        findsOneWidget,
      );
      expect(find.text('Guinea'), findsOneWidget);
      // The other buttons and "Another country" fold away.
      expect(_countryButtons(), findsNothing);
      expect(find.byKey(const Key('request-country')), findsNothing);
      // The next question is there at once.
      expect(find.text('How should it travel?'), findsOneWidget);

      await _tap(tester, 'request-country-change');
      expect(find.byKey(const Key('request-country-chosen')), findsNothing);
      expect(_countryButtons(), findsNWidgets(6));
      expect(
        find.byKey(const Key('request-country-tick:guinea')),
        findsOneWidget,
      );
      expect(find.byKey(const Key('request-country')), findsOneWidget);
      // Another one: it stands alone instead.
      await _tap(tester, 'request-country:ghana');
      expect(find.byKey(const Key('request-country-chosen')), findsOneWidget);
      expect(find.text('Ghana'), findsOneWidget);
      expect(find.text('Guinea'), findsNothing);
    });

    testWidgets('"Another country" opens the sheet with every country of the '
        'catalog', (tester) async {
      await _pump(tester, FakePackageRequests()..options = _eight());
      await _tap(tester, 'request-country');
      expect(find.text('Other countries'), findsOneWidget);
      // Every country is in it, served or not: none is ever left out.
      for (final name in ['Senegal', 'Japan', 'Zimbabwe', 'Afghanistan']) {
        await tester.enterText(
          find.byKey(const Key('lot-option-search')),
          name,
        );
        await tester.pumpAndSettle();
        expect(
          find.descendant(
            of: find.byType(BottomSheet),
            matching: find.text(name),
          ),
          findsNWidgets(2),
          reason: name,
        );
      }
      expect(CountryCatalog.all.length, greaterThan(240));
      // Nobody ships there: "We're working on it" takes the whole step.
      await tester.tap(
        find
            .descendant(
              of: find.byType(BottomSheet),
              matching: find.text('Afghanistan'),
            )
            .last,
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('waitlist-form')), findsOneWidget);
      expect(find.byKey(const Key('request-country-chosen')), findsNothing);
      expect(find.text('Afghanistan'), findsOneWidget);
    });

    testWidgets('a business link with one country: already chosen, no '
        'Change', (tester) async {
      await _pump(
        tester,
        FakePackageRequests()
          ..options = _response(
            [_option('guinea', 'Guinea')],
            business: {
              'businessId': 'b_guinea',
              'name': 'Biz Guinea',
              'acceptRequests': true,
            },
          ),
        slug: 'biz',
      );
      // Nothing to ask (1.0.51): the link opens on what is sent.
      expect(find.byKey(const Key('request-item-grid')), findsOneWidget);
      expect(find.byKey(const Key('request-country-change')), findsNothing);
      expect(_countryButtons(), findsNothing);
      expect(find.byKey(const Key('request-country')), findsNothing);
    });

    testWidgets('French: the names, "Un autre pays" and "Changer", at 320 px', (
      tester,
    ) async {
      await _pump(
        tester,
        FakePackageRequests()..options = _eight(),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.text('Guinée'), findsOneWidget);
      expect(find.text('Un autre pays'), findsOneWidget);
      await _tap(tester, 'request-country:guinea');
      expect(find.text('Changer'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('the barrel link', () {
    RequestOptions guinea() =>
        _response([_option('guinea', 'Guinea', air: true)]);

    testWidgets('starts with one barrel by Sea; removed, it stays removed', (
      tester,
    ) async {
      await _pump(
        tester,
        FakePackageRequests()..options = guinea(),
        startWithBarrel: true,
      );
      await _tap(tester, 'request-mode:sea');
      expect(_barrels(tester), 1);
      await _tap(tester, 'request-barrels:minus');
      expect(_barrels(tester), 0);
      // Air and back to Sea: never added again.
      await _tap(tester, 'request-mode:air');
      await _tap(tester, 'request-mode:sea');
      expect(_barrels(tester), 0);
    });

    testWidgets('by Air (no barrels) it waits for Sea', (tester) async {
      await _pump(
        tester,
        FakePackageRequests()..options = guinea(),
        startWithBarrel: true,
      );
      await _tap(tester, 'request-mode:air');
      expect(find.byKey(const Key('request-barrels')), findsNothing);
      await _tap(tester, 'request-mode:sea');
      expect(_barrels(tester), 1);
    });

    testWidgets('without the barrel link the basket starts empty', (
      tester,
    ) async {
      await _pump(tester, FakePackageRequests()..options = guinea());
      await _tap(tester, 'request-mode:sea');
      expect(_barrels(tester), 0);
    });
  });

  group('the items', () {
    testWidgets('pictures beside Barrel, Boxes, Car and Something else', (
      tester,
    ) async {
      await _pump(
        tester,
        FakePackageRequests()
          ..options = _response([_option('guinea', 'Guinea', takesCars: true)]),
      );
      await _tap(tester, 'request-mode:sea');
      for (final kind in ['barrel', 'boxes', 'car', 'else']) {
        expect(
          find.byKey(Key('request-picture:$kind')),
          findsOneWidget,
          reason: kind,
        );
      }
      expect(tester.takeException(), isNull);
    });
  });

  group('the hand-over', () {
    testWidgets('one tap on "Bring it in" moves on to the prices', (
      tester,
    ) async {
      await _pump(
        tester,
        FakePackageRequests()
          ..options = _response([_option('guinea', 'Guinea', collect: true)]),
        height: 800,
      );
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, 'request-barrels:plus');
      await _tap(tester, 'request-bring-in');
      // The prices came into view without another tap.
      expect(
        find.byKey(const Key('request-accepting')).hitTestable(),
        findsOneWidget,
      );
    });

    testWidgets('"Collect from me" stays on its address until it is in', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..options = _response([_option('guinea', 'Guinea', collect: true)]);
      await _pump(tester, fake, height: 800);
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, 'request-barrels:plus');
      await _tap(tester, 'request-collect');
      expect(
        find.byKey(const Key('request-pickup-address')).hitTestable(),
        findsOneWidget,
      );
      expect(find.byKey(const Key('request-accepting')), findsNothing);
      expect(fake.calls.where((c) => c.$1.contains('pickup')), isEmpty);
    });
  });
}
