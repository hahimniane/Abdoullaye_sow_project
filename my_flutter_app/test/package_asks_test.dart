import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:my_flutter_app/l10n/app_localizations_fr.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/widgets/package_ask_widgets.dart';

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

  // docs/BUSINESS_NUMBERS.md
  group('company numbers on the ask page', () {
    test('the owner gets each named company\'s number, as saved and E.164',
        () {
      final doc = _askDoc();
      doc['phonesForAccount'] = true;
      doc['offers'] = [
        {
          ..._offer('a', 'priced', total: 20000),
          'businessPhone': '914-677-4969',
          'businessPhoneE164': '+19146774969',
        },
        _offer('b', 'priced', total: 15000),
      ];
      doc['chosen'] = {
        'requestId': 'r-a',
        'businessName': 'Business a',
        'businessPhone': '914-677-4969',
        'businessPhoneE164': '+19146774969',
      };
      final ask = PackageAsk.fromMap(doc);
      expect(ask.phonesForAccount, isTrue);
      expect(ask.phonesNeedSignIn, isFalse);
      final a = ask.offerOf('r-a')!;
      expect(a.businessPhone, '914-677-4969');
      expect(a.businessPhoneE164, '+19146774969');
      // A company with no number on file: nothing, not a broken button.
      expect(ask.offerOf('r-b')!.businessPhone, '');
      expect(ask.chosen!.businessPhone, '914-677-4969');
      expect(ask.chosen!.businessPhoneE164, '+19146774969');
    });

    test('a guest is told to sign in; an older server says nothing', () {
      final guest = PackageAsk.fromMap({
        ..._askDoc(),
        'phonesForAccount': false,
      });
      expect(guest.phonesForAccount, isFalse);
      expect(guest.phonesNeedSignIn, isTrue);
      expect(guest.offers.every((o) => o.businessPhone.isEmpty), isTrue);

      final older = PackageAsk.fromMap(_askDoc());
      expect(older.phonesForAccount, isNull);
      expect(older.phonesNeedSignIn, isFalse);
      // A chosen company from an older server: its number, no E.164.
      final chosen = AskChosen.fromMap({
        'requestId': 'r-a',
        'businessPhone': '(914) 677-4969',
      })!;
      expect(chosen.businessPhone, '(914) 677-4969');
      expect(chosen.businessPhoneE164, '');
    });
  });

  group('opening hours while picking the day', () {
    final shop = RequestLocation(
      id: 'loc1',
      label: 'Bronx shop',
      address: '1 Main St',
      hours: RequestWeekHours.standard(),
    );
    final monday = DateTime(2026, 11, 2);

    test('a customer who brings it in sees the hours of that day', () {
      final hours = askChooseHours(collect: false, day: monday, location: shop);
      expect(hours?.open, isTrue);
      expect(hours?.from, '09:00');
    });

    test('a pickup never shows shop hours: the business comes to them', () {
      expect(
        askChooseHours(collect: true, day: monday, location: shop),
        isNull,
      );
    });

    test('no day or no place yet shows nothing', () {
      expect(askChooseHours(collect: false, day: null, location: shop), isNull);
      expect(
        askChooseHours(collect: false, day: monday, location: null),
        isNull,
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

    test('a business may ask six questions', () {
      expect(askQuestionsPerBusiness, 6);
    });
  });

  // docs/REQUEST_FIXES.md.
  group('request fixes on the compare page', () {
    Map<String, dynamic> partial(String id, int cents) => {
      ..._offer(id, 'priced', total: cents),
      'declined': [
        {'id': 'p2', 'kind': 'other', 'description': 'Glove'},
      ],
      'takes': {'count': 1, 'of': 2},
    };

    test('reads the lines left out, the raises and an item question', () {
      final offer = AskOffer.fromMap({
        ...partial('a', 7500),
        'raises': [
          {'fromCents': 5000, 'toCents': 6000, 'reason': 'typo', 'text': ''},
          {'fromCents': 0, 'toCents': 1, 'reason': 'typo'},
          {'fromCents': 6000, 'toCents': 7500, 'reason': 'made_up'},
        ],
        'questions': [
          {
            'id': 'q1',
            'text': '"Glove": What is it? Please send a photo.',
            'textFr': '« Glove » : C\'est quoi ? Merci d\'envoyer une photo.',
            'pieceId': 'p2',
            'asks': ['what', 'photo', 'nonsense'],
            'photo': false,
          },
        ],
      });
      expect(offer.partial, isTrue);
      expect(offer.declined.single.description, 'Glove');
      expect((offer.takesCount, offer.takesOf), (1, 2));
      expect(offer.raises.length, 2);
      expect(offer.raises.last.reason, '');
      expect(offer.raise?.fromCents, 6000);
      final q = offer.questions.single;
      expect(q.asks, ['what', 'photo']);
      expect(q.textFor('fr'), startsWith('« Glove »'));
      expect(q.textFor('en'), startsWith('"Glove"'));
      expect(q.wantsPhoto, isTrue);
      expect(q.wantsWords, isTrue);
      expect(q.answered, isFalse);
    });

    test('a photo answers a photo question; words still wanted otherwise', () {
      final photoOnly = AskQuestion.fromMap({
        'id': 'q',
        'text': 'x',
        'pieceId': 'p1',
        'asks': ['photo'],
      })!;
      expect(photoOnly.wantsWords, isFalse);
      expect(photoOnly.wantsPhoto, isTrue);
      final sent = AskQuestion.fromMap({
        'id': 'q',
        'text': 'x',
        'pieceId': 'p1',
        'asks': ['photo'],
        'photo': true,
      })!;
      expect(sent.answered, isTrue);
      expect(sent.wantsPhoto, isFalse);
      // A question a person typed has no French half: the same words.
      final typed = AskQuestion.fromMap({'id': 'q', 'text': 'How big?'})!;
      expect(typed.textFor('fr'), 'How big?');
      expect(typed.wantsPhoto, isFalse);
    });

    test('a raise shows only while the price stands above it', () {
      const raises = [AskPriceRaise(fromCents: 5000, toCents: 7500)];
      expect(currentPriceRaise(raises, 7500)?.fromCents, 5000);
      expect(currentPriceRaise(raises, 5000), isNull);
      expect(currentPriceRaise(raises, 4000), isNull);
      expect(currentPriceRaise(raises, null), isNull);
    });

    test('a price for everything ranks before a price for some of it', () {
      final offers = [
        AskOffer.fromMap(partial('part', 5000)),
        AskOffer.fromMap(_offer('whole', 'priced', total: 9000)),
        AskOffer.fromMap(_offer('dear', 'priced', total: 9500)),
      ];
      expect(
        [for (final o in sortOffers(offers)) o.requestId],
        ['r-whole', 'r-dear', 'r-part'],
      );
      expect(AskHighlights.of(offers).lowest, 'r-whole');
      // Only partial prices: the lowest of them.
      final onlyPartial = [
        AskOffer.fromMap(partial('p1', 6000)),
        AskOffer.fromMap(partial('p2', 5000)),
      ];
      expect(AskHighlights.of(onlyPartial).lowest, 'r-p2');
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
        Uri.parse(
          'https://customer.laawoldigital.com/a/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
        ),
      );
      expect(link, isA<AskRequestLink>());
      expect(
        (link as AskRequestLink).token,
        'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
      );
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

  // Seen on the simulator: "jusqu'au sam. 5 déc.. Vous pouvez" - a French
  // short date already ends with a full stop, so no sentence may end on it.
  group('French wording for a business on an open ask', () {
    setUpAll(() => initializeDateFormatting('fr'));

    final fr = AppLocalizationsFr();
    String day() => askDayText(DateTime.utc(2026, 12, 5, 17), 'fr');

    test('the French short date ends with a full stop', () {
      expect(day().endsWith('.'), isTrue, reason: day());
    });

    test('no line shows two full stops after the date', () {
      final when = day();
      for (final line in [
        fr.askPriceHeldUntil(when),
        fr.askListPriceHint(when),
      ]) {
        expect(line.contains('..'), isFalse, reason: line);
        expect(line.contains(when), isTrue, reason: line);
      }
    });

    // 12/30 tester: "avant le jeu. 31 déc." - French says the whole day.
    test('a deadline names the whole weekday in French, the short one in English', () {
      final thu = DateTime.utc(2026, 12, 31, 17);
      expect(askDayText(thu, 'fr'), 'jeudi 31 déc.');
      expect(askMomentText(thu, 'fr'), startsWith('jeudi 31 déc., '));
      final line = fr.askAnswerBy(askMomentText(thu, 'fr'));
      expect(line, startsWith('Répondez avant le jeudi 31 déc.'));
      expect(line, isNot(contains('jeu.')));
      expect(askDayText(thu, 'en'), 'Thu, Dec 31');
    });

    test('the list price is named as the server and the website name it', () {
      expect(fr.askListPriceSent, contains('prix de liste'));
      expect(fr.askListPriceSent, isNot(contains('grille')));
    });
  });
}
