import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_per_kg.dart';
import 'package:my_flutter_app/services/package_requests.dart';

/// docs/PRICE_PER_KG.md: the app's twin of functions/package_per_kg.js and
/// admin_web/src/lib/package-per-kg.ts. The cost cases are
/// functions/test/fixtures/per-kg-cases.json, copied.

/// R-3DXQF as the business sees it: one bag by air to Guinea with a phone
/// (iPhone 18 Pro Max, $1,300), a Samsung tablet ($300), and clothes,
/// shoes and beauty, about 2.2 kg.
PackageRequest _r3dxqf({
  Map<String, dynamic>? weight = const {'value': 2.2, 'unit': 'kg'},
  Map<String, dynamic> extra = const {},
}) => PackageRequest.fromMap('r1', {
  'code': 'R-3DXQF',
  'status': 'new',
  'shipMode': 'air',
  'destinationCountryId': 'guinea',
  'pieces': [
    {
      'id': 'p1',
      'kind': 'bag',
      'inside': {
        'electronics': [
          {
            'id': 'phone',
            'quantity': 1,
            'paidCents': 130000,
            'model': 'iPhone 18 Pro Max',
            'condition': 'new',
          },
          {
            'id': 'tablet',
            'quantity': 1,
            'paidCents': 30000,
            'model': 'Samsung',
            'condition': 'new',
          },
        ],
        'goods': ['clothes', 'shoes', 'beauty'],
        'weight': ?weight,
      },
    },
  ],
  ...extra,
});

void main() {
  group('what a weight costs (shared cases)', () {
    final cases = [
      ('plain price', 1200, null, 100, 12000, 1200, false),
      ('below the lower price', 1200, (200, 1000), 100, 12000, 1200, false),
      (
        '19 kg never costs more than 20 kg',
        1200,
        (200, 1000),
        190,
        20000,
        null,
        true,
      ),
      (
        'where the cap starts to help',
        1200,
        (200, 1000),
        166,
        19920,
        1200,
        false,
      ),
      (
        'exactly the first lower kilo',
        1200,
        (200, 1000),
        200,
        20000,
        1000,
        true,
      ),
      ('over it, half kilos', 1200, (200, 1000), 235, 23500, 1000, true),
      ('cents are rounded', 1055, null, 33, 3482, 1055, false),
    ];
    for (final (name, cents, lower, tenths, total, rate, used) in cases) {
      test(name, () {
        final price = KgPrice(
          cents: cents,
          lower: lower == null
              ? null
              : KgLower(fromTenths: lower.$1, cents: lower.$2),
        );
        final cost = perKgCostOf(price, tenths);
        expect(cost.cents, total);
        expect(cost.rateCents, rate);
        expect(cost.lowerUsed, used);
      });
    }
  });

  group('which pieces the scale prices', () {
    test('R-3DXQF: one weighed bag, a phone and a tablet each priced', () {
      final scope = perKgScope(_r3dxqf());
      expect(scope.offered, isTrue);
      expect(scope.weighedIds, ['p1']);
      expect(scope.deviceIds, ['p1']);
      expect(scope.tenths, 22);
      expect(
        [for (final r in scope.deviceRows) r.key],
        ['p1|phone', 'p1|tablet'],
      );
      expect(scope.deviceRows.first.model, 'iPhone 18 Pro Max');
    });

    test('no weight given: the weight is not known', () {
      expect(perKgScope(_r3dxqf(weight: null)).tenths, isNull);
    });

    test('pounds become kilos', () {
      final scope = perKgScope(
        _r3dxqf(weight: const {'value': 10, 'unit': 'lb'}),
      );
      expect(scope.tenths, 45);
    });

    test('sea, a declined piece, a car or only electronics: none', () {
      expect(
        perKgScope(_r3dxqf(extra: const {'shipMode': 'sea'})).offered,
        isFalse,
      );
      expect(perKgScope(_r3dxqf(), declined: {'p1'}).offered, isFalse);
      final onlyPhone = PackageRequest.fromMap('r2', {
        'status': 'new',
        'shipMode': 'air',
        'pieces': [
          {
            'id': 'p1',
            'kind': 'bag',
            'inside': {
              'electronics': [
                {'id': 'phone', 'quantity': 1, 'paidCents': 50000},
              ],
            },
          },
          {'id': 'p2', 'kind': 'car'},
        ],
      });
      expect(perKgScope(onlyPhone).offered, isFalse);
    });
  });

  group('the business form', () {
    final scope = perKgScope(_r3dxqf());
    const typed = PerKgDraft(
      price: '15',
      devices: {'p1|phone': '60', 'p1|tablet': '50'},
    );

    test(r'R-3DXQF: $15/kg, phone $60, tablet $50 -> what is sent', () {
      final read = readPerKgDraft(typed, scope);
      expect(read.error, '');
      expect(perKgPayload(read.perKg!), {
        'cents': 1500,
        'devices': [
          {'pieceId': 'p1', 'id': 'phone', 'cents': 6000},
          {'pieceId': 'p1', 'id': 'tablet', 'cents': 5000},
        ],
        'remember': true,
      });
      // 2.2 kg at $15 = $33, phone $60, tablet $50: $143.
      expect(perKgFormTotal(read.perKg!, 0), 14300);
    });

    test('the whole sendPackageEstimate body leaves the bag to perKg', () {
      final request = _r3dxqf();
      final read = readPerKgDraft(typed, scope);
      final check = checkEstimate(
        request: request,
        inputs: const {},
        perKgIds: scope.coveredIds,
        oneTotal: true,
      );
      expect(check.ok, isTrue);
      expect(check.oneTotal, isFalse);
      final body = sendEstimatePayload(
        businessId: 'b1',
        request: request,
        baseVersion: 0,
        check: check,
        perKg: perKgPayload(read.perKg!),
      );
      expect(body['pieces'], isEmpty);
      expect(body['perKg'], isA<Map<String, Object?>>());
      expect(body.containsKey('oneTotal'), isFalse);
    });

    test('one price still sends what it sent before', () {
      final request = _r3dxqf();
      final check = checkEstimate(
        request: request,
        inputs: const {'p1': '143'},
      );
      final body = sendEstimatePayload(
        businessId: 'b1',
        request: request,
        baseVersion: 0,
        check: check,
      );
      expect(body['pieces'], [
        {'id': 'p1', 'cents': 14300},
      ]);
      expect(body.containsKey('perKg'), isFalse);
    });

    test('a discount on each device: its normal price', () {
      final read = readPerKgDraft(
        typed.copyWith(normals: const {'p1|phone': '90', 'p1|tablet': '50'}),
        scope,
      );
      expect(read.error, '');
      // The tablet's normal price is its price: no discount, not sent.
      expect(perKgPayload(read.perKg!)['devices'], [
        {'pieceId': 'p1', 'id': 'phone', 'cents': 6000, 'normalCents': 9000},
        {'pieceId': 'p1', 'id': 'tablet', 'cents': 5000},
      ]);
      expect(perKgFormTotal(read.perKg!, 0), 14300);
      expect(
        readPerKgDraft(
          typed.copyWith(normals: const {'p1|phone': '40'}),
          scope,
        ).error,
        'normal_price_below',
      );
      expect(
        readPerKgDraft(
          typed.copyWith(normals: const {'p1|phone': 'x'}),
          scope,
        ).error,
        'normal_price_below',
      );
    });

    test('a lower price for more kilos', () {
      final read = readPerKgDraft(
        typed.copyWith(lowerOn: true, from: '20', lowerPrice: '12,50'),
        scope,
      );
      expect(perKgPayload(read.perKg!, remember: false)['lower'], {
        'fromTenths': 200,
        'cents': 1250,
      });
    });

    test('problems, in the server words', () {
      expect(
        readPerKgDraft(typed.copyWith(price: ''), scope).error,
        'per_kg_invalid',
      );
      expect(
        readPerKgDraft(typed.copyWith(price: 'abc'), scope).error,
        'per_kg_invalid',
      );
      expect(
        readPerKgDraft(
          typed.copyWith(devices: const {'p1|phone': '60'}),
          scope,
        ).error,
        'per_kg_devices_required',
      );
      expect(
        readPerKgDraft(
          typed.copyWith(lowerOn: true, from: '', lowerPrice: '10'),
          scope,
        ).error,
        'per_kg_lower_invalid',
      );
      expect(
        readPerKgDraft(
          typed.copyWith(lowerOn: true, from: '20', lowerPrice: '15'),
          scope,
        ).error,
        'per_kg_lower_not_lower',
      );
    });

    test('money boxes keep figures and one decimal mark', () {
      expect(kgNumbersOnly(r'$1a2.5.0'), '12.50');
      expect(kgNumbersOnly('12,5,0'), '12,50');
      expect(readKgDollars('12,50'), 1250);
      expect(readKgTenths('23,5'), 235);
      expect(readKgTenths('0'), isNull);
    });

    test('opens on the price sent before, each device in its box', () {
      final request = _r3dxqf(
        extra: {
          'estimate': {
            'version': 1,
            'totalCents': 14300,
            'pieces': [
              {'id': 'p1', 'cents': 14300},
            ],
            'perKg': {
              'cents': 1500,
              'lower': {'fromTenths': 200, 'cents': 1250},
              'tenths': 22,
              'weighedIds': ['p1'],
              'deviceIds': ['p1'],
              'devicesCents': 11000,
              'devices': [
                {
                  'pieceId': 'p1',
                  'id': 'phone',
                  'quantity': 1,
                  'cents': 6000,
                  'normalCents': 9000,
                },
                {'pieceId': 'p1', 'id': 'tablet', 'quantity': 1, 'cents': 5000},
              ],
            },
          },
        },
      );
      final draft = openPerKgDraft(request, 'fr');
      expect(draft.on, isTrue);
      expect(draft.price, '15');
      expect(draft.lowerOn, isTrue);
      expect(draft.from, '20');
      expect(draft.lowerPrice, '12,50');
      expect(draft.devices, {'p1|phone': '60', 'p1|tablet': '50'});
      expect(draft.normals, {'p1|phone': '90'});
    });

    test('a person sent one price before: opens on one price', () {
      final request = _r3dxqf(
        extra: {
          'estimate': {
            'version': 1,
            'totalCents': 14300,
            'pieces': [
              {'id': 'p1', 'cents': 14300},
            ],
          },
        },
      );
      expect(openPerKgDraft(request, 'en').on, isFalse);
      expect(openPerKgDraft(_r3dxqf(), 'en').on, isTrue);
    });
  });

  group('a raise', () {
    PerKgOffer offer(int cents, {KgLower? lower}) =>
        PerKgOffer(cents: cents, lower: lower, devicesCents: 0);

    test('a lower price per kg is never higher', () {
      expect(
        perKgNeverHigher(
          before: offer(1500),
          beforeTotalCents: 15000,
          after: offer(1200),
          afterTotalCents: 12000,
        ),
        isTrue,
      );
    });

    test('a dearer kilo is a raise', () {
      expect(
        perKgNeverHigher(
          before: offer(1200),
          beforeTotalCents: 12000,
          after: offer(1500),
          afterTotalCents: 15000,
        ),
        isFalse,
      );
    });

    test('a dearer device is a raise, whatever the kilo', () {
      expect(
        perKgNeverHigher(
          before: offer(1500),
          beforeTotalCents: 15000 + 6000,
          after: offer(1500),
          afterTotalCents: 15000 + 7000,
        ),
        isFalse,
      );
    });
  });

  group('what the customer reads', () {
    test('the view: each device, and what the scale does not change', () {
      final view = PerKgOffer.read({
        'cents': 1500,
        'lower': null,
        'tenths': null,
        'devicesCents': 11000,
        'devices': [
          {'id': 'phone', 'quantity': 1, 'cents': 6000, 'normalCents': 9000},
          // Not above the price: no discount to show.
          {'id': 'tablet', 'quantity': 1, 'cents': 5000, 'normalCents': 5000},
        ],
        'weighedIds': ['p1'],
        'fixedCents': 11000,
      })!;
      expect(view.weightKnown, isFalse);
      expect(view.totalAt(perKgExampleTenths), 15000 + 11000);
      expect(view.totalAt(perKgSecondExampleTenths), 37500 + 11000);
      expect(perKgDeviceLines(view), [
        (id: 'phone', quantity: 1, cents: 6000, normalCents: 9000),
        (id: 'tablet', quantity: 1, cents: 5000, normalCents: null),
      ]);
      expect(view.otherCents, 0);
    });

    test('a stored price: what is fixed comes from the total', () {
      final stored = PerKgOffer.read({
        'cents': 1500,
        'tenths': 22,
        'weighedIds': ['p1'],
        'deviceIds': ['p1'],
        'devicesCents': 11000,
      }, totalCents: 14300 + 2000)!;
      expect(stored.fixedCents, 13000);
      expect(stored.otherCents, 2000);
      expect(stored.totalAt(22), 16300);
      // An older price: one line for every device.
      expect(perKgDeviceLines(stored), [
        (id: '', quantity: 1, cents: 11000, normalCents: null),
      ]);
    });

    test('no price per kg, or a broken one: null', () {
      expect(PerKgOffer.read(null), isNull);
      expect(PerKgOffer.read({'cents': 0}), isNull);
      expect(PerKgOffer.read({'cents': 'x'}), isNull);
    });

    test('an ask offer carries it; an older one does not', () {
      final kg = AskOffer.fromMap({
        'requestId': 'c1',
        'state': 'priced',
        'totalCents': 26000,
        'perKg': {'cents': 1500, 'tenths': null, 'fixedCents': 11000},
      });
      expect(kg.perKg?.cents, 1500);
      expect(AskOffer.fromMap({'requestId': 'c2'}).perKg, isNull);
    });

    test('amounts and kilos', () {
      expect(kgText(22, 'en'), '2.2 kg');
      expect(kgText(235, 'fr'), '23,5 kg');
      expect(kgText(200, 'en'), '20 kg');
      expect(kgDollarsInput(1250, 'fr'), '12,50');
      expect(kgDollarsInput(1500, 'en'), '15');
    });
  });
}
