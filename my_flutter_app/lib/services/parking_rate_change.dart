/// Changing a parked car's daily rate from a date
/// (docs/PARKING_RATE_CHANGE.md), app side.
///
/// A deliberate mirror of the server's `rate_change` action on
/// `updateBusinessParkingEntry`, so the preview says what the server will
/// record: the same pricing rule ([rateSegments], [stayTotalCents]) and the
/// same checks, in the same order. Pure: no Firebase, no widgets, no clock
/// of its own.
library;

import 'parking_discount.dart' show discountableCar, parkingDiscountsOf;
import 'parking_month_statement.dart';

const _dayMs = 24 * 60 * 60 * 1000;

/// How far past today the start date of an open stay may be.
const rateChangeOpenStayDays = 31;

String _text(Object? v, [int max = 200]) {
  final t = '${v ?? ''}'.trim();
  return t.length > max ? t.substring(0, max) : t;
}

int _whole(Object? v) {
  final n = num.tryParse('${v ?? ''}');
  return n != null && n.isFinite && n > 0 ? n.round() : 0;
}

/// A UTC day number as "YYYY-MM-DD".
String rateDayKey(int day) => DateTime.fromMillisecondsSinceEpoch(
  day * _dayMs,
  isUtc: true,
).toIso8601String().substring(0, 10);

/// A UTC day number as a calendar date with no time zone attached (so
/// formatting it never shifts a day).
DateTime rateDayDate(int day) {
  final d = DateTime.fromMillisecondsSinceEpoch(day * _dayMs, isUtc: true);
  return DateTime(d.year, d.month, d.day);
}

/// The day number of a picked calendar date.
int rateDayOfDate(DateTime d) =>
    DateTime.utc(d.year, d.month, d.day).millisecondsSinceEpoch ~/ _dayMs;

/// Why a car's rate cannot be changed here, as the server's reason code, or
/// '' when it can.
String rateChangeBlockedReason(Map<String, dynamic> car) {
  if (car['voided'] == true || _text(car['status'], 40) == 'cancelled') {
    return 'car_voided';
  }
  if (!discountableCar(car)) return 'payment_method_not_direct';
  if (_whole(car['weeklyRate']) > 0 || _whole(car['monthlyRate']) > 0) {
    return 'priced_by_week_or_month';
  }
  return '';
}

/// The dates a change may start on.
class RateChangeBounds {
  const RateChangeBounds({
    required this.firstDay,
    required this.lastDay,
    required this.defaultDay,
    required this.closed,
  });

  /// Day numbers (UTC calendar days). Earliest = the parking day.
  final int firstDay;

  /// Latest = the leave day (closed stay) or today + 31 (open stay).
  final int lastDay;

  /// Today for an open stay, the parking day for a closed one.
  final int defaultDay;
  final bool closed;
}

/// Null when the car has no parking day.
RateChangeBounds? rateChangeBounds(Map<String, dynamic> car, DateTime now) {
  final start = parkingDayNumber(car['parkingDate']);
  final today = parkingDayNumber(now);
  if (start == null || today == null) return null;
  final leave = parkingDayNumber(car['parkingEndDate']);
  final closed = leave != null;
  final last = closed ? leave : today + rateChangeOpenStayDays;
  if (last < start) return null;
  var def = closed ? start : today;
  if (def < start) def = start;
  if (def > last) def = last;
  return RateChangeBounds(
    firstDay: start,
    lastDay: last,
    defaultDay: def,
    closed: closed,
  );
}

/// What the app shows before saving.
class RateChangePreview {
  const RateChangePreview.ok({
    required this.wholeStay,
    required this.closed,
    required this.lines,
    required this.oldTotalCents,
    required this.newTotalCents,
    required this.newRateCents,
    required this.fromDay,
  }) : ok = true,
       reason = '';

  const RateChangePreview.refused(this.reason)
    : ok = false,
      wholeStay = false,
      closed = false,
      lines = const [],
      oldTotalCents = 0,
      newTotalCents = 0,
      newRateCents = 0,
      fromDay = 0;

  final bool ok;
  final String reason;

  /// Starting on the parking day: the car's base rate changes.
  final bool wholeStay;
  final bool closed;

  /// Closed stay: every run of days of the whole stay at the new prices.
  /// Open stay: empty (the caller says "From a date: $X a day").
  final List<ParkingRateSegment> lines;
  final int oldTotalCents;
  final int newTotalCents;
  final int newRateCents;
  final int fromDay;
}

/// The car as it would be after the change: the base rate for the whole
/// stay, else the live changes before [fromDay] plus the new one.
Map<String, dynamic> carWithRateChange(
  Map<String, dynamic> car,
  int fromDay,
  int rateCents,
) {
  final start = parkingDayNumber(car['parkingDate']) ?? fromDay;
  final next = Map<String, dynamic>.from(car);
  if (fromDay <= start) {
    next['dailyRate'] = rateCents / 100;
    next['rateChanges'] = const [];
    return next;
  }
  final kept = <Map<String, dynamic>>[];
  final raw = car['rateChanges'];
  if (raw is List) {
    for (final c in raw) {
      if (c is! Map) continue;
      final key = _text(c['fromDayKey'], 10);
      if (key.compareTo(rateDayKey(fromDay)) < 0) {
        kept.add(Map<String, dynamic>.from(c));
      }
    }
  }
  kept.add({
    'id': 'preview',
    'fromDayKey': rateDayKey(fromDay),
    'dailyRateCents': rateCents,
  });
  next['rateChanges'] = kept;
  return next;
}

int _storedTotalCents(Map<String, dynamic> car) {
  final cents = _whole(car['amountDueCents'] ?? car['totalCostCents']);
  if (cents > 0) return cents;
  final dollars = num.tryParse('${car['amountDue'] ?? car['totalCost'] ?? ''}');
  return dollars != null && dollars.isFinite && dollars > 0
      ? (dollars * 100).round()
      : 0;
}

/// Money already covering the car: payments and live discounts.
int _coveredCents(Map<String, dynamic> car, int today) {
  final live = parkingDiscountsOf(
    car,
  ).where((d) => !d.undone).fold<int>(0, (s, d) => s + d.amountCents);
  return parkingPaidCentsOf(car, today) + live;
}

/// The preview of a rate change: a refusal (server reason code) or what
/// would be recorded.
RateChangePreview ratePreview(
  Map<String, dynamic> car, {
  required int rateCents,
  required int fromDay,
  required DateTime now,
}) {
  final blocked = rateChangeBlockedReason(car);
  if (blocked.isNotEmpty) return RateChangePreview.refused(blocked);
  if (rateCents < 1 || rateCents > 100000) {
    return const RateChangePreview.refused('rate_bad_amount');
  }
  final bounds = rateChangeBounds(car, now);
  if (bounds == null || fromDay < bounds.firstDay || fromDay > bounds.lastDay) {
    return const RateChangePreview.refused('rate_bad_date');
  }
  final today = parkingDayNumber(now) ?? bounds.firstDay;
  final wholeStay = fromDay == bounds.firstDay;
  // Nothing would change: the same price already applies from that day and
  // no later change is set (a whole-stay change also clears every change).
  final fromKey = rateDayKey(fromDay);
  final liveKeys = liveRateChanges(car).map((c) => c.fromDayKey);
  final laterSet = wholeStay
      ? liveKeys.isNotEmpty
      : liveKeys.any((k) => k.compareTo(fromKey) > 0);
  if (rateOnDayCents(car, fromDay) == rateCents && !laterSet) {
    return const RateChangePreview.refused('rate_same');
  }
  final after = carWithRateChange(car, fromDay, rateCents);
  final start = bounds.firstDay;
  final closed = bounds.closed;
  if (!closed) {
    return RateChangePreview.ok(
      wholeStay: wholeStay,
      closed: false,
      lines: const [],
      oldTotalCents: 0,
      newTotalCents: 0,
      newRateCents: rateCents,
      fromDay: fromDay,
    );
  }
  final end = bounds.lastDay;
  final oldTotal = parkingHasRateChanges(car)
      ? stayTotalCents(car, start, end)
      : (_storedTotalCents(car) > 0
            ? _storedTotalCents(car)
            : stayTotalCents(car, start, end));
  final newTotal = stayTotalCents(after, start, end);
  if (_coveredCents(car, today) > newTotal) {
    return const RateChangePreview.refused('rate_below_paid');
  }
  return RateChangePreview.ok(
    wholeStay: wholeStay,
    closed: true,
    lines: rateSegments(after, start, end),
    oldTotalCents: oldTotal,
    newTotalCents: newTotal,
    newRateCents: rateCents,
    fromDay: fromDay,
  );
}

/// One live or past rate change on a car.
class ParkingRateChangeEntry {
  const ParkingRateChangeEntry({
    required this.id,
    required this.fromDayKey,
    required this.dailyRateCents,
    required this.previousDailyRateCents,
    required this.label,
    required this.byUid,
    required this.atMs,
    required this.why,
  });

  final String id;
  final String fromDayKey;
  final int dailyRateCents;
  final int previousDailyRateCents;
  final String label;
  final String byUid;
  final int atMs;

  /// '' for a live change, else "undone" / "replaced".
  final String why;

  bool get live => why.isEmpty;
}

List<ParkingRateChangeEntry> _entries(Object? raw, {required bool history}) {
  if (raw is! List) return const [];
  return [
    for (final c in raw)
      if (c is Map)
        ParkingRateChangeEntry(
          id: _text(c['id'], 80),
          fromDayKey: _text(c['fromDayKey'], 10),
          dailyRateCents: _whole(c['dailyRateCents']),
          previousDailyRateCents: _whole(c['previousDailyRateCents']),
          label: _text(c['parkingRateLabel'], 80),
          byUid: _text(c['byUid'], 128),
          atMs: _whole(c['atMs']),
          why: history
              ? (_text(c['why'], 20).isEmpty ? 'replaced' : _text(c['why'], 20))
              : '',
        ),
  ];
}

/// The car's live rate changes, oldest day first.
List<ParkingRateChangeEntry> liveRateChanges(Map<String, dynamic> car) =>
    [..._entries(car['rateChanges'], history: false)]
      ..sort((a, b) => a.fromDayKey.compareTo(b.fromDayKey));

/// Changes undone or replaced, newest first.
List<ParkingRateChangeEntry> pastRateChanges(Map<String, dynamic> car) =>
    [..._entries(car['revertedRateChanges'], history: true)]
      ..sort((a, b) => b.atMs.compareTo(a.atMs));
