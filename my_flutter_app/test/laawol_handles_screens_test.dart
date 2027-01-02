import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_ask_screen.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/laawol_handles.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/best_price_sheet.dart';
import 'package:my_flutter_app/widgets/handled_countdown.dart';
import 'package:my_flutter_app/widgets/package_ask_widgets.dart';
import 'package:my_flutter_app/widgets/package_form_clarity_widgets.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §6): the customer's
/// screens and the company's card, in English and narrow French.

final _now = DateTime.utc(2027, 1, 4, 15);

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  double width = 360,
  double height = 3000,
  bool settle = true,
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
      home: child,
    ),
  );
  if (settle) {
    await tester.pumpAndSettle();
  } else {
    await tester.pump();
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

Map<String, Object?> _option(String id, String name) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': 12000,
  'bringIn': {
    'available': true,
    'locations': [
      {
        'id': 'loc1',
        'label': 'Bronx shop',
        'address': '1 Main St',
        'hours': RequestWeekHours.standard().toMap(),
      },
    ],
  },
  'collect': {'available': false},
  'routes': {
    'sea': {
      'items': [
        {
          'id': 'i_phone_$id',
          'categoryId': 'electronics',
          'label': 'Phone',
          'priceCents': 4000,
          'includedLb': 0,
        },
      ],
      'perLbCents': <String, int>{},
    },
    'air': null,
  },
  'departures': {
    'sea': {'dateKey': '', 'source': 'none'},
    'air': {'dateKey': '', 'source': 'none'},
  },
};

RequestOptions _options({bool on = true}) => RequestOptions.fromResponse({
  'options': [_option('b1', 'Conakry Express'), _option('b2', 'Baobab')],
  'askEnabled': true,
  'laawolHandles': {'enabled': on, 'windowHours': 24, 'closedDays': <String>[]},
});

Map<String, dynamic> _ask(Map<String, dynamic> handling) => {
  'id': 'ask1',
  'token': 'ask_tok',
  'status': 'open',
  'destination': {'id': 'guinea', 'name': 'Guinea'},
  'handoff': 'bring_in',
  'pieces': [
    {'id': 'p1', 'kind': 'other', 'description': 'TV'},
  ],
  'count': 2,
  'now': _now.millisecondsSinceEpoch,
  'endsAt': _now.millisecondsSinceEpoch + 48 * 3600 * 1000,
  'canChoose': true,
  'canCancel': true,
  'handling': handling,
  'offers': [
    {
      'requestId': 'r-a',
      'businessId': 'a',
      'businessName': 'Keren Shipping and Transport Services',
      'state': 'priced',
      'totalCents': 20000,
      'version': 1,
      'choosable': true,
      'questions': <Object>[],
      'when': {'locations': <Object>[]},
    },
  ],
};

PackageAsk _parsed(Map<String, dynamic> handling) =>
    PackageAsk.fromMap(_ask(handling), deviceNow: _now);

const _waiting = {
  'priority': 'both',
  'ready': true,
  'code': 'R-7KQ2',
  'phase': 'waiting',
  'deadline': '2027-01-06T15:00:00Z',
  'callPhoneE164': '+19175550000',
};

void main() {
  group('the form', () {
    Future<FakePackageRequests> toHow(
      WidgetTester tester, {
      bool on = true,
      Locale locale = const Locale('en'),
      double width = 360,
    }) async {
      final fake = FakePackageRequests()..options = _options(on: on);
      await _pump(
        tester,
        PackageRequestFormScreen(
          service: fake,
          customer: const RequestCustomer(
            uid: 'u1',
            name: 'Fatou Diallo',
            phone: '+19175551234',
          ),
          clock: () => _now,
          photoPicker: (_) async => null,
          addressSuggestions: (_) async => const [],
        ),
        locale: locale,
        width: width,
        height: 2000,
      );
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, 'request-item-phone|electronics:plus');
      await _tap(tester, 'request-bring-in');
      return fake;
    }

    testWidgets('one tap per question, then the handled request is sent', (
      tester,
    ) async {
      final fake = await toHow(tester);
      expect(find.byKey(const Key('handled-how:laawol')), findsOneWidget);
      expect(find.byKey(const Key('handled-how:compare')), findsOneWidget);
      await _tap(tester, 'handled-how:laawol');
      await _tap(tester, 'handled-priority:fast');
      await _tap(tester, 'handled-ready:yes');
      expect(find.byKey(const Key('ask-send')), findsOneWidget);
      // Say less: nothing about how companies answer above Send.
      expect(find.byKey(const Key('request-trust-line')), findsNothing);
      await _type(tester, 'request-sender-name', 'Fatou Diallo');
      await _type(tester, 'request-receiver-name', 'Mariama Bah');
      await _type(tester, 'request-receiver-phone', '621234567');
      fake.askSubmitted = const AskSubmitted(
        askId: 'ask1',
        token: 'ask_tok',
        handled: true,
      );
      fake.askByToken = _parsed(_waiting);
      await tester.ensureVisible(find.byKey(const Key('ask-send')));
      await tester.tap(find.byKey(const Key('ask-send')));
      await tester.pumpAndSettle(const Duration(milliseconds: 100));
      final sent = fake.of('submitPackageRequest').single;
      expect(sent['handling'], {'priority': 'fast', 'ready': true});
      expect(sent['askAll'], isTrue);
      expect(find.byKey(const Key('handled-waiting')), findsOneWidget);
      expect(tester.takeException(), isNull);
      // The countdown's timer goes with the screen.
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('switched off, the form is as before', (tester) async {
      await toHow(tester, on: false);
      expect(find.byKey(const Key('handled-how:laawol')), findsNothing);
      expect(find.byKey(const Key('ask-select-all')), findsOneWidget);
    });

    testWidgets('French on a narrow phone', (tester) async {
      await toHow(tester, locale: const Locale('fr'), width: 320);
      expect(tester.takeException(), isNull);
      await _tap(tester, 'handled-how:laawol');
      expect(tester.takeException(), isNull);
      await _tap(tester, 'handled-priority:both');
      expect(find.byKey(const Key('handled-ready:yes')), findsOneWidget);
      expect(tester.takeException(), isNull);
      await _tap(tester, 'handled-ready:no');
      await reachRequestPart(tester, find.byKey(const Key('ask-send')));
      expect(find.byKey(const Key('ask-send')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  testWidgets('the countdown ticks, ends once and leaves no timer', (
    tester,
  ) async {
    var now = _now;
    var over = 0;
    await _pump(
      tester,
      Scaffold(
        body: HandledCountdown(
          deadline: _now.add(const Duration(seconds: 2)),
          clock: () => now,
          onOver: () => over++,
        ),
      ),
      settle: false,
    );
    expect(find.text('02'), findsOneWidget);
    for (var i = 0; i < 4; i++) {
      now = now.add(const Duration(seconds: 1));
      await tester.pump(const Duration(seconds: 1));
    }
    expect(find.byKey(const Key('handled-coming')), findsOneWidget);
    expect(over, 1);
  });

  for (final locale in const [Locale('en'), Locale('fr')]) {
    testWidgets('waiting page, $locale: countdown and call, no price', (
      tester,
    ) async {
      final fake = FakePackageRequests()..askByToken = _parsed(_waiting);
      await _pump(
        tester,
        PackageAskScreen(token: 'ask_tok', service: fake, clock: () => _now),
        locale: locale,
        width: 320,
      );
      expect(find.byKey(const Key('handled-countdown')), findsOneWidget);
      expect(find.text('48'), findsOneWidget);
      expect(find.byKey(const Key('handled-call-laawol')), findsOneWidget);
      expect(find.textContaining('Keren'), findsNothing);
      expect(find.textContaining(r'$200'), findsNothing);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('result page, $locale: one price and Accept', (tester) async {
      final fake = FakePackageRequests()
        ..askByToken = _parsed({
          ..._waiting,
          'phase': 'result',
          'result': {'requestId': 'r-a', 'tag': 'both', 'otherCount': 1},
        });
      await _pump(
        tester,
        PackageAskScreen(token: 'ask_tok', service: fake, clock: () => _now),
        locale: locale,
        width: 320,
      );
      expect(find.byKey(const Key('handled-result')), findsOneWidget);
      expect(find.byKey(const Key('handled-accept')), findsOneWidget);
      expect(find.textContaining('200'), findsWidgets);
      expect(find.byKey(const Key('handled-waiting')), findsNothing);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('best price card, $locale', (tester) async {
      final fake = FakePackageRequests();
      var answered = 0;
      await _pump(
        tester,
        Scaffold(
          body: SingleChildScrollView(
            child: BestPriceCard(
              businessId: 'b1',
              requestId: 'r1',
              ask: const BestPriceAsk(fromCents: 20000, floorCents: 16000),
              service: fake,
              answerByMs: _now.millisecondsSinceEpoch,
              onAnswered: () => answered++,
            ),
          ),
        ),
        locale: locale,
        width: 320,
      );
      await tester.enterText(find.byKey(const Key('best-price-input')), '100');
      await tester.enterText(find.byKey(const Key('best-price-input')), '150');
      await tester.tap(find.byKey(const Key('best-price-send')));
      await tester.pumpAndSettle();
      expect(fake.of('answerBetterPrice'), isEmpty);
      final l10n = AppLocalizations.of(
        tester.element(find.byKey(const Key('best-price-card'))),
      )!;
      final tooLow = l10n.lhErrBestPriceTooLow(formatRequestCents(16000));
      expect(find.text(tooLow), findsOneWidget);
      // The error goes as soon as the amount is edited.
      await tester.enterText(find.byKey(const Key('best-price-input')), '15');
      await tester.pump();
      expect(find.text(tooLow), findsNothing);
      await tester.enterText(find.byKey(const Key('best-price-input')), '180');
      await tester.tap(find.byKey(const Key('best-price-send')));
      await tester.pumpAndSettle();
      expect(fake.of('answerBetterPrice').single['cents'], 18000);
      expect(answered, 1);
      expect(tester.takeException(), isNull);
    });
  }

  for (final locale in const [Locale('en'), Locale('fr')]) {
    testWidgets('weekend, $locale: one line says when, not two', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..askByToken = _parsed({
          ..._waiting,
          'deadline': '2027-01-04T23:00:00Z',
          'pausedKind': 'weekend',
        });
      await _pump(
        tester,
        PackageAskScreen(
          token: 'ask_tok',
          service: fake,
          clock: () => DateTime.utc(2027, 1, 2, 16),
        ),
        locale: locale,
        width: 320,
      );
      final line = tester.widget<Text>(find.byKey(const Key('handled-by')));
      expect(
        line.data,
        locale.languageCode == 'fr'
            ? "Week-end : votre prix d'ici lundi 18:00."
            : 'Weekend: your price by Monday 6:00 PM.',
      );
      expect(find.textContaining(RegExp(r'^(By|D.ici) ')), findsNothing);
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    });

    testWidgets('photo pop-up on Laawol\'s path, $locale', (tester) async {
      await _pump(
        tester,
        const Scaffold(body: PhotoReminderSheet(handled: true)),
        locale: locale,
        width: 320,
      );
      expect(
        tester.widget<Text>(find.byKey(const Key('photo-reminder-body'))).data,
        locale.languageCode == 'fr'
            ? 'Une photo aide à obtenir votre prix.'
            : 'A photo helps get your price.',
      );
      expect(find.textContaining('business'), findsNothing);
      expect(find.textContaining('entreprise'), findsNothing);
    });
  }

  testWidgets('a handled request says no company count', (tester) async {
    final request = PackageRequest.fromMap('r1', {
      'code': 'R-ABCDE',
      'askId': 'ask1',
      'handledBy': 'laawol',
      'handling': {'by': 'laawol', 'ready': true},
      'ask': {'state': 'open', 'count': 3},
    });
    await _pump(tester, Scaffold(body: AskOpenBlock(request: request)));
    final l10n = AppLocalizations.of(
      tester.element(find.byType(AskOpenBlock)),
    )!;
    expect(find.text(l10n.hbnPriceRequest), findsOneWidget);
    expect(find.text(l10n.askOpenTo(3)), findsNothing);
  });
  // Simulator test 2027-01-02: a company's card offered "Change my price" and
  // "You can still send a lower one" on a FINAL handled price (the server
  // refuses handled_price_final; the website hides both).
  for (final locale in const [Locale('en'), Locale('fr')]) {
    testWidgets('a final handled price, $locale: no lower-price promise', (
      tester,
    ) async {
      final request = PackageRequest.fromMap('r1', {
        'code': 'R-ABCDE',
        'askId': 'ask1',
        'status': 'estimate_sent',
        'handledBy': 'laawol',
        'handling': {
          'by': 'laawol',
          'ready': true,
          'final': true,
          'bestPriceAsk': {
            'askedAtMs': 1,
            'fromCents': 27000,
            'floorCents': 24300,
            'answer': 'best',
            'priceCents': 27000,
            'answeredAtMs': 2,
          },
        },
        'estimate': {'totalCents': 27000, 'version': 1},
        'ask': {'state': 'open', 'count': 3, 'endsAtMs': 1799280000000},
      });
      await _pump(
        tester,
        Scaffold(
          body: Column(
            children: [
              HandledRequestTags(request: request),
              AskListPriceBlock(request: request),
            ],
          ),
        ),
        locale: locale,
      );
      final l10n = AppLocalizations.of(
        tester.element(find.byType(AskListPriceBlock)),
      )!;
      expect(find.byKey(const Key('handled-best-sent')), findsOneWidget);
      expect(find.text(l10n.lhBestFinal), findsOneWidget);
      expect(find.byKey(const Key('ask-list-price-hint')), findsNothing);
      expect(find.byKey(const Key('ask-change-price')), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }
}
