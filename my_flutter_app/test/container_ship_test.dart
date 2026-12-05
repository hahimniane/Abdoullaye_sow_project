// The app's sailing-day and mattress rule against the shared cases the
// server also runs (docs/CONTAINER_SHIP_DAY.md).

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/container_ship.dart';

void main() {
  final cases = jsonDecode(
    File('functions/test/fixtures/container-ship-cases.json').readAsStringSync(),
  ) as Map<String, dynamic>;

  group('shipRequest (shared cases)', () {
    for (final c in cases['shipRequest'] as List) {
      test(c['name'] as String, () {
        final raw = c['raw'] as Map<String, dynamic>;
        final ctx = c['ctx'] as Map<String, dynamic>;
        final result = shipRequest(
          shippedOn: raw['shippedOn'],
          mattresses: raw['mattresses'],
          todayKey: ctx['todayKey'] as String,
          air: ctx['air'] == true,
        );
        expect(result.toJson(), c['expect']);
      });
    }
  });

  group('Mattresses.fromRaw (shared cases)', () {
    for (final c in cases['normalizeMattresses'] as List) {
      test(jsonEncode(c['raw']), () {
        expect(Mattresses.fromRaw(c['raw']).toMap(), c['expect']);
      });
    }
    test('totals', () {
      expect(const Mattresses(king: 10, queen: 15).total, 25);
    });
  });

  group('shipListOrder (shared cases)', () {
    for (final c in cases['shipListOrder'] as List) {
      test(jsonEncode(c['expect']), () {
        final lines = (c['lines'] as List).cast<Map<String, dynamic>>();
        expect(
          shipListOrder(lines, (l) => l['kind'] as String)
              .map((l) => l['id'])
              .toList(),
          c['expect'],
        );
      });
    }
  });

  group('days', () {
    test('today is New York\'s, winter and summer', () {
      expect(shipTodayKey(DateTime.utc(2026, 12, 6, 3)), '2026-12-05');
      expect(shipTodayKey(DateTime.utc(2026, 12, 6, 6)), '2026-12-06');
      expect(shipTodayKey(DateTime.utc(2026, 7, 4, 3, 30)), '2026-07-03');
      expect(shipTodayKey(DateTime.utc(2026, 7, 4, 4, 30)), '2026-07-04');
    });
    test('the picker goes back 366 days', () {
      expect(shipEarliestKey('2026-12-05'), '2025-12-04');
    });
    test('the stored day wins, else sailedAt in New York', () {
      expect(sailedDayKey('2026-11-28', null), '2026-11-28');
      expect(sailedDayKey('', DateTime.utc(2026, 11, 29, 2)), '2026-11-28');
      expect(sailedDayKey('', null), '');
    });
  });
}
