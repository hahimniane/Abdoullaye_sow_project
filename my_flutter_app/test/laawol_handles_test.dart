import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:my_flutter_app/services/laawol_handles.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_requests.dart';

/// "Laawol gets my best price": the pure parts (docs/LAAWOL_HANDLES.md).
void main() {
  setUpAll(() => initializeDateFormatting());

  test('the countdown boxes, past 24 hours and never below zero', () {
    final parts = countdownParts(
      const Duration(hours: 49, minutes: 5, seconds: 7),
    );
    expect((parts.hours, parts.minutes, parts.seconds), ('49', '05', '07'));
    final over = countdownParts(const Duration(seconds: -3));
    expect((over.hours, over.minutes, over.seconds), ('00', '00', '00'));
  });

  test('the config is off without the server saying so', () {
    expect(LaawolHandlesConfig.fromMap(null).enabled, isFalse);
    final on = LaawolHandlesConfig.fromMap({
      'enabled': true,
      'fastWindowHours': 4,
      'closedDays': ['2027-01-02', '2027-01-03'],
    });
    expect(on.windowHours, 24);
    expect(on.hoursFor(HandlingPriority.fast), 4);
    expect(on.hoursFor(HandlingPriority.price), 24);
    // Saturday 11 AM New York: the next open day at 6:00 PM, over a weekend
    // ("Weekend: your price by Monday 6:00 PM.").
    final answer = on.answerBy(
      DateTime.utc(2027, 1, 2, 16),
      HandlingPriority.both,
    );
    expect(answer.deadline, DateTime.utc(2027, 1, 4, 23));
    expect(answer.paused, 'weekend');
    // Fastest: Monday 12:00 PM.
    expect(
      on.answerBy(DateTime.utc(2027, 1, 2, 16), HandlingPriority.fast).deadline,
      DateTime.utc(2027, 1, 4, 17),
    );
  });

  test('time words, New York, in both languages', () {
    final at = DateTime.utc(2027, 1, 6, 15);
    expect(handledDateTimeText(at, 'en'), 'Wed, Jan 6, 10:00 AM');
    expect(handledDayTimeText(at, 'en'), 'Wednesday 10:00 AM');
    expect(handledDayTimeText(at, 'fr'), 'mercredi 10:00');
  });

  test('listed items are named by their merged key, once', () {
    final route = [
      {'id': 'i_tv', 'categoryId': 'fragile', 'label': ' TV '},
    ];
    final once = keyedPieces([
      {'priceItemId': 'i_tv', 'count': 1},
      {'kind': 'other'},
    ], route);
    expect((once.first as Map)['priceItemId'], 'fragile|tv');
    expect(once.last, {'kind': 'other'});
    expect(keyedPieces(once, route), once);
  });

  test('the customer view of a handled ask', () {
    expect(HandledAskView.fromMap(null), isNull);
    final view = HandledAskView.fromMap({
      'priority': 'fast',
      'phase': 'result',
      'deadline': '2027-01-06T15:00:00Z',
      'result': {'requestId': 'r-a', 'tag': 'price', 'otherCount': 2},
    })!;
    expect(view.phase, HandledPhase.result);
    expect(view.deadline, DateTime.utc(2027, 1, 6, 15));
    expect(view.result!.tag, HandlingPriority.price);
    expect(view.result!.otherCount, 2);
  });

  test('the best price answer', () {
    const ask = BestPriceAsk(fromCents: 20000, floorCents: 16000);
    expect(bestPriceDecision(ask, null).reason, 'best_price_not_lower');
    expect(bestPriceDecision(ask, 21000).reason, 'best_price_not_lower');
    expect(bestPriceDecision(ask, 20000).answer, 'best');
    expect(bestPriceDecision(ask, 15999).reason, 'best_price_too_low');
    expect(bestPriceDecision(ask, 16000), (
      answer: 'lower',
      cents: 16000,
      reason: null,
    ));
    expect(bestPricePayload(businessId: 'b', requestId: 'r', answer: 'best'), {
      'action': 'best_price',
      'businessId': 'b',
      'requestId': 'r',
      'answer': 'best',
    });
  });

  test('a final price closes the best price question', () {
    final child = ChildHandling.fromMap({
      'final': true,
      'bestPriceAsk': {'fromCents': 100},
    })!;
    expect(child.bestPriceOpen, isFalse);
    expect(ChildHandling.fromMap(null), isNull);
  });

  // Copied from the server: laawol_handles.js optionsBlock and
  // customerHandlingView on Sat 01/02/2027 11:00 New York (§4.1, §4.3).
  test('the server options and ask view agree with the app clock', () {
    final options = LaawolHandlesConfig.fromMap({
      'enabled': true,
      'windowHours': 24,
      'fastWindowHours': 6,
      'closedDays': [
        '2027-01-02',
        '2027-01-03',
        '2027-01-09',
        '2027-01-10',
        '2027-01-16',
        '2027-01-17',
        '2027-01-18',
        '2027-01-23',
        '2027-01-24',
        '2027-01-30',
        '2027-01-31',
      ],
      'callPhoneE164': '',
      'whatsappE164': '+13475596214',
    });
    final sentAt = DateTime.utc(2027, 1, 2, 16);
    final fast = options.answerBy(sentAt, HandlingPriority.fast);
    // The server's deadline for the same request: "2027-01-04T17:00:00.000Z"
    // (Monday 12:00 PM New York: the window started on a closed day).
    expect(fast.deadline, DateTime.utc(2027, 1, 4, 17));
    expect(fast.paused, 'weekend');
    final view = HandledAskView.fromMap({
      'priority': 'fast',
      'ready': true,
      'code': 'L-7K3QXA',
      'phase': 'result',
      'deadline': '2027-01-04T17:00:00.000Z',
      'extended': false,
      'pausedKind': 'weekend',
      'callPhoneE164': '+13475550000',
      'whatsappE164': '+13475596214',
      'result': {'requestId': 'r-a', 'tag': 'fast', 'otherCount': 1},
    })!;
    expect(view.deadline, fast.deadline);
    expect(view.ready, isTrue);
    expect(view.code, 'L-7K3QXA');
    expect(view.pausedKind, 'weekend');
    expect(view.result!.tag, HandlingPriority.fast);
    expect(view.whatsappE164, '+13475596214');
  });

  test('one line says when the price comes, never two', () {
    expect(
      handledDeadlineLine(extended: false, pausedKind: 'weekend'),
      HandledDeadlineLine.weekend,
    );
    expect(
      handledDeadlineLine(extended: false, pausedKind: 'holiday'),
      HandledDeadlineLine.holiday,
    );
    expect(
      handledDeadlineLine(extended: false, pausedKind: ''),
      HandledDeadlineLine.by,
    );
    // Taking longer: "Your price will come by …" alone.
    expect(
      handledDeadlineLine(extended: true, pausedKind: 'weekend'),
      HandledDeadlineLine.later,
    );
  });

  test('the L- code is the server\'s handlingCode', () {
    // node -e 'require("./functions/laawol_handles").handlingCode("ask123")'
    expect(handledCodeOf('ask123'), 'L-SCWN7P');
    expect(handledCodeOf('Zq9PackageAskId'), 'L-97YWH8');
    expect(
      customerRequestCode(
        code: 'R-ABCDE',
        handledBy: 'laawol',
        askId: 'ask123',
      ),
      'L-SCWN7P',
    );
    expect(
      customerRequestCode(code: 'R-ABCDE', handledBy: '', askId: 'ask123'),
      'R-ABCDE',
    );
  });

  Map<String, Object?> ask({Map<String, Object?>? handling}) => {
    'id': 'ask123',
    'token': 'tok',
    'status': 'chosen',
    'handling': ?handling,
    'offers': [
      {
        'requestId': 'r-a',
        'state': 'priced',
        'totalCents': 12800,
        'clarity': {
          'oneTotal': true,
          'normalItemsCents': 14000,
          'savedCents': 1200,
          'forAll': true,
          'pieces': [
            {'id': 'p1', 'cents': 12800, 'normalCents': 14000, 'savedCents': 0},
          ],
        },
      },
    ],
    'chosen': {'requestId': 'r-a', 'code': 'R-ABCDE'},
  };

  test('a handled ask shows each final price alone, with its L- code', () {
    final handled = PackageAsk.fromMap(
      ask(handling: {'phase': 'closed', 'code': 'L-SCWN7P'}),
    );
    final clarity = handled.offers.single.clarity!;
    expect(clarity.savedCents, 0);
    expect(clarity.normalItemsCents, isNull);
    expect(clarity.forAll, isFalse);
    expect(clarity.lines.single.normalCents, isNull);
    expect(clarity.lines.single.cents, 12800);
    expect(handled.chosenCode, 'L-SCWN7P');
    // An ordinary ask keeps its saving and the company's code.
    final plain = PackageAsk.fromMap(ask());
    expect(plain.offers.single.clarity!.savedCents, 1200);
    expect(plain.chosenCode, 'R-ABCDE');
  });

  test('a company never reads its rank on a handled request', () {
    Map<String, dynamic> child({bool handled = false}) => {
      'code': 'R-ABCDE',
      'askId': 'ask123',
      if (handled) 'handledBy': 'laawol',
      'ask': {
        'state': 'lost',
        'count': 3,
        'rank': {'position': 1, 'of': 3},
      },
    };
    final handled = PackageRequest.fromMap('r1', child(handled: true));
    expect(handled.isHandled, isTrue);
    expect(handled.ask!.rank, isNull);
    final plain = PackageRequest.fromMap('r2', child());
    expect(plain.isHandled, isFalse);
    expect(plain.ask!.rank!.position, 1);
  });
}
