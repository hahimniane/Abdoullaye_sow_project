import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/l10n/app_localizations_en.dart';
import 'package:my_flutter_app/l10n/app_localizations_fr.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_bargain.dart';
import 'package:my_flutter_app/services/package_request_service.dart'
    show RequestFailure;
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/waiting_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_bargain_widgets.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';

import 'fixtures/fake_package_requests.dart';

/// Ask for a better price (docs/ASK_DISCOUNT.md): the floor math, the
/// checks, reading the views, the settings, the payloads, the words, and the
/// two small widgets.
Future<void> _pump(WidgetTester tester, Widget child) async {
  tester.view.physicalSize = const Size(800, 1600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: Scaffold(body: SingleChildScrollView(child: child)),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  waitingBargainTests();
  group('ask checks', () {
    test('empty and zero need a price', () {
      for (final typed in ['', ' ', 'abc', '0', '0.00']) {
        expect(
          bargainAskProblem(typed: typed, totalCents: 100000),
          bargainAmountRequired,
          reason: typed,
        );
      }
    });
    test('not lower than the total', () {
      expect(
        bargainAskProblem(typed: '1000', totalCents: 100000),
        'bargain_not_lower',
      );
      expect(
        bargainAskProblem(typed: '1200', totalCents: 100000),
        'bargain_not_lower',
      );
    });
    test('no floor on this phone: any lower price goes to the server', () {
      expect(bargainAskProblem(typed: '5', totalCents: 100000), isNull);
      expect(bargainAskProblem(typed: '999.99', totalCents: 100000), isNull);
    });
    test('reads "12,50" as twelve fifty', () {
      expect(readBargainCents('12,50'), 1250);
    });
  });

  group('counter checks', () {
    test('strictly between the customer price and the total', () {
      String? p(String t) => bargainCounterProblem(
        typed: t,
        askedCents: 90000,
        totalCents: 100000,
      );
      expect(p('950'), isNull);
      expect(p('900.01'), isNull);
      expect(p('999.99'), isNull);
      expect(p('900'), 'bargain_counter_invalid');
      expect(p('1000'), 'bargain_counter_invalid');
      expect(p('1100'), 'bargain_counter_invalid');
      expect(p('850'), 'bargain_counter_invalid');
      expect(p(''), bargainAmountRequired);
    });
    test('no counter when no cent fits between', () {
      const b = Bargain(askedCents: 999, fromCents: 1000, floorCents: 900);
      expect(bargainCanCounter(b, 1000), isFalse);
      expect(bargainCanCounter(b, 1001), isTrue);
    });
  });

  group('reading the views', () {
    test('a view with no bargain fields reads as nothing', () {
      final v = BargainView.fromMap(const {});
      expect(v.bargain, isNull);
      expect(v.open, isFalse);
      expect(v.canAsk, isFalse);
      expect(v.tooLate, isFalse);
    });
    test('an open view', () {
      final v = BargainView.fromMap(const {
        'bargainOpen': true,
        'bargainClosedReason': '',
      });
      expect(v.canAsk, isTrue);
    });
    test('too late', () {
      final v = BargainView.fromMap(const {
        'bargainOpen': false,
        'bargainClosedReason': 'late',
      });
      expect(v.tooLate, isTrue);
      expect(v.canAsk, isFalse);
    });
    test('a waiting bargain, then yes / counter / best', () {
      Bargain? read(Map<String, Object?> extra) => Bargain.fromMap({
        'askedCents': 90000,
        'fromCents': 100000,
        'floorCents': 90000,
        'askedAtMs': 5,
        ...extra,
      });
      final waiting = read({'state': 'waiting'})!;
      expect(waiting.isWaiting, isTrue);
      expect(bargainNeedsAnswer(waiting), isTrue);
      final yes = read({'state': 'yes', 'answeredCents': 90000})!;
      expect(yes.isYes && yes.lowered, isTrue);
      final counter = read({'state': 'counter', 'answeredCents': 95000})!;
      expect(counter.isCounter && counter.lowered, isTrue);
      expect(counter.answeredCents, 95000);
      final best = read({'state': 'best'})!;
      expect(best.isBest && !best.lowered, isTrue);
      expect(bargainNeedsAnswer(best), isFalse);
      expect(bargainNeedsAnswer(null), isFalse);
    });
    test('garbage is not a bargain', () {
      expect(Bargain.fromMap(null), isNull);
      expect(Bargain.fromMap('x'), isNull);
      expect(Bargain.fromMap(const {}), isNull);
      expect(Bargain.fromMap(const {'state': 'yes'}), isNull);
    });
    test('a request and an ask offer carry the view', () {
      final request = PackageRequest.fromMap('r1', const {
        'status': 'estimate_sent',
        'bargainOpen': true,
        'bargain': {
          'askedCents': 9000,
          'fromCents': 10000,
          'floorCents': 9000,
          'state': 'waiting',
        },
      });
      expect(request.bargain.open, isTrue);
      expect(request.bargain.bargain!.isWaiting, isTrue);
      final offer = AskOffer.fromMap(const {
        'requestId': 'c1',
        'bargainOpen': true,
      });
      expect(offer.bargain.canAsk, isTrue);
      expect(
        AskOffer.fromMap(const {'requestId': 'c2'}).bargain.canAsk,
        isFalse,
      );
    });
  });

  group('the business setting', () {
    test('never set = on, 10%', () {
      final s = PackageRequestSettings.fromBusiness(const {});
      expect(s.bargain, const BargainSettings());
      expect(s.bargain.on, isTrue);
      expect(s.bargain.maxPercent, 10);
    });
    test('read from packageRequestSettings.bargain', () {
      final s = PackageRequestSettings.fromBusiness(const {
        'packageRequestSettings': {
          'bargain': {'on': false, 'maxPercent': 25},
        },
      });
      expect(s.bargain.on, isFalse);
      expect(s.bargain.maxPercent, 25);
    });
    test('an impossible percent falls back to 10', () {
      final s = BargainSettings.fromBusiness(const {
        'packageRequestSettings': {
          'bargain': {'on': true, 'maxPercent': 99},
        },
      });
      expect(s.maxPercent, 10);
    });
    test('the drop-down is 5..50 and valid', () {
      expect(bargainPercentOptions, [5, 10, 15, 20, 25, 30, 40, 50]);
      expect(bargainPercentOptions.every(bargainPercentValid), isTrue);
      expect(bargainPercentValid(4), isFalse);
      expect(bargainPercentValid(51), isFalse);
    });
    test('goes out as `bargain` in the settings payload', () {
      final body = requestSettingsPayload(
        businessId: 'b1',
        acceptRequests: true,
        openingHours: const {},
        pickupEnabled: false,
        pickupAreas: '',
        cardBarrelBooking: false,
        bargain: const BargainSettings(on: false, maxPercent: 30),
      );
      expect(body['bargain'], {'on': false, 'maxPercent': 30});
      final without = requestSettingsPayload(
        businessId: 'b1',
        acceptRequests: true,
        openingHours: const {},
        pickupEnabled: false,
        pickupAreas: '',
        cardBarrelBooking: false,
      );
      expect(without.containsKey('bargain'), isFalse);
    });
    test('the notice is remembered under one key per business', () {
      expect(bargainNoticeKey('b1'), isNot(bargainNoticeKey('b2')));
    });
  });

  group('payloads', () {
    test('askBetterPrice: a single request sends its token', () {
      expect(
        askBetterPricePayload(requestId: 'r1', cents: 90000, token: 'tok'),
        {'requestId': 'r1', 'cents': 90000, 'token': 'tok'},
      );
    });
    test('askBetterPrice: an ask child sends the ask id too', () {
      expect(
        askBetterPricePayload(
          requestId: 'c1',
          cents: 90000,
          token: 'tok',
          askId: 'a1',
        ),
        {'requestId': 'c1', 'cents': 90000, 'token': 'tok', 'askId': 'a1'},
      );
    });
    test('answerBetterPrice: cents only for a counter', () {
      expect(
        answerBetterPricePayload(
          businessId: 'b',
          requestId: 'r',
          answer: bargainAnswerCounter,
          cents: 95000,
        ),
        {
          'businessId': 'b',
          'requestId': 'r',
          'answer': 'counter',
          'cents': 95000,
        },
      );
      expect(
        answerBetterPricePayload(
          businessId: 'b',
          requestId: 'r',
          answer: bargainAnswerYes,
          cents: 90000,
        ).containsKey('cents'),
        isFalse,
      );
      expect(
        answerBetterPricePayload(
          businessId: 'b',
          requestId: 'r',
          answer: bargainAnswerBest,
        )['answer'],
        'best',
      );
    });
    test('the answer response', () {
      final a = BargainAnswered.fromResponse({
        'ok': true,
        'totalCents': 90000,
        'bargain': {
          'askedCents': 90000,
          'fromCents': 100000,
          'floorCents': 90000,
          'state': 'yes',
          'answeredCents': 90000,
        },
      });
      expect(a.totalCents, 90000);
      expect(a.bargain!.isYes, isTrue);
      expect(BargainAnswered.fromResponse(null).totalCents, isNull);
    });
  });

  group('every refusal code has words', () {
    for (final l10n in <AppLocalizations>[
      AppLocalizationsEn(),
      AppLocalizationsFr(),
    ]) {
      test('in ${l10n.localeName}', () {
        for (final code in bargainRefusalCodes) {
          final text = requestReasonText(l10n, code);
          expect(text, isNotNull, reason: code);
          expect(text!.trim(), isNotEmpty, reason: code);
        }
        // Different codes, different sentences (late has its own).
        expect(
          requestReasonText(l10n, 'bargain_too_low'),
          isNot(requestReasonText(l10n, 'bargain_not_lower')),
        );
      });
    }
  });

  group('the customer block', () {
    testWidgets('open: a button that asks', (tester) async {
      var asked = 0;
      await _pump(
        tester,
        BargainCustomerBlock(
          view: const BargainView(open: true),
          onAsk: () => asked++,
        ),
      );
      expect(find.text('Ask for a better price'), findsOneWidget);
      await tester.tap(find.byKey(const Key('bargain-ask')));
      expect(asked, 1);
      expect(
        tester.getSize(find.byKey(const Key('bargain-ask'))).height,
        greaterThanOrEqualTo(44),
      );
    });

    testWidgets('waiting, answered, best, too late', (tester) async {
      const base = {
        'askedCents': 90000,
        'fromCents': 100000,
        'floorCents': 90000,
      };
      await _pump(
        tester,
        BargainCustomerBlock(
          view: BargainView(bargain: Bargain.fromMap({...base})),
          onAsk: null,
        ),
      );
      expect(
        find.text('You asked for \$900.00. Waiting for the business.'),
        findsOneWidget,
      );
      await _pump(
        tester,
        BargainCustomerBlock(
          view: BargainView(
            bargain: Bargain.fromMap({
              ...base,
              'state': 'counter',
              'answeredCents': 95000,
            }),
          ),
          onAsk: null,
        ),
      );
      expect(find.text('Was \$1,000.00, now \$950.00'), findsOneWidget);
      await _pump(
        tester,
        BargainCustomerBlock(
          view: BargainView(
            bargain: Bargain.fromMap({...base, 'state': 'best'}),
          ),
          onAsk: null,
        ),
      );
      expect(find.text('This is their best price.'), findsOneWidget);
      await _pump(
        tester,
        const BargainCustomerBlock(
          view: BargainView(closedReason: 'late'),
          onAsk: null,
        ),
      );
      expect(
        find.text('Too late to bargain. You can still choose this price.'),
        findsOneWidget,
      );
    });

    testWidgets('closed for other reasons draws nothing', (tester) async {
      await _pump(
        tester,
        const BargainCustomerBlock(
          view: BargainView(closedReason: 'off'),
          onAsk: null,
        ),
      );
      expect(find.byKey(const Key('bargain-ask')), findsNothing);
      expect(find.byKey(const Key('bargain-status')), findsNothing);
    });

    testWidgets('tries closed: their price stays, no ask button', (
      tester,
    ) async {
      await _pump(
        tester,
        const BargainCustomerBlock(
          view: BargainView(closedReason: 'tries'),
          onAsk: null,
          businessName: 'Keren',
          totalCents: 100000,
        ),
      );
      expect(find.byKey(const Key('bargain-ask')), findsNothing);
      expect(
        find.text(
          'That is too low for Keren. You can still choose their price of '
          '\$1,000.00.',
        ),
        findsOneWidget,
      );
    });

    testWidgets('the sheet: no limit shown, too low keeps it open', (
      tester,
    ) async {
      bool? sent;
      final tried = <int>[];
      final replies = <Object?>[
        RequestFailure(
          parseRequestRefusal('failed-precondition', {
            'reason': 'bargain_too_low',
            'triesLeft': 1,
          }),
        ),
        RequestFailure(
          parseRequestRefusal('failed-precondition', {
            'reason': 'bargain_too_low',
            'triesLeft': 0,
          }),
        ),
      ];
      await _pump(
        tester,
        Builder(
          builder: (context) => TextButton(
            key: const Key('open'),
            onPressed: () async => sent = await showBargainAskSheet(
              context,
              totalCents: 100000,
              businessName: 'Keren',
              submit: (cents) async {
                tried.add(cents);
                if (replies.isNotEmpty) throw replies.removeAt(0)!;
              },
            ),
            child: const Text('open'),
          ),
        ),
      );
      await tester.tap(find.byKey(const Key('open')));
      await tester.pumpAndSettle();
      expect(find.text('What price would work for you?'), findsOneWidget);
      expect(find.textContaining('Lowest'), findsNothing);
      expect(find.textContaining('%'), findsNothing);
      expect(
        find.text(
          'You can ask Keren once. If they do not answer, their price stays '
          'and you can still choose it.',
        ),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const Key('bargain-send')));
      await tester.pumpAndSettle();
      expect(find.text('Type a price.'), findsOneWidget);
      await tester.enterText(find.byKey(const Key('bargain-field')), '1000');
      await tester.tap(find.byKey(const Key('bargain-send')));
      await tester.pumpAndSettle();
      expect(
        find.text('Type a price lower than the one shown.'),
        findsOneWidget,
      );
      expect(tried, isEmpty);
      await tester.enterText(find.byKey(const Key('bargain-field')), '100');
      await tester.tap(find.byKey(const Key('bargain-send')));
      await tester.pumpAndSettle();
      expect(
        find.text('That is too low for Keren. Try a higher price.'),
        findsOneWidget,
      );
      expect(find.text('1 try left'), findsOneWidget);
      await tester.enterText(find.byKey(const Key('bargain-field')), '200');
      await tester.tap(find.byKey(const Key('bargain-send')));
      await tester.pumpAndSettle();
      expect(
        find.textContaining('You can still choose their price of \$1,000.00'),
        findsOneWidget,
      );
      expect(find.byKey(const Key('bargain-field')), findsOneWidget);
      expect(tried, [10000, 20000]);
      expect(sent, isNull);
    });

    testWidgets('the sheet pops true when the ask goes through', (
      tester,
    ) async {
      bool? sent;
      await _pump(
        tester,
        Builder(
          builder: (context) => TextButton(
            key: const Key('open'),
            onPressed: () async => sent = await showBargainAskSheet(
              context,
              totalCents: 100000,
              businessName: 'Keren',
              submit: (_) async {},
            ),
            child: const Text('open'),
          ),
        ),
      );
      await tester.tap(find.byKey(const Key('open')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const Key('bargain-field')), '920');
      await tester.tap(find.byKey(const Key('bargain-send')));
      await tester.pumpAndSettle();
      expect(sent, isTrue);
    });
  });

  group('the business card', () {
    const waiting = Bargain(
      askedCents: 90000,
      fromCents: 100000,
      floorCents: 90000,
    );

    testWidgets('three buttons, the title with both prices', (tester) async {
      final answers = <(String, int?)>[];
      await _pump(
        tester,
        BargainBusinessCard(
          bargain: waiting,
          totalCents: 100000,
          onAnswer: (a, c) async => answers.add((a, c)),
        ),
      );
      expect(
        find.text('The customer asks for \$900.00 (your price \$1,000.00)'),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const Key('bargain-yes')));
      await tester.tap(find.byKey(const Key('bargain-best')));
      expect(answers, [('yes', 90000), ('best', null)]);
    });

    testWidgets('a counter must be between', (tester) async {
      final answers = <(String, int?)>[];
      await _pump(
        tester,
        BargainBusinessCard(
          bargain: waiting,
          totalCents: 100000,
          onAnswer: (a, c) async => answers.add((a, c)),
        ),
      );
      await tester.tap(find.byKey(const Key('bargain-counter')));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const Key('bargain-counter-field')),
        '1000',
      );
      await tester.tap(find.byKey(const Key('bargain-counter-send')));
      await tester.pumpAndSettle();
      expect(answers, isEmpty);
      expect(find.byKey(const Key('bargain-counter-field')), findsOneWidget);
      await tester.enterText(
        find.byKey(const Key('bargain-counter-field')),
        '950',
      );
      await tester.tap(find.byKey(const Key('bargain-counter-send')));
      await tester.pumpAndSettle();
      expect(answers, [('counter', 95000)]);
    });

    testWidgets('answered: one line, no buttons', (tester) async {
      await _pump(
        tester,
        BargainBusinessCard(
          bargain: Bargain.fromMap(const {
            'askedCents': 90000,
            'fromCents': 100000,
            'floorCents': 90000,
            'state': 'best',
          }),
          totalCents: 100000,
          onAnswer: (a, c) async {},
        ),
      );
      expect(find.byKey(const Key('bargain-answered')), findsOneWidget);
      expect(find.byKey(const Key('bargain-yes')), findsNothing);
    });
  });

  group('the fake service', () {
    test('records both calls', () async {
      final fake = FakePackageRequests();
      await fake.askBetterPrice(
        askBetterPricePayload(requestId: 'r', cents: 1, token: 't'),
      );
      await fake.answerBetterPrice(
        answerBetterPricePayload(
          businessId: 'b',
          requestId: 'r',
          answer: bargainAnswerBest,
        ),
      );
      expect(fake.calls.map((c) => c.$1), [
        'askBetterPrice',
        'answerBetterPrice',
      ]);
    });
  });
}

void waitingBargainTests() {
  PackageRequest req(String status, {String state = 'waiting', int at = 0}) =>
      PackageRequest.fromMap('r-$status-$state', {
        'status': status,
        'createdAt': 1000,
        'bargain': {
          'askedCents': 90000,
          'fromCents': 100000,
          'floorCents': 90000,
          'askedAtMs': at,
          'state': state,
        },
      });

  group('a waiting bargain needs the business', () {
    test('counts as waiting and as needs-you', () {
      final waiting = req('estimate_sent');
      expect(requestHasWaitingBargain(waiting), isTrue);
      expect(businessStageOf(waiting), BusinessRequestStage.needsEstimate);
      expect(waitingForBusiness([waiting]), [waiting]);
    });
    test('an answered bargain or a confirmed request does not', () {
      final answered = req('estimate_sent', state: 'best');
      final confirmed = req('confirmed');
      expect(waitingForBusiness([answered, confirmed]), isEmpty);
      expect(
        businessStageOf(answered),
        BusinessRequestStage.waitingForCustomer,
      );
    });
    test('its wait starts when the customer asked', () {
      final r = req('estimate_sent', at: 5000);
      expect(waitingSince(r), DateTime.fromMillisecondsSinceEpoch(5000));
    });
    test('bargain_none has words; too_low carries tries, not a floor', () {
      expect(
        requestReasonText(AppLocalizationsEn(), 'bargain_none'),
        isNotNull,
      );
      final refusal = parseRequestRefusal('failed-precondition', {
        'reason': 'bargain_too_low',
        'triesLeft': 2,
      });
      expect(refusal.has('bargain_too_low'), isTrue);
      expect(refusal.triesLeft, 2);
    });
  });
}
