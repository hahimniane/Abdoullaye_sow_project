import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/business_clock.dart';
import 'package:my_flutter_app/services/eastern_clock.dart';

/// The business clock of docs/LAAWOL_HANDLES.md §5: New York time, closed
/// days do not count. The closed days come from the server.
DateTime _ny(int y, int m, int d, int h) =>
    easternMidnightUtc(DateTime.utc(y, m, d)).add(Duration(hours: h));

const _closed = {
  '2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10', '2027-01-16',
  '2027-01-17', '2027-01-18', '2027-03-13', '2027-03-14', '2027-12-24',
  '2027-12-25', '2027-12-26', //
};

void main() {
  test('a weekday adds straight across', () {
    expect(
      addBusinessHours(_ny(2027, 1, 4, 10), 24, _closed),
      _ny(2027, 1, 5, 10),
    );
  });

  test('the weekend does not count', () {
    expect(
      addBusinessHours(_ny(2027, 1, 8, 18), 24, _closed),
      _ny(2027, 1, 11, 18),
    );
    expect(
      addBusinessHours(_ny(2027, 1, 2, 11), 24, _closed),
      _ny(2027, 1, 5, 0),
    );
    expect(
      addBusinessHours(_ny(2027, 1, 2, 11), 6, _closed),
      _ny(2027, 1, 4, 6),
    );
    expect(
      addBusinessHours(_ny(2027, 1, 8, 21), 6, _closed),
      _ny(2027, 1, 11, 3),
    );
  });

  test('a holiday does not count', () {
    expect(
      addBusinessHours(_ny(2027, 1, 15, 18), 24, _closed),
      _ny(2027, 1, 19, 18),
    );
    expect(
      addBusinessHours(_ny(2027, 12, 23, 12), 24, _closed),
      _ny(2027, 12, 27, 12),
    );
  });

  test('across the clock change the wall time holds', () {
    // Friday 03/12/2027 8 PM EST + 24 h = Monday 8 PM EDT.
    expect(
      addBusinessHours(DateTime.utc(2027, 3, 13, 1), 24, _closed),
      DateTime.utc(2027, 3, 16, 0),
    );
  });

  test('why the clock pauses', () {
    String kind(DateTime start, DateTime end) =>
        pausedKindBetween(start, end, _closed);
    expect(kind(_ny(2027, 1, 4, 10), _ny(2027, 1, 5, 10)), '');
    expect(kind(_ny(2027, 1, 8, 18), _ny(2027, 1, 11, 18)), 'weekend');
    expect(
      pausedKindBetween(_ny(2027, 1, 4, 10), _ny(2027, 1, 6, 10), {
        '2027-01-05',
      }),
      'holiday',
    );
  });

  test('a list that never opens cannot loop forever', () {
    final all = {
      for (var i = 0; i < 500; i++) nyDateKey(DateTime.utc(2027, 1, 1 + i, 12)),
    };
    expect(addBusinessHours(_ny(2027, 1, 4, 10), 1, all), isA<DateTime>());
  });

  // docs/LAAWOL_HANDLES.md §5, the same cases as the server and website.
  group('windowDeadline', () {
    const closed = {
      '2027-01-02', '2027-01-03', '2027-01-09', '2027-01-10', '2027-01-16',
      '2027-01-17', '2027-01-18', '2027-01-23', '2027-01-24', //
    };
    DateTime due(DateTime start, int hours, bool fast) =>
        windowDeadline(start, hours, fast, closed);

    test('started on a Saturday: Monday 6:00 PM, Fastest Monday noon', () {
      expect(due(_ny(2027, 1, 2, 11), 24, false), _ny(2027, 1, 4, 18));
      expect(due(_ny(2027, 1, 2, 11), 6, true), _ny(2027, 1, 4, 12));
    });

    test('a Monday holiday (MLK): the next open day', () {
      expect(due(_ny(2027, 1, 18, 9), 24, false), _ny(2027, 1, 19, 18));
      expect(due(_ny(2027, 1, 18, 9), 6, true), _ny(2027, 1, 19, 12));
      expect(due(_ny(2027, 1, 16, 10), 24, false), _ny(2027, 1, 19, 18));
    });

    test('an open-day start keeps the rule: the weekend only pauses', () {
      expect(due(_ny(2027, 1, 8, 21), 24, false), _ny(2027, 1, 11, 21));
      expect(due(_ny(2027, 1, 8, 21), 6, true), _ny(2027, 1, 11, 3));
      expect(due(_ny(2027, 1, 4, 10), 24, false), _ny(2027, 1, 5, 10));
    });

    test('a longer window adds its extra open hours after 6:00 PM', () {
      expect(due(_ny(2027, 1, 2, 11), 30, false), _ny(2027, 1, 5, 0));
    });
  });
}
