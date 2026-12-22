// "When do you need it?" and "Arrives in about" (ARRIVE_BY.md, owner approved
// 12/22/2026). Pure logic only: holiday table, too-soon warnings, the
// canMeet math and the range text. No Flutter, no Firebase; every field is
// optional so old servers and old records keep working.

const neededByReasons = ['date', 'new_year', 'korite', 'tabaski'];

/// Sea usually takes 4 to 8 weeks: a date nearer than this gets the warning.
const seaWarnDays = 42;

/// An air date nearer than this gets "very soon".
const airWarnDays = 5;

/// A business may promise no more than this (server: 1 <= min <= max <= 120).
const transitMaxDays = 120;

/// Holidays are "about": the moon decides the day. One table, by year.
const holidayDates = <String, Map<int, String>>{
  'korite': {2026: '2026-03-20', 2027: '2027-03-09'},
  'tabaski': {2026: '2026-05-27', 2027: '2027-05-16'},
};

DateTime _day(int y, int m, int d) => DateTime.utc(y, m, d);

/// The calendar day of [value] with no clock (DST proof).
DateTime dayOnly(DateTime value) => _day(value.year, value.month, value.day);

String _two(int n) => n.toString().padLeft(2, '0');

/// `YYYY-MM-DD`.
String dayKey(DateTime d) => '${d.year}-${_two(d.month)}-${_two(d.day)}';

/// A `YYYY-MM-DD` key as a day, or null when it is not a real date.
DateTime? parseDayKey(Object? value) {
  if (value is! String) return null;
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(value.trim());
  if (m == null) return null;
  final y = int.parse(m[1]!), mo = int.parse(m[2]!), d = int.parse(m[3]!);
  final day = _day(y, mo, d);
  return day.year == y && day.month == mo && day.day == d ? day : null;
}

/// Whole days from [from] to [to] (negative when [to] is earlier).
int daysBetween(DateTime from, DateTime to) =>
    dayOnly(to).difference(dayOnly(from)).inDays;

/// "12/31" (this year) or "12/31/2027" (another year): month first.
String shortDate(DateTime d, DateTime today) => d.year == today.year
    ? '${_two(d.month)}/${_two(d.day)}'
    : '${_two(d.month)}/${_two(d.day)}/${d.year}';

/// "12/31/2026", always with the year (the last look).
String fullDate(DateTime d) => '${_two(d.month)}/${_two(d.day)}/${d.year}';

/// What the customer needs, and why they picked it.
class NeededBy {
  const NeededBy({required this.date, this.reason = 'date'});

  final DateTime date;
  final String reason;

  /// Null for anything that is not a real `neededBy` (old servers).
  static NeededBy? read(Object? value) {
    if (value is! Map) return null;
    final date = parseDayKey(value['date']);
    if (date == null) return null;
    final reason = value['reason'];
    return NeededBy(
      date: date,
      reason: reason is String && neededByReasons.contains(reason)
          ? reason
          : 'date',
    );
  }

  /// The body field: `{date, reason}`.
  Map<String, Object?> toJson() => {'date': dayKey(date), 'reason': reason};

  @override
  bool operator ==(Object other) =>
      other is NeededBy && other.date == date && other.reason == reason;

  @override
  int get hashCode => Object.hash(date, reason);
}

/// A date inside what the server takes: today to today + 365 days.
bool neededByInRange(DateTime date, DateTime today) {
  final n = daysBetween(today, date);
  return n >= 0 && n <= 365;
}

/// Before New Year: 12/31 of this year, or next year's once it is past.
NeededBy newYearChoice(DateTime today) {
  final t = dayOnly(today);
  final thisYear = _day(t.year, 12, 31);
  return NeededBy(
    date: thisYear.isBefore(t) ? _day(t.year + 1, 12, 31) : thisYear,
    reason: 'new_year',
  );
}

/// The next [holiday] (`korite` or `tabaski`) that is not past and is within
/// a year, or null: a past holiday is not offered.
NeededBy? holidayChoice(String holiday, DateTime today) {
  final t = dayOnly(today);
  final years = holidayDates[holiday];
  if (years == null) return null;
  final days = [
    for (final v in years.values) ?parseDayKey(v),
  ]..sort();
  for (final d in days) {
    if (!d.isBefore(t) && neededByInRange(d, t)) {
      return NeededBy(date: d, reason: holiday);
    }
  }
  return null;
}

/// The quick chips offered under "By a date", in order.
List<NeededBy> neededByChips(DateTime today) => [
  newYearChoice(today),
  ?holidayChoice('korite', today),
  ?holidayChoice('tabaski', today),
];

enum TooSoon { none, sea, air }

/// The warning for [needed] on [mode] (`sea` / `air`). Shown, never blocks.
/// A day already past gets none (the date picker will not offer it).
TooSoon tooSoonWarning({
  required String mode,
  required DateTime? needed,
  required DateTime today,
}) {
  if (needed == null) return TooSoon.none;
  final n = daysBetween(today, needed);
  if (n < 0) return TooSoon.none;
  if (mode == 'air') return n < airWarnDays ? TooSoon.air : TooSoon.none;
  return n < seaWarnDays ? TooSoon.sea : TooSoon.none;
}

/// How long a business says it takes, counted from drop-off.
class Transit {
  const Transit({required this.minDays, required this.maxDays});

  final int minDays;
  final int maxDays;

  /// Null for anything that is not `1 <= min <= max <= 120`.
  static Transit? read(Object? value) {
    if (value is! Map) return null;
    final lo = value['minDays'], hi = value['maxDays'];
    if (lo is! num || hi is! num) return null;
    final a = lo.toInt(), b = hi.toInt();
    if (a != lo || b != hi) return null;
    return valid(a, b) ? Transit(minDays: a, maxDays: b) : null;
  }

  static bool valid(int a, int b) =>
      a >= 1 && a <= b && b <= transitMaxDays;

  Map<String, Object?> toJson() => {'minDays': minDays, 'maxDays': maxDays};

  @override
  bool operator ==(Object other) =>
      other is Transit && other.minDays == minDays && other.maxDays == maxDays;

  @override
  int get hashCode => Object.hash(minDays, maxDays);
}

/// The drop-down choices. Air in days; sea in weeks (stored in days, x7).
const airTransitOptions = [
  Transit(minDays: 3, maxDays: 5),
  Transit(minDays: 5, maxDays: 7),
  Transit(minDays: 7, maxDays: 10),
  Transit(minDays: 10, maxDays: 14),
  Transit(minDays: 14, maxDays: 21),
];
const seaTransitOptions = [
  Transit(minDays: 21, maxDays: 28),
  Transit(minDays: 28, maxDays: 42),
  Transit(minDays: 42, maxDays: 56),
  Transit(minDays: 56, maxDays: 70),
  Transit(minDays: 70, maxDays: 84),
];

/// Air gets the air list; sea and cars get the sea list.
List<Transit> transitOptionsFor(String mode) =>
    mode == 'air' ? airTransitOptions : seaTransitOptions;

/// The table key the server saves a default under: "GN_air", "US_air".
String transitDefaultKey(String countryCode, String mode) =>
    '${countryCode.toUpperCase()}_${mode == 'air' ? 'air' : 'sea'}';

/// The saved default the staff view returns as `transitDefault`, snapped to
/// one of [mode]'s choices (null when it is not one: the drop-down starts
/// empty and the business picks).
Transit? snapToOption(Transit? saved, String mode) {
  if (saved == null) return null;
  for (final o in transitOptionsFor(mode)) {
    if (o == saved) return o;
  }
  return null;
}

enum CanMeet {
  yes,
  maybe,
  no;

  String get wire => name;

  static CanMeet? read(Object? value) => switch (value) {
    'yes' => yes,
    'maybe' => maybe,
    'no' => no,
    _ => null,
  };
}

/// Yes / Maybe / Too late: start + max <= needed -> yes; start + min <=
/// needed -> maybe; else no. [start] is the planned drop-off day, else today.
CanMeet canMeet({
  required DateTime start,
  required Transit transit,
  required DateTime needed,
}) {
  final left = daysBetween(start, needed);
  if (transit.maxDays <= left) return CanMeet.yes;
  if (transit.minDays <= left) return CanMeet.maybe;
  return CanMeet.no;
}

/// The two days an offer arrives between: start + min and start + max.
({DateTime from, DateTime to}) arrivalRange(DateTime start, Transit transit) {
  final s = dayOnly(start);
  return (
    from: s.add(Duration(days: transit.minDays)),
    to: s.add(Duration(days: transit.maxDays)),
  );
}

/// "12/28 – 01/02": month first, the year only where it is not this year.
String arrivalRangeText(DateTime start, Transit transit, DateTime today) {
  final r = arrivalRange(start, transit);
  return '${shortDate(r.from, today)} – ${shortDate(r.to, today)}';
}

/// The start of the count: the planned drop-off day when known, else today.
DateTime arrivalStart({String plannedDate = '', required DateTime today}) =>
    parseDayKey(plannedDate) ?? dayOnly(today);

/// What the drop-down says: air in days ("3–5 days"), sea in weeks
/// ("4–6 weeks").
({int from, int to, bool weeks}) transitUnits(Transit t, String mode) =>
    mode == 'air'
    ? (from: t.minDays, to: t.maxDays, weeks: false)
    : (from: t.minDays ~/ 7, to: t.maxDays ~/ 7, weeks: true);

/// How the business card counts the wait.
enum NeedsByWhen { late, today, oneDay, days }

({NeedsByWhen when, int days}) needsByCount(DateTime needed, DateTime today) {
  final n = daysBetween(today, needed);
  if (n < 0) return (when: NeedsByWhen.late, days: -n);
  if (n == 0) return (when: NeedsByWhen.today, days: 0);
  if (n == 1) return (when: NeedsByWhen.oneDay, days: 1);
  return (when: NeedsByWhen.days, days: n);
}

/// The days an offer arrives between, as the server computes them
/// (`arrival: {from, to}`): shown instead of our own sum when present.
class ArrivalRange {
  const ArrivalRange({required this.from, required this.to});

  final DateTime from;
  final DateTime to;

  static ArrivalRange? read(Object? value) {
    if (value is! Map) return null;
    final a = parseDayKey(value['from']), b = parseDayKey(value['to']);
    return a == null || b == null ? null : ArrivalRange(from: a, to: b);
  }

  /// "12/28 – 01/02": month first, the year only where it is not this year.
  String text(DateTime today) =>
      '${shortDate(from, today)} – ${shortDate(to, today)}';
}
