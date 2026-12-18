/// Ask for a better price (docs/ASK_DISCOUNT.md).
///
/// A customer asks one business, once per request, for a lower price on a
/// price they have not agreed to; the business answers yes, a counter price,
/// or "this is my best price". Everything here is pure: the floor math, the
/// checks the server also makes (advisory - the server is the authority),
/// reading the `bargain*` fields of the views, the business setting, and the
/// payloads of `askBetterPrice` / `answerBetterPrice`. The screens are thin
/// glue over it; tests in `test/package_bargain_test.dart`.
library;

import '../utils/money_input.dart';

// ---------------------------------------------------------------------------
// Limits and defaults (docs/ASK_DISCOUNT.md section 1).
// ---------------------------------------------------------------------------

/// A business that never set the switch: on, up to 10% off.
const bargainDefaultPercent = 10;
const bargainDefaultOn = true;

/// The drop-down "Customers may ask for up to N% off".
const bargainPercentOptions = <int>[5, 10, 15, 20, 25, 30, 40, 50];

const bargainMinPercent = 5;
const bargainMaxPercent = 50;

/// `bargain.state` values.
const bargainStateWaiting = 'waiting';
const bargainStateYes = 'yes';
const bargainStateCounter = 'counter';
const bargainStateBest = 'best';

/// `answerBetterPrice` answers.
const bargainAnswerYes = 'yes';
const bargainAnswerCounter = 'counter';
const bargainAnswerBest = 'best';

/// `bargainClosedReason` values; '' = nothing to say.
const bargainClosedLate = 'late';
const bargainClosedOff = 'off';
const bargainClosedUsed = 'used';
const bargainClosedAgreed = 'agreed';

/// Every refusal code the two callables add (docs/ASK_DISCOUNT.md section 1),
/// plus [bargainAmountRequired], the one this phone raises itself for an
/// empty or unreadable field. Each has words in both languages
/// (`bargainReasonText`, tested).
const bargainAmountRequired = 'bargain_amount_required';
const bargainRefusalCodes = <String>[
  'bargain_used',
  'bargain_not_lower',
  'bargain_too_low',
  'bargain_off',
  'bargain_late',
  'bargain_no_price',
  'bargain_agreed',
  'bargain_answered',
  'bargain_none',
  'bargain_counter_invalid',
  'bargain_setting_invalid',
  bargainAmountRequired,
];

// ---------------------------------------------------------------------------
// Reading what the server writes.
// ---------------------------------------------------------------------------

int? _intOrNull(Object? value) {
  if (value is num && value.isFinite) return value.round();
  if (value is String) return int.tryParse(value.trim());
  return null;
}

String _text(Object? value) => value == null ? '' : value.toString().trim();

Map<String, dynamic> _map(Object? value) => value is Map
    ? {for (final e in value.entries) e.key.toString(): e.value}
    : <String, dynamic>{};

/// The `bargain` object on a request.
class Bargain {
  const Bargain({
    required this.askedCents,
    required this.fromCents,
    required this.floorCents,
    this.askedAtMs = 0,
    this.state = bargainStateWaiting,
    this.answeredCents,
    this.answeredAtMs,
  });

  /// Null when [value] is not a bargain object.
  static Bargain? fromMap(Object? value) {
    if (value is! Map || value.isEmpty) return null;
    final m = _map(value);
    final asked = _intOrNull(m['askedCents']);
    if (asked == null) return null;
    final state = _text(m['state']);
    return Bargain(
      askedCents: asked,
      fromCents: _intOrNull(m['fromCents']) ?? 0,
      floorCents: _intOrNull(m['floorCents']) ?? 0,
      askedAtMs: _intOrNull(m['askedAtMs']) ?? 0,
      state:
          const {
            bargainStateWaiting,
            bargainStateYes,
            bargainStateCounter,
            bargainStateBest,
          }.contains(state)
          ? state
          : bargainStateWaiting,
      answeredCents: _intOrNull(m['answeredCents']),
      answeredAtMs: _intOrNull(m['answeredAtMs']),
    );
  }

  /// What the customer typed.
  final int askedCents;

  /// The total when they asked.
  final int fromCents;
  final int floorCents;
  final int askedAtMs;
  final String state;

  /// The new total, for `yes` and `counter`.
  final int? answeredCents;
  final int? answeredAtMs;

  bool get isWaiting => state == bargainStateWaiting;
  bool get isYes => state == bargainStateYes;
  bool get isCounter => state == bargainStateCounter;
  bool get isBest => state == bargainStateBest;

  /// The business lowered the price (yes or a counter).
  bool get lowered =>
      (isYes || isCounter) && answeredCents != null && answeredCents! > 0;
}

/// What the customer views add (`publicRequestView`, `askView` per offer),
/// and what the business's request document holds (`bargain` only).
class BargainView {
  const BargainView({
    this.bargain,
    this.open = false,
    this.floorCents,
    this.closedReason = '',
    this.maxPercent = bargainDefaultPercent,
  });

  static const none = BargainView();

  /// Reads the `bargain*` fields of any map that carries them.
  factory BargainView.fromMap(Map<String, dynamic> d) {
    final percent = _intOrNull(d['bargainMaxPercent']);
    return BargainView(
      bargain: Bargain.fromMap(d['bargain']),
      open: d['bargainOpen'] == true,
      floorCents: _intOrNull(d['bargainFloorCents']),
      closedReason: _text(d['bargainClosedReason']),
      maxPercent: percent != null && percent >= bargainMinPercent
          ? percent.clamp(bargainMinPercent, bargainMaxPercent)
          : bargainDefaultPercent,
    );
  }

  final Bargain? bargain;

  /// The customer may ask now.
  final bool open;

  /// "Lowest you can ask": only while [open].
  final int? floorCents;

  /// `late` / `off` / `used` / `agreed` / ''.
  final String closedReason;
  final int maxPercent;

  /// "Too late to bargain. You can still choose this price."
  bool get tooLate => closedReason == bargainClosedLate && !open;

  /// The ask button shows.
  bool get canAsk => open && bargain == null;

  /// The business has not answered yet.
  bool get waiting => bargain?.isWaiting ?? false;
}

/// The business's own switch, from `packageRequestSettings.bargain`.
class BargainSettings {
  const BargainSettings({
    this.on = bargainDefaultOn,
    this.maxPercent = bargainDefaultPercent,
  });

  /// From the `businesses/{id}` document: a business that never set it
  /// reads as on, 10%.
  factory BargainSettings.fromBusiness(Map<String, dynamic> business) {
    final raw = _map(_map(business['packageRequestSettings'])['bargain']);
    if (raw.isEmpty) return const BargainSettings();
    final percent = _intOrNull(raw['maxPercent']);
    return BargainSettings(
      on: raw['on'] is bool ? raw['on'] == true : bargainDefaultOn,
      maxPercent: percent != null && bargainPercentValid(percent)
          ? percent
          : bargainDefaultPercent,
    );
  }

  final bool on;
  final int maxPercent;

  BargainSettings copyWith({bool? on, int? maxPercent}) => BargainSettings(
    on: on ?? this.on,
    maxPercent: maxPercent ?? this.maxPercent,
  );

  /// The `bargain` field of `setPackageRequestSettings`.
  Map<String, Object?> toMap() => {'on': on, 'maxPercent': maxPercent};

  @override
  bool operator ==(Object other) =>
      other is BargainSettings &&
      other.on == on &&
      other.maxPercent == maxPercent;

  @override
  int get hashCode => Object.hash(on, maxPercent);
}

/// 5..50, whole.
bool bargainPercentValid(int percent) =>
    percent >= bargainMinPercent && percent <= bargainMaxPercent;

/// What `answerBetterPrice` answers.
class BargainAnswered {
  const BargainAnswered({this.bargain, this.totalCents});

  factory BargainAnswered.fromResponse(Object? value) {
    final m = _map(value);
    return BargainAnswered(
      bargain: Bargain.fromMap(m['bargain']),
      totalCents: _intOrNull(m['totalCents']),
    );
  }

  final Bargain? bargain;
  final int? totalCents;
}

// ---------------------------------------------------------------------------
// The rules, mirrored so a field is flagged before the round trip.
// ---------------------------------------------------------------------------

/// The lowest the customer may ask: `ceil(total * (100 - percent) / 100)`.
int bargainFloorOf(int totalCents, int maxPercent) =>
    (totalCents * (100 - maxPercent) + 99) ~/ 100;

/// What typed text means in cents, or null (empty / unreadable).
int? readBargainCents(String typed) => parseMoneyCents(typed);

/// Why the customer's price cannot be sent, as a refusal code, or null.
/// [typed] is read first; then it must be above $0, below the current
/// [totalCents] and at least [floorCents].
String? bargainAskProblem({
  required String typed,
  required int totalCents,
  required int floorCents,
}) {
  final cents = readBargainCents(typed);
  if (cents == null || cents <= 0) return bargainAmountRequired;
  if (cents >= totalCents) return 'bargain_not_lower';
  if (cents < floorCents) return 'bargain_too_low';
  return null;
}

/// Why the business's counter price cannot be sent, or null: strictly
/// between the customer's price and the current total.
String? bargainCounterProblem({
  required String typed,
  required int askedCents,
  required int totalCents,
}) {
  final cents = readBargainCents(typed);
  if (cents == null || cents <= 0) return bargainAmountRequired;
  if (cents <= askedCents || cents >= totalCents) {
    return 'bargain_counter_invalid';
  }
  return null;
}

/// Whether a counter price can exist at all: there is a whole cent strictly
/// between what the customer asked and the current total.
bool bargainCanCounter(Bargain bargain, int totalCents) =>
    totalCents - bargain.askedCents > 1;

/// The business's card shows: the customer asked and nobody answered.
bool bargainNeedsAnswer(Bargain? bargain) => bargain?.isWaiting ?? false;

// ---------------------------------------------------------------------------
// Payloads.
// ---------------------------------------------------------------------------

/// `askBetterPrice {requestId, cents, token?, askId?}`. The customer is
/// authorised as for choosing that price: an ask child sends the ask's
/// [askId] and the page [token]; a single request sends its [token].
Map<String, Object?> askBetterPricePayload({
  required String requestId,
  required int cents,
  String token = '',
  String askId = '',
}) => {
  'requestId': requestId,
  'cents': cents,
  if (token.isNotEmpty) 'token': token,
  if (askId.isNotEmpty) 'askId': askId,
};

/// `answerBetterPrice {businessId, requestId, answer, cents?}`.
Map<String, Object?> answerBetterPricePayload({
  required String businessId,
  required String requestId,
  required String answer,
  int? cents,
}) => {
  'businessId': businessId,
  'requestId': requestId,
  'answer': answer,
  if (answer == bargainAnswerCounter && cents != null) 'cents': cents,
};

// ---------------------------------------------------------------------------
// The launch notice (docs/ASK_DISCOUNT.md section 6).
// ---------------------------------------------------------------------------

/// The key a phone remembers the dismissed launch notice under.
String bargainNoticeKey(String businessId) =>
    'brg_notice_dismissed:$businessId';
