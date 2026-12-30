/// The simple business request screen (docs/BUSINESS_REQUEST_SIMPLE.md):
/// identical items priced as one row, the group price written into every
/// item, the sum lines, when "More options" opens by itself, the closed
/// summary's one line and the 3-step progress. Pure, no widgets.
///
/// Nothing here changes what is sent: a group's price is written into each
/// of its items exactly as if the business had typed it there, and the
/// editor keeps checking and sending the items one by one.
library;

import '../utils/money_input.dart' show parseMoneyCents;
import 'estimate_row_price.dart';
import 'package_requests.dart';

/// Items shown as one row: the first item's id names the row.
class RequestGroup {
  const RequestGroup(this.pieceIds);

  final List<String> pieceIds;

  String get id => pieceIds.first;
  int get count => pieceIds.length;
  bool get grouped => pieceIds.length > 1;

  @override
  bool operator ==(Object other) =>
      other is RequestGroup &&
      other.pieceIds.length == pieceIds.length &&
      [
        for (var i = 0; i < pieceIds.length; i++)
          other.pieceIds[i] == pieceIds[i],
      ].every((same) => same);

  @override
  int get hashCode => Object.hashAll(pieceIds);

  @override
  String toString() => 'RequestGroup($pieceIds)';
}

/// A stable text for a map or list (keys sorted), to compare two pieces.
String _canon(Object? value) {
  if (value is Map) {
    final keys = value.keys.map((k) => k.toString()).toList()..sort();
    return '{${[for (final k in keys) '$k:${_canon(value[k])}'].join(',')}}';
  }
  if (value is List) return '[${value.map(_canon).join(',')}]';
  return '$value';
}

/// What makes two items "the same" (contract §1.4): the kind, the
/// customer's words, the box size and inches, the car's details, what is
/// inside, the customer's answer and the price-list line.
String requestGroupKey(RequestPiece piece) {
  final car = piece.car;
  final price = piece.price;
  return [
    piece.kind,
    piece.description.trim(),
    piece.boxSize,
    piece.sizePreset,
    piece.sizeIn?.text ?? '',
    piece.dimsIn?.text ?? '',
    '${piece.quantity ?? ''}',
    '${piece.weightLb ?? ''}',
    if (car != null)
      [
        car.year,
        car.make,
        car.model,
        car.runs,
        car.vin,
        car.transport,
      ].join('|'),
    _canon(piece.inside),
    piece.said.trim(),
    if (price != null)
      _canon({
        'source': price['source'],
        'itemId': price['itemId'],
        'label': price['label'],
        'unitCents': price['unitCents'],
        'boxSize': price['boxSize'],
      }),
  ].join('\u0001');
}

/// The rows of "What they send", in the order of the items.
///
/// Items group when [requestGroupKey], their list price and their opened
/// price are the same - and none of them is refused, free, has its own
/// normal price or is a line of several (those keep today's row). A group
/// whose id is in [split] ("Price separately") is one row per item again.
List<RequestGroup> groupRequestPieces(
  List<RequestPiece> pieces, {
  Map<String, String> priceText = const {},
  Map<String, String> normalText = const {},
  Map<String, int?> listCents = const {},
  Map<String, int> several = const {},
  Set<String> declined = const {},
  Set<String> free = const {},
  Set<String> split = const {},
}) {
  bool groupable(RequestPiece piece) =>
      !declined.contains(piece.id) &&
      !free.contains(piece.id) &&
      (normalText[piece.id] ?? '').trim().isEmpty &&
      (several[piece.id] ?? 1) <= 1;
  final rows = <List<String>>[];
  final byKey = <String, List<String>>{};
  for (final piece in pieces) {
    if (!groupable(piece)) {
      rows.add([piece.id]);
      continue;
    }
    final key = [
      requestGroupKey(piece),
      '${listCents[piece.id] ?? ''}',
      (priceText[piece.id] ?? '').trim(),
    ].join('\u0002');
    final row = byKey[key];
    if (row != null) {
      row.add(piece.id);
    } else {
      final fresh = [piece.id];
      byKey[key] = fresh;
      rows.add(fresh);
    }
  }
  return [
    for (final row in rows)
      if (row.length > 1 && split.contains(row.first))
        for (final id in row) RequestGroup([id])
      else
        RequestGroup(List.unmodifiable(row)),
  ];
}

/// What typing [typed] in a group's price box writes into each of its
/// items ([ids], in order): "Each" writes the same price into every item;
/// "All N together" shares the amount, the odd cents going to the first
/// items, so the items add up to what was typed. Blank stays blank and a
/// number that cannot be read is written as typed, so the usual checks
/// still speak on every item.
Map<String, String> groupPriceToItems(
  String typed,
  RowPriceMode mode,
  List<String> ids,
) {
  if (ids.length <= 1 || mode == RowPriceMode.each) {
    return {for (final id in ids) id: typed};
  }
  final cents = readRequestCents(typed.trim());
  if (typed.trim().isEmpty || cents == null || cents < 0) {
    return {for (final id in ids) id: typed};
  }
  final base = cents ~/ ids.length;
  final odd = cents % ids.length;
  return {
    for (var i = 0; i < ids.length; i++)
      ids[i]: requestCentsToInput(base + (i < odd ? 1 : 0)),
  };
}

/// A group's sum line: "5 × $60 = $300" (Each) or "All 5 = $300" (All
/// together); null for one item or nothing readable.
({int count, int eachCents, int totalCents, bool all})? groupSum(
  String typed,
  RowPriceMode mode,
  int count,
) {
  if (count <= 1 || typed.trim().isEmpty) return null;
  final cents = readRequestCents(typed.trim());
  if (cents == null || cents <= 0) return null;
  return mode == RowPriceMode.each
      ? (count: count, eachCents: cents, totalCents: cents * count, all: false)
      : (count: count, eachCents: cents ~/ count, totalCents: cents, all: true);
}

/// What the bottom bar's Total says while the form is not complete yet:
/// the lines that can be read (whole-line totals, [excluded] left out),
/// plus the pickup fee. With one price for everything, that price plus the
/// fee. Never negative.
int typedTotalCents({
  required Map<String, String> lineTotals,
  Set<String> excluded = const {},
  String pickupFee = '',
  bool oneTotal = false,
  String total = '',
}) {
  var sum = 0;
  if (oneTotal) {
    sum += readRequestCents(total.trim()) ?? 0;
  } else {
    for (final e in lineTotals.entries) {
      if (excluded.contains(e.key)) continue;
      final cents = readRequestCents(e.value.trim());
      if (cents != null && cents > 0) sum += cents;
    }
  }
  final fee = readRequestCents(pickupFee.trim());
  if (fee != null && fee > 0) sum += fee;
  return sum < 0 ? 0 : sum;
}

/// The refusal codes whose field sits under "More options".
const moreOptionsErrorCodes = <String>{
  'total_required',
  'pickup_fee_invalid',
  'pickup_schedule_invalid',
  'text_too_long',
  'normal_price_below',
};

/// "Needs your price" and the amber border (contract §1.4): a quoted row
/// (no price-list price) whose box holds no price above \$0 yet.
bool rowNeedsPrice({required bool quoted, required String typed}) =>
    quoted && (parseMoneyCents(typed) ?? 0) <= 0;

/// "More options" opens by itself when one of its fields already holds a
/// value (sent before, or the business's own setting) or an error.
bool moreOptionsOpenAtStart({
  bool oneTotal = false,
  bool anyFree = false,
  bool anyNormal = false,
  String pickupFee = '',
  String note = '',
  bool scheduleChanged = false,
  Iterable<String> errors = const [],
  Iterable<String> missing = const [],
  Iterable<String> invalid = const [],
}) =>
    oneTotal ||
    anyFree ||
    anyNormal ||
    pickupFee.trim().isNotEmpty ||
    note.trim().isNotEmpty ||
    scheduleChanged ||
    errors.any(moreOptionsErrorCodes.contains) ||
    missing.contains('total') ||
    invalid.any((code) => code == 'total' || code.startsWith('normal:'));

/// Where a sent price stands (contract §2): Price sent -> They choose ->
/// They pay. [none]: no price sent yet, the form shows.
enum PriceProgress { none, theyChoose, theyPay, paid }

PriceProgress priceProgressOf(PackageRequest request) {
  if (!request.isOpen || request.isCardOrder) return PriceProgress.none;
  if (request.status == requestStatusConfirmed) {
    return request.payNow?.wasPaid == true
        ? PriceProgress.paid
        : PriceProgress.theyPay;
  }
  if (request.status == requestStatusEstimateSent && request.estimate != null) {
    return PriceProgress.theyChoose;
  }
  return PriceProgress.none;
}

/// The 0-based step that is current (3 = all done).
int priceProgressStep(PriceProgress progress) => switch (progress) {
  PriceProgress.none => 0,
  PriceProgress.theyChoose => 1,
  PriceProgress.theyPay => 2,
  PriceProgress.paid => 3,
};

/// The one line of the closed summary (contract §3).
enum ClosedReason {
  noChoice,
  choseOther,
  youDeclined,
  noAnswer,
  customerSaidNo,
  other,
}

ClosedReason closedReasonOf(PackageRequest request) {
  switch (request.ask?.state) {
    case askStateLost:
      return ClosedReason.choseOther;
    case askStateNoChoice:
      return ClosedReason.noChoice;
    case askStateNoAnswer:
      return ClosedReason.noAnswer;
    case askStateDeclined:
      return ClosedReason.youDeclined;
  }
  return switch (request.status) {
    requestStatusDeclined => ClosedReason.youDeclined,
    requestStatusCustomerDeclined => ClosedReason.customerSaidNo,
    requestStatusExpired => ClosedReason.noChoice,
    _ => ClosedReason.other,
  };
}

/// The closed summary's result tile: lowest of N in green, else its place.
bool closedWasLowest(PackageRequest request) {
  final rank = request.ask?.rank;
  return rank != null && rank.position == 1 && rank.of > 1;
}
