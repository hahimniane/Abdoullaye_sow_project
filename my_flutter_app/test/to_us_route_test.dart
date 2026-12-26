// Guinea -> USA by air, the customer's side: the twin of
// admin_web/src/lib/to-us-route.test.ts.
import 'dart:async';

import 'package:flutter/widgets.dart' show Locale;
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/services/package_request_compare.dart';
import 'package:my_flutter_app/services/package_request_service.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/to_us_route.dart';
import 'package:my_flutter_app/services/to_us_words.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart'
    show requestReasonText;

import 'fixtures/to_us_route.dart';

final _en = lookupAppLocalizations(const Locale('en'));
final _fr = lookupAppLocalizations(const Locale('fr'));

ToUsDraft _draft() {
  final d = ToUsDraft()
    ..startedBy = toUsReceiver
    ..payer = toUsReceiver
    ..businessId = 'biz-keetah'
    ..senderName = 'Mamadou Diallo'
    ..senderPhone = '+224 620 00 00 00'
    ..receiverName = 'Awa Diallo'
    ..receiverPhone = '+1 917 517 7935'
    ..receiverState = 'AZ'
    ..receiverCity = 'Phoenix'
    ..receiverZip = '85001';
  d.contents
    ..setCount('box', 1)
    ..setCount('clothes', 2)
    ..setWeight('20');
  return d;
}

void main() {
  group('the options', () {
    test('are read, and an older server\'s rows never pass as this route', () {
      final read = toUsAnswer();
      expect(read.options.single.arrival.city, 'New York');
      expect(read.options.single.origin.code, 'GN');
      expect(read.origins.single.nameFr, 'Guinée');
      expect(read.offered, isTrue);
      final old = ToUsAnswer.fromResponse({
        'business': null,
        'options': [
          {
            'businessId': 'biz-1',
            'country': {'id': 'guinea', 'name': 'Guinea'},
          },
        ],
      });
      expect(old.offered, isFalse);
      expect(
        ToUsAnswer.fromResponse({
          ...toUsRaw(),
          'options': [
            {...toUsRow(), 'direction': 'from_us'},
          ],
        }).options,
        isEmpty,
      );
      expect(ToUsAnswer.fromResponse(null).options, isEmpty);
    });

    test('a hidden company is never named, not even by its id', () {
      final option = toUsAnswer([toUsRow(hidden: true)]).options.single;
      expect(option.companyHidden, isTrue);
      expect(option.businessName, '');
      expect(toUsCompany(_en, option), 'A company');
      expect(toUsCompany(_fr, option), 'Une entreprise');
      expect(toUsCompany(_en, toUsAnswer().options.single), 'Keetah Wayz');
    });

    test('the shared basket reads one air business, one office, no day', () {
      final option = toUsAnswer().options.single.toRequestOption();
      expect(option.shipsByAir, isTrue);
      expect(option.shipsBySea, isFalse);
      expect(option.routeFor('sea'), isNull);
      expect(option.handoffToArrange, isTrue);
      expect(option.collectAvailable, isFalse);
      expect(option.countryId, 'united-states');
      expect(option.locations.single.label, 'Kaloum office');
    });

    test('arrival cities are listed once each', () {
      final options = toUsAnswer([
        toUsRow(),
        toUsRow(id: 'b2', city: 'new york'),
        toUsRow(id: 'b3', city: 'Atlanta', state: 'GA'),
      ]).options;
      expect(
        [for (final a in toUsArrivals(options)) a.city],
        ['New York', 'Atlanta'],
      );
    });
  });

  test('which way is asked until the USA form is really started', () {
    bool started({
      String country = '',
      String filled = '',
      bool past = false,
      bool resuming = false,
    }) => fromUsStarted(
      countryId: country,
      filledCountry: filled,
      pastFirstStep: past,
      resuming: resuming,
    );
    expect(started(), isFalse);
    expect(started(country: 'guinea'), isTrue);
    expect(started(country: 'guinea', filled: 'guinea'), isFalse);
    expect(started(past: true), isTrue);
    expect(started(resuming: true), isTrue);
  });

  test('the path is always of 7', () {
    expect(
      [
        for (final s in <ToUsStep?>[null, ...ToUsStep.values])
          toUsStepNumber(s),
      ],
      [1, 2, 3, 4, 5, 6, 6, 6, 7],
    );
    expect(toUsStepTotal, 7);
  });

  group('the people', () {
    test('my name and number go on my side, never over what was typed', () {
      const name = 'Awa', phone = '+19175177935';
      final receiver = ToUsDraft()
        ..chooseStarter(toUsReceiver, name: name, phone: phone);
      expect(receiver.receiverName, 'Awa');
      expect(receiver.senderName, '');
      final sender = ToUsDraft()
        ..chooseStarter(toUsSender, name: name, phone: phone);
      expect(sender.senderPhone, phone);
      final typed = ToUsDraft()
        ..receiverName = 'Someone'
        ..chooseStarter(toUsReceiver, name: name, phone: phone);
      expect(typed.receiverName, 'Someone');
      expect(typed.receiverPhone, '');
    });

    test('I pay is my side, the other person the other side', () {
      final d = ToUsDraft()..choosePayer(me: true);
      expect(d.payer, '');
      expect(d.iPay, isNull);
      d.startedBy = toUsReceiver;
      d.choosePayer(me: true);
      expect((d.payer, d.iPay), (toUsReceiver, true));
      d.choosePayer(me: false);
      expect((d.payer, d.iPay), (toUsSender, false));
      d.startedBy = toUsSender;
      d.choosePayer(me: false);
      expect(d.payer, toUsReceiver);
    });

    test('the person in Guinea needs a name and a number', () {
      expect(ToUsDraft().guineaProblems(), [
        'sender_name_required',
        'sender_phone_invalid',
      ]);
      expect(_draft().guineaProblems(), isEmpty);
    });

    test('the USA side: state and city needed, street and ZIP not', () {
      expect(_draft().usaProblems(), isEmpty);
      expect((_draft()..receiverZip = '').usaProblems(), isEmpty);
      expect((_draft()..receiverZip = '8500').usaProblems(), [
        'receiver_zip_invalid',
      ]);
      expect((_draft()..receiverZip = '85001-1234').usaProblems(), isEmpty);
      expect(
        (_draft()
              ..receiverState = ''
              ..receiverCity = '')
            .usaProblems(),
        ['receiver_state_invalid', 'receiver_city_required'],
      );
      expect((_draft()..receiverState = 'XX').usaProblems(), [
        'receiver_state_invalid',
      ]);
      expect(toUsStateCode('az'), 'AZ');
      expect(typeZip('85 001-12345x'), '85001-1234');
    });

    test('far is another state: how it is handed over must be said', () {
      const ny = (city: 'New York', state: 'NY');
      expect(livesFar('AZ', ny), isTrue);
      expect(livesFar('NY', ny), isFalse);
      expect(livesFar('', ny), isFalse);
      expect(livesFar('AZ', null), isFalse);
      expect(_draft().usaProblems(ny), ['handover_wish_invalid']);
      expect((_draft()..handoverWish = toUsMail).usaProblems(ny), isEmpty);
      final d = _draft()..handoverWish = toUsMail;
      d.chooseState('NY', ny, cities: ['Bronx']);
      expect((d.handoverWish, d.receiverCity), (toUsPickup, ''));
      d.receiverCity = 'Albany';
      d.chooseState('NY', ny, cities: ['Albany']);
      expect(d.receiverCity, 'Albany');
    });

    test('the apartment goes right after the street', () {
      final d = _draft()
        ..receiverStreet = '12 Main St'
        ..receiverApartment = 'Apt 4B';
      expect(d.receiverAddress, startsWith('12 Main St, Apt 4B, Phoenix'));
    });
  });

  test('every refusal sends the customer to its screen, in both languages', () {
    expect(toUsErrorStep['receiver_zip_invalid'], ToUsStep.usa);
    expect(toUsErrorStep['payer_invalid'], ToUsStep.pays);
    expect(toUsErrorStep['started_by_invalid'], ToUsStep.who);
    expect(toUsErrorStep['weight_required'], ToUsStep.items);
    for (final code in [
      ...toUsErrorStep.keys,
      'to_us_ask_unavailable',
      'update_required',
    ]) {
      final en = requestReasonText(_en, code),
          fr = requestReasonText(_fr, code);
      expect(en, isNotNull, reason: code);
      expect(fr, isNotNull, reason: code);
    }
  });

  group('what is inside', () {
    test('boxes and bags are the pieces, the rest says what is in them', () {
      final c = ToUsContents();
      expect(c.problems(), ['pieces_required']);
      expect(c.problems(pricedItems: 1), isEmpty);
      c.setCount('box', 2);
      expect(c.problems(), ['inside_empty', 'weight_required']);
      c.setCount('other', 1);
      expect(c.problems(), ['inside_other_required', 'weight_required']);
      c.inside.otherText = 'Shea butter';
      c.setWeight('abc');
      expect(c.problems(), ['weight_kg_invalid']);
      c.setWeight('12.5');
      expect(c.problems(), isEmpty);
      c.setCount('box', 99);
      expect(c.countOf('box'), 20);
      c.setCount('box', -3);
      expect(c.countOf('box'), 0);
      c.setCount('bag', 20);
      expect(c.problems(pricedItems: 1), ['too_many_pieces']);
    });

    test('the weight: asked of what is weighed, never electronics alone; '
        'I don\'t know is an answer', () {
      final words = toUsContentWords(_en);
      final c = ToUsContents()
        ..setCount('phone', 1)
        ..setWeight('9');
      expect(c.asksWeight, isFalse);
      expect(c.problems(), isEmpty);
      expect(c.insidePayload(words).containsKey('weight'), isFalse);
      c.setWeight('');
      for (final id in ['box', 'bag', 'clothes', 'food', 'documents']) {
        c.setCount(id, 1);
        expect(c.asksWeight, isTrue, reason: id);
        c.setCount(id, 0);
      }
      c
        ..setCount('box', 1)
        ..setCount('clothes', 1);
      expect(c.problems(), ['weight_required']);
      c.setWeight('23');
      expect(c.insidePayload(words)['weight'], {'value': 23.0, 'unit': 'kg'});
      expect(toUsWeightLine(_en, c), 'About 23 kg');
      expect(toUsWeightLine(_fr, c), 'Environ 23 kg');
      c.toggleWeightUnknown();
      expect(c.inside.weight, '');
      expect(c.problems(), isEmpty);
      expect(c.insidePayload(words).containsKey('weight'), isFalse);
      expect(toUsWeightLine(_en, c), 'Weight not known');
      expect(toUsWeightLine(_fr, c), 'Poids inconnu');
      expect(c.description(words), startsWith('Weight not known · '));
      expect(
        c.description(toUsContentWords(_fr)),
        startsWith('Poids inconnu · '),
      );
      c.toggleWeightUnknown();
      expect(c.problems(), ['weight_required']);
      c
        ..toggleWeightUnknown()
        ..setWeight('5');
      expect(c.weightUnknown, isFalse);
    });

    test('each electronic asks its price, in francs or dollars', () {
      final c = ToUsContents()
        ..setCount('box', 1)
        ..setCount('phone', 1)
        ..setWeight('5');
      expect(c.priceProblems(), [
        'inside_paid_required',
        'inside_condition_required',
        'inside_model_required',
      ]);
      c.inside
        ..paid['phone'] = '8 000 000'
        ..currencies['phone'] = 'GNF'
        ..models['phone'] = 'iPhone 13'
        ..conditions['phone'] = 'used';
      expect(c.priceProblems(), isEmpty);
      expect(c.insidePayload(toUsContentWords(_en))['electronics'], [
        {
          'id': 'phone',
          'quantity': 1,
          'paidCents': readPaidGnf('8 000 000'),
          'currency': 'GNF',
          'model': 'iPhone 13',
          'condition': 'used',
        },
      ]);
      expect(c.lines(toUsContentWords(_en)), [
        '1 × Box',
        '1 × Phone (iPhone 13) · second hand · 8,000,000 GNF',
      ]);
      c.inside
        ..paid['phone'] = '900'
        ..currencies['phone'] = 'USD';
      final sent = c.insidePayload(toUsContentWords(_en))['electronics'];
      expect((sent! as List).single, isNot(contains('currency')));
      expect((sent as List).single['paidCents'], 90000);
      c.inside.paid['phone'] = 'abc';
      expect(c.priceProblems(), ['inside_paid_invalid']);
    });

    test('the description says the counts and the weight, within 120', () {
      final c = ToUsContents()
        ..setCount('box', 1)
        ..setCount('clothes', 3)
        ..setCount('laptop', 1)
        ..setWeight('20');
      c.inside
        ..paid['laptop'] = '450'
        ..currencies['laptop'] = 'USD';
      expect(
        c.description(toUsContentWords(_en)),
        '3 × Clothes · 1 × Laptop · \$450 · about 20 kg',
      );
      c.setWeight('2,5');
      expect(c.description(toUsContentWords(_fr)), endsWith('environ 2,5 kg'));
      c
        ..setCount('other', 1)
        ..inside.otherText = 'x' * toUsMaxOtherText
        ..setCount('documents', 1)
        ..setCount('food', 2);
      c.inside.models['laptop'] = 'y' * insideMaxModel;
      final text = c.description(toUsContentWords(_en));
      expect(text.length, requestMaxDescription);
      expect(text, endsWith('…'));
    });

    test('Documents ride in Other\'s words', () {
      final c = ToUsContents()
        ..setCount('documents', 1)
        ..setCount('other', 1)
        ..inside.otherText = '  Shea   butter ';
      final sent = c.insidePayload(toUsContentWords(_en));
      expect(sent['goods'], ['other']);
      expect(sent['otherText'], 'Documents, Shea butter');
    });
  });

  group('the payload', () {
    test('is the contract\'s: no day, no place, no mode', () {
      final option = toUsAnswer().options.single;
      final payload = toUsPayload(
        _draft(),
        option,
        toUsContentWords(_fr),
        idempotencyKey: 'key-1234567890',
        viaBusiness: false,
        photoPaths: ['a.jpg'],
      );
      expect(payload['direction'], 'to_us');
      expect(payload['originCountryId'], 'guinea');
      expect(payload['startedBy'], 'receiver');
      expect(payload['payer'], 'receiver');
      expect(payload['sender'], {
        'name': 'Mamadou Diallo',
        'phoneE164': '+224620000000',
      });
      expect(payload['receiver'], {
        'name': 'Awa Diallo',
        'phoneE164': '+19175177935',
        'address': {'city': 'Phoenix', 'state': 'AZ', 'zip': '85001'},
      });
      expect(payload, isNot(contains('handoverWish')));
      expect(payload['channel'], 'app');
      expect(payload['foundVia'], 'laawol');
      expect(payload['language'], 'fr');
      final piece = (payload['pieces']! as List).single as Map;
      expect(piece['kind'], 'box');
      expect(piece['photoPaths'], ['a.jpg']);
      expect(piece['description'], '2 × Vêtements · environ 20 kg');
      expect(piece['inside'], isNotNull);
      for (final absent in [
        'handoff',
        'locationId',
        'shipMode',
        'plannedDate',
        'countryId',
      ]) {
        expect(payload, isNot(contains(absent)));
      }
    });

    test('the apartment and the wish travel when given', () {
      final payload = toUsPayload(
        _draft()
          ..receiverStreet = '12 Main St'
          ..receiverApartment = '  Apt  4B '
          ..handoverWish = toUsMail,
        toUsAnswer().options.single,
        toUsContentWords(_en),
        idempotencyKey: 'key-1234567890',
        viaBusiness: true,
      );
      expect((payload['receiver']! as Map)['address'], {
        'city': 'Phoenix',
        'state': 'AZ',
        'street': '12 Main St',
        'apartment': 'Apt 4B',
        'zip': '85001',
      });
      expect(payload['handoverWish'], 'mail');
      expect(payload['foundVia'], 'business');
    });

    test('list items first, then one piece per box and bag, the contents on '
        'the first only', () {
      final option = toUsAnswer().options.single;
      final catalog = buildRequestCatalog([option.toRequestOption()], 'air');
      final d = _draft()..items[catalog.items.single.key] = 2;
      d.contents.setCount('bag', 1);
      final pieces = toUsPieces(
        d,
        option,
        toUsContentWords(_en),
        catalog: catalog,
      );
      expect(pieces.length, 3);
      expect(pieces.first['quantity'], 2);
      expect(pieces[1]['kind'], 'box');
      expect(pieces[1]['inside'], isNotNull);
      expect(pieces[2]['kind'], 'other');
      expect(pieces[2]['description'], 'Bag');
      expect(pieces[2], isNot(contains('inside')));
    });
  });

  group('words and links', () {
    test('the route in both languages', () {
      expect(
        _en.toUsFormFromOrigin('guinea', 'Guinea'),
        'From Guinea to the USA',
      );
      expect(
        _fr.toUsFormFromOrigin('guinea', 'Guinée'),
        'De la Guinée vers les USA',
      );
      expect(_fr.toUsFormIamIn('Guinée'), 'Je suis en Guinée');
      expect(
        _en.toUsFormTellSender('Mamadou', 'Kaloum office, Conakry'),
        'Tell Mamadou to bring the package to Kaloum office, Conakry.',
      );
      expect(toUsOfficeText('Conakry', 'Conakry'), 'Conakry');
    });

    test('the share is a free WhatsApp link in both languages, the reader\'s '
        'first, the city said once', () {
      final text = toUsShareText(
        _fr,
        office: 'Kaloum office',
        address: 'Rue KA-020, Kaloum',
        city: 'Conakry',
        code: 'R-K7M4P',
      );
      expect(
        text,
        'Apportez le colis à Kaloum office, Rue KA-020, Kaloum, Conakry. '
        'Demande R-K7M4P.\nBring the package to Kaloum office, Rue KA-020, '
        'Kaloum, Conakry. Request R-K7M4P.',
      );
      expect(
        toUsFullOfficeText('Office', 'Rue 1, Conakry', 'Conakry'),
        'Office, Rue 1, Conakry',
      );
      expect(
        '${toUsWhatsAppLink('+224 620 00 00 00', 'Hi & bye')}',
        'https://wa.me/224620000000?text=Hi%20%26%20bye',
      );
      expect('${toUsWhatsAppLink('', 'Hi')}', 'https://wa.me/?text=Hi');
    });

    test('the map looks for the address, with the city once', () {
      expect('${toUsMapsLink('Rue 1', 'Conakry')}', contains('Conakry'));
      expect(
        'Conakry'.allMatches('${toUsMapsLink('Rue 1, Conakry', 'Conakry')}'),
        hasLength(1),
      );
      expect(toUsMapsLink(''), isNull);
    });
  });

  group('a sent request', () {
    const public = {
      'direction': 'to_us',
      'origin': {'id': 'guinea', 'name': 'Guinea'},
      'startedBy': 'receiver',
      'payer': 'receiver',
      'receiverCity': 'Phoenix',
      'receiverState': 'AZ',
      'toUs': {
        'dropoff': {
          'label': 'Kaloum office',
          'address': 'Rue',
          'phoneE164': '+224620000000',
        },
        'arrival': {'city': 'New York', 'state': 'NY'},
        'handover': {'mode': 'mail', 'mailCents': null},
        'dropoffMessageSent': false,
      },
    };

    test('is read from the page\'s answer, and nothing else is', () {
      final view = ToUsView.fromMap(public)!;
      expect(view.mailed, isTrue);
      expect(view.dropoff.label, 'Kaloum office');
      final (:label, :sub) = toUsMarkText(_en, ToUsMark.end, view);
      expect((label, sub), ('Mailed to you', 'Phoenix, AZ'));
      expect(ToUsView.fromMap({'status': 'new'}), isNull);
      final r = PackageRequest.fromMap('r1', Map.of(public));
      expect(r.toUsView, isNotNull);
      expect(PackageRequest.fromMap('r2', {'status': 'new'}).toUsView, isNull);
    });

    test('is read from its own document; a hidden company stays hidden until '
        'its price', () {
      final doc = {
        'direction': 'to_us',
        'originCountryId': 'guinea',
        'originCountryName': 'Guinea',
        'startedBy': 'receiver',
        'payer': 'sender',
        'receiver': {
          'address': {'city': 'Phoenix', 'state': 'az'},
        },
        'toUs': {
          ...(public['toUs']! as Map),
          'handover': {'mode': 'undecided'},
          'handoverWish': 'mail',
          'dropoffMessage': {'status': 'queued'},
        },
      };
      final view = ToUsView.fromMap(doc)!;
      expect(view.originId, 'guinea');
      expect(view.receiverState, 'AZ');
      expect(view.mailed, isTrue);
      expect(view.dropoffMessageSent, isTrue);
      final hidden = {
        ...doc,
        'toUs': {...(doc['toUs']! as Map), 'namesHidden': true},
      };
      expect(ToUsView.fromMap(hidden)!.companyHidden, isTrue);
      expect(ToUsView.fromMap(hidden)!.dropoff.address, '');
      final priced = ToUsView.fromMap({
        ...hidden,
        'estimate': {'totalCents': 9000},
      })!;
      expect(priced.companyHidden, isFalse);
      expect(priced.dropoff.address, 'Rue');
    });

    test('the line: sent, office, plane, arrived, handed over', () {
      List<bool> done(bool received, String stage) => [
        for (final m in toUsTimeline(received: received, stage: stage)) m.done,
      ];
      expect(done(false, ''), [true, false, false, false, false]);
      expect(done(true, ''), [true, true, false, false, false]);
      expect(done(true, 'waiting_container'), done(true, ''));
      expect(done(true, 'in_transit'), [true, true, true, false, false]);
      expect(done(true, 'delivered'), everyElement(isTrue));
      expect(
        toUsTimeline(
          received: true,
          stage: 'arrived',
        ).singleWhere((m) => m.current).mark,
        ToUsMark.arrived,
      );
    });

    test(
      'My requests joins what I send and what I started, each once',
      () async {
        PackageRequest r(String id, int at) =>
            PackageRequest.fromMap(id, {'createdAtMs': at, 'status': 'new'});
        final mine = StreamController<List<PackageRequest>>();
        final started = StreamController<List<PackageRequest>>();
        final seen = <List<String>>[];
        final sub = mergeMyRequests(
          mine.stream,
          started.stream,
        ).listen((l) => seen.add([for (final x in l) x.id]));
        mine.add([r('a', 1)]);
        await pumpEventQueue();
        expect(seen, [
          ['a'],
        ]);
        started.add([r('a', 1), r('b', 2)]);
        await pumpEventQueue();
        expect(seen.last.toSet(), {'a', 'b'});
        expect(seen.last.length, 2);
        started.addError(StateError('denied'));
        mine.add([]);
        await pumpEventQueue();
        expect(seen.last.toSet(), {'a', 'b'});
        await sub.cancel();
      },
    );
  });

  test('a price in Guinean francs: whole francs, spaces and separators', () {
    expect(readPaidGnf('8 000 000'), readPaidGnf('8,000,000'));
    expect(readPaidGnf('8.000.000'), readPaidGnf('8000000'));
    expect(readPaidGnf(''), isNull);
    expect(readPaidGnf('0'), isNull);
    expect(readPaidGnf('abc'), isNull);
    expect(readPaidIn('900', 'USD'), 90000);
  });
}
