import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/data/calling_code_catalog.dart';
import 'package:my_flutter_app/services/car_form_lists.dart';
import 'package:my_flutter_app/services/package_cars.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_form_clarity.dart';
import 'package:my_flutter_app/services/package_request_draft.dart';
import 'package:my_flutter_app/services/package_requests.dart';

RequestOption _option({Map<String, dynamic>? sea}) => RequestOption(
  businessId: 'b1',
  businessName: 'Biz',
  countryId: 'guinea',
  countryName: 'Guinea',
  routes: {'sea': ?sea},
);

void main() {
  group('photo reminder: which lines need a photo', () {
    const noPhotoBox = PhotoLineInfo(
      kind: 'box',
      hasPhoto: false,
      boxSize: 'small',
    );
    const noPhotoElse = PhotoLineInfo(kind: 'other', hasPhoto: false);
    const photoElse = PhotoLineInfo(kind: 'other', hasPhoto: true);

    test('a box the business lists a price for needs no photo', () {
      final priced = _option(
        sea: {
          'boxPricesCents': {'small': 3500},
        },
      );
      expect(
        photoGaps(boxes: [noPhotoBox], others: [], options: [priced]),
        isEmpty,
      );
    });

    test('a box with no listed price and no photo does', () {
      expect(photoGaps(boxes: [noPhotoBox], others: [], options: [_option()]), [
        const PhotoGap('box', 0),
      ]);
    });

    test('a something-else line without a photo always does', () {
      expect(
        photoGaps(
          boxes: [],
          others: [photoElse, noPhotoElse],
          options: [_option()],
        ),
        [const PhotoGap('other', 1)],
      );
    });

    test('in an ask one business lacking the price is enough', () {
      final priced = _option(
        sea: {
          'boxPricesCents': {'small': 3500},
        },
      );
      expect(
        photoGaps(
          boxes: [noPhotoBox],
          others: [],
          options: [priced, _option()],
        ),
        hasLength(1),
      );
    });

    test('no business known yet: every line without a photo counts', () {
      expect(
        photoGaps(boxes: [noPhotoBox], others: [noPhotoElse], options: []),
        hasLength(2),
      );
    });

    test('a box with a photo never counts', () {
      const withPhoto = PhotoLineInfo(
        kind: 'box',
        hasPhoto: true,
        boxSize: 'xl',
      );
      expect(
        photoGaps(boxes: [withPhoto], others: [], options: [_option()]),
        isEmpty,
      );
    });
  });

  group('step progress', () {
    test('the full path has six steps', () {
      expect(
        requestProgressOf(RequestStep.handoff, viaBusiness: false),
        const RequestProgress(3, 6),
      );
    });
    test('a business link skips the comparison: five steps', () {
      expect(
        requestStepPath(viaBusiness: true),
        isNot(contains(RequestStep.compare)),
      );
      expect(
        requestProgressOf(RequestStep.people, viaBusiness: true),
        const RequestProgress(5, 5),
      );
      expect(requestProgressOf(RequestStep.compare, viaBusiness: true), isNull);
    });
    test('the total never shrinks: a day and time the business arranges '
        'keeps its number, the last part is N of N', () {
      // Customers saw "Step 1 of 6" and later "Step 4 of 5" (12/2026).
      expect(
        requestProgressOf(RequestStep.when, viaBusiness: false),
        const RequestProgress(5, 6),
      );
      expect(
        requestProgressOf(RequestStep.people, viaBusiness: false),
        const RequestProgress(6, 6),
      );
      // "Who finds the price" is only a part when Laawol's offer shows.
      expect(requestProgressOf(RequestStep.how, viaBusiness: false), isNull);
      expect(
        requestProgressOf(
          RequestStep.how,
          viaBusiness: false,
          handled: true,
        ),
        const RequestProgress(4, 7),
      );
      for (final step in requestStepPath(viaBusiness: false)) {
        expect(
          requestProgressOf(step, viaBusiness: false)!.total,
          6,
          reason: step.name,
        );
      }
    });
    test('each screen stands for its step', () {
      expect(requestStepOfPage(RequestPage.where), RequestStep.where);
      expect(requestStepOfPage(RequestPage.items), RequestStep.items);
      expect(requestStepOfPage(RequestPage.handoff), RequestStep.handoff);
      // The pickup address is part of the handoff.
      expect(requestStepOfPage(RequestPage.pickup), RequestStep.handoff);
      expect(requestStepOfPage(RequestPage.compare), RequestStep.compare);
      expect(requestStepOfPage(RequestPage.when), RequestStep.when);
      expect(requestStepOfPage(RequestPage.people), RequestStep.people);
      expect(requestScreenName(RequestPage.pickup), 'pickup');
      expect(requestScreenName(RequestPage.people), 'people');
    });
  });

  group('five rows then Show more', () {
    String id(int n) => 'b$n';
    test('five or fewer: all shown, no Show more', () {
      final r = limitRows<int>(
        [1, 2, 3, 4, 5],
        expanded: false,
        idOf: (n) => id(n),
      );
      expect(r.shown, hasLength(5));
      expect(r.hasMore, isFalse);
    });
    test('more than five: the first five and Show more', () {
      final r = limitRows<int>(
        [1, 2, 3, 4, 5, 6, 7],
        expanded: false,
        idOf: (n) => id(n),
      );
      expect(r.shown, [1, 2, 3, 4, 5]);
      expect(r.hasMore, isTrue);
    });
    test('expanded, or a chosen business beyond five, shows all', () {
      final all = [1, 2, 3, 4, 5, 6, 7];
      expect(
        limitRows<int>(all, expanded: true, idOf: (n) => id(n)).shown,
        hasLength(7),
      );
      expect(
        limitRows<int>(
          all,
          expanded: false,
          idOf: (n) => id(n),
          keepIds: ['b7'],
        ).shown,
        hasLength(7),
      );
    });
  });

  group('box limits in inches and centimetres', () {
    test('24 x 18 x 18 in is 61 x 46 x 46 cm', () {
      expect(boxLimitInches([24, 18, 18]), '24 × 18 × 18');
      expect(boxLimitCentimetres([24, 18, 18]), '61 × 46 × 46');
      expect(boxLimitInches(null), '');
    });
  });

  group('the option\'s place and the photo ask source', () {
    test('area reads city and state, older servers send none', () {
      final withArea = RequestOption.fromMap({
        'businessId': 'b',
        'area': {'city': 'Bronx', 'state': 'NY'},
      });
      expect(withArea.area.text, 'Bronx, NY');
      expect(RequestOption.fromMap({'businessId': 'b'}).area.text, '');
      expect(
        RequestOption.fromMap({'businessId': 'b', 'area': 'x'}).area.isEmpty,
        isTrue,
      );
    });
    test('photoAsk.source customer, missing reads as the business', () {
      expect(
        RequestPhotoAsk.fromMap({
          'askedAtMs': 1,
          'source': 'customer',
        })!.isCustomerSourced,
        isTrue,
      );
      expect(
        RequestPhotoAsk.fromMap({'askedAtMs': 1})!.isCustomerSourced,
        isFalse,
      );
    });
  });

  group('photoLater in the payloads', () {
    const draft = RequestDraft(
      businessId: 'b1',
      destinationCountryId: 'guinea',
      handoff: requestHandoffBringIn,
    );
    test('only when asked for', () {
      expect(submitRequestPayload(draft).containsKey('photoLater'), isFalse);
      expect(
        submitRequestPayload(draft, photoLater: true)['photoLater'],
        isTrue,
      );
      expect(
        submitAskPayload([
          draft,
          draft,
        ], photoBusinessId: 'b1').containsKey('photoLater'),
        isFalse,
      );
      expect(
        submitAskPayload(
          [draft, draft],
          photoBusinessId: 'b1',
          photoLater: true,
        )['photoLater'],
        isTrue,
      );
    });
  });

  group('car lists', () {
    test('years run from next year back to 1960', () {
      final years = formCarYears(2026);
      expect(years.first, '2027');
      expect(years.last, '1960');
    });
    test('typed text is trimmed, collapsed and capped at 40', () {
      expect(cleanCarText('  Land   Rover  '), 'Land Rover');
      expect(cleanCarText('x' * 60), hasLength(40));
    });
    test('the server gets the typed make and model as free text', () {
      final piece = carPiecePayload(
        const BasketCar(make: ' Tata ', model: 'Nano  Twist', year: '1999'),
      );
      final car = piece['car']! as Map;
      expect(car['make'], 'Tata');
      expect(car['model'], 'Nano Twist');
    });
    test('hidden makes go, common ones are added', () {
      final makes = formCarMakes(['Toyota', 'Zil']);
      expect(makes, contains('Peugeot'));
      expect(makes, isNot(contains('Zil')));
    });
    test('empty fields are named', () {
      final e = emptyCarFields(make: 'Toyota', model: ' ', year: '');
      expect((e.make, e.model, e.year), (false, true, true));
    });
  });

  group('phone numbers keep no national leading zero', () {
    String phone(String code, String national) =>
        CallingCodeCatalog.composeInternationalPhone(
          callingCode: code,
          nationalNumber: national,
        );
    test('Sierra Leone and Guinea lose one 0', () {
      expect(phone('+232', '076123456'), '+23276123456');
      expect(phone('+224', '0621123456'), '+224621123456');
    });
    test('only one 0 goes', () {
      expect(phone('+224', '0062112345'), '+224062112345');
    });
    test('US numbers and numbers without a 0 are unchanged', () {
      expect(phone('+1', '9175551234'), '+19175551234');
      expect(phone('+232', '76123456'), '+23276123456');
    });
    test('Italian numbers keep their 0', () {
      expect(phone('+39', '0612345678'), '+390612345678');
    });
  });

  group('the device draft', () {
    final now = DateTime.utc(2026, 12, 16, 12);
    const draft = RequestFormDraft(
      step: 'handoff',
      countryId: 'guinea',
      mode: 'sea',
      qty: {'phone': 2},
      barrels: 1,
      boxes: [
        DraftBox(sizeId: 'small', dims: [10, 8, 6], quantity: 2),
      ],
      others: ['A TV'],
      cars: [DraftCar(make: 'Toyota', model: 'Camry', year: '2015')],
      handoff: 'bring_in',
      senderName: 'Fatou',
      senderPhone: '+19175551234',
    );

    test('round trips', () {
      final text = draft.serialize(now.millisecondsSinceEpoch)!;
      final back = RequestFormDraft.parse(
        text,
        nowMs: now.millisecondsSinceEpoch,
      )!;
      expect(back.countryId, 'guinea');
      expect(back.qty, {'phone': 2});
      expect(back.boxes.single.dims, [10, 8, 6]);
      expect(back.cars.single.model, 'Camry');
      expect(back.others, ['A TV']);
      expect(back.senderPhone, '+19175551234');
    });

    test('an empty form is not kept', () {
      expect(const RequestFormDraft().serialize(1), isNull);
    });

    test('older than seven days is dropped', () {
      final text = draft.serialize(now.millisecondsSinceEpoch)!;
      final later = now.add(const Duration(days: 8)).millisecondsSinceEpoch;
      expect(RequestFormDraft.parse(text, nowMs: later), isNull);
      final ok = now.add(const Duration(days: 6)).millisecondsSinceEpoch;
      expect(RequestFormDraft.parse(text, nowMs: ok), isNotNull);
    });

    test('junk and hand-edited values are dropped', () {
      final nowMs = now.millisecondsSinceEpoch;
      expect(RequestFormDraft.parse('nope', nowMs: nowMs), isNull);
      final map = jsonDecode(draft.serialize(nowMs)!) as Map<String, dynamic>;
      map['mode'] = 'rocket';
      expect(RequestFormDraft.parse(jsonEncode(map), nowMs: nowMs), isNull);
      final map2 = jsonDecode(draft.serialize(nowMs)!) as Map<String, dynamic>;
      map2['v'] = 99;
      expect(RequestFormDraft.parse(jsonEncode(map2), nowMs: nowMs), isNull);
    });

    test('no photo bytes are ever in the text', () {
      expect(draft.serialize(1)!.contains('bytes'), isFalse);
    });

    test('the store saves, loads, clears and never throws', () async {
      final storage = _MemoryStorage();
      final store = RequestDraftStore(storage: storage, clock: () => now);
      expect(await store.save('u1.all', draft), isTrue);
      expect((await store.load('u1.all'))!.countryId, 'guinea');
      expect(await store.load('u2.all'), isNull);
      await store.clear('u1.all');
      expect(await store.load('u1.all'), isNull);
      final broken = RequestDraftStore(storage: _ThrowingStorage());
      expect(await broken.save('x', draft), isFalse);
      expect(await broken.load('x'), isNull);
      await broken.clear('x');
    });

    test('an expired draft is deleted on load', () async {
      final storage = _MemoryStorage();
      await RequestDraftStore(
        storage: storage,
        clock: () => now.subtract(const Duration(days: 10)),
      ).save('s', draft);
      final store = RequestDraftStore(storage: storage, clock: () => now);
      expect(await store.load('s'), isNull);
      expect(storage.data, isEmpty);
    });
  });
}

class _MemoryStorage implements RequestDraftStorage {
  final data = <String, String>{};
  @override
  Future<String?> read(String key) async => data[key];
  @override
  Future<void> write(String key, String value) async => data[key] = value;
  @override
  Future<void> remove(String key) async => data.remove(key);
}

class _ThrowingStorage implements RequestDraftStorage {
  @override
  Future<String?> read(String key) async => throw StateError('no');
  @override
  Future<void> write(String key, String value) async => throw StateError('no');
  @override
  Future<void> remove(String key) async => throw StateError('no');
}
