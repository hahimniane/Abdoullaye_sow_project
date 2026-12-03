import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_requests.dart';

/// Ask several businesses (docs/ASK_BUSINESSES.md): the pure side.

Map<String, dynamic> _offer(
  String id,
  String state, {
  int? total,
  double? rating,
  int reviews = 0,
  String departure = '',
  bool slow = false,
}) => {
  'requestId': 'r-$id',
  'businessId': id,
  'businessName': 'Business $id',
  'state': state,
  'totalCents': total,
  'rating': rating,
  'reviewCount': reviews,
  'departureKey': departure,
  'slow': slow,
};

Map<String, dynamic> _askDoc({
  int nowMs = 1000000,
  int endsMs = 1000000 + 3600000,
}) => {
  'id': 'ask1',
  'token': 'ask_tok',
  'status': 'open',
  'destination': {'id': 'guinea', 'name': 'Guinea'},
  'handoff': 'bring_in',
  'count': 3,
  'now': nowMs,
  'endsAt': endsMs,
  'answerBy': nowMs + 600000,
  'canChoose': true,
  'offers': [
    _offer(
      'a',
      'priced',
      total: 20000,
      rating: 4.0,
      reviews: 3,
      departure: '2026-11-10',
    ),
    _offer(
      'b',
      'priced',
      total: 15000,
      rating: 4.8,
      reviews: 9,
      departure: '2026-11-20',
    ),
    _offer('c', 'waiting'),
    _offer('d', 'declined'),
  ],
};

void main() {
  group('reading the ask page', () {
    test('offers, states and the server clock', () {
      final ask = PackageAsk.fromMap(_askDoc());
      expect(ask.isOpen, isTrue);
      expect(ask.offers, hasLength(4));
      expect(ask.priced.map((o) => o.businessId), ['a', 'b']);
      expect(ask.offerOf('r-c')!.state, AskOfferState.waiting);
      expect(ask.offerOf('nope'), isNull);
    });

    test('time left counts from the server clock, not the phone', () {
      final server = DateTime.fromMillisecondsSinceEpoch(1000000);
      // The phone runs one hour fast.
      final phone = server.add(const Duration(hours: 1));
      final ask = PackageAsk.fromMap(_askDoc(), deviceNow: phone);
      expect(ask.timeLeft(phone), const Duration(hours: 1));
      expect(ask.timeLeft(phone.add(const Duration(hours: 2))), Duration.zero);
    });

    test('a ended ask has nothing left', () {
      expect(
        askTimeLeft(endsAt: null, serverNow: DateTime(2026)),
        Duration.zero,
      );
    });
  });

  group('when the page shows its top again', () {
    PackageAsk chosenBy(String id) => PackageAsk.fromMap({
      ..._askDoc(),
      'status': 'chosen',
      'chosen': {'requestId': 'r-$id', 'businessName': 'Business $id'},
    });

    test('a first read changes nothing: the page opens at its top', () {
      expect(askHeadlineChanged(null, chosenBy('a')), isFalse);
    });

    test('a refresh of the same state leaves the scroll alone', () {
      final open = PackageAsk.fromMap(_askDoc());
      expect(askHeadlineChanged(open, PackageAsk.fromMap(_askDoc())), isFalse);
      expect(askHeadlineChanged(chosenBy('a'), chosenBy('a')), isFalse);
    });

    test('choosing, switching and ending each change the headline', () {
      final open = PackageAsk.fromMap(_askDoc());
      expect(askHeadlineChanged(open, chosenBy('a')), isTrue);
      expect(askHeadlineChanged(chosenBy('a'), chosenBy('b')), isTrue);
      final ended = PackageAsk.fromMap({..._askDoc(), 'status': 'ended'});
      expect(askHeadlineChanged(open, ended), isTrue);
    });
  });

  group('sorting the prices', () {
    final offers = PackageAsk.fromMap(_askDoc()).offers;
    test('price: lowest first, waiting then the rest after', () {
      expect(sortOffers(offers).map((o) => o.businessId), ['b', 'a', 'c', 'd']);
    });
    test('rating: best first', () {
      expect(
        sortOffers(offers, sort: 'rating').map((o) => o.businessId).take(2),
        ['b', 'a'],
      );
    });
    test('soonest: earliest departure first', () {
      expect(
        sortOffers(offers, sort: 'soonest').map((o) => o.businessId).take(2),
        ['a', 'b'],
      );
    });
    test('highlights tag the lowest, never a lone price', () {
      final h = AskHighlights.of(offers);
      expect(h.lowest, 'r-b');
      final lone = AskHighlights.of([offers.first]);
      expect(lone.lowest, isNull);
    });
  });

  group('the tick boxes', () {
    test('a question, a number or a link in a note is refused', () {
      expect(askQuestionProblem(''), 'question_required');
      expect(askQuestionProblem('Call 917 555 1234'), 'ask_no_contact');
      expect(askQuestionProblem('mail me a@b.com'), 'ask_no_contact');
      expect(askQuestionProblem('visit www.x.io'), 'ask_no_contact');
      expect(askQuestionProblem('x' * 301), 'text_too_long');
      expect(askQuestionProblem('How big is the TV?'), isNull);
    });

    test('a customer answer is capped at 500', () {
      expect(askAnswerProblem(''), 'question_required');
      expect(askAnswerProblem('x' * 501), 'text_too_long');
      expect(askAnswerProblem('55 inches'), isNull);
    });

    test('a new price may not be above the last one', () {
      expect(askPriceHigher(newTotalCents: 101, lastSentCents: 100), isTrue);
      expect(askPriceHigher(newTotalCents: 100, lastSentCents: 100), isFalse);
      expect(askPriceHigher(newTotalCents: 999, lastSentCents: null), isFalse);
    });
  });

  group('the payloads', () {
    test('choose carries the version and the when', () {
      const when = AskWhenChoice.bringIn(
        locationId: 'loc1',
        day: '2026-11-03',
        window: '09:00-12:00',
      );
      expect(when.problem, isNull);
      expect(
        chooseOfferPayload(token: 't', requestId: 'r1', version: 2, when: when),
        {
          'askToken': 't',
          'action': 'choose',
          'requestId': 'r1',
          'version': 2,
          'when': {
            'locationId': 'loc1',
            'plannedDate': '2026-11-03',
            'plannedWindow': {'from': '09:00', 'to': '12:00'},
          },
        },
      );
    });

    test('a when without a day or a time says what is missing', () {
      expect(
        const AskWhenChoice.bringIn(
          locationId: 'l',
          day: '',
          window: '',
        ).problem,
        'planned_date_invalid',
      );
      expect(
        const AskWhenChoice.pickup(day: '2026-11-03', window: '').problem,
        'pickup_window_invalid',
      );
    });

    test('ask again, cancel, answer and the business question', () {
      expect(askAgainPayload('t'), {'askToken': 't', 'action': 'ask_again'});
      expect(cancelAskPayload('t'), {'askToken': 't', 'action': 'cancel'});
      expect(
        answerQuestionPayload(
          token: 't',
          requestId: 'r',
          questionId: 'q',
          text: ' 55 inches ',
        )['text'],
        '55 inches',
      );
      expect(
        askQuestionPayload(businessId: 'b', requestId: 'r', text: ' hi '),
        {
          'action': 'question',
          'businessId': 'b',
          'requestId': 'r',
          'text': 'hi',
        },
      );
    });
  });

  group('the numbers a business sees', () {
    test('month keys run back across a year', () {
      expect(askMonthKeys('2026-01', 3), ['2026-01', '2025-12', '2025-11']);
    });

    test('the answer rate needs three closed asks', () {
      const few = AskStats(months: {'2026-11': AskMonth(priced: 1, missed: 1)});
      expect(few.answerRate('2026-11'), isNull);
      const some = AskStats(
        months: {'2026-11': AskMonth(priced: 2, declined: 1, missed: 1)},
      );
      expect(some.answerRate('2026-11'), 0.75);
    });
  });

  group('links', () {
    test('/a/<token> on the customer host opens the ask', () {
      final link = packageRequestLinkFromUri(
        Uri.parse('https://customer.laawoldigital.com/a/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG'),
      );
      expect(link, isA<AskRequestLink>());
      expect((link as AskRequestLink).token, 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG');
    });

    test('the query form opens it too', () {
      final link = packageRequestLinkFromUri(
        Uri.parse(
          'https://customer.laawoldigital.com/?service=package-ask&a=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
        ),
      );
      expect(link, isA<AskRequestLink>());
    });
  });
}
