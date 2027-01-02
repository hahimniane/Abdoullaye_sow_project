/// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md, Part A): what the
/// server answers and what the app sends. Pure; the screens are thin glue
/// over it (`test/laawol_handles_test.dart`). The server is the authority.
library;

import 'dart:convert' show utf8;

import 'package:crypto/crypto.dart' show sha256;
import 'package:intl/intl.dart';

import 'business_clock.dart';
import 'eastern_clock.dart' show easternWallAsLocal;

String _text(Object? value) => value == null ? '' : value.toString().trim();

int? _intOrNull(Object? value) {
  if (value is int) return value;
  if (value is num && value.isFinite) return value.truncate();
  return int.tryParse(_text(value));
}

Map<String, dynamic> _map(Object? value) => value is Map
    ? {for (final e in value.entries) e.key.toString(): e.value}
    : <String, dynamic>{};

List<Object?> _list(Object? value) =>
    value is List ? List<Object?>.of(value) : const [];

/// A time as the server says it: ISO words or milliseconds; null when none.
DateTime? handledTime(Object? value) {
  if (value is num && value > 0) {
    return DateTime.fromMillisecondsSinceEpoch(value.toInt(), isUtc: true);
  }
  return DateTime.tryParse(_text(value))?.toUtc();
}

// ---------------------------------------------------------------------------
// The choice.
// ---------------------------------------------------------------------------

/// "What matters most?"
enum HandlingPriority {
  both,
  price,
  fast;

  static HandlingPriority of(String value) => switch (value) {
    'price' => HandlingPriority.price,
    'fast' => HandlingPriority.fast,
    _ => HandlingPriority.both,
  };
}

/// `listPackageRequestOptions` -> `laawolHandles`; missing = off.
class LaawolHandlesConfig {
  const LaawolHandlesConfig({
    this.enabled = false,
    this.windowHours = 24,
    this.fastWindowHours = 6,
    this.closedDays = const {},
    this.callPhoneE164 = '',
    this.whatsappE164 = '',
  });

  factory LaawolHandlesConfig.fromMap(Object? value) {
    final m = _map(value);
    final window = _intOrNull(m['windowHours']) ?? 0;
    final fast = _intOrNull(m['fastWindowHours']) ?? 0;
    return LaawolHandlesConfig(
      enabled: m['enabled'] == true,
      windowHours: window > 0 ? window : 24,
      fastWindowHours: fast > 0 ? fast : 6,
      closedDays: {
        for (final d in _list(m['closedDays']))
          if (_text(d).isNotEmpty) _text(d),
      },
      callPhoneE164: _text(m['callPhoneE164']),
      whatsappE164: _text(m['whatsappE164']),
    );
  }

  final bool enabled;
  final int windowHours;
  final int fastWindowHours;

  /// New York days the clock does not run, next 30 days.
  final Set<String> closedDays;
  final String callPhoneE164;
  final String whatsappE164;

  int hoursFor(HandlingPriority priority) =>
      priority == HandlingPriority.fast ? fastWindowHours : windowHours;

  /// When a price would come if sent now, and why the clock pauses on the
  /// way (`weekend`, `holiday`, '').
  ({DateTime deadline, String paused}) answerBy(
    DateTime now,
    HandlingPriority priority,
  ) {
    final end = windowDeadline(
      now,
      hoursFor(priority),
      priority == HandlingPriority.fast,
      closedDays,
    );
    return (deadline: end, paused: pausedKindBetween(now, end, closedDays));
  }
}

/// What the submit adds to an ask-all request (§4.2).
Map<String, Object?> handlingPayload(HandlingPriority priority, bool ready) => {
  'handling': {'priority': priority.name, 'ready': ready},
};

/// The key one item has whoever prices it: the server's `itemKey`.
String handledItemKey(String categoryId, String label) {
  String cut(String value, int max) {
    final t = value.trim();
    return t.length > max ? t.substring(0, max) : t;
  }

  return '${cut(categoryId, 40)}|${cut(label, 60).toLowerCase()}';
}

/// The pieces of an ask-all payload with every listed item named by its
/// merged key, not by one company's item id ([routeItems]: the rows the
/// draft was built from). Idempotent: a key stays the same key.
List<Object?> keyedPieces(List<Object?> pieces, Iterable<Object?> routeItems) {
  final keys = <String, String>{};
  for (final raw in routeItems) {
    final m = _map(raw);
    final id = _text(m['id']);
    if (id.isEmpty) continue;
    keys[id] = handledItemKey(_text(m['categoryId']), _text(m['label']));
  }
  return [
    for (final piece in pieces)
      if (piece is Map && keys.containsKey(_text(piece['priceItemId'])))
        {..._map(piece), 'priceItemId': keys[_text(piece['priceItemId'])]}
      else
        piece,
  ];
}

// ---------------------------------------------------------------------------
// The customer's request code.
// ---------------------------------------------------------------------------

const _codeAlphabet = '23456789BCDFGHJKMNPQRSTVWXYZ';

/// The customer's "L-" code of a handled ask, exactly the server's
/// `handlingCode(askId)` (6 letters from a SHA-256 of the ask id). Display
/// only, never a lookup key.
String handledCodeOf(String askId) {
  final bytes = sha256.convert(utf8.encode(askId)).bytes;
  final body = StringBuffer();
  for (var i = 0; i < 6; i++) {
    body.write(_codeAlphabet[bytes[i] % _codeAlphabet.length]);
  }
  return 'L-$body';
}

/// The code the customer sees for one of its requests: on a request Laawol
/// handles, the ask's L- code (never the company's R- code); else [code].
String customerRequestCode({
  required String code,
  required String handledBy,
  required String askId,
}) => handledBy == 'laawol' && askId.isNotEmpty ? handledCodeOf(askId) : code;

// ---------------------------------------------------------------------------
// The customer's view of a handled ask (§4.3).
// ---------------------------------------------------------------------------

enum HandledPhase { waiting, result, closed }

class HandledResult {
  const HandledResult({
    required this.requestId,
    this.tag = HandlingPriority.both,
    this.otherCount = 0,
  });

  final String requestId;

  /// `price` = "Lowest price", `fast` = "Fastest", `both` = "Best of both".
  final HandlingPriority tag;
  final int otherCount;
}

class HandledAskView {
  const HandledAskView({
    this.priority = HandlingPriority.both,
    this.ready = false,
    this.code = '',
    this.phase = HandledPhase.waiting,
    this.deadline,
    this.extended = false,
    this.pausedKind = '',
    this.callPhoneE164 = '',
    this.whatsappE164 = '',
    this.result,
  });

  /// Null for an ordinary ask.
  static HandledAskView? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    final result = _map(m['result']);
    return HandledAskView(
      priority: HandlingPriority.of(_text(m['priority'])),
      ready: m['ready'] == true,
      code: _text(m['code']),
      phase: switch (_text(m['phase'])) {
        'result' => HandledPhase.result,
        'closed' => HandledPhase.closed,
        _ => HandledPhase.waiting,
      },
      deadline: handledTime(m['deadline']),
      extended: m['extended'] == true,
      pausedKind: _text(m['pausedKind']),
      callPhoneE164: _text(m['callPhoneE164']),
      whatsappE164: _text(m['whatsappE164']),
      result: _text(result['requestId']).isEmpty
          ? null
          : HandledResult(
              requestId: _text(result['requestId']),
              tag: HandlingPriority.of(_text(result['tag'])),
              otherCount: _intOrNull(result['otherCount']) ?? 0,
            ),
    );
  }

  final HandlingPriority priority;
  final bool ready;
  final String code;
  final HandledPhase phase;
  final DateTime? deadline;
  final bool extended;
  final String pausedKind;
  final String callPhoneE164;
  final String whatsappE164;
  final HandledResult? result;
}

// ---------------------------------------------------------------------------
// Time words.
// ---------------------------------------------------------------------------

/// The three boxes of the countdown; hours may pass 24. Never below zero.
({String hours, String minutes, String seconds}) countdownParts(Duration left) {
  final total = left.isNegative ? 0 : left.inSeconds;
  String two(int n) => n.toString().padLeft(2, '0');
  return (
    hours: two(total ~/ 3600),
    minutes: two((total % 3600) ~/ 60),
    seconds: two(total % 60),
  );
}

/// Which ONE line says when the price comes on the waiting screen: the
/// weekend/holiday line and "By …" name the same time, so never both.
enum HandledDeadlineLine { later, weekend, holiday, by }

HandledDeadlineLine handledDeadlineLine({
  required bool extended,
  required String pausedKind,
}) {
  if (extended) return HandledDeadlineLine.later;
  if (pausedKind == 'weekend') return HandledDeadlineLine.weekend;
  if (pausedKind == 'holiday') return HandledDeadlineLine.holiday;
  return HandledDeadlineLine.by;
}

String _clockText(DateTime wall, String locale) => locale.startsWith('fr')
    ? DateFormat.Hm(locale).format(wall)
    // The plain space, not the narrow one newer date tables put before PM.
    : DateFormat('h:mm a', locale).format(wall);

/// "Monday 6:00 PM" / "lundi 18:00", New York's clock.
String handledDayTimeText(DateTime instant, String locale) {
  final wall = easternWallAsLocal(instant);
  return '${DateFormat.EEEE(locale).format(wall)} ${_clockText(wall, locale)}';
}

/// "Wed, Jan 6, 10:00 AM", New York's clock.
String handledDateTimeText(DateTime instant, String locale) {
  final wall = easternWallAsLocal(instant);
  return '${DateFormat.MMMEd(locale).format(wall)}, ${_clockText(wall, locale)}';
}

// ---------------------------------------------------------------------------
// The company's side (§3 child fields, §4.7).
// ---------------------------------------------------------------------------

class BestPriceAsk {
  const BestPriceAsk({
    this.askedAtMs = 0,
    this.fromCents = 0,
    this.floorCents = 0,
    this.answer = '',
    this.priceCents,
    this.answeredAtMs,
  });

  static BestPriceAsk? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    return BestPriceAsk(
      askedAtMs: _intOrNull(m['askedAtMs']) ?? 0,
      fromCents: _intOrNull(m['fromCents']) ?? 0,
      floorCents: _intOrNull(m['floorCents']) ?? 0,
      answer: _text(m['answer']),
      priceCents: _intOrNull(m['priceCents']),
      answeredAtMs: _intOrNull(m['answeredAtMs']),
    );
  }

  final int askedAtMs;
  final int fromCents;
  final int floorCents;

  /// '' while open, then `lowered` or `best`.
  final String answer;
  final int? priceCents;
  final int? answeredAtMs;

  bool get open => answer.isEmpty;
}

/// A handled ask's child request, as the company reads it.
class ChildHandling {
  const ChildHandling({
    this.ready = false,
    this.fast = false,
    this.bestPriceAsk,
    this.isFinal = false,
  });

  static ChildHandling? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    return ChildHandling(
      ready: m['ready'] == true,
      fast: m['fast'] == true,
      bestPriceAsk: BestPriceAsk.fromMap(m['bestPriceAsk']),
      isFinal: m['final'] == true,
    );
  }

  final bool ready;
  final bool fast;
  final BestPriceAsk? bestPriceAsk;

  /// The price can no longer be changed (`handled_price_final`).
  final bool isFinal;

  bool get bestPriceOpen => !isFinal && (bestPriceAsk?.open ?? false);
}

/// "Send this price" with [cents] typed: what the server will say, or null.
/// The same price as now is their best price, not a refusal.
({String answer, int? cents, String? reason}) bestPriceDecision(
  BestPriceAsk ask,
  int? cents,
) {
  if (cents == null || cents <= 0) {
    return (answer: '', cents: null, reason: 'best_price_not_lower');
  }
  if (cents > ask.fromCents) {
    return (answer: '', cents: null, reason: 'best_price_not_lower');
  }
  if (cents == ask.fromCents) {
    return (answer: 'best', cents: null, reason: null);
  }
  if (cents < ask.floorCents) {
    return (answer: '', cents: null, reason: 'best_price_too_low');
  }
  return (answer: 'lower', cents: cents, reason: null);
}

/// `answerBetterPrice {action: "best_price"}`.
Map<String, Object?> bestPricePayload({
  required String businessId,
  required String requestId,
  required String answer,
  int? cents,
}) => {
  'action': 'best_price',
  'businessId': businessId,
  'requestId': requestId,
  'answer': answer,
  'cents': ?cents,
};

/// The refusals of this feature (§6): each has words in `requestReasonText`.
const laawolHandlesReasons = <String>[
  'handling_off',
  'handling_invalid',
  'handled_not_ready',
  'bargain_laawol',
  'best_price_not_asked',
  'best_price_answered',
  'best_price_closed',
  'best_price_not_lower',
  'best_price_too_low',
  'handled_price_final',
  'handled_not_found',
  'handled_already_sent',
  'handled_settings_invalid',
];
