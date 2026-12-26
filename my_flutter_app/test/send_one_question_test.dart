import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/app_analytics.dart';
import 'package:my_flutter_app/services/package_form_clarity.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/request_speech.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/request_step_widgets.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// Send a package, one question per screen (app 1.0.51,
/// docs/designs/send-one-question/BUILD.md): what is sent, how it gets to
/// the company and the pickup address each have a screen with Back, the
/// step, Listen and a WhatsApp help line.

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

Map<String, Object?> _option({bool bring = true, bool collect = true}) => {
  'businessId': 'b1',
  'businessName': 'Conakry Express',
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': 12000,
  'bringIn': {
    'available': bring,
    'locations': [
      {
        'id': 'loc1',
        'label': 'Bronx shop',
        'address': '1 Main St, Bronx',
        'hours': RequestWeekHours.standard().toMap(),
      },
    ],
  },
  'collect': {'available': collect, 'areas': 'Bronx, Harlem'},
  'routes': {
    'sea': {
      'items': [
        {
          'id': 'i_phone',
          'categoryId': 'electronics',
          'label': 'Phone',
          'priceCents': 4000,
          'includedLb': 0,
        },
      ],
      'perLbCents': {'clothing': 600},
    },
    'air': {
      'items': [
        {
          'id': 'i_phone',
          'categoryId': 'electronics',
          'label': 'Phone',
          'priceCents': 6000,
          'includedLb': 0,
        },
      ],
    },
  },
  'departures': {
    'sea': {'dateKey': '', 'source': 'none'},
    'air': {'dateKey': '', 'source': 'none'},
  },
  'shipsByAir': true,
};

FakePackageRequests _fake({bool bring = true, bool collect = true}) =>
    FakePackageRequests()
      ..options = RequestOptions.fromResponse({
        'options': [_option(bring: bring, collect: collect)],
      });

class _FakeSpeaker implements RequestSpeaker {
  final spoken = <(String, String)>[];
  var stops = 0;
  VoidCallback? _done;

  @override
  Future<void> speak(
    String text, {
    required String languageTag,
    VoidCallback? onDone,
  }) async {
    spoken.add((text, languageTag));
    _done = onDone;
  }

  @override
  Future<void> stop() async {
    stops++;
    final done = _done;
    _done = null;
    done?.call();
  }
}

Future<void> _pump(
  WidgetTester tester,
  FakePackageRequests fake, {
  Locale locale = const Locale('en'),
  RequestSpeaker? speaker,
  RequestLinkOpener? openLink,
  double width = 390,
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
      home: PackageRequestFormScreen(
        service: fake,
        customer: _customer,
        clock: () => DateTime.utc(2026, 10, 22, 16),
        photoPicker: (_) async => null,
        addressSuggestions: (_) async => const [],
        speaker: speaker,
        openLink: openLink,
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

const _phone = 'request-item-phone|electronics';

String? _qty(WidgetTester tester) {
  final qty = find.byKey(const Key('$_phone:qty'));
  return qty.evaluate().isEmpty ? null : tester.widget<Text>(qty).data;
}

String _title(WidgetTester tester) =>
    tester.widget<Text>(find.byKey(const Key('request-step-title'))).data!;

void main() {
  group('the screens, in order', () {
    test('a screen the answers do not reach yet is not opened', () {
      RequestPage settle(
        RequestPage wanted, {
        bool answered = true,
        bool question = true,
        bool items = true,
        String handoff = '',
        bool prices = false,
      }) => settleRequestPage(
        wanted,
        whereAnswered: answered,
        whereHasQuestion: question,
        hasItems: items,
        handoff: handoff,
        pricesReady: prices,
      );

      expect(settle(RequestPage.compare, answered: false), RequestPage.where);
      expect(settle(RequestPage.where, question: false), RequestPage.items);
      expect(settle(RequestPage.handoff, items: false), RequestPage.items);
      expect(
        settle(RequestPage.pickup, handoff: requestHandoffBringIn),
        RequestPage.handoff,
      );
      for (final page in [
        RequestPage.compare,
        RequestPage.when,
        RequestPage.people,
      ]) {
        expect(settle(page), RequestPage.handoff, reason: page.name);
        expect(
          settle(page, handoff: requestHandoffCollect),
          RequestPage.pickup,
          reason: page.name,
        );
      }
      expect(
        settle(
          RequestPage.compare,
          handoff: requestHandoffCollect,
          prices: true,
        ),
        RequestPage.compare,
      );
      // Settling twice changes nothing.
      for (final page in RequestPage.values) {
        final once = settle(page, handoff: requestHandoffCollect);
        expect(settle(once, handoff: requestHandoffCollect), once);
      }
    });

    test('Back goes one screen back; only the first leaves', () {
      RequestPage? back(RequestPage page, [String handoff = '']) =>
          previousRequestPage(page, handoff: handoff, whereHasQuestion: true);
      expect(back(RequestPage.where), isNull);
      expect(back(RequestPage.items), RequestPage.where);
      expect(
        previousRequestPage(
          RequestPage.items,
          handoff: '',
          whereHasQuestion: false,
        ),
        isNull,
      );
      expect(back(RequestPage.handoff), RequestPage.items);
      expect(back(RequestPage.pickup), RequestPage.handoff);
      expect(
        back(RequestPage.compare, requestHandoffBringIn),
        RequestPage.handoff,
      );
      expect(
        back(RequestPage.compare, requestHandoffCollect),
        RequestPage.pickup,
      );
    });

    test('a kept draft opens on its screen', () {
      expect(requestPageOfDraftStep('where', handoff: ''), RequestPage.where);
      expect(
        requestPageOfDraftStep('where', handoff: '', whereAnswered: true),
        RequestPage.items,
      );
      expect(requestPageOfDraftStep('items', handoff: ''), RequestPage.items);
      expect(
        requestPageOfDraftStep('handoff', handoff: requestHandoffCollect),
        RequestPage.pickup,
      );
      expect(
        requestPageOfDraftStep('handoff', handoff: requestHandoffBringIn),
        RequestPage.handoff,
      );
      expect(
        requestPageOfDraftStep('compare', handoff: ''),
        RequestPage.compare,
      );
      expect(requestPageOfDraftStep('when', handoff: ''), RequestPage.when);
      expect(requestPageOfDraftStep('people', handoff: ''), RequestPage.people);
      // A step an older app kept: the companies, settled after.
      expect(requestPageOfDraftStep('rest', handoff: ''), RequestPage.compare);
    });

    test('the ways shown are the ways offered', () {
      expect(handoffChoicesShown(dropOff: true, pickup: true), [
        requestHandoffBringIn,
        requestHandoffCollect,
      ]);
      expect(handoffChoicesShown(dropOff: true, pickup: false), [
        requestHandoffBringIn,
      ]);
      expect(handoffChoicesShown(dropOff: false, pickup: false), isEmpty);
    });

    test('the words read aloud, and the help number', () {
      expect(speechLanguageTag('en'), 'en-US');
      expect(speechLanguageTag('fr'), 'fr-FR');
      expect(
        speechText(['How does it get there?', 'I drop it off', '', ' Next ']),
        'How does it get there? I drop it off. Next.',
      );
      expect(requestHelpUri.toString(), 'https://wa.me/13475596214');
    });
  });

  group('what is being sent', () {
    testWidgets('a tap adds one; minus and plus; minus to 0 removes it', (
      tester,
    ) async {
      await _pump(tester, _fake());
      await _tap(tester, 'request-mode:sea');
      expect(_title(tester), 'What are you sending?');
      expect(_qty(tester), isNull);
      // Nothing picked: Next is off, the bar says so.
      expect(requestButtonEnabled('request-items-next'), isFalse);
      expect(find.textContaining('nothing yet'), findsOneWidget);

      await _tap(tester, '$_phone:plus');
      expect(_qty(tester), '1');
      expect(requestButtonEnabled('request-items-next'), isTrue);
      expect(find.textContaining('Phone × 1'), findsOneWidget);
      await _tap(tester, '$_phone:plus');
      expect(_qty(tester), '2');
      await _tap(tester, '$_phone:minus');
      expect(_qty(tester), '1');
      await _tap(tester, '$_phone:minus');
      expect(_qty(tester), isNull);
      expect(requestButtonEnabled('request-items-next'), isFalse);
      // Every button is big enough to press.
      await _tap(tester, '$_phone:plus');
      for (final key in ['$_phone:minus', '$_phone:plus']) {
        final size = tester.getSize(find.byKey(Key(key)));
        expect(size.height, greaterThanOrEqualTo(44), reason: key);
        expect(size.width, greaterThanOrEqualTo(44), reason: key);
      }
    });
  });

  group('how it gets to the company', () {
    testWidgets('both ways: two photos; one tap moves on', (tester) async {
      await _pump(tester, _fake());
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, '$_phone:plus');
      await tapRequestNext(tester);
      expect(_title(tester), 'How does it get to the company?');
      expect(find.text('I drop it off'), findsOneWidget);
      expect(find.text('They pick it up'), findsOneWidget);
      expect(find.byKey(const Key('request-no-pickup-note')), findsNothing);
      await _tap(tester, 'request-bring-in');
      // Drop-off: prices at once, no address screen.
      expect(find.byKey(const Key('request-pickup-address')), findsNothing);
      expect(find.byKey(const Key('address-locate-big')), findsNothing);
      expect(find.byKey(const ValueKey('request-business:b1')), findsWidgets);
    });

    testWidgets('a way nobody offers is hidden, with a short note', (
      tester,
    ) async {
      await _pump(tester, _fake(collect: false));
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, '$_phone:plus');
      await tapRequestNext(tester);
      expect(find.byKey(const Key('request-bring-in')), findsOneWidget);
      expect(find.byKey(const Key('request-collect')), findsNothing);
      expect(find.text('They pick it up'), findsNothing);
      expect(find.text('Here, no company picks up yet.'), findsOneWidget);
    });

    testWidgets('neither way: the message from before', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: RequestHandoffQuestion(
              dropOff: false,
              pickup: false,
              chosen: '',
              onTap: (_) {},
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('request-bring-in')), findsNothing);
      expect(find.byKey(const Key('request-collect')), findsNothing);
      expect(find.byKey(const Key('request-no-handoff')), findsOneWidget);
    });

    testWidgets('pickup: the address screen, then prices', (tester) async {
      final fake = _fake();
      await _pump(tester, fake);
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, '$_phone:plus');
      await tapRequestNext(tester);
      await _tap(tester, 'request-collect');
      expect(_title(tester), 'Where do they pick it up?');
      expect(find.byKey(const Key('address-locate-big')), findsOneWidget);
      expect(find.text('Use where I am now'), findsOneWidget);
      expect(find.text('or type it'), findsOneWidget);
      expect(
        tester.getSize(find.byKey(const Key('address-locate-big'))).height,
        greaterThanOrEqualTo(44),
      );
      // No address: Continue waits.
      expect(requestButtonEnabled('request-see-prices'), isFalse);
      // Back keeps the way chosen and the items.
      await tester.tap(find.byKey(const Key('request-step-back')));
      await tester.pumpAndSettle();
      expect(
        find.byKey(const Key('request-handoff-tick:collect')),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const Key('request-step-back')));
      await tester.pumpAndSettle();
      expect(_qty(tester), '1');
    });
  });

  group('every question screen', () {
    testWidgets('Back keeps every answer, to the first screen', (tester) async {
      await _pump(tester, _fake());
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, '$_phone:plus');
      await _tap(tester, '$_phone:plus');
      await tapRequestNext(tester);
      await _tap(tester, 'request-bring-in');
      // The phone's own back, then the arrow.
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(
        find.byKey(const Key('request-handoff-tick:bring_in')),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const Key('request-step-back')));
      await tester.pumpAndSettle();
      expect(_qty(tester), '2');
      await tester.tap(find.byKey(const Key('request-step-back')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('request-mode-tick:sea')), findsOneWidget);
    });

    testWidgets('Listen reads the question and its choices; again stops', (
      tester,
    ) async {
      final speaker = _FakeSpeaker();
      await _pump(tester, _fake(), speaker: speaker);
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, '$_phone:plus');
      await tapRequestNext(tester);
      expect(find.text('Listen'), findsOneWidget);
      await tester.tap(find.byKey(const Key('request-listen')));
      await tester.pumpAndSettle();
      final (text, tag) = speaker.spoken.single;
      expect(tag, 'en-US');
      expect(text, contains('How does it get to the company?'));
      expect(text, contains('I drop it off'));
      expect(text, contains('They pick it up'));
      expect(find.text('Stop'), findsOneWidget);
      await tester.tap(find.byKey(const Key('request-listen')));
      await tester.pumpAndSettle();
      expect(speaker.stops, greaterThanOrEqualTo(1));
      expect(find.text('Listen'), findsOneWidget);
      expect(
        tester.getSize(find.byKey(const Key('request-listen'))).height,
        greaterThanOrEqualTo(44),
      );
    });

    testWidgets('Listen speaks French in French', (tester) async {
      final speaker = _FakeSpeaker();
      await _pump(
        tester,
        _fake(),
        speaker: speaker,
        locale: const Locale('fr'),
        width: 320,
      );
      await _tap(tester, 'request-mode:sea');
      expect(find.text('Écouter'), findsOneWidget);
      await tester.tap(find.byKey(const Key('request-listen')));
      await tester.pumpAndSettle();
      final (text, tag) = speaker.spoken.single;
      expect(tag, 'fr-FR');
      expect(text, contains('Qu’envoyez-vous ?'));
      expect(find.text('Arrêter'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('the WhatsApp help line on each screen opens Laawol', (
      tester,
    ) async {
      final opened = <Uri>[];
      final events = <(String, Map<String, Object>)>[];
      AppAnalytics.testSink = (name, props) => events.add((name, props));
      addTearDown(() => AppAnalytics.testSink = null);
      await _pump(
        tester,
        _fake(),
        openLink: (uri) async {
          opened.add(uri);
          return true;
        },
      );
      await _tap(tester, 'request-mode:sea');
      const help = Key('request-help-whatsapp');
      expect(find.text('Need help? Message us on WhatsApp'), findsOneWidget);
      await tester.tap(find.byKey(help));
      await tester.pumpAndSettle();
      expect(opened.single.toString(), 'https://wa.me/13475596214');
      expect(events.where((e) => e.$1 == 'request_help_tapped').single.$2, {
        'step': 'items',
      });
      await _tap(tester, '$_phone:plus');
      await tapRequestNext(tester);
      expect(find.byKey(help), findsOneWidget);
      await _tap(tester, 'request-collect');
      expect(find.byKey(help), findsOneWidget);
      expect(tester.getSize(find.byKey(help)).height, greaterThanOrEqualTo(44));
    });

    testWidgets('one screen view per screen, and the way tapped', (
      tester,
    ) async {
      final events = <(String, Map<String, Object>)>[];
      AppAnalytics.testSink = (name, props) => events.add((name, props));
      addTearDown(() => AppAnalytics.testSink = null);
      await _pump(tester, _fake());
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, '$_phone:plus');
      await _tap(tester, '$_phone:plus');
      await tapRequestNext(tester);
      await _tap(tester, 'request-collect');
      final screens = [
        for (final e in events)
          if (e.$1 == r'$screen') e.$2['name'],
      ];
      // Each once, in order: no screen is counted twice.
      expect(screens, [
        'Send a package - where',
        'Send a package - items',
        'Send a package - handoff',
        'Send a package - pickup',
      ]);
      expect(events.where((e) => e.$1 == 'handoff_tapped').single.$2, {
        'choice': 'collect',
      });
    });
  });

  test('every new word is in English and French, with its note', () {
    Map<String, Object?> read(String lang) =>
        jsonDecode(File('lib/l10n/app_$lang.arb').readAsStringSync())
            as Map<String, Object?>;
    final en = read('en');
    final fr = read('fr');
    final keys = [
      for (final k in en.keys)
        if (k.startsWith('sqs') ||
            k == 'adrUseWhereIAmNow' ||
            k == 'adrOrTypeIt')
          k,
    ];
    expect(keys.length, greaterThanOrEqualTo(20));
    for (final k in keys) {
      expect(fr[k], isA<String>(), reason: '$k in French');
      expect(fr[k], isNot(en[k]), reason: '$k is translated');
      expect(en['@$k'], isA<Map<String, Object?>>(), reason: '@$k in English');
      expect(fr['@$k'], isA<Map<String, Object?>>(), reason: '@$k in French');
      expect(
        (en['@$k'] as Map)['description'],
        isA<String>(),
        reason: '@$k description',
      );
    }
  });
}
