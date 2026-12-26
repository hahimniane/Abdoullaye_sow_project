import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_cars.dart';
import 'package:my_flutter_app/services/package_request_compare.dart';
import 'package:my_flutter_app/services/package_requests.dart';

/// One door (docs/ONE_DOOR.md): the car logic with no Firebase and no
/// widgets - validation, the VIN, the piece the server takes, who takes cars,
/// the comparison, the asks and the words.

const _camry = BasketCar(
  make: 'Toyota',
  model: 'Camry',
  year: '2015',
  runs: true,
  photoCount: 1,
);

Map<String, Object?> _option(
  String id,
  String name, {
  bool? takesCars,
  int? barrel = 10000,
}) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': barrel,
  'bringIn': {
    'available': true,
    'locations': [
      {'id': 'loc1', 'label': 'Shop', 'address': '1 Main St'},
    ],
  },
  'collect': {'available': false},
  'routes': {'sea': null, 'air': null},
  'takesCars': ?takesCars,
};

RequestOption _opt(
  String id,
  String name, {
  bool? takes,
  int? barrel = 10000,
}) =>
    RequestOption.fromMap(_option(id, name, takesCars: takes, barrel: barrel));

List<ComparisonRow> _rows(List<RequestOption> options, RequestBasket basket) =>
    comparisonRows(
      options: options,
      mode: 'sea',
      basket: basket,
      catalog: const RequestCatalog(barrel: true),
      handoff: requestHandoffBringIn,
    );

void main() {
  group('the car as typed', () {
    test('description is "<year> <make> <model>", blanks left out', () {
      expect(_camry.description, '2015 Toyota Camry');
      expect(
        const BasketCar(make: 'Ford', model: 'F-150').description,
        'Ford F-150',
      );
      expect(const BasketCar().description, '');
    });

    test('complete needs make, model and a year from 1960 to next year', () {
      expect(carLineComplete(_camry, nowYear: 2026), isTrue);
      expect(
        carLineComplete(_camry.copyWith(year: '1959'), nowYear: 2026),
        isFalse,
      );
      expect(
        carLineComplete(_camry.copyWith(year: '1960'), nowYear: 2026),
        isTrue,
      );
      expect(
        carLineComplete(_camry.copyWith(year: '2027'), nowYear: 2026),
        isTrue,
      );
      expect(
        carLineComplete(_camry.copyWith(year: '2028'), nowYear: 2026),
        isFalse,
      );
      expect(
        carLineComplete(_camry.copyWith(model: ''), nowYear: 2026),
        isFalse,
      );
      expect(
        carLineComplete(_camry.copyWith(make: ' '), nowYear: 2026),
        isFalse,
      );
      expect(
        carLineComplete(_camry.copyWith(year: 'abc'), nowYear: 2026),
        isFalse,
      );
    });

    test('the VIN: 17 letters and digits, never I, O or Q; blank is fine', () {
      expect(vinProblem(''), isFalse);
      expect(vinProblem('1HGCM82633A004352'), isFalse);
      expect(vinProblem('1hgcm82633a004352'), isFalse);
      expect(vinProblem('1HGCM82633A00435'), isTrue);
      expect(vinProblem('1HGCM82633A0043522'), isTrue);
      expect(vinProblem('1HGCM82633A00435I'), isTrue);
      expect(vinProblem('1HGCM82633A00435O'), isTrue);
      expect(vinProblem('1HGCM82633A00435Q'), isTrue);
      expect(cleanVin('1hg-cm 8263*3a004352xyz'), '1HGCM82633A004352');
    });

    test('problems are the server code plus the VIN code', () {
      expect(carLineProblems(_camry, nowYear: 2026), isEmpty);
      expect(carLineProblems(const BasketCar(), nowYear: 2026), [
        'car_invalid',
        'car_photo_required',
      ]);
      expect(carLineProblems(_camry.copyWith(vin: 'ABC'), nowYear: 2026), [
        'car_vin_invalid',
      ]);
      expect(carsProblems([_camry, _camry, _camry, _camry], nowYear: 2026), [
        'too_many_cars',
      ]);
      expect(carsProblems([_camry, const BasketCar()], nowYear: 2026), [
        'car_invalid',
        'car_photo_required',
      ]);
    });

    test('a car needs a photo, and holds five at most', () {
      expect(carLineProblems(_camry.copyWith(photoCount: 0), nowYear: 2026), [
        'car_photo_required',
      ]);
      expect(
        carLineProblems(
          _camry.copyWith(photoCount: maxCarPhotos),
          nowYear: 2026,
        ),
        isEmpty,
      );
      expect(
        carLineProblems(
          _camry.copyWith(photoCount: maxCarPhotos + 1),
          nowYear: 2026,
        ),
        ['too_many_photos'],
      );
      // Each car needs its own: one car's photo does not cover the next.
      expect(
        carsProblems([_camry, _camry.copyWith(photoCount: 0)], nowYear: 2026),
        ['car_photo_required'],
      );
    });
  });

  group('the piece the server takes', () {
    test('a car with everything', () {
      final piece = carPiecePayload(
        _camry.copyWith(
          runs: false,
          vin: ' 1hgcm82633a004352 ',
          transport: 'enclosed',
        ),
      );
      expect(piece, {
        'kind': 'car',
        'car': {
          'year': 2015,
          'make': 'Toyota',
          'model': 'Camry',
          'runs': false,
          'vin': '1HGCM82633A004352',
          'transport': 'enclosed',
        },
      });
    });

    test('the photos travel as their uploaded paths', () {
      final piece = carPiecePayload(
        _camry.copyWith(
          photoCount: 2,
          photoPaths: const [
            'packageRequestPhotos/b1/u1/a.jpg',
            ' ',
            'p/b.jpg',
          ],
        ),
      );
      expect(piece['photoPaths'], [
        'packageRequestPhotos/b1/u1/a.jpg',
        'p/b.jpg',
      ]);
      // Nothing uploaded yet: no empty list is sent.
      expect(carPiecePayload(_camry).containsKey('photoPaths'), isFalse);
    });

    test('the VIN and transport are left out unless given', () {
      expect(carPiecePayload(_camry), {
        'kind': 'car',
        'car': {'year': 2015, 'make': 'Toyota', 'model': 'Camry', 'runs': true},
      });
      expect(
        (carPiecePayload(_camry.copyWith(transport: 'bogus'))['car'] as Map)
            .containsKey('transport'),
        isFalse,
      );
    });

    test('a submit carries the car piece beside the barrel, exactly', () {
      final draft = RequestDraft(
        businessId: 'b1',
        destinationCountryId: 'guinea',
        handoff: requestHandoffBringIn,
        pieces: [
          const RequestPieceDraft(kind: requestPieceBarrel),
          RequestPieceDraft.car(_camry),
        ],
        idempotencyKey: 'app_abcdefghijklmnop',
      );
      final pieces = submitRequestPayload(draft)['pieces'] as List;
      expect(pieces, [
        {'kind': 'barrel'},
        {
          'kind': 'car',
          'car': {
            'year': 2015,
            'make': 'Toyota',
            'model': 'Camry',
            'runs': true,
          },
        },
      ]);
    });

    test('a car piece reads back with its details', () {
      final piece = RequestPiece.fromMap({
        'id': 'p1',
        'kind': 'car',
        'description': '2015 Toyota Camry',
        'car': {
          'year': 2015,
          'make': 'Toyota',
          'model': 'Camry',
          'runs': false,
          'vin': '1hgcm82633a004352',
          'transport': 'open',
        },
      });
      expect(piece.isCar, isTrue);
      expect(piece.car!.name, '2015 Toyota Camry');
      expect(piece.car!.runs, isFalse);
      expect(piece.car!.vin, '1HGCM82633A004352');
      expect(piece.car!.transport, 'open');
      expect(RequestPiece.fromMap({'id': 'p2', 'kind': 'barrel'}).car, isNull);
    });
  });

  group('the draft checks', () {
    final today = DateTime(2026, 10, 22);
    RequestDraft draft(List<RequestPieceDraft> pieces) => RequestDraft(
      businessId: 'b1',
      destinationCountryId: 'guinea',
      handoff: requestHandoffBringIn,
      locationId: 'loc1',
      plannedDate: '2026-10-24',
      senderName: 'Fatou',
      senderPhone: '+19175551234',
      receiverName: 'Mariama',
      receiverPhone: '+224621234567',
      pieces: pieces,
      idempotencyKey: 'app_abcdefghijklmnop',
    );

    test('a car to a business that does not take cars is not offered', () {
      final reasons = validateRequestDraft(
        draft([RequestPieceDraft.car(_camry)]),
        option: _opt('b1', 'No cars'),
        today: today,
        skipWhen: true,
      );
      expect(reasons, contains('car_not_offered'));
    });

    test('a car to one that does is fine; four cars are too many', () {
      final takes = _opt('b1', 'Cars', takes: true);
      expect(
        validateRequestDraft(
          draft([RequestPieceDraft.car(_camry)]),
          option: takes,
          today: today,
          skipWhen: true,
        ),
        isEmpty,
      );
      final reasons = validateRequestDraft(
        draft([for (var i = 0; i < 4; i++) RequestPieceDraft.car(_camry)]),
        option: takes,
        today: today,
        skipWhen: true,
      );
      expect(reasons, contains('too_many_cars'));
    });

    test('an incomplete car and a bad VIN are flagged', () {
      final takes = _opt('b1', 'Cars', takes: true);
      final reasons = validateRequestDraft(
        draft([
          RequestPieceDraft.car(const BasketCar(make: 'Toyota')),
          RequestPieceDraft.car(_camry.copyWith(vin: 'ABC')),
        ]),
        option: takes,
        today: today,
        skipWhen: true,
      );
      expect(reasons, containsAll(['car_invalid', 'car_vin_invalid']));
      expect(reasons, isNot(contains('piece_description_required')));
    });
  });

  group('who takes cars', () {
    test('takesCars reads true only for true; missing is no', () {
      expect(_opt('a', 'A', takes: true).takesCars, isTrue);
      expect(_opt('a', 'A', takes: false).takesCars, isFalse);
      expect(_opt('a', 'A').takesCars, isFalse);
      expect(
        carsOffered<RequestOption>(
          [_opt('a', 'A'), _opt('b', 'B', takes: true)],
          (o) => o.takesCars,
          mode: 'sea',
        ),
        isTrue,
      );
      expect(
        carsOffered<RequestOption>(
          [_opt('a', 'A')],
          (o) => o.takesCars,
          mode: 'sea',
        ),
        isFalse,
      );
    });

    test('a car is never offered by air, whoever ships it by sea', () {
      expect(
        carsOffered<RequestOption>(
          [_opt('b', 'B', takes: true)],
          (o) => o.takesCars,
          mode: 'air',
        ),
        isFalse,
      );
    });

    test('a single business that does not take cars is blocked', () {
      expect(singleBusinessLacksCars(takesCars: false, cars: 1), isTrue);
      expect(singleBusinessLacksCars(takesCars: false, cars: 0), isFalse);
      expect(singleBusinessLacksCars(takesCars: true, cars: 2), isFalse);
    });

    test('names join with a language word', () {
      expect(joinNames(['A'], 'and'), 'A');
      expect(joinNames(['A', 'B'], 'and'), 'A and B');
      expect(joinNames(['A', 'B', 'C'], 'et'), 'A, B et C');
      expect(joinNames([], 'and'), '');
    });
  });

  group('the basket and the comparison', () {
    final yes = _opt('yes', 'Cars Ltd', takes: true, barrel: 12000);
    final no = _opt('no', 'Packages Only', takes: false, barrel: 9000);

    test('a car counts as a piece, is priceable and waits for a price', () {
      const basket = RequestBasket(cars: [_camry]);
      expect(basket.pieceCount, 1);
      expect(basket.hasPriceable, isTrue);
      expect(basket.carsOnly, isTrue);
      expect(const RequestBasket(barrels: 1, cars: [_camry]).carsOnly, isFalse);
      expect(const RequestBasket().carsOnly, isFalse);
      // An unfinished car is not priceable yet.
      expect(
        const RequestBasket(cars: [BasketCar(make: 'Toyota')]).hasPriceable,
        isFalse,
      );
    });

    test('a car is never priced: "Price on request" when nothing else is', () {
      final rows = _rows([yes], const RequestBasket(cars: [_camry]));
      expect(rows, hasLength(1));
      expect(rows.single.hasCar, isTrue);
      expect(rows.single.basket.allPriced, isFalse);
      expect(rows.single.priceKind, RowPriceKind.toQuote);
      expect(rows.single.carsLeftOut, 0);
      expect(rows.single.breakdown.waiting.map((e) => e.name), [
        '2015 Toyota Camry',
      ]);
    });

    test('a barrel and a car: barrel priced, car waits', () {
      final rows = _rows([
        yes,
      ], const RequestBasket(barrels: 1, cars: [_camry]));
      expect(rows.single.priceKind, RowPriceKind.partial);
      expect(rows.single.basket.pricedCents, 12000);
      expect(rows.single.breakdown.priced.map((e) => e.name), ['Barrel']);
      expect(rows.single.breakdown.waiting.map((e) => e.name), [
        '2015 Toyota Camry',
      ]);
    });

    test('a business without cars is priced on the rest and listed last', () {
      final rows = arrangeRows(
        _rows([no, yes], const RequestBasket(barrels: 1, cars: [_camry])),
      );
      expect([for (final r in rows) r.option.businessId], ['yes', 'no']);
      final packagesOnly = rows.last;
      expect(packagesOnly.carsLeftOut, 1);
      expect(packagesOnly.hasCar, isFalse);
      expect(packagesOnly.priceKind, RowPriceKind.total);
      expect(packagesOnly.basket.totalCents, 9000);
      // Cheaper, but still after the business that takes the whole basket.
      expect(
        arrangeRows(
          _rows([no, yes], const RequestBasket(barrels: 1, cars: [_camry])),
          sort: 'price',
        ).map((r) => r.option.businessId),
        ['yes', 'no'],
      );
    });

    test('without a car the order is the usual one', () {
      final rows = arrangeRows(
        _rows([no, yes], const RequestBasket(barrels: 1)),
        sort: 'price',
      );
      expect([for (final r in rows) r.option.businessId], ['no', 'yes']);
    });

    test('a cars-only request hides the businesses without cars', () {
      final rows = _rows([no, yes], const RequestBasket(cars: [_camry]));
      expect([for (final r in rows) r.option.businessId], ['yes']);
    });

    test('basketDrafts leaves the car out of a non-taker only when asking', () {
      const basket = RequestBasket(barrels: 1, cars: [_camry]);
      const catalog = RequestCatalog(barrel: true);
      final single = basketDrafts(basket, catalog, no, 'sea');
      expect(single.map((p) => p.kind), ['barrel', 'car']);
      final asked = basketDrafts(
        basket,
        catalog,
        no,
        'sea',
        omitCarsForNonTakers: true,
      );
      expect(asked.map((p) => p.kind), ['barrel']);
      final takes = basketDrafts(
        basket,
        catalog,
        yes,
        'sea',
        omitCarsForNonTakers: true,
      );
      expect(takes.map((p) => p.kind), ['barrel', 'car']);
    });

    test(
      'piecesByBusiness: the car only in the lists of those that take it',
      () {
        const basket = RequestBasket(barrels: 1, cars: [_camry]);
        const catalog = RequestCatalog(barrel: true);
        RequestDraft draftFor(RequestOption o) => RequestDraft(
          businessId: o.businessId,
          destinationCountryId: 'guinea',
          handoff: requestHandoffBringIn,
          pieces: basketDrafts(
            basket,
            catalog,
            o,
            'sea',
            omitCarsForNonTakers: true,
          ),
          idempotencyKey: 'app_abcdefghijklmnop',
        );
        final payload = submitAskPayload([
          draftFor(yes),
          draftFor(no),
        ], photoBusinessId: 'yes');
        final by = payload['piecesByBusiness'] as Map;
        expect((by['yes'] as List).map((p) => (p as Map)['kind']), [
          'barrel',
          'car',
        ]);
        expect((by['no'] as List).map((p) => (p as Map)['kind']), ['barrel']);
      },
    );
  });

  group('words', () {
    const words = CarWords();

    test('the summary line names the car and only what was given', () {
      expect(
        carSummaryLine(_camry.details, words),
        '2015 Toyota Camry · Runs: Yes',
      );
      expect(
        carSummaryLine(
          _camry
              .copyWith(
                runs: false,
                vin: '1HGCM82633A004352',
                transport: 'open',
              )
              .details,
          words,
        ),
        '2015 Toyota Camry · Runs: No · VIN 1HGCM82633A004352 · Open transport',
      );
      expect(
        carSummaryLine(const BasketCar().details, words),
        'Car · Runs: Yes',
      );
      expect(carSummaryLines([_camry, _camry], words), hasLength(2));
    });

    test('counts include cars: "1 car, 2 barrels"', () {
      final counts = countPieceKinds([
        'car',
        'barrel',
        'barrel',
        'box',
        'other',
      ]);
      expect(counts.cars, 1);
      expect(counts.barrels, 2);
      expect(counts.total, 5);
    });
  });
}
