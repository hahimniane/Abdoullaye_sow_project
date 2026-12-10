import 'package:my_flutter_app/services/business_parking_entry.dart' as entry;
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/audit_summaries.dart';
import 'package:my_flutter_app/services/parking_balance.dart';
import 'package:my_flutter_app/services/parking_rate_change.dart';
import 'package:my_flutter_app/services/parking_month_statement.dart';

/// docs/PARKING_RATE_CHANGE.md: the server, the console and the app run the
/// same shared fixture, so a rule changed in one place fails the others.
int _day(String key) => parkingDayNumber('${key}T12:00:00Z')!;

void main() {
  final fixture =
      jsonDecode(
            File(
              'functions/test/fixtures/parking-rate-change-cases.json',
            ).readAsStringSync(),
          )
          as Map<String, dynamic>;
  final cases = (fixture['cases'] as List).cast<Map<String, dynamic>>();

  List<Map<String, Object>> lines(List<ParkingRateSegment> l) => [
    for (final g in l) g.toJson(),
  ];

  test('the fixture has the cases the three copies share', () {
    expect(cases.length, greaterThanOrEqualTo(6));
  });

  for (final c in cases) {
    final name = '${c['name']}';
    final row = Map<String, dynamic>.from(c['row'] as Map);
    final today = c['today'] == null
        ? null
        : DateTime.parse('${c['today']}T12:00:00Z');

    test('rateOnDay: $name', () {
      final map = (c['rateOnDay'] as Map?) ?? const {};
      map.forEach((k, v) {
        expect(rateOnDayCents(row, _day('$k')), v, reason: '$k');
      });
    });

    test('rateSegments: $name', () {
      for (final s in ((c['segments'] as List?) ?? const []).cast<Map>()) {
        expect(
          lines(rateSegments(row, _day('${s['from']}'), _day('${s['to']}'))),
          (s['expect'] as List).cast<Map<String, dynamic>>(),
          reason: '${s['from']}..${s['to']}',
        );
      }
    });

    test('stayTotalCents: $name', () {
      if (c['stayTotal'] == null) return;
      expect(
        stayTotalCents(
          row,
          parkingDayNumber(row['parkingDate'])!,
          parkingDayNumber(row['parkingEndDate'])!,
        ),
        c['stayTotal'],
      );
    });

    test('accruedThrough: $name', () {
      final map = (c['accruedThrough'] as Map?) ?? const {};
      map.forEach((k, v) {
        expect(
          parkingAccruedThroughCents(row, _day('$k'), parkingDayNumber(today)!),
          v,
          reason: '$k',
        );
      });
    });

    test('month statement: $name', () {
      final map = (c['month'] as Map?) ?? const {};
      map.forEach((k, v) {
        final bill = parkingMonthStatement(row, '$k', today)!;
        final want = v as Map<String, dynamic>;
        expect(bill.monthCents, want['monthCents'], reason: '$k');
        expect(bill.days, want['days'], reason: '$k');
        expect(
          lines(bill.rateLines),
          (want['rateLines'] as List).cast<Map<String, dynamic>>(),
          reason: '$k',
        );
      });
    });
  }

  test('a car without changes keeps one line and its old rate', () {
    final row = {
      'parkingDate': '2026-09-22T12:00:00Z',
      'parkingEndDate': null,
      'dailyRate': 12,
    };
    final bill = parkingMonthStatement(
      row,
      '2026-10',
      DateTime.utc(2026, 10, 31, 12),
    )!;
    expect(bill.rateLines, hasLength(1));
    expect(bill.dayRateCents, 1200);
    expect(
      parkingMonthBillText(bill, 'Lot'),
      contains('Oct 1, 2026 to Oct 31, 2026: 31 days × \$12.00 — \$372.00'),
    );
  });

  test('balance: rate on the last counted day and one line per rate', () {
    final row = {
      'parkingDate': '2026-10-31T12:00:00Z',
      'parkingEndDate': null,
      'dailyRate': 12,
      'rateChanges': [
        {'id': 'c1', 'fromDayKey': '2026-11-01', 'dailyRateCents': 1000},
        {'id': 'c2', 'fromDayKey': '2026-11-20', 'dailyRateCents': 800},
      ],
    };
    final b = parkingBalanceNow(row, DateTime.utc(2026, 11, 22, 12))!;
    expect(b.dailyRateCents, 800);
    expect(b.accruedCents, 22600);
    expect(b.rateLines.map((g) => g.rateCents), [1200, 1000, 800]);
    expect(b.rateLines.fold<int>(0, (s, g) => s + g.cents), 22600);
  });

  test('bill: unpaid from before shows before the discount, due unchanged', () {
    final row = {
      'parkingDate': '2026-09-20T12:00:00Z',
      'parkingEndDate': null,
      'dailyRate': 10,
      'parkingDiscountCents': 1800,
      'parkingDiscounts': [
        {
          'id': 'd1',
          'amountCents': 1800,
          'reason': 'Agreed with owner',
          'atMs': 1,
        },
      ],
    };
    final now = DateTime.utc(2026, 10, 10, 12);
    final bill = parkingMonthStatement(row, '2026-10', now)!;
    // 11 days in Sept = $110, discount covers the oldest $18 of it.
    expect(bill.priorDiscountCents, 1800);
    expect(bill.priorUnpaidCents, 9200);
    expect(bill.dueCents, 11000 + 10000 - 1800);
    final text = parkingMonthBillText(bill, 'Lot');
    expect(text.indexOf('Unpaid from before — \$110.00'), greaterThan(-1));
    expect(
      text.indexOf('Discount — Agreed with owner — -\$18.00'),
      greaterThan(text.indexOf('Unpaid from before')),
    );
  });

  test(
    'a carried car with a discount: due unchanged, shown before the discount',
    () {
      final row = {
        'id': 'camry-old',
        'paymentMethod': 'direct',
        'source': 'business',
        'customerName': 'Mariam',
        'customerPhone': '+12015550101',
        'parkingDate': '2026-09-22T12:00:00Z',
        'parkingEndDate': '2026-10-27T12:00:00Z',
        'dailyRate': 12,
        'amountPaidCents': 40000,
        'parkingDiscountCents': 1200,
        'parkingDiscounts': [
          {
            'id': 'd1',
            'amountCents': 1200,
            'reason': 'Goodwill for a late pickup',
            'atMs': 1,
          },
        ],
        'carYear': '2011',
        'carMake': 'Toyota',
        'carModel': 'Camry',
      };
      final car = carriedCarItem(
        row,
        '2026-11',
        DateTime.utc(2026, 12, 10, 12),
      )!;
      expect(car.accruedCents, 43200);
      expect(car.dueCents, 2000);
      expect(car.discountCents, 1200);
      expect(car.discounts.single.reason, 'Goodwill for a late pickup');
      expect(car.discounts.single.amountCents, 1200);
      final c = parkingMonthCustomers(const [], const [], [car]).single;
      expect(c.dueCents, 2000);
      expect(c.priorUnpaidCents + c.priorDiscountCents, 3200);
      final text = parkingMonthCustomerText(c, 'Keren');
      expect(
        text.contains(
          '2011 Toyota Camry (registered to Mariam) — \$32.00\n'
          '  Discount — Goodwill for a late pickup — -\$12.00',
        ),
        isTrue,
        reason: text,
      );
      expect(text, contains('Unpaid from before — \$32.00'));
      expect(text, contains('BALANCE DUE: \$20.00'));
    },
  );

  test('a balance has rate lines only when the car has changes', () {
    final plain = parkingBalanceNow({
      'parkingDate': '2026-11-01T12:00:00Z',
      'dailyRate': 12,
    }, DateTime.utc(2026, 11, 5, 12))!;
    expect(plain.rateLines, isEmpty);
  });

  test('French for the rate-change History sentences', () {
    expect(
      translateAuditSummary(
        r'Daily rate $12.00 → $10.00 from 11/01/2026 — total $588.00 → $570.00',
      ),
      r'Tarif journalier 12,00 $ → 10,00 $ à partir du 01/11/2026 — total 588,00 $ → 570,00 $',
    );
    expect(
      translateAuditSummary(r'Daily rate $12.00 → $10.00 for the whole stay'),
      r'Tarif journalier 12,00 $ → 10,00 $ pour tout le séjour',
    );
    expect(
      translateAuditSummary(r'Rate change undone ($10.00 from 11/01/2026)'),
      r'Changement de tarif annulé (10,00 $ à partir du 01/11/2026)',
    );
  });

  test(
    'preview: closed stay shows the new total, refusals use server codes',
    () {
      final car = {
        'parkingDate': '2026-09-22T12:00:00Z',
        'parkingEndDate': '2026-11-09T12:00:00Z',
        'dailyRate': 12,
        'totalCostCents': 58800,
        'amountDueCents': 58800,
        'paymentMethod': 'direct',
        'source': 'business',
      };
      final now = DateTime.utc(2026, 12, 10, 12);
      final p = ratePreview(
        car,
        rateCents: 1000,
        fromDay: parkingDayNumber('2026-11-01T12:00:00Z')!,
        now: now,
      );
      expect(p.ok, isTrue);
      expect(p.oldTotalCents, 58800);
      expect(p.newTotalCents, 57000);
      expect(
        ratePreview(
          car,
          rateCents: 1200,
          fromDay: parkingDayNumber('2026-11-01T12:00:00Z')!,
          now: now,
        ).reason,
        'rate_same',
      );
      final paid = {...car, 'amountPaidCents': 58000};
      expect(
        ratePreview(
          paid,
          rateCents: 1000,
          fromDay: parkingDayNumber('2026-11-01T12:00:00Z')!,
          now: now,
        ).reason,
        'rate_below_paid',
      );
      expect(
        ratePreview(
          car,
          rateCents: 1000,
          fromDay: parkingDayNumber('2026-12-20T12:00:00Z')!,
          now: now,
        ).reason,
        'rate_bad_date',
      );
    },
  );

  test('billDiscountLines cuts discounts to what the bill used', () {
    final row = {
      'parkingDate': '2026-09-20T12:00:00Z',
      'dailyRate': 10,
      'parkingDiscounts': [
        {'id': 'a', 'amountCents': 1000, 'reason': 'One', 'atMs': 1},
        {'id': 'b', 'amountCents': 800, 'reason': 'Two', 'atMs': 2},
      ],
      'parkingDiscountCents': 1800,
    };
    final bill = parkingMonthStatement(
      row,
      '2026-10',
      DateTime.utc(2026, 10, 10, 12),
    )!;
    expect(billDiscountLines(bill).map((d) => d.amountCents), [1000, 800]);
  });

  test(
    'an open stay whose rate changed is owed day by day (parked cars list)',
    () {
      final row = <String, dynamic>{
        'parkingDate': DateTime.utc(2026, 10, 31, 12),
        'parkingEndDate': null,
        'dailyRate': 12,
        'rateChanges': [
          {'id': 'c1', 'fromDayKey': '2026-11-01', 'dailyRateCents': 1000},
          {'id': 'c2', 'fromDayKey': '2026-11-20', 'dailyRateCents': 800},
        ],
      };
      expect(
        entry.businessParkingAccrued(row, now: DateTime.utc(2026, 11, 22, 15)),
        226,
      );
      expect(
        entry.businessParkingAccrued(<String, dynamic>{
          'parkingDate': DateTime.utc(2026, 12, 1, 12),
          'dailyRate': 10,
        }, now: DateTime.utc(2026, 12, 10, 15)),
        100,
      );
    },
  );
}
