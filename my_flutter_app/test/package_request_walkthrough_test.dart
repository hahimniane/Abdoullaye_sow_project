import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/data/car_catalog.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_detail_screen.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// The simulator walk-through of "Send a package or a car" (2026-12-15): the
/// request page prices what the list priced, a hand-over the business
/// arranges never says "drop-off" or "the day you planned", the sent page
/// lists every piece and the plan, the French VIN error wraps, and a refused
/// Send scrolls to the first problem.

const _token = 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE';

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

Map<String, Object?> _option(String id, String name) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': 20000,
  'takesCars': true,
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
};

RequestOptions _response(List<Map<String, Object?>> options) =>
    RequestOptions.fromResponse({'options': options, 'askEnabled': false});

/// What the customer's page receives: the public view, with no
/// `estimateCents` on a piece, only the price snapshot.
PackageRequest _mixed({bool arrange = false, String? plannedDate}) =>
    PackageRequest.fromMap('r1', {
      'id': 'r1',
      'code': 'R-K7M4P',
      'status': 'new',
      'handoff': 'bring_in',
      'handoffToArrange': arrange,
      'plannedDate': ?plannedDate,
      'business': {'id': 'b1', 'name': 'Cars Ltd', 'phone': '+17185550000'},
      'destination': {'id': 'guinea', 'name': 'Guinea'},
      'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
      'pieces': [
        {
          'id': 'p1',
          'kind': 'barrel',
          'price': {
            'source': 'barrel',
            'label': 'Barrel',
            'quantity': 1,
            'unitCents': 20000,
          },
        },
        {
          'id': 'p2',
          'kind': 'car',
          'car': {'year': 2015, 'make': 'Toyota', 'model': 'Camry'},
        },
      ],
    });

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  Size size = const Size(430, 3200),
}) async {
  tester.view.physicalSize = size;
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
  await reachRequestPart(tester, finder);
  if (finder.evaluate().isEmpty) {
    // A short window builds only what is near: scroll down until it is.
    await tester.scrollUntilVisible(
      finder,
      300,
      scrollable: find.byType(Scrollable).first,
    );
  }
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
  if (find.byKey(Key(key)).evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      find.byKey(Key(key)),
      300,
      scrollable: find.byType(Scrollable).first,
    );
  }
  final target = field.evaluate().isEmpty ? find.byKey(Key(key)) : field.first;
  await tester.ensureVisible(target);
  await tester.enterText(target, text);
  await tester.pumpAndSettle();
}

Future<void> _pickDay(WidgetTester tester, String key, String day) async {
  await _tap(tester, key);
  await tester.tap(find.text(day));
  await tester.pumpAndSettle();
  await tester.tap(find.text('OK'));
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

Future<void> _pickCar(WidgetTester tester) async {
  final catalog = CarCatalog.instance;
  final make = catalog.getMakes().first;
  final model = catalog.getModels(make).first;
  final year = catalog.getYears(make, model).first;
  await _pickDrop(tester, const ValueKey('request-car-make:0:'), make);
  await _pickDrop(tester, ValueKey('request-car-model:0:$make:'), model);
  await _pickDrop(tester, ValueKey('request-car-year:0:$make:$model:'), year);
  // A car needs a photo before it can be sent.
  await _tap(tester, 'request-car-photo:0');
  await tester.tap(find.text('Choose from photos'));
  await tester.pumpAndSettle();
}

PackageRequestFormScreen _form(FakePackageRequests fake) =>
    PackageRequestFormScreen(
      service: fake,
      customer: _customer,
      clock: () => DateTime.utc(2026, 10, 22, 16),
      photoPicker: (_) async => PickedRequestPhoto(
        Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3]),
      ),
      addressSuggestions: (_) async => const [],
    );

Future<void> _detail(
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
}

void main() {
  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
  });

  group('pure rules', () {
    RequestPiece piece(Map<String, Object?> price, {int? estimate}) =>
        RequestPiece(
          id: 'p',
          kind: 'other',
          price: price.cast<String, dynamic>(),
          estimateCents: estimate,
        );

    test('a piece\'s known price comes from the price snapshot', () {
      expect(
        requestPieceKnownCents(piece({'source': 'barrel', 'unitCents': 20000})),
        20000,
      );
      expect(
        requestPieceKnownCents(
          piece({'source': 'item', 'unitCents': 4000, 'quantity': 2}),
        ),
        8000,
      );
      expect(
        requestPieceKnownCents(
          piece({'source': 'box_size', 'unitCents': 3000, 'quantity': 3}),
        ),
        9000,
      );
      expect(
        requestPieceKnownCents(
          piece({'source': 'per_lb', 'perLbCents': 600, 'weightLb': 50}),
        ),
        30000,
      );
    });

    test('nothing priced is unknown; the server prefill still counts', () {
      expect(
        requestPieceKnownCents(const RequestPiece(id: 'c', kind: 'car')),
        isNull,
      );
      expect(
        requestPieceKnownCents(piece({'source': 'per_lb', 'perLbCents': null})),
        isNull,
      );
      expect(
        requestPieceKnownCents(
          const RequestPiece(id: 'b', kind: 'barrel', estimateCents: 12000),
        ),
        12000,
      );
    });

    test('a refused Send goes to the highest section with a problem', () {
      expect(firstProblemSection(const []), isNull);
      expect(firstProblemSection(const ['unknown_reason']), isNull);
      expect(
        firstProblemSection(const ['sender_name_required', 'window_invalid']),
        RequestFormSection.when,
      );
      expect(
        firstProblemSection(const ['receiver_phone_invalid']),
        RequestFormSection.people,
      );
      expect(
        firstProblemSection(const ['window_invalid', 'car_invalid']),
        RequestFormSection.items,
      );
      expect(
        firstProblemSection(const [
          'pickup_address_required',
          'window_invalid',
        ]),
        RequestFormSection.handoff,
      );
    });
  });

  group('the request page', () {
    testWidgets('shows the barrel price and only the car to be priced', (
      tester,
    ) async {
      await _detail(tester, _mixed(plannedDate: '2026-10-24'));
      expect(find.text(r'$200.00'), findsOneWidget);
      expect(find.text('The business will price this'), findsOneWidget);
      // Nobody has priced the whole request: no invented total.
      expect(
        tester.widget<Text>(find.byKey(const Key('request-total'))).data,
        'Price to come',
      );
    });

    testWidgets(
      'a hand-over the business arranges: pay when you hand it over',
      (tester) async {
        await _detail(tester, _mixed(arrange: true));
        expect(find.textContaining('You pay at drop-off'), findsNothing);
        expect(find.textContaining('Nothing to pay now.'), findsOneWidget);
        expect(
          find.text('The business will contact you to arrange the hand-over'),
          findsOneWidget,
        );
      },
    );

    testWidgets('French: the same, in French', (tester) async {
      await _detail(tester, _mixed(arrange: true), locale: const Locale('fr'));
      expect(find.textContaining('Vous payez au dépôt'), findsNothing);
      expect(find.textContaining('Rien à payer maintenant.'), findsOneWidget);
    });

    testWidgets('a planned drop-off still says drop-off', (tester) async {
      await _detail(tester, _mixed(plannedDate: '2026-10-24'));
      expect(find.textContaining('Nothing to pay now.'), findsOneWidget);
    });
  });

  group('the sent page', () {
    PackageRequestSentScreen sent({
      required String status,
      bool arrange = false,
      bool collect = false,
      String when = 'Sat, Oct 24, 10 AM–12 PM',
    }) => PackageRequestSentScreen(
      submitted: RequestSubmitted(
        requestId: 'r1',
        code: 'R-K7M4P',
        token: _token,
        status: status,
        totalCents: status == 'confirmed' ? 20000 : null,
      ),
      businessName: 'Cars Ltd',
      collect: collect,
      when: when,
      where: '1 Main St, Bronx',
      pieces: const ['Barrel'],
      cars: const ['2015 Toyota Camry · Runs: Yes'],
      arrange: arrange,
    );

    testWidgets('a mixed request lists the barrel, the car and the plan', (
      tester,
    ) async {
      await _pump(tester, sent(status: 'new'));
      expect(find.text('Barrel'), findsOneWidget);
      expect(find.text('2015 Toyota Camry · Runs: Yes'), findsOneWidget);
      expect(
        find.text('You bring it Sat, Oct 24, 10 AM–12 PM to 1 Main St, Bronx.'),
        findsOneWidget,
      );
    });

    testWidgets('no planned day: arranged hand-over, no "day you planned"', (
      tester,
    ) async {
      await _pump(tester, sent(status: 'new', arrange: true, when: ''));
      expect(
        find.text('The business will contact you to arrange the hand-over.'),
        findsOneWidget,
      );
      expect(find.textContaining('day you planned'), findsNothing);
      expect(find.byKey(const Key('request-sent-plan')), findsNothing);
      expect(
        find.text('The business contacts you to arrange the hand-over.'),
        findsOneWidget,
      );
    });

    testWidgets('a confirmed arranged request pays when handing it over', (
      tester,
    ) async {
      await _pump(tester, sent(status: 'confirmed', arrange: true, when: ''));
      expect(find.textContaining('Nothing to pay now.'), findsOneWidget);
      expect(find.textContaining('You pay at drop-off'), findsNothing);
      expect(find.textContaining('bring it'), findsNothing);
    });

    testWidgets('French wording', (tester) async {
      await _pump(
        tester,
        sent(status: 'confirmed', arrange: true, when: ''),
        locale: const Locale('fr'),
      );
      expect(find.textContaining('Rien à payer maintenant.'), findsOneWidget);
      expect(
        find.text('L’entreprise vous contactera pour organiser la remise.'),
        findsOneWidget,
      );
    });

    testWidgets('a planned unconfirmed drop-off keeps "bring on the day"', (
      tester,
    ) async {
      await _pump(tester, sent(status: 'new'));
      expect(
        find.text('Bring your items on the day you planned.'),
        findsOneWidget,
      );
    });

    testWidgets('sending barrel + car with a day shows both on the sent page', (
      tester,
    ) async {
      await tester.runAsync(() => CarCatalog.instance.load());
      final fake = FakePackageRequests()
        ..options = _response([_option('b1', 'Cars Ltd')]);
      await _pump(tester, _form(fake), size: const Size(430, 7000));
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, 'request-barrels:plus');
      await _tap(tester, 'request-add-car');
      await _pickCar(tester);
      await _tap(tester, 'request-bring-in');
      await _pickDay(tester, 'request-planned-day', '24');
      await _tap(tester, 'request-window:10:00-12:00');
      await _type(tester, 'request-receiver-name', 'Mariama Bah');
      await _type(tester, 'request-receiver-phone', '621234567');
      await _tap(tester, 'request-send');
      expect(fake.of('submitPackageRequest'), hasLength(1));
      expect(find.byKey(const Key('request-sent-title')), findsOneWidget);
      expect(
        tester.widget<Text>(find.byKey(const Key('request-piece-line:0'))).data,
        'Barrel',
      );
      expect(find.byKey(const Key('request-car-line:0')), findsOneWidget);
      final plan = tester.widget<Text>(
        find.byKey(const Key('request-sent-plan')),
      );
      expect(plan.data, startsWith('You bring it '));
      expect(plan.data, contains('1 Main St, Bronx'));

      // The language changes while the sent page is open: the page is built
      // again after the form is gone. It used to throw and could go blank.
      await _pump(
        tester,
        _form(fake),
        locale: const Locale('fr'),
        size: const Size(430, 7000),
      );
      expect(tester.takeException(), isNull);
      expect(find.byKey(const Key('request-sent-title')), findsOneWidget);
      expect(find.byKey(const Key('request-piece-line:0')), findsOneWidget);
    });
  });

  group('the form', () {
    testWidgets('the car VIN error wraps (French)', (tester) async {
      await tester.runAsync(() => CarCatalog.instance.load());
      final fake = FakePackageRequests()
        ..options = _response([_option('b1', 'Cars Ltd')]);
      await _pump(
        tester,
        _form(fake),
        size: const Size(430, 7000),
        locale: const Locale('fr'),
      );
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, 'request-add-car');
      await _type(tester, 'request-car-vin:0', 'abc');
      final field = tester.widget<TextField>(
        find.byKey(const Key('request-car-vin:0')),
      );
      expect(field.decoration!.errorText, isNotEmpty);
      expect(field.decoration!.errorMaxLines, greaterThanOrEqualTo(3));
    });

    testWidgets(
      'a refused Send stays on the people screen, scrolled to the problem; '
      'fixing it clears the banner',
      (tester) async {
        final fake = FakePackageRequests()
          ..options = _response([_option('b1', 'Cars Ltd')]);
        // A short window: Send is far below the names.
        await _pump(tester, _form(fake), size: const Size(430, 700));
        await _tap(tester, 'request-mode:sea');
        await _tap(tester, 'request-barrels:plus');
        await _tap(tester, 'request-bring-in');
        await _pickDay(tester, 'request-planned-day', '24');
        await _tap(tester, 'request-window:10:00-12:00');
        await _type(tester, 'request-receiver-phone', '621234567');
        await _tap(tester, 'request-send');
        expect(fake.of('submitPackageRequest'), isEmpty);
        // Still the people screen (1.0.52), the banner on top and the red
        // field in sight.
        expect(find.text('Who sends? Who receives?'), findsOneWidget);
        expect(
          find.text('1 box is empty. Fill it, then Send.').hitTestable(),
          findsOneWidget,
        );
        final error = find.text('Enter the receiver’s name.');
        expect(error, findsOneWidget);
        final rect = tester.getRect(error);
        expect(rect.top, greaterThanOrEqualTo(0));
        expect(rect.bottom, lessThanOrEqualTo(700));

        await _type(tester, 'request-receiver-name', 'Mariama Bah');
        expect(find.text('Enter the receiver’s name.'), findsNothing);
        expect(find.byKey(const Key('request-people-banner')), findsNothing);
        // The banner above Send is gone too (it was off-screen: go and see).
        await tester.scrollUntilVisible(
          find.byKey(const Key('request-send')),
          300,
          scrollable: find.byType(Scrollable).first,
        );
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('request-form-banner')), findsNothing);
      },
    );
  });
}
