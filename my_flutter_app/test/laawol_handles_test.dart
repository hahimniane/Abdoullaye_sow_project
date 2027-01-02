import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:my_flutter_app/services/laawol_handles.dart';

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
    // Saturday 11 AM New York: Tuesday 00:00, over a weekend.
    final answer = on.answerBy(
      DateTime.utc(2027, 1, 2, 16),
      HandlingPriority.both,
    );
    expect(answer.deadline, DateTime.utc(2027, 1, 5, 5));
    expect(answer.paused, 'weekend');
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
    expect(
      bestPricePayload(businessId: 'b', requestId: 'r', answer: 'best'),
      {
        'action': 'best_price',
        'businessId': 'b',
        'requestId': 'r',
        'answer': 'best',
      },
    );
  });

  test('a final price closes the best price question', () {
    final child = ChildHandling.fromMap({
      'final': true,
      'bestPriceAsk': {'fromCents': 100},
    })!;
    expect(child.bestPriceOpen, isFalse);
    expect(ChildHandling.fromMap(null), isNull);
  });
}
