// docs/BUSINESS_REQUEST_SIMPLE.md: identical items as one row, the group
// price written into each item, sum lines, More options opening by itself,
// the closed summary's line and the 3-step progress.
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/estimate_row_price.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/request_groups.dart';

RequestPiece _p(String id, [Map<String, dynamic> extra = const {}]) =>
    RequestPiece.fromMap({
      'id': id,
      'kind': 'other',
      'description': 'Suitcase',
      ...extra,
    });

PackageRequest _req(String status, [Map<String, dynamic> extra = const {}]) =>
    PackageRequest.fromMap('r1', {
      'businessId': 'b1',
      'code': 'R-1',
      'status': status,
      'pieces': [
        {'id': 'p1', 'kind': 'other', 'description': 'Suitcase'},
      ],
      ...extra,
    });

List<List<String>> _ids(List<RequestGroup> groups) => [
  for (final g in groups) g.pieceIds,
];

void main() {
  test('rowNeedsPrice: a quoted row until a price above \$0', () {
    expect(rowNeedsPrice(quoted: true, typed: ''), isTrue);
    expect(rowNeedsPrice(quoted: true, typed: '0'), isTrue);
    expect(rowNeedsPrice(quoted: true, typed: '0.00'), isTrue);
    expect(rowNeedsPrice(quoted: true, typed: '0.01'), isFalse);
    expect(rowNeedsPrice(quoted: true, typed: '60'), isFalse);
    expect(rowNeedsPrice(quoted: false, typed: ''), isFalse);
  });

  group('groupRequestPieces', () {
    test('identical items make one row, in the order of the items', () {
      final pieces = [
        _p('a'),
        _p('b', {'description': 'TV'}),
        _p('c'),
        _p('d'),
      ];
      expect(_ids(groupRequestPieces(pieces)), [
        ['a', 'c', 'd'],
        ['b'],
      ]);
    });

    test('kind, words, box size, inches, car and inside all count', () {
      final pieces = [
        _p('a', {'kind': 'box', 'boxSize': 'large'}),
        _p('b', {'kind': 'box', 'boxSize': 'medium'}),
        _p('c', {'kind': 'barrel'}),
        _p('d', {
          'sizeIn': {'l': 10, 'w': 10, 'h': 10},
        }),
        _p('e', {
          'kind': 'car',
          'car': {'year': 2015, 'make': 'Toyota', 'model': 'Camry'},
        }),
        _p('f', {
          'kind': 'car',
          'car': {'year': 2016, 'make': 'Toyota', 'model': 'Camry'},
        }),
        _p('g', {
          'inside': {
            'goods': ['clothes'],
          },
        }),
        _p('h', {
          'inside': {
            'goods': ['shoes'],
          },
        }),
        _p('i', {'said': 'Work gloves'}),
      ];
      expect(groupRequestPieces(pieces).every((g) => !g.grouped), isTrue);
    });

    test('two cars with the same details group; maps compare by value', () {
      final car = {
        'year': 2015,
        'make': 'Toyota',
        'model': 'Camry',
        'runs': true,
      };
      final pieces = [
        _p('a', {'kind': 'car', 'car': car}),
        _p('b', {
          'kind': 'car',
          'car': {...car},
        }),
        _p('c', {
          'inside': {
            'goods': ['clothes'],
            'x': 1,
          },
        }),
        _p('d', {
          'inside': {
            'x': 1,
            'goods': ['clothes'],
          },
        }),
      ];
      expect(_ids(groupRequestPieces(pieces)), [
        ['a', 'b'],
        ['c', 'd'],
      ]);
    });

    test('refused, free, own normal price, several and other prices stay '
        'alone', () {
      final pieces = [for (final id in 'abcdefg'.split('')) _p(id)];
      final groups = groupRequestPieces(
        pieces,
        declined: {'a'},
        free: {'b'},
        normalText: {'c': '80'},
        several: {'d': 3},
        priceText: {'e': '50', 'f': '60', 'g': '60'},
      );
      expect(_ids(groups), [
        ['a'],
        ['b'],
        ['c'],
        ['d'],
        ['e'],
        ['f', 'g'],
      ]);
    });

    test('a list price and a quoted price never share a row', () {
      final groups = groupRequestPieces(
        [_p('a'), _p('b')],
        listCents: {'a': 4000, 'b': null},
      );
      expect(groups.length, 2);
    });

    test('Price separately splits the group back into one row each', () {
      final pieces = [
        _p('a'),
        _p('b'),
        _p('c', {'description': 'TV'}),
      ];
      expect(_ids(groupRequestPieces(pieces, split: {'a'})), [
        ['a'],
        ['b'],
        ['c'],
      ]);
    });
  });

  group('groupPriceToItems', () {
    test('Each writes the same price into every item', () {
      expect(groupPriceToItems('60', RowPriceMode.each, ['a', 'b', 'c']), {
        'a': '60',
        'b': '60',
        'c': '60',
      });
    });

    test('All together shares it; the odd cents go first; adds up', () {
      final items = groupPriceToItems('100', RowPriceMode.all, ['a', 'b', 'c']);
      expect(items, {'a': '33.34', 'b': '33.33', 'c': '33.33'});
      final cents = items.values.map((v) => readRequestCents(v)!).toList();
      expect(cents.reduce((x, y) => x + y), 10000);
      expect(groupPriceToItems('90', RowPriceMode.all, ['a', 'b', 'c']), {
        'a': '30',
        'b': '30',
        'c': '30',
      });
    });

    test('blank and unreadable are written as typed', () {
      expect(groupPriceToItems('', RowPriceMode.all, ['a', 'b']), {
        'a': '',
        'b': '',
      });
      expect(groupPriceToItems('abc', RowPriceMode.all, ['a', 'b']), {
        'a': 'abc',
        'b': 'abc',
      });
    });

    test('one item gets exactly what was typed', () {
      expect(groupPriceToItems('45.5', RowPriceMode.all, ['a']), {'a': '45.5'});
    });
  });

  group('groupSum', () {
    test('Each: 5 × \$60 = \$300; All: All 5 = \$300', () {
      final each = groupSum('60', RowPriceMode.each, 5)!;
      expect(
        (each.count, each.eachCents, each.totalCents, each.all),
        (5, 6000, 30000, false),
      );
      final all = groupSum('300', RowPriceMode.all, 5)!;
      expect((all.totalCents, all.all), (30000, true));
    });

    test('nothing for one item, blank, zero or unreadable', () {
      expect(groupSum('60', RowPriceMode.each, 1), isNull);
      expect(groupSum('', RowPriceMode.each, 3), isNull);
      expect(groupSum('0', RowPriceMode.each, 3), isNull);
      expect(groupSum('x', RowPriceMode.each, 3), isNull);
    });
  });

  group('typedTotalCents', () {
    test('adds what can be read, leaves out refused lines, adds the fee', () {
      expect(
        typedTotalCents(
          lineTotals: {'a': '60', 'b': '', 'c': 'x', 'd': '40'},
          excluded: {'d'},
          pickupFee: '15',
        ),
        7500,
      );
    });

    test('one price for everything: that price and the fee', () {
      expect(
        typedTotalCents(
          lineTotals: {'a': '60'},
          oneTotal: true,
          total: '200',
          pickupFee: '10',
        ),
        21000,
      );
    });
  });

  group('moreOptionsOpenAtStart', () {
    test('closed when nothing is set', () {
      expect(moreOptionsOpenAtStart(), isFalse);
    });

    test('opens for any value or an error of its own', () {
      expect(moreOptionsOpenAtStart(oneTotal: true), isTrue);
      expect(moreOptionsOpenAtStart(anyFree: true), isTrue);
      expect(moreOptionsOpenAtStart(anyNormal: true), isTrue);
      expect(moreOptionsOpenAtStart(pickupFee: '10'), isTrue);
      expect(moreOptionsOpenAtStart(note: 'Hi'), isTrue);
      expect(moreOptionsOpenAtStart(scheduleChanged: true), isTrue);
      expect(moreOptionsOpenAtStart(errors: ['text_too_long']), isTrue);
      expect(moreOptionsOpenAtStart(missing: ['total']), isTrue);
      expect(moreOptionsOpenAtStart(invalid: ['normal:p1']), isTrue);
    });

    test('a price error on a row does not open it', () {
      expect(
        moreOptionsOpenAtStart(
          errors: ['piece_price_required'],
          missing: ['p1'],
          invalid: ['p2'],
        ),
        isFalse,
      );
      expect(moreOptionsOpenAtStart(note: '   '), isFalse);
    });
  });

  group('priceProgressOf', () {
    test('no price yet: the form', () {
      expect(priceProgressOf(_req('new')), PriceProgress.none);
      expect(priceProgressOf(_req('estimate_sent')), PriceProgress.none);
    });

    test('sent -> they choose; confirmed -> they pay; paid -> done', () {
      final estimate = {'version': 1, 'totalCents': 5000};
      expect(
        priceProgressOf(_req('estimate_sent', {'estimate': estimate})),
        PriceProgress.theyChoose,
      );
      expect(
        priceProgressOf(_req('confirmed', {'estimate': estimate})),
        PriceProgress.theyPay,
      );
      expect(
        priceProgressOf(
          _req('confirmed', {
            'estimate': estimate,
            'payNow': {'status': 'paid', 'amountCents': 5000},
          }),
        ),
        PriceProgress.paid,
      );
      expect(priceProgressStep(PriceProgress.theyChoose), 1);
      expect(priceProgressStep(PriceProgress.paid), 3);
    });

    test('a closed request has no progress', () {
      expect(priceProgressOf(_req('declined')), PriceProgress.none);
    });
  });

  group('closedReasonOf', () {
    test('ask outcomes and statuses pick the line', () {
      ClosedReason of(String status, [String? ask]) => closedReasonOf(
        _req(status, {
          if (ask != null) 'ask': {'state': ask, 'count': 3},
        }),
      );
      expect(of('customer_declined', 'lost'), ClosedReason.choseOther);
      expect(of('expired', 'no_choice'), ClosedReason.noChoice);
      expect(of('expired', 'no_answer'), ClosedReason.noAnswer);
      expect(of('declined', 'declined'), ClosedReason.youDeclined);
      expect(of('declined'), ClosedReason.youDeclined);
      expect(of('customer_declined'), ClosedReason.customerSaidNo);
      expect(of('expired'), ClosedReason.noChoice);
      expect(of('received'), ClosedReason.other);
    });

    test('lowest only when first of more than one', () {
      PackageRequest ranked(int position, int of) => _req('customer_declined', {
        'ask': {
          'state': 'lost',
          'count': of,
          'rank': {'position': position, 'of': of},
        },
      });
      expect(closedWasLowest(ranked(1, 2)), isTrue);
      expect(closedWasLowest(ranked(2, 3)), isFalse);
      expect(closedWasLowest(ranked(1, 1)), isFalse);
      expect(closedWasLowest(_req('declined')), isFalse);
    });
  });
}
