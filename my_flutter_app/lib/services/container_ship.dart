// Shipping a container (docs/CONTAINER_SHIP_DAY.md): the day it really
// sailed, and the mattresses packed around the cars. Mirrors
// functions/container_ship.js; both read the shared cases in
// functions/test/fixtures/container-ship-cases.json.

/// Mattresses are the business's own packing: a count per size.
const List<String> mattressSizes = ['king', 'queen'];
const int maxMattresses = 999;
const int maxShipDaysBack = 366;

const String shipDayInvalid = 'ship_day_invalid';
const String shipDayFuture = 'ship_day_future';
const String shipDayTooEarly = 'ship_day_too_early';
const String shipDayNotShipped = 'ship_day_not_shipped';
const String mattressCountInvalid = 'mattress_count_invalid';

/// Every refusal this rule can give (the server's codes).
const List<String> shipRefusals = [
  shipDayInvalid,
  shipDayFuture,
  shipDayTooEarly,
  shipDayNotShipped,
  mattressCountInvalid,
];

final RegExp _dayKey = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$');

/// A day key's UTC day number, or null when it is not a real calendar day.
int? shipDayNumberOf(Object? value) {
  final match = _dayKey.firstMatch((value ?? '').toString().trim());
  if (match == null) return null;
  final year = int.parse(match.group(1)!);
  final month = int.parse(match.group(2)!);
  final day = int.parse(match.group(3)!);
  final date = DateTime.utc(year, month, day);
  if (date.year != year || date.month != month || date.day != day) {
    return null;
  }
  return date.millisecondsSinceEpoch ~/ Duration.millisecondsPerDay;
}

String shipDayKeyOf(int day) {
  final d = DateTime.fromMillisecondsSinceEpoch(
    day * Duration.millisecondsPerDay,
    isUtc: true,
  );
  return '${d.year.toString().padLeft(4, '0')}-'
      '${d.month.toString().padLeft(2, '0')}-'
      '${d.day.toString().padLeft(2, '0')}';
}

/// A whole count 0..999, 0 when blank, null when it is not one.
int? mattressCount(Object? value) {
  if (value == null) return 0;
  if (value is String && value.trim().isEmpty) return 0;
  final num? n = value is num ? value : num.tryParse(value.toString().trim());
  if (n == null || n != n.roundToDouble() || n < 0 || n > maxMattresses) {
    return null;
  }
  return n.toInt();
}

/// The mattresses packed in a container, every size present.
class Mattresses {
  const Mattresses({this.king = 0, this.queen = 0});

  final int king;
  final int queen;

  static const none = Mattresses();

  /// Invalid counts read as 0.
  factory Mattresses.fromRaw(Object? raw) {
    final m = raw is Map ? raw : const {};
    return Mattresses(
      king: mattressCount(m['king']) ?? 0,
      queen: mattressCount(m['queen']) ?? 0,
    );
  }

  int get total => king + queen;

  int of(String size) => size == 'king' ? king : queen;

  Map<String, int> toMap() => {'king': king, 'queen': queen};

  @override
  bool operator ==(Object other) =>
      other is Mattresses && other.king == king && other.queen == queen;

  @override
  int get hashCode => Object.hash(king, queen);
}

/// The answer to "mark shipped", or why it is refused.
class ShipRequest {
  const ShipRequest._({
    this.reason = '',
    this.dayKey = '',
    this.isToday = false,
    this.mattresses = Mattresses.none,
  });

  final String reason;
  final String dayKey;
  final bool isToday;
  final Mattresses mattresses;

  bool get ok => reason.isEmpty;

  Map<String, Object?> toJson() => ok
      ? {
          'ok': true,
          'dayKey': dayKey,
          'isToday': isToday,
          'mattresses': mattresses.toMap(),
        }
      : {'ok': false, 'reason': reason};
}

/// The same check the server makes on "mark shipped".
ShipRequest shipRequest({
  Object? shippedOn,
  Object? mattresses,
  required String todayKey,
  bool air = false,
}) {
  final today = shipDayNumberOf(todayKey);
  if (today == null) return const ShipRequest._(reason: shipDayInvalid);
  final asked = (shippedOn ?? '').toString().trim();
  final day = asked.isEmpty ? today : shipDayNumberOf(asked);
  if (day == null) return const ShipRequest._(reason: shipDayInvalid);
  if (day > today) return const ShipRequest._(reason: shipDayFuture);
  if (today - day > maxShipDaysBack) {
    return const ShipRequest._(reason: shipDayTooEarly);
  }
  final sent = mattresses is Map ? mattresses : const {};
  final counts = <String, int>{};
  for (final size in mattressSizes) {
    final n = air ? 0 : mattressCount(sent[size]);
    if (n == null) return const ShipRequest._(reason: mattressCountInvalid);
    counts[size] = n;
  }
  return ShipRequest._(
    dayKey: shipDayKeyOf(day),
    isToday: day == today,
    mattresses: Mattresses(king: counts['king']!, queen: counts['queen']!),
  );
}

/// Cars first, then everything else, each in the order it came in.
List<T> shipListOrder<T>(Iterable<T> lines, String Function(T) kindOf) {
  final all = lines.toList();
  bool isCar(T line) => kindOf(line).trim() == 'car';
  return [...all.where(isCar), ...all.where((l) => !isCar(l))];
}

/// Today in New York, the server's "today" for a sailing day. Eastern time
/// is UTC-5 in winter and UTC-4 from the second Sunday of March to the
/// first Sunday of November (at 2 AM local).
String shipTodayKey([DateTime? now]) {
  final utc = (now ?? DateTime.now()).toUtc();
  final offset = _easternDaylight(utc) ? 4 : 5;
  final local = utc.subtract(Duration(hours: offset));
  return shipDayKeyOf(
    DateTime.utc(local.year, local.month, local.day).millisecondsSinceEpoch ~/
        Duration.millisecondsPerDay,
  );
}

bool _easternDaylight(DateTime utc) {
  DateTime nthSunday(int year, int month, int n) {
    var d = DateTime.utc(year, month, 1);
    while (d.weekday != DateTime.sunday) {
      d = d.add(const Duration(days: 1));
    }
    return d.add(Duration(days: 7 * (n - 1)));
  }

  final start = nthSunday(utc.year, 3, 2).add(const Duration(hours: 7));
  final end = nthSunday(utc.year, 11, 1).add(const Duration(hours: 6));
  return !utc.isBefore(start) && utc.isBefore(end);
}

/// The earliest day the date picker offers.
String shipEarliestKey(String todayKey) {
  final today = shipDayNumberOf(todayKey);
  return today == null ? '' : shipDayKeyOf(today - maxShipDaysBack);
}

/// The day a container sailed: the stored key, else the New York day its
/// sailedAt falls on, else ''.
String sailedDayKey(String storedKey, DateTime? sailedAt) {
  if (shipDayNumberOf(storedKey) != null) return storedKey;
  return sailedAt == null ? '' : shipTodayKey(sailedAt);
}
