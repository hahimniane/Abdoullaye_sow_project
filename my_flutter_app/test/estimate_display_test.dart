import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/estimate_display.dart';

Map<String, Object?> _lineMap(ClarityLine l) => {
  'id': l.id,
  'cents': l.cents,
  'free': l.free,
  'quoted': l.quoted,
  'normalCents': l.normalCents,
  'savedCents': l.savedCents,
};

Map<String, Object?> _clarityMap(Clarity c) => {
  'oneTotal': c.oneTotal,
  'itemsCents': c.itemsCents,
  'normalItemsCents': c.normalItemsCents,
  'savedCents': c.savedCents,
  'lines': [for (final l in c.lines) _lineMap(l)],
};

void main() {
  final fixture =
      jsonDecode(
            File(
              'functions/test/fixtures/estimate-display-cases.json',
            ).readAsStringSync(),
          )
          as Map<String, dynamic>;
  final savings = (fixture['savings'] as List).cast<Map<String, dynamic>>();

  test('the shared fixture is the full one', () {
    expect(savings.length, greaterThanOrEqualTo(8));
  });

  for (final c in savings) {
    test('shared case: ${c['name']}', () {
      final estimate = (c['estimate'] as Map?)?.cast<String, Object?>();
      expect(_clarityMap(estimateSavings(estimate)), c['expect']);
    });
  }

  test('clarityOf reads the server view and ignores junk', () {
    expect(clarityOf(null), isNull);
    final view = clarityOf({
      'oneTotal': false,
      'normalItemsCents': 15000,
      'savedCents': 1000,
      'pieces': [
        {'id': 'p1', 'cents': 9000, 'normalCents': 10000, 'savedCents': 1000},
        {'id': 'p2', 'cents': 'x'},
      ],
    });
    expect(view?.savedCents, 1000);
    expect(view?.lines[1].cents, 0);
    expect(view?.itemsCents, 9000);
  });

  test('listCentsOf mirrors the server', () {
    expect(
      listCentsOf({}, {'id': 'p1', 'listCents': 9000, 'estimateCents': 5000}),
      9000,
    );
    expect(
      listCentsOf(
        {
          'estimateHistory': [
            {
              'auto': true,
              'pieces': [
                {'id': 'p1', 'cents': 10000},
              ],
            },
            {
              'auto': false,
              'pieces': [
                {'id': 'p1', 'cents': 8000},
              ],
            },
          ],
        },
        {'id': 'p1', 'estimateCents': 8000},
      ),
      10000,
    );
    expect(listCentsOf({}, {'id': 'p1', 'estimateCents': 10000}), 10000);
    expect(
      listCentsOf(
        {
          'estimate': {
            'auto': false,
            'pieces': [
              {'id': 'p1', 'cents': 8000},
            ],
          },
        },
        {'id': 'p1', 'estimateCents': 8000},
      ),
      isNull,
    );
  });
}
