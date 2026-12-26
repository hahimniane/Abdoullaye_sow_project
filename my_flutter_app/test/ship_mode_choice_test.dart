import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/country_waitlist.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/ship_mode_choice.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// docs/SHIP_MODE_CHOICE.md: "How should it travel?" is asked every time, as
/// two big photo buttons; one tap answers and moves on; a mode nobody offers
/// to the country says "We are still vetting ..." with real ways out; the
/// last part of the form shows "Check your request".

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

/// A business shipping to [id]. [sea] and [air] say which modes it offers.
Map<String, Object?> _option(
  String id,
  String country, {
  bool sea = true,
  bool air = false,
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
  'collect': {'available': false},
  'routes': {'sea': null, 'air': null},
};

RequestOptions _response(
  List<Map<String, Object?>> options, {
  Map<String, Object?>? business,
}) => RequestOptions.fromResponse({
  'options': options,
  'business': business,
  'askEnabled': false,
});

Future<void> _pump(
  WidgetTester tester,
  FakePackageRequests fake, {
  String slug = '',
  Locale locale = const Locale('en'),
  double width = 430,
  double height = 4000,
  WaitlistJoiner? joiner,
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
        clock: () => DateTime.utc(2026, 10, 22, 16),
        photoPicker: (_) async => null,
        addressSuggestions: (_) async => const [],
        waitlistJoiner: joiner ?? (_) async => const WaitlistJoined(),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await reachRequestPart(tester, finder);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _pickCountry(WidgetTester tester, String search) async {
  await _tap(tester, 'request-country');
  await tester.enterText(find.byType(TextField).last, search);
  await tester.pumpAndSettle();
  await tester.tap(find.text(search).last);
  await tester.pumpAndSettle();
}

// One question per screen (1.0.51): answering moves on to the items screen.
final _movedOn = find.byKey(const Key('request-item-grid'));

/// Back from the items screen to the question, its answer kept.
Future<void> _backToQuestion(WidgetTester tester) async {
  await tester.tap(find.byKey(const Key('request-step-back')));
  await tester.pumpAndSettle();
}

void main() {
  group('the rules', () {
    final options = RequestOptions.fromResponse({
      'options': [
        _option('guinea', 'Guinea'),
        _option('sierra-leone', 'Sierra Leone', air: true),
        _option('liberia', 'Liberia', air: true),
        _option('senegal', 'Senegal', air: true),
        _option('ghana', 'Ghana', air: true, sea: false),
      ],
    }).options;

    test('a mode a business offers there has no gap', () {
      expect(modeGap(options, 'guinea', 'sea'), isNull);
      expect(modeGap(options, 'guinea', ''), isNull);
      expect(modeTap(options, 'guinea', 'sea'), 'go');
    });

    test('Air to a sea-only country: at most two neighbours, nearest first, '
        'and the other mode', () {
      final gap = modeGap(options, 'guinea', 'air')!;
      expect(gap.mode, 'air');
      expect(gap.otherMode, 'sea');
      expect([for (final n in gap.nearby) n.id], ['sierra-leone', 'liberia']);
      expect(modeTap(options, 'guinea', 'air'), 'gap');
    });

    test('a neighbour is offered only when it ships by the wanted mode', () {
      // Ghana flies but does not ship by sea.
      final gap = modeGap(options, 'togo', 'sea');
      expect(gap, isNotNull);
      expect(gap!.nearby, isEmpty);
      final seaGap = modeGap(options, 'ghana', 'sea')!;
      expect(seaGap.otherMode, 'air');
    });

    test('asked on the general flow; on a business link only with both', () {
      bool asked({required bool v, required bool a, required bool s}) =>
          modeIsAsked(
            countryId: 'guinea',
            waiting: false,
            viaBusiness: v,
            airOffered: a,
            seaOffered: s,
          );
      expect(asked(v: false, a: false, s: true), isTrue);
      expect(asked(v: false, a: true, s: false), isTrue);
      expect(asked(v: true, a: false, s: true), isFalse);
      expect(asked(v: true, a: true, s: true), isTrue);
      expect(
        modeIsAsked(
          countryId: '',
          waiting: false,
          viaBusiness: false,
          airOffered: true,
          seaOffered: true,
        ),
        isFalse,
      );
      expect(
        modeIsAsked(
          countryId: 'guinea',
          waiting: true,
          viaBusiness: false,
          airOffered: true,
          seaOffered: true,
        ),
        isFalse,
      );
    });
  });

  group('the question', () {
    FakePackageRequests fake() => FakePackageRequests()
      ..options = _response([
        _option('guinea', 'Guinea'),
        _option('sierra-leone', 'Sierra Leone', air: true),
        _option('liberia', 'Liberia', air: true),
        _option('senegal', 'Senegal', air: true),
      ]);

    testWidgets('two photo buttons, nothing chosen, nothing below, no '
        'Continue', (tester) async {
      await _pump(tester, fake());
      await _tap(tester, 'request-country');
      await tester.enterText(find.byType(TextField).last, 'Guinea');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Guinea').last);
      await tester.pumpAndSettle();
      expect(find.text('How should it travel?'), findsOneWidget);
      expect(find.byKey(const Key('request-mode:sea')), findsOneWidget);
      expect(find.byKey(const Key('request-mode:air')), findsOneWidget);
      expect(find.text('Sea'), findsOneWidget);
      expect(find.text('Air'), findsOneWidget);
      expect(find.byKey(const Key('request-mode-tick:sea')), findsNothing);
      expect(find.byKey(const Key('request-mode-tick:air')), findsNothing);
      expect(_movedOn, findsNothing);
      expect(find.text('Continue'), findsNothing);
      // Big enough to press: far above 44 px.
      expect(
        tester.getSize(find.byKey(const Key('request-mode:sea'))).height,
        greaterThanOrEqualTo(44),
      );
    });

    testWidgets('one tap on an offered mode answers and moves on, with a '
        'green tick', (tester) async {
      await _pump(tester, fake());
      await _pickCountry(tester, 'Guinea');
      await _tap(tester, 'request-mode:sea');
      expect(_movedOn, findsOneWidget);
      // Back to the question: the answer is still marked.
      await _backToQuestion(tester);
      expect(find.byKey(const Key('request-mode-tick:sea')), findsOneWidget);
      expect(find.byKey(const Key('request-mode-gap')), findsNothing);
      expect(find.byKey(const Key('request-mode-tick:air')), findsNothing);
    });

    // Owner 12/21 (the website's bell for a missing route): the same
    // "We're working on it" screen as a country nobody ships to, for that
    // way, with the ways to send it today under the number.
    testWidgets('a mode nobody offers opens the bell for that way, with the '
        'real ways out', (tester) async {
      await _pump(tester, fake());
      await _pickCountry(tester, 'Guinea');
      await _tap(tester, 'request-mode:air');
      expect(find.byKey(const Key('request-waitlist-way')), findsOneWidget);
      expect(find.byKey(const Key('waitlist-route-way:air')), findsOneWidget);
      expect(
        find.text('Sorry, sending by plane isn’t available there yet.'),
        findsOneWidget,
      );
      expect(
        find.textContaining('no business', findRichText: true),
        findsNothing,
      );
      expect(find.text('You can send it another way today:'), findsOneWidget);
      // Two nearby countries at most, with the receiver note.
      expect(
        find.byKey(const Key('request-gap-nearby:sierra-leone')),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('request-gap-nearby:liberia')),
        findsOneWidget,
      );
      expect(find.byKey(const Key('request-gap-nearby:senegal')), findsNothing);
      expect(find.text('Fly it to Sierra Leone instead'), findsOneWidget);
      expect(
        find.text(
          'It arrives in Sierra Leone. Your receiver collects it there.',
        ),
        findsOneWidget,
      );
      expect(find.text('Send it by sea to Guinea'), findsOneWidget);
      // The customer stays: nothing of the form below.
      expect(_movedOn, findsNothing);
    });

    testWidgets('Notify me keeps the way with the number; the ways stay', (
      tester,
    ) async {
      final sent = <Map<String, Object?>>[];
      await _pump(
        tester,
        fake(),
        joiner: (payload) async {
          sent.add(payload);
          return const WaitlistJoined();
        },
      );
      await _pickCountry(tester, 'Guinea');
      await _tap(tester, 'request-mode:air');
      await tester.enterText(
        find.descendant(
          of: find.byKey(const Key('waitlist-phone')),
          matching: find.byType(TextFormField),
        ),
        '9175551234',
      );
      await _tap(tester, 'waitlist-submit');
      expect(sent, hasLength(1));
      expect(sent.single['countryId'], 'guinea');
      expect(sent.single['shipMode'], 'air');
      expect(
        find.text(
          'We’ll message you on WhatsApp as soon as sending by plane to '
          'Guinea opens.',
        ),
        findsOneWidget,
      );
      expect(find.byKey(const Key('request-gap-other')), findsOneWidget);
      // Choose another destination asks Sea / Air again.
      await _tap(tester, 'waitlist-choose-another');
      expect(find.byKey(const Key('request-waitlist-way')), findsNothing);
      await _pickCountry(tester, 'Guinea');
      expect(find.byKey(const Key('request-waitlist-way')), findsNothing);
      expect(find.byKey(const Key('request-mode:air')), findsOneWidget);
    });

    testWidgets('the nearby country keeps the answer and moves on', (
      tester,
    ) async {
      await _pump(tester, fake());
      await _pickCountry(tester, 'Guinea');
      await _tap(tester, 'request-mode:air');
      await _tap(tester, 'request-gap-nearby:sierra-leone');
      expect(_movedOn, findsOneWidget);
      await _backToQuestion(tester);
      expect(find.byKey(const Key('request-mode-gap')), findsNothing);
      expect(find.byKey(const Key('request-mode-tick:air')), findsOneWidget);
      expect(find.text('Sierra Leone'), findsWidgets);
    });

    testWidgets('the other mode to the same country moves on', (tester) async {
      await _pump(tester, fake());
      await _pickCountry(tester, 'Guinea');
      await _tap(tester, 'request-mode:air');
      await _tap(tester, 'request-gap-other');
      expect(_movedOn, findsOneWidget);
      await _backToQuestion(tester);
      expect(find.byKey(const Key('request-mode-tick:sea')), findsOneWidget);
      expect(find.byKey(const Key('request-mode-gap')), findsNothing);
    });

    testWidgets('the sea wording, and French', (tester) async {
      final f = FakePackageRequests()
        ..options = _response([
          _option('ghana', 'Ghana', air: true, sea: false),
        ]);
      await _pump(tester, f, locale: const Locale('fr'), width: 320);
      // The one country served is already chosen, standing alone.
      expect(find.byKey(const Key('request-country-chosen')), findsOneWidget);
      expect(find.text('Bateau'), findsOneWidget);
      expect(find.text('Avion'), findsOneWidget);
      expect(find.text('Comment doit-il voyager ?'), findsOneWidget);
      await _tap(tester, 'request-mode:sea');
      expect(
        find.text(
          'Désolé, l’envoi par bateau vers ce pays n’est pas encore disponible.',
        ),
        findsOneWidget,
      );
      expect(
        find.text('Vous pouvez l’envoyer autrement dès aujourd’hui :'),
        findsOneWidget,
      );
      expect(find.text('Envoyer par avion : Ghana'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('on a business link', () {
    testWidgets('a business that offers both asks', (tester) async {
      final f = FakePackageRequests()
        ..options = _response(
          [_option('guinea', 'Guinea', air: true)],
          business: {'id': 'b_guinea', 'name': 'Biz Guinea', 'slug': 'biz'},
        );
      await _pump(tester, f, slug: 'biz');
      expect(find.byKey(const Key('request-mode:sea')), findsOneWidget);
      expect(find.byKey(const Key('request-mode:air')), findsOneWidget);
      expect(_movedOn, findsNothing);
    });

    testWidgets('a business that offers one mode does not ask', (tester) async {
      final f = FakePackageRequests()
        ..options = _response(
          [_option('guinea', 'Guinea')],
          business: {'id': 'b_guinea', 'name': 'Biz Guinea', 'slug': 'biz'},
        );
      await _pump(tester, f, slug: 'biz');
      expect(find.byKey(const Key('request-mode:sea')), findsNothing);
      expect(find.byKey(const Key('request-mode:air')), findsNothing);
      expect(_movedOn, findsOneWidget);
    });
  });

  group('the last look', () {
    testWidgets('Check your request: travels, going to, what, hand-over, '
        'each with Change', (tester) async {
      final f = FakePackageRequests()
        ..options = _response([_option('guinea', 'Guinea', air: true)]);
      await _pump(tester, f);
      // The one country served is already chosen.
      expect(find.byKey(const Key('request-country-chosen')), findsOneWidget);
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, 'request-barrels:plus');
      await _tap(tester, 'request-bring-in');
      await _tap(tester, 'request-planned-day');
      await tester.tap(find.text('24'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      await _tap(tester, 'request-window:10:00-12:00');
      await tapRequestNext(tester);
      expect(find.text('Check your request'), findsOneWidget);
      expect(find.text('Travels'), findsOneWidget);
      expect(find.text('By sea'), findsOneWidget);
      expect(find.text('Going to'), findsOneWidget);
      expect(find.text('What you are sending'), findsOneWidget);
      expect(find.text('You bring it in'), findsOneWidget);
      for (final id in ['travels', 'country', 'items', 'handoff']) {
        expect(find.byKey(Key('last-look-change:$id')), findsOneWidget);
        expect(
          tester.getSize(find.byKey(Key('last-look-change:$id'))).height,
          greaterThanOrEqualTo(44),
        );
      }
      // Change brings that part back: no crash, the answer stays.
      await _tap(tester, 'last-look-change:travels');
      expect(find.byKey(const Key('request-mode-tick:sea')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('on a real phone height, Change brings back a part that is far '
        'up the page', (tester) async {
      // Seen on the simulator 2026-12-17: the form is a lazy list, so a part
      // far above the last look was not built and Change did nothing.
      final f = FakePackageRequests()
        ..options = _response([_option('guinea', 'Guinea', air: true)]);
      await _pump(tester, f, height: 800);
      final list = find.byType(Scrollable).first;
      Future<void> reach(String key) async {
        await reachRequestPart(tester, find.byKey(Key(key)));
        await tester.scrollUntilVisible(
          find.byKey(Key(key)),
          200,
          scrollable: list,
        );
        await tester.pumpAndSettle();
      }

      Future<void> press(String key) async {
        await reach(key);
        await tester.tap(find.byKey(Key(key)));
        await tester.pumpAndSettle();
      }

      // The one country served is already chosen.
      await press('request-mode:sea');
      await press('request-barrels:plus');
      await press('request-bring-in');
      await press('request-planned-day');
      await tester.tap(find.text('24'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      await press('request-window:10:00-12:00');
      await reach('last-look-change:items');
      // Far above now: the barrel row is not on screen.
      expect(
        find.byKey(const Key('request-barrels:plus')).hitTestable(),
        findsNothing,
      );
      await tester.tap(find.byKey(const Key('last-look-change:items')));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const Key('request-barrels:plus')).hitTestable(),
        findsOneWidget,
      );

      await reach('last-look-change:travels');
      await tester.tap(find.byKey(const Key('last-look-change:travels')));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const Key('request-mode:sea')).hitTestable(),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('a Send refused for a missing name or number shows the red '
        'field, not the last look above it', (tester) async {
      // Seen on the simulator 2026-12-17: the page jumped up to "Check your
      // request" and the field in red was off the screen below.
      final f = FakePackageRequests()
        ..options = _response([_option('guinea', 'Guinea', air: true)]);
      await _pump(tester, f, height: 800);
      final list = find.byType(Scrollable).first;
      Future<void> press(String key) async {
        await reachRequestPart(tester, find.byKey(Key(key)));
        await tester.scrollUntilVisible(
          find.byKey(Key(key)),
          200,
          scrollable: list,
        );
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(Key(key)));
        await tester.pumpAndSettle();
      }

      // The one country served is already chosen.
      await press('request-mode:sea');
      await press('request-barrels:plus');
      await press('request-bring-in');
      await press('request-planned-day');
      await tester.tap(find.text('24'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('OK'));
      await tester.pumpAndSettle();
      await press('request-window:10:00-12:00');
      // No receiver: Send is refused, and the people screen stays with the
      // names (above the last look since 1.0.52) and its banner in sight.
      await press('request-send');
      expect(f.calls.where((c) => c.$1 == 'submitPackageRequest'), isEmpty);
      expect(
        find.byKey(const Key('request-receiver-name')).hitTestable(),
        findsOneWidget,
      );
      expect(
        find.byKey(const Key('request-people-banner')).hitTestable(),
        findsOneWidget,
      );
    });
  });
}
