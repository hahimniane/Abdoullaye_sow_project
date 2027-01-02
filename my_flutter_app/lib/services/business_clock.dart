/// The app's side of the business clock (docs/LAAWOL_HANDLES.md §5, §7): the
/// answer time runs on New York time and stops on the closed days. The
/// server works out the holidays and sends the closed days of the next 30
/// days; the app only adds hours across them, so nothing here knows a
/// holiday. Pure; tested in `test/business_clock_test.dart`.
library;

import 'eastern_clock.dart';

/// The New York day of [instant], "2027-01-02".
String nyDateKey(DateTime instant) => _key(easternWall(instant));

String _key(DateTime wall) =>
    '${wall.year.toString().padLeft(4, '0')}-'
    '${wall.month.toString().padLeft(2, '0')}-'
    '${wall.day.toString().padLeft(2, '0')}';

/// New York's midnight after [instant].
DateTime _nextMidnight(DateTime instant) {
  final wall = easternWall(instant);
  return easternMidnightUtc(DateTime.utc(wall.year, wall.month, wall.day + 1));
}

/// [start] plus [hours] of open time: a closed day does not count at all.
DateTime addBusinessHours(DateTime start, int hours, Set<String> closedDays) {
  var at = start.toUtc();
  var left = Duration(hours: hours);
  // Bounded: a list of closed days can never keep the clock shut forever.
  for (var guard = 0; guard < 400; guard++) {
    final next = _nextMidnight(at);
    if (closedDays.contains(nyDateKey(at))) {
      at = next;
      continue;
    }
    final open = next.difference(at);
    if (left <= open) return at.add(left);
    left -= open;
    at = next;
  }
  return at.add(left);
}

/// When a handled request's answer time ends (docs/LAAWOL_HANDLES.md §5).
/// A window that starts on an open day keeps today's rule: [hours] of open
/// time. One that starts on a closed day ends on the next open day at
/// 6:00 PM New York time, 12:00 PM for Fastest ([fast]); a longer window
/// adds its extra open hours after that. Same rule as the server's and the
/// website's `windowDeadline`.
DateTime windowDeadline(
  DateTime start,
  int hours,
  bool fast,
  Set<String> closedDays,
) {
  if (!closedDays.contains(nyDateKey(start))) {
    return addBusinessHours(start, hours, closedDays);
  }
  final wall = easternWall(start);
  var day = DateTime.utc(wall.year, wall.month, wall.day);
  // Bounded: a list of closed days can never keep the clock shut forever.
  for (var guard = 0; guard < 400 && closedDays.contains(_key(day)); guard++) {
    day = DateTime.utc(day.year, day.month, day.day + 1);
  }
  final anchorHours = fast ? 12 : 18;
  final base = fast ? 6 : 24;
  final anchor = easternMidnightUtc(day).add(Duration(hours: anchorHours));
  final extra = hours - base;
  return extra > 0 ? addBusinessHours(anchor, extra, closedDays) : anchor;
}

/// Why the time between [start] and [end] is longer than it looks: `weekend`
/// when a Saturday or Sunday is crossed, `holiday` when only another closed
/// day is, '' when none.
String pausedKindBetween(DateTime start, DateTime end, Set<String> closedDays) {
  var day = easternWall(start);
  day = DateTime.utc(day.year, day.month, day.day);
  final last = easternWall(end);
  var holiday = false;
  for (var guard = 0; guard < 400; guard++) {
    if (easternMidnightUtc(day).isAfter(end.toUtc()) || day.isAfter(last)) {
      break;
    }
    // The day the deadline falls on at 00:00 sharp was not waited through.
    if (easternMidnightUtc(day) == end.toUtc()) break;
    if (closedDays.contains(_key(day))) {
      if (day.weekday == DateTime.saturday || day.weekday == DateTime.sunday) {
        return 'weekend';
      }
      holiday = true;
    }
    day = DateTime.utc(day.year, day.month, day.day + 1);
  }
  return holiday ? 'holiday' : '';
}
