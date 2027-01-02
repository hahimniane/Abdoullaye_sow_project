/// Package requests (docs/PACKAGE_REQUESTS.md §8): a customer asks a shipping
/// business to take some pieces ("Bring it in" or "Collect from me"), the
/// business answers with an estimate, the customer confirms, and the pieces
/// arrive as a waiting line.
///
/// Everything here is pure - parsing what the server writes or answers, the
/// checks the server makes (mirrored so a field is flagged before the round
/// trip), which state a request is in for the customer and for the business,
/// the estimate lock, the payloads the callables take, and the links that
/// open these screens. The screens are thin glue over it, and every rule is
/// unit-tested in `test/package_requests_test.dart`.
///
/// The server is the authority: every check here is advisory, and a refusal
/// is mapped from its `details.reason` (never its English `message`).
library;

import 'laawol_handles.dart';
import 'dart:math';

import 'package:cloud_firestore/cloud_firestore.dart' show Timestamp;

import 'arrive_by.dart' show ArrivalRange, CanMeet, NeededBy, Transit;
import 'package_bargain.dart';
import 'request_messages.dart';

import '../utils/callable_data.dart' show callableMap;
import '../utils/money_input.dart' show parseMoneyCents;
import 'customer_language.dart';
import 'eastern_clock.dart';
import 'estimate_display.dart'
    show discountIsForAll, estimateSavings, normalPriceOfRow;
import 'line_pieces.dart' as lp;
import 'lot_ledger.dart' show formatLotCents;
import 'package_cars.dart';
import 'package_codes.dart' show packageLinkHost;
import 'package_price_mode.dart' show packagePriceModeOf, packagePriceModePiece;
import 'package_price_list.dart'
    show DepartureResult, boxSizeIds, priceCategoryOf, priceModes;
import 'to_us_business.dart' show ToUsBizRequest;
import 'to_us_route.dart' show ToUsView;

// ---------------------------------------------------------------------------
// Vocabulary (§8.2 / §8.3).
// ---------------------------------------------------------------------------

const requestStatusNew = 'new';
const requestStatusEstimateSent = 'estimate_sent';
const requestStatusConfirmed = 'confirmed';
const requestStatusReceived = 'received';
const requestStatusDeclined = 'declined';
const requestStatusCustomerDeclined = 'customer_declined';
const requestStatusCancelled = 'cancelled';
const requestStatusExpired = 'expired';

/// The statuses the business still has work on: the Requests list and the
/// Expected section read exactly these.
const requestOpenStatuses = <String>[
  requestStatusNew,
  requestStatusEstimateSent,
  requestStatusConfirmed,
];

const requestHandoffBringIn = 'bring_in';
const requestHandoffCollect = 'collect';

const requestWindowMorning = 'morning';
const requestWindowAfternoon = 'afternoon';
const requestWindowEvening = 'evening';
const requestPickupWindows = <String>[
  requestWindowMorning,
  requestWindowAfternoon,
  requestWindowEvening,
];

const requestPieceBarrel = 'barrel';
const requestPieceBox = 'box';
const requestPieceOther = 'other';
const requestPieceKinds = <String>[
  requestPieceBarrel,
  requestPieceBox,
  requestPieceOther,
  requestPieceCar,
];

/// Server limits (§8.5 `submitPackageRequest`).
const requestMaxPieces = 20;
const requestMaxQuantity = 50;
const requestMaxWeightLb = 2000;
const requestMaxWeightKg = 900;

/// Where a request was sent from (`channel`).
const requestChannels = <String>['web', 'app', 'whatsapp'];

/// A window is 30 minutes to 2 hours (docs/PACKAGE_PRICE_LIST.md decision 6).
const requestWindowMinMinutes = 30;
const requestWindowMaxMinutes = 120;

/// A pickup window lies between these hours.
const requestPickupFrom = '07:00';
const requestPickupTo = '21:00';
const requestMaxPhotosPerPiece = 5;

/// A box line takes up to 3 photos (docs/PACKAGE_BOX_SIZES_PAY_NOW.md §1).
const requestMaxPhotosPerBox = 3;
const requestMaxName = 80;
const requestMaxDescription = 120;
const requestMaxAddress = 200;
const requestMaxNote = 300;
const requestMaxReason = 300;
const requestMaxAreas = 300;
const requestPlannedDaysAhead = 60;

/// `amount_invalid` above this (§8.6 `sendPackageEstimate`).
const requestMaxCents = 10000000;

/// The estimate lock lasts 15 minutes; the editor renews it every 5.
const requestLockHeartbeat = Duration(minutes: 5);

/// The business's zone when its settings name none.
const requestDefaultTimeZone = 'America/New_York';

/// The weekday keys of opening hours, Monday first.
const requestWeekdays = <String>[
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
];

/// The request page and the request link (§8.8).
const requestLinkHost = 'laawoldigital.com';
String requestLinkForSlug(String slug) => 'https://$requestLinkHost/r/$slug';
String estimateLinkForToken(String token) =>
    'https://$packageLinkHost/e/$token';

/// Money as the rest of the app shows it: "$1,234.50".
String formatRequestCents(int cents) => formatLotCents(cents);

// ---------------------------------------------------------------------------
// Reading what the server wrote or answered.
// ---------------------------------------------------------------------------

String _text(Object? value) => value == null ? '' : value.toString().trim();

int? _intOrNull(Object? value) {
  if (value is int) return value;
  if (value is num && value.isFinite) return value.truncate();
  if (value is String) return int.tryParse(value.trim());
  return null;
}

int _int(Object? value) => _intOrNull(value) ?? 0;

bool _bool(Object? value) => value == true;

Map<String, dynamic> _map(Object? value) {
  if (value is Map) {
    return {for (final e in value.entries) e.key.toString(): e.value};
  }
  return const <String, dynamic>{};
}

List<Object?> _list(Object? value) =>
    value is Iterable ? value.toList() : const <Object?>[];

/// A time the server wrote: a Firestore Timestamp, a callable's ISO string,
/// epoch milliseconds, or a serialized `{_seconds}` map. Null otherwise.
DateTime? requestTime(Object? value) {
  if (value == null) return null;
  if (value is Timestamp) return value.toDate();
  if (value is DateTime) return value;
  if (value is int) return DateTime.fromMillisecondsSinceEpoch(value);
  if (value is num && value.isFinite) {
    return DateTime.fromMillisecondsSinceEpoch(value.truncate());
  }
  if (value is String) {
    final text = value.trim();
    if (text.isEmpty) return null;
    return DateTime.tryParse(text)?.toLocal();
  }
  if (value is Map) {
    final seconds = _intOrNull(value['_seconds'] ?? value['seconds']);
    if (seconds != null) {
      return DateTime.fromMillisecondsSinceEpoch(seconds * 1000);
    }
  }
  return null;
}

/// `[key]` as a time, else its epoch-ms twin `[key]Ms` (the server writes
/// both; 0 means unset).
DateTime? _timeOf(Map<String, dynamic> m, String key) {
  final direct = requestTime(m[key]);
  if (direct != null) return direct;
  final ms = _intOrNull(m['${key}Ms']) ?? 0;
  return ms > 0 ? DateTime.fromMillisecondsSinceEpoch(ms) : null;
}

/// One day of opening hours: open or closed, and "HH:MM" from / to.
class RequestDayHours {
  const RequestDayHours({this.open = false, this.from = '', this.to = ''});

  factory RequestDayHours.fromMap(Object? value) {
    final m = _map(value);
    return RequestDayHours(
      open: _bool(m['open']),
      from: _text(m['from']),
      to: _text(m['to']),
    );
  }

  final bool open;
  final String from;
  final String to;

  RequestDayHours copyWith({bool? open, String? from, String? to}) =>
      RequestDayHours(
        open: open ?? this.open,
        from: from ?? this.from,
        to: to ?? this.to,
      );

  Map<String, Object?> toMap() => {'open': open, 'from': from, 'to': to};

  @override
  bool operator ==(Object other) =>
      other is RequestDayHours &&
      other.open == open &&
      other.from == from &&
      other.to == to;

  @override
  int get hashCode => Object.hash(open, from, to);
}

/// A week of opening hours, `mon..sun`. A day not written is closed.
class RequestWeekHours {
  const RequestWeekHours(this.days);

  factory RequestWeekHours.fromMap(Object? value) {
    final m = _map(value);
    return RequestWeekHours({
      for (final day in requestWeekdays) day: RequestDayHours.fromMap(m[day]),
    });
  }

  /// Nine to six on weekdays and Saturday, closed Sunday: where the owner's
  /// editor starts for a location that has none.
  factory RequestWeekHours.standard() => RequestWeekHours({
    for (final day in requestWeekdays)
      day: day == 'sun'
          ? const RequestDayHours(from: '09:00', to: '18:00')
          : const RequestDayHours(open: true, from: '09:00', to: '18:00'),
  });

  final Map<String, RequestDayHours> days;

  RequestDayHours day(String key) => days[key] ?? const RequestDayHours();

  /// The hours for [date]'s weekday.
  RequestDayHours forDate(DateTime date) => day(weekdayKey(date));

  bool get anyOpen => days.values.any((d) => d.open);

  RequestWeekHours withDay(String key, RequestDayHours hours) =>
      RequestWeekHours({...days, key: hours});

  Map<String, Object?> toMap() => {
    for (final day in requestWeekdays) day: this.day(day).toMap(),
  };
}

/// `mon`..`sun` for [date].
String weekdayKey(DateTime date) => requestWeekdays[date.weekday - 1];

/// "2026-10-24" for a calendar day.
String requestDayKey(DateTime day) =>
    '${day.year.toString().padLeft(4, '0')}-'
    '${day.month.toString().padLeft(2, '0')}-'
    '${day.day.toString().padLeft(2, '0')}';

final _dayKey = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$');

/// A "YYYY-MM-DD" key as that calendar day (local midnight), else null.
DateTime? requestDayFromKey(String key) {
  final m = _dayKey.firstMatch(key.trim());
  if (m == null) return null;
  final y = int.parse(m[1]!), mo = int.parse(m[2]!), d = int.parse(m[3]!);
  final date = DateTime(y, mo, d);
  if (date.year != y || date.month != mo || date.day != d) return null;
  return date;
}

/// Today in the business's zone. The app knows New York's rules exactly
/// (`eastern_clock.dart`); a business in another zone is read as New York
/// too - the server, which knows every zone, has the last word on a date.
DateTime requestToday(
  DateTime now, {
  String timeZone = requestDefaultTimeZone,
}) => shopToday(now);

/// The last day a customer may plan for: [today] plus 60 calendar days.
/// Counted in days, never as a Duration - 60 × 24 h across the end of
/// daylight time lands on the evening before.
DateTime requestLastPlannedDay(DateTime today) =>
    DateTime(today.year, today.month, today.day + requestPlannedDaysAhead);

final _hhmm = RegExp(r'^([01]\d|2[0-3]):([0-5]\d)$');

/// Minutes after midnight for "HH:MM", or null.
int? requestMinutesOf(String hhmm) {
  final m = _hhmm.firstMatch(hhmm.trim());
  if (m == null) return null;
  return int.parse(m[1]!) * 60 + int.parse(m[2]!);
}

/// "HH:MM" for minutes after midnight.
String requestHhmm(int minutes) {
  final h = (minutes ~/ 60) % 24;
  final m = minutes % 60;
  return '${h.toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')}';
}

/// Whether `[from, to]` is a window the server takes: 30 minutes to 2 hours
/// and, when the day's [hours] are known, inside them.
bool requestWindowFits(String from, String to, RequestDayHours? hours) {
  final a = requestMinutesOf(from), b = requestMinutesOf(to);
  if (a == null || b == null) return false;
  if (b - a < requestWindowMinMinutes || b - a > requestWindowMaxMinutes) {
    return false;
  }
  if (hours == null) return true;
  final open = requestMinutesOf(hours.from), close = requestMinutesOf(hours.to);
  if (!hours.open || open == null || close == null) return false;
  return a >= open && b <= close;
}

final _rangeText = RegExp(r'^(\d{2}:\d{2})-(\d{2}:\d{2})$');

/// A pickup window written "HH:MM-HH:MM" and fitting 07:00-21:00, else null.
RequestTimeWindow? requestPickupRange(String window) {
  final m = _rangeText.firstMatch(window.trim());
  if (m == null) return null;
  final hours = RequestDayHours(
    open: true,
    from: requestPickupFrom,
    to: requestPickupTo,
  );
  return requestWindowFits(m[1]!, m[2]!, hours)
      ? RequestTimeWindow(from: m[1]!, to: m[2]!)
      : null;
}

class RequestLocation {
  const RequestLocation({
    required this.id,
    required this.label,
    required this.address,
    this.hours,
  });

  factory RequestLocation.fromMap(Object? value) {
    final m = _map(value);
    return RequestLocation(
      id: _text(m['id']),
      label: _text(m['label']),
      address: _text(m['address']),
      hours: m['hours'] == null ? null : RequestWeekHours.fromMap(m['hours']),
    );
  }

  final String id;
  final String label;
  final String address;
  final RequestWeekHours? hours;

  /// What a person reads first: the label, else the address.
  String get title => label.isNotEmpty ? label : address;
}

class RequestPickup {
  const RequestPickup({
    this.address = '',
    this.date = '',
    this.window = '',
    this.note = '',
    this.feeCents,
  });

  factory RequestPickup.fromMap(Object? value) {
    final m = _map(value);
    return RequestPickup(
      address: _text(m['address']),
      date: _text(m['date']),
      window: _text(m['window']),
      note: _text(m['note']),
      feeCents: _intOrNull(m['feeCents']),
    );
  }

  final String address;
  final String date;

  /// morning / afternoon / evening (old requests) or "HH:MM-HH:MM"
  /// (docs/PACKAGE_PRICE_LIST.md §3).
  final String window;
  final String note;

  /// The instant pickup fee quoted at submit, or null (staff set it).
  final int? feeCents;
}

/// A bring-in's 2-hour window (`plannedWindow {from, to}`, "HH:MM" each).
class RequestTimeWindow {
  const RequestTimeWindow({required this.from, required this.to});

  /// Null unless both ends are real "HH:MM" times.
  static RequestTimeWindow? fromMap(Object? value) {
    final m = _map(value);
    final from = _text(m['from']), to = _text(m['to']);
    if (requestMinutesOf(from) == null || requestMinutesOf(to) == null) {
      return null;
    }
    return RequestTimeWindow(from: from, to: to);
  }

  final String from;
  final String to;
}

/// When the business will really come (an estimate's `pickupSchedule`).
class RequestSchedule {
  const RequestSchedule({required this.date, required this.window});

  static RequestSchedule? fromMap(Object? value) {
    final m = _map(value);
    final date = _text(m['date']);
    if (date.isEmpty) return null;
    return RequestSchedule(date: date, window: _text(m['window']));
  }

  final String date;
  final String window;

  Map<String, Object?> toMap() => {'date': date, 'window': window};
}

class RequestSize {
  const RequestSize(this.l, this.w, this.h);

  static RequestSize? fromMap(Object? value) {
    if (value is! Map) return null;
    double? n(Object? v) => v is num && v.isFinite ? v.toDouble() : null;
    final l = n(value['l']), w = n(value['w']), h = n(value['h']);
    if (l == null || w == null || h == null) return null;
    return RequestSize(l, w, h);
  }

  final double l;
  final double w;
  final double h;

  Map<String, Object?> toMap() => {'l': l, 'w': w, 'h': h};

  String get text {
    String f(double v) =>
        v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(1);
    return '${f(l)} × ${f(w)} × ${f(h)} in';
  }
}

class RequestPiece {
  const RequestPiece({
    required this.id,
    required this.kind,
    this.description = '',
    this.sizeIn,
    this.photoPaths = const [],
    this.photoCount = 0,
    this.estimateCents,
    this.listCents,
    this.price,
    this.quantity,
    this.weightLb,
    this.sizePreset = '',
    this.boxSize = '',
    this.dimsIn,
    this.car,
    this.said = '',
    this.inside,
  });

  factory RequestPiece.fromMap(Object? value) {
    final m = _map(value);
    final paths = [
      for (final p in _list(m['photoPaths']))
        if (_text(p).isNotEmpty) _text(p),
    ];
    return RequestPiece(
      id: _text(m['id']),
      kind: _text(m['kind']),
      description: _text(m['description']),
      sizeIn: RequestSize.fromMap(m['sizeIn']),
      photoPaths: paths,
      photoCount: m['photoCount'] == null
          ? paths.length
          : _int(m['photoCount']),
      estimateCents: _intOrNull(m['estimateCents']),
      listCents: _intOrNull(m['listCents']),
      price: m['price'] is Map ? _map(m['price']) : null,
      quantity: _intOrNull(m['quantity']),
      weightLb: m['weightLb'] is num && (m['weightLb'] as num).isFinite
          ? (m['weightLb'] as num).toDouble()
          : null,
      sizePreset: _text(m['sizePreset']),
      boxSize: _text(m['boxSize']).isNotEmpty
          ? _text(m['boxSize'])
          : _text(_map(m['price'])['boxSize']),
      dimsIn: RequestSize.fromMap(m['dimsIn']),
      car: _text(m['kind']) == requestPieceCar ? readCarDetails(m) : null,
      said: _text(m['said']),
      inside: m['inside'] is Map ? _map(m['inside']) : null,
    );
  }

  /// Air: what is inside (docs/PACKAGE_INSIDE.md), the server's map; read
  /// it with `InsideView.from`.
  final Map<String, dynamic>? inside;

  /// What the customer answered when a business asked about this item
  /// (docs/REQUEST_FIXES.md §1): shared with every business asked.
  final String said;

  final String id;
  final String kind;
  final String description;
  final RequestSize? sizeIn;
  final List<String> photoPaths;
  final int photoCount;

  /// The price the server prefilled (a barrel's per-barrel price), or null.
  final int? estimateCents;

  /// The business's list price for this piece, kept by the server because
  /// sending a price overwrites [estimateCents] (docs/PRICE_CLARITY.md).
  final int? listCents;

  /// The price snapshot from the business's list at submit (docs/
  /// PACKAGE_PRICE_LIST.md §3): `{source: item | per_lb | barrel, itemId,
  /// label, categoryId, quantity, unitCents, includedLb, excessPerLbCents,
  /// perLbCents, weightLb}`; null for "ask me" pieces and old requests.
  /// Kept as the server's map: `counterPriceCents` reads it as it is.
  final Map<String, dynamic>? price;

  /// As the customer sent them (list pieces only).
  final int? quantity;
  final double? weightLb;
  final String sizePreset;

  /// A box piece's size (`small` / `medium` / `large` / `xl`), '' for any
  /// other piece (docs/PACKAGE_BOX_SIZES_PAY_NOW.md §2), and the inches the
  /// customer typed, when they did - the inches decide the size.
  final String boxSize;
  final RequestSize? dimsIn;

  /// The car's details (`kind: "car"` pieces only).
  final CarDetails? car;

  bool get isBarrel => kind == requestPieceBarrel;

  /// A car (one door, docs/ONE_DOOR.md): always priced on request.
  bool get isCar => kind == requestPieceCar;

  /// A box with a size: shown as a picture, a size and its inches.
  bool get isSizedBox => kind == requestPieceBox && boxSize.isNotEmpty;
}

/// "Ask for a photo": a business asked the customer for a photo of some
/// pieces to price them. The request document carries
/// `photoAsk: {askedAtMs, askedByName, note, pieceIds, doneAtMs}`; the
/// customer's public view carries `{askedAt, note, pieceIds, done}`. Both
/// shapes are read.
class RequestPhotoAsk {
  const RequestPhotoAsk({
    required this.askedAtMs,
    this.askedByName = '',
    this.note = '',
    this.pieceIds = const [],
    this.done = false,
    this.doneAtMs = 0,
    this.retryAtMs = 0,
    this.source = '',
  });

  /// Null when [value] is not a map (no ask).
  static RequestPhotoAsk? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    final asked = requestTime(m['askedAtMs'] ?? m['askedAt']);
    final doneMs = requestTime(m['doneAtMs']);
    final ids = <String>[];
    for (final id in _list(m['pieceIds'])) {
      final text = _text(id);
      if (text.isNotEmpty && !ids.contains(text)) ids.add(text);
    }
    return RequestPhotoAsk(
      askedAtMs: asked?.millisecondsSinceEpoch ?? 0,
      askedByName: _text(m['askedByName']),
      note: _text(m['note']),
      pieceIds: ids,
      done: doneMs != null || m['done'] == true,
      doneAtMs: doneMs?.millisecondsSinceEpoch ?? 0,
      retryAtMs: _int(m['retryAtMs']),
      // An older server sends none: the business asked.
      source: _text(m['source']),
    );
  }

  /// Who made the ask: `customer` ("Send now, add the photo later": the
  /// customer sent without a photo), anything else / '' = the business.
  final String source;

  /// The customer's own "add the photo later", never the business asking.
  bool get isCustomerSourced => source == 'customer';

  /// When the business may ask again, when the document says (0 = unknown).
  final int retryAtMs;
  final int askedAtMs;
  final String askedByName;
  final String note;
  final List<String> pieceIds;
  final bool done;

  /// When every asked photo had come (0: not yet, or not told).
  final int doneAtMs;

  DateTime? get askedAt =>
      askedAtMs > 0 ? DateTime.fromMillisecondsSinceEpoch(askedAtMs) : null;
}

/// The pieces the business asked a photo for that still have none.
List<RequestPiece> piecesNeedingPhoto(PackageRequest request) {
  final ask = request.photoAsk;
  if (ask == null) return const [];
  return [
    for (final piece in request.pieces)
      if (ask.pieceIds.contains(piece.id) &&
          piece.photoPaths.isEmpty &&
          piece.photoCount == 0)
        piece,
  ];
}

/// The pieces a photo was asked for, whether or not they have one yet.
List<RequestPiece> piecesAskedForPhoto(PackageRequest request) {
  final ask = request.photoAsk;
  if (ask == null) return const [];
  return [
    for (final piece in request.pieces)
      if (ask.pieceIds.contains(piece.id)) piece,
  ];
}

/// A business asked, the customer has not finished sending, and the request
/// is still one a photo can help (new, or an estimate already sent).
bool isWaitingForPhoto(PackageRequest request) {
  final ask = request.photoAsk;
  return ask != null &&
      !ask.done &&
      (request.status == requestStatusNew ||
          request.status == requestStatusEstimateSent);
}

/// A photo may be added to [piece] while the ask is open and it has fewer
/// than [requestMaxPhotosPerPiece].
bool canAddPhotoTo(PackageRequest request, RequestPiece piece) =>
    isWaitingForPhoto(request) &&
    request.photoAsk!.pieceIds.contains(piece.id) &&
    (piece.photoPaths.length > piece.photoCount
            ? piece.photoPaths.length
            : piece.photoCount) <
        requestMaxPhotosPerPiece;

/// What `addPackageRequestPhoto` answered.
class RequestPhotoAdded {
  const RequestPhotoAdded({
    required this.pieceId,
    this.done = false,
    this.photoCount = 0,
  });

  factory RequestPhotoAdded.fromResponse(Object? data, String pieceId) {
    final m = _map(data);
    return RequestPhotoAdded(
      pieceId: _text(m['pieceId']).isNotEmpty ? _text(m['pieceId']) : pieceId,
      done: m['done'] == true,
      photoCount: _int(m['photoCount']),
    );
  }

  final String pieceId;
  final bool done;
  final int photoCount;
}

/// What `askPackageRequestPhoto` answered: `{success, whatsapp: "sent" |
/// "not_sent", reason, pieceIds, askedAtMs, retryAtMs}`.
class RequestPhotoAsked {
  const RequestPhotoAsked({
    this.whatsappSent = false,
    this.reason = '',
    this.pieceIds = const [],
    this.askedAtMs = 0,
    this.retryAtMs = 0,
  });

  factory RequestPhotoAsked.fromResponse(Object? data) {
    final m = _map(data);
    return RequestPhotoAsked(
      whatsappSent: _text(m['whatsapp']) == 'sent',
      reason: _text(m['reason']),
      pieceIds: [
        for (final id in _list(m['pieceIds']))
          if (_text(id).isNotEmpty) _text(id),
      ],
      askedAtMs: _int(m['askedAtMs']),
      retryAtMs: _int(m['retryAtMs']),
    );
  }

  final bool whatsappSent;
  final String reason;
  final List<String> pieceIds;
  final int askedAtMs;
  final int retryAtMs;
}

/// Staff may ask for a photo while the request is new and some piece has
/// none.
bool canAskForPhoto(PackageRequest request) =>
    request.status == requestStatusNew &&
    !request.isCardOrder &&
    request.pieces.any((p) => p.photoPaths.isEmpty && p.photoCount == 0);

/// "Ask again" opens at [RequestPhotoAsk]'s `retryAtMs` (the server's);
/// true while that moment is still ahead of [nowMs].
bool photoAskTooSoon(int retryAtMs, int nowMs) =>
    retryAtMs > 0 && nowMs < retryAtMs;

/// The card link of a request (docs/PACKAGE_BOX_SIZES_PAY_NOW.md §3
/// `packageRequests/{id}.payNow`, server writes only). The customer's token
/// projection carries `{status, amountCents, linkUrl, paidCents,
/// refundedCents}`; the business's document also names who charged, the
/// refunds and the messages sent.
class RequestPayNow {
  const RequestPayNow({
    required this.status,
    this.amountCents = 0,
    this.linkUrl = '',
    this.paidCents = 0,
    this.refundedCents = 0,
    this.chargeType = '',
    this.refunds = const [],
    this.messageCount = 0,
  });

  /// Null when the value is not a map (no link yet).
  static RequestPayNow? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    final status = _text(m['status']);
    if (status.isEmpty) return null;
    return RequestPayNow(
      status: status,
      amountCents: _int(m['amountCents']),
      linkUrl: _text(m['linkUrl']),
      paidCents: _int(m['paidCents']),
      refundedCents: _int(m['refundedCents']),
      chargeType: _text(m['chargeType']),
      refunds: [
        for (final r in _list(m['refunds']))
          if (r is Map) RequestRefund.fromMap(r),
      ],
      messageCount: _list(m['messages']).length,
    );
  }

  /// `open`, `paid`, `partly_refunded`, `refunded` or `cancelled`.
  final String status;

  /// What the link asks for.
  final int amountCents;
  final String linkUrl;
  final int paidCents;
  final int refundedCents;

  /// `direct` (the business's own Stripe) or `platform` (Laawol collects).
  final String chargeType;
  final List<RequestRefund> refunds;
  final int messageCount;

  bool get isOpen => status == 'open';
  bool get isPaid => status == 'paid';
  bool get isPartlyRefunded => status == 'partly_refunded';
  bool get isRefunded => status == 'refunded';
  bool get isCancelled => status == 'cancelled';

  /// Money was taken (and maybe given back since).
  bool get wasPaid => isPaid || isPartlyRefunded || isRefunded;

  /// What stays paid: the card total less the refunds.
  int get keptCents => (paidCents - refundedCents).clamp(0, paidCents);

  /// A button can open the card page.
  bool get canPay => isOpen && linkUrl.isNotEmpty;
}

class RequestRefund {
  const RequestRefund({
    required this.amountCents,
    this.byName = '',
    this.reason = '',
    this.atMs = 0,
  });

  factory RequestRefund.fromMap(Object? value) {
    final m = _map(value);
    return RequestRefund(
      amountCents: _int(m['amountCents']),
      byName: _text(m['byName']),
      reason: _text(m['reason']),
      atMs: _int(m['atMs']),
    );
  }

  final int amountCents;
  final String byName;
  final String reason;
  final int atMs;
}

/// Whether a person may refund a Pay now charge (decision 9): an owner or an
/// admin, or staff with both Shipping (`containers`) and `ledger` - the
/// server's rule (package_pay_now_handlers.js), which decides again.
bool canRefundPayNow({
  required bool isStaff,
  required Iterable<String> permissions,
}) =>
    !isStaff ||
    (permissions.contains('containers') && permissions.contains('ledger'));

/// What the customer still owes at the counter once part of the total was
/// paid by card: the total rose after the link was paid. 0 otherwise.
int payNowBalanceCents(int? totalCents, RequestPayNow? payNow) {
  if (payNow == null || !payNow.wasPaid || totalCents == null) return 0;
  final owed = totalCents - payNow.keptCents;
  return owed > 0 ? owed : 0;
}

/// What staff should give back: the total fell below what the card paid
/// (decision "Paid and the total goes down"). 0 otherwise.
int payNowOverpaidCents(int? totalCents, RequestPayNow? payNow) {
  if (payNow == null || !payNow.wasPaid || totalCents == null) return 0;
  final extra = payNow.keptCents - totalCents;
  return extra > 0 ? extra : 0;
}

/// The most that can be refunded: what the card paid, less what went back.
int payNowRefundableCents(RequestPayNow? payNow) =>
    payNow == null || !payNow.wasPaid ? 0 : payNow.keptCents;

/// A refund amount as typed ("12.50"): cents within 1..[maxCents], else
/// null.
int? parseRefundCents(String text, int maxCents) {
  final cents = parseMoneyCents(text);
  if (cents == null || cents < 1 || cents > maxCents) return null;
  return cents;
}

class RequestEstimate {
  const RequestEstimate({
    required this.version,
    required this.totalCents,
    this.pieceCents = const {},
    this.pickupFeeCents,
    this.pickupSchedule,
    this.note = '',
    this.sentByUid = '',
    this.sentByName = '',
    this.sentAt,
    this.auto = false,
    this.oneTotal = false,
    this.freeIds = const {},
    this.normalCentsById = const {},
    this.listCentsById = const {},
    this.declinedIds = const {},
    this.raw = const {},
  });

  static RequestEstimate? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    return RequestEstimate(
      version: _int(m['version']),
      totalCents: _int(m['totalCents']),
      pieceCents: {
        for (final p in _list(m['pieces']))
          if (_text(_map(p)['id']).isNotEmpty)
            _text(_map(p)['id']): _int(_map(p)['cents']),
      },
      pickupFeeCents: _intOrNull(m['pickupFeeCents']),
      pickupSchedule: RequestSchedule.fromMap(m['pickupSchedule']),
      note: _text(m['note']),
      sentByUid: _text(m['sentByUid']),
      sentByName: _text(m['sentByName']),
      sentAt: _timeOf(m, 'sentAt'),
      auto: _bool(m['auto']),
      oneTotal: _bool(m['oneTotal']),
      freeIds: {
        for (final p in _list(m['pieces']))
          if (_bool(_map(p)['free'])) _text(_map(p)['id']),
      },
      normalCentsById: {
        for (final p in _list(m['pieces']))
          if (_intOrNull(_map(p)['normalCents']) case final int c)
            _text(_map(p)['id']): c,
      },
      listCentsById: {
        for (final p in _list(m['pieces']))
          if (_intOrNull(_map(p)['listCents']) case final int c)
            _text(_map(p)['id']): c,
      },
      declinedIds: {
        for (final p in _list(m['pieces']))
          if (_map(p)['declined'] == true) _text(_map(p)['id']),
      },
      raw: m,
    );
  }

  final int version;
  final int totalCents;

  /// Each piece's price by piece id.
  final Map<String, int> pieceCents;
  final int? pickupFeeCents;
  final RequestSchedule? pickupSchedule;
  final String note;
  final String sentByUid;
  final String sentByName;
  final DateTime? sentAt;

  /// Version 1 written by the server for an all-barrel request.
  final bool auto;

  /// docs/PRICE_CLARITY.md: one price for everything (the line prices are
  /// equal shares the customer never sees).
  final bool oneTotal;

  /// Lines given away ("Free").
  final Set<String> freeIds;

  /// A quoted line's "Normal price", by piece id.
  final Map<String, int> normalCentsById;

  /// A line's list price, by piece id.
  final Map<String, int> listCentsById;

  /// Lines the business cannot take (docs/REQUEST_FIXES.md §3): out of the
  /// total, and off the request once the customer accepts.
  final Set<String> declinedIds;

  /// The stored map, for estimateSavings (lib/services/estimate_display.dart).
  final Map<String, dynamic> raw;
}

/// Who holds the estimate lock, and until when.
class RequestLock {
  const RequestLock({
    required this.uid,
    required this.name,
    required this.untilMs,
  });

  static RequestLock? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    final uid = _text(m['uid']);
    if (uid.isEmpty) return null;
    return RequestLock(
      uid: uid,
      name: _text(m['name']),
      untilMs: _int(m['untilMs']),
    );
  }

  final String uid;
  final String name;
  final int untilMs;

  bool isLive(int nowMs) => untilMs > nowMs;
}

class RequestHistoryEntry {
  const RequestHistoryEntry({
    required this.action,
    this.at,
    this.byUid = '',
    this.byName = '',
    this.version,
    this.totalCents,
    this.reason = '',
  });

  factory RequestHistoryEntry.fromMap(Object? value) {
    final m = _map(value);
    return RequestHistoryEntry(
      action: _text(m['action']),
      at: requestTime(m['atMs']),
      byUid: _text(m['byUid']),
      byName: _text(m['byName']),
      version: _intOrNull(m['version']),
      totalCents: _intOrNull(m['totalCents']),
      reason: _text(m['reason']),
    );
  }

  final String action;
  final DateTime? at;
  final String byUid;
  final String byName;
  final int? version;
  final int? totalCents;
  final String reason;
}

/// A request, from its Firestore document (business staff, the signed-in
/// sender) or from `getPackageRequestByToken`'s public projection. The two
/// shapes name a few things differently; both read into this.
class PackageRequest {
  const PackageRequest({
    required this.id,
    required this.status,
    this.businessId = '',
    this.businessName = '',
    this.businessPhone = '',
    this.code = '',
    this.token = '',
    this.handoff = '',
    this.location,
    this.plannedDate = '',
    this.pickup,
    this.senderName = '',
    this.senderPhone = '',
    this.senderUid = '',
    this.receiverName = '',
    this.receiverPhone = '',
    this.destinationCountryId = '',
    this.destinationCountryName = '',
    this.pieces = const [],
    this.estimate,
    this.estimateHistory = const [],
    this.confirmedVersion,
    this.confirmedAt,
    this.confirmedVia = '',
    this.confirmedTotalCents,
    this.priceDropped = false,
    this.lock,
    this.expiresAt,
    this.lineId = '',
    this.trackingCode = '',
    this.receivedAt,
    this.paymentTiming = '',
    this.paidCents = 0,
    this.isCardOrder = false,
    this.language = '',
    this.customerLanguage = '',
    this.declineReason = '',
    this.whatsappUnreachable = false,
    this.history = const [],
    this.createdAt,
    this.updatedAt,
    this.timeZone = requestDefaultTimeZone,
    this.shipMode = '',
    this.foundVia = '',
    this.channel = '',
    this.plannedWindow,
    this.payNow,
    this.askId = '',
    this.ask,
    this.lines = const [],
    this.handoffToArrange = false,
    this.photoAsk,
    this.contactSealed = false,
    this.bargain = BargainView.none,
    this.messages = RequestMessagesView.none,
    this.toUsBiz,
    this.toUsView,
    this.neededBy,
    this.transit,
    this.canMeet,
    this.arrival,
    this.handledBy = '',
    this.handling,
  });

  factory PackageRequest.fromMap(String id, Map<String, dynamic> d) {
    final business = _map(d['business']);
    final destination = _map(d['destination']);
    final sender = _map(d['sender']);
    final receiver = _map(d['receiver']);
    final payment = _map(d['payment']);
    final locationMap = d['location'];
    final location = locationMap is Map
        ? RequestLocation.fromMap(locationMap)
        : (_text(d['locationId']).isEmpty
              ? null
              : RequestLocation(
                  id: _text(d['locationId']),
                  label: '',
                  address: '',
                ));
    final pickup = d['pickup'] is Map
        ? RequestPickup.fromMap(d['pickup'])
        : null;
    final zone = _text(d['timeZone']);
    return PackageRequest(
      id: id.isNotEmpty ? id : _text(d['id']),
      status: _text(d['status']),
      businessId: _text(d['businessId']).isNotEmpty
          ? _text(d['businessId'])
          : _text(business['id']),
      businessName: _text(d['businessName']).isNotEmpty
          ? _text(d['businessName'])
          : _text(business['name']),
      businessPhone: _text(business['phone']),
      code: _text(d['code']),
      token: _text(d['token']),
      handoff: _text(d['handoff']),
      location: location,
      plannedDate: _text(d['plannedDate']),
      pickup: pickup,
      senderName: _text(sender['name']),
      senderPhone: _text(sender['phoneE164']),
      senderUid: _text(sender['uid']),
      receiverName: _text(receiver['name']),
      receiverPhone: _text(receiver['phoneE164']),
      destinationCountryId: _text(d['destinationCountryId']).isNotEmpty
          ? _text(d['destinationCountryId'])
          : _text(destination['id']),
      destinationCountryName: _text(d['destinationCountryName']).isNotEmpty
          ? _text(d['destinationCountryName'])
          : _text(destination['name']),
      pieces: [for (final p in _list(d['pieces'])) RequestPiece.fromMap(p)],
      estimate: RequestEstimate.fromMap(d['estimate']),
      estimateHistory: [
        for (final e in _list(d['estimateHistory']))
          if (RequestEstimate.fromMap(e) case final RequestEstimate est) est,
      ],
      confirmedVersion: _intOrNull(d['confirmedVersion']),
      confirmedAt: _timeOf(d, 'confirmedAt'),
      confirmedVia: _text(d['confirmedVia']),
      confirmedTotalCents: _intOrNull(d['confirmedTotalCents']),
      priceDropped: _bool(d['priceDropped']),
      lock: RequestLock.fromMap(d['lock']),
      expiresAt: _timeOf(d, 'expiresAt'),
      lineId: _text(d['lineId']),
      trackingCode: _text(d['trackingCode']),
      receivedAt: _timeOf(d, 'receivedAt'),
      paymentTiming: _text(payment['timing']),
      paidCents: _int(payment['paidCents']),
      isCardOrder:
          d['cardOrder'] is Map ||
          _text(payment['timing']) == 'card' ||
          _text(d['confirmedVia']) == 'card',
      language: _text(d['language']),
      customerLanguage: requestLanguage(d),
      declineReason: _text(d['declineReason']),
      whatsappUnreachable: _bool(d['whatsappUnreachable']),
      history: [
        for (final h in _list(d['history'])) RequestHistoryEntry.fromMap(h),
      ],
      createdAt: _timeOf(d, 'createdAt'),
      updatedAt: requestTime(d['updatedAt']),
      timeZone: zone.isEmpty ? requestDefaultTimeZone : zone,
      shipMode: _text(d['shipMode']),
      foundVia: _text(d['foundVia']),
      channel: _text(d['channel']),
      plannedWindow: RequestTimeWindow.fromMap(d['plannedWindow']),
      payNow: RequestPayNow.fromMap(d['payNow']),
      askId: _text(d['askId']),
      ask: RequestAskInfo.fromMap(
        d['ask'],
        closedAtMs: d['closedAtMs'],
        handled:
            _text(d['handledBy']) == 'laawol' ||
            _text(_map(d['handling'])['by']) == 'laawol',
      ),
      // The customer's page sends `lines`; the business's request holds
      // `receivedLines`.
      lines: receivedLinesFrom(d['lines'] ?? d['receivedLines']),
      handoffToArrange: _bool(d['handoffToArrange']),
      photoAsk: RequestPhotoAsk.fromMap(d['photoAsk']),
      contactSealed: d['contactSealed'] == true,
      bargain: BargainView.fromMap(d),
      messages: RequestMessagesView.fromMap(d),
      handledBy: _text(d['handledBy']),
      handling: ChildHandling.fromMap(d['handling']),
      toUsBiz: ToUsBizRequest.from(d),
      toUsView: ToUsView.fromMap(d),
      neededBy: NeededBy.read(d['neededBy']),
      transit: Transit.read(d['transit']),
      canMeet: CanMeet.read(d['canMeet']),
      arrival: ArrivalRange.read(
        d['arrival'] ?? _map(d['estimate'])['arrival'],
      ),
    );
  }

  /// "When do you need it?" (docs/ARRIVE_BY.md): what the customer needs.
  final NeededBy? neededBy;

  /// "Arrives in about" of the last price, null without one.
  final Transit? transit;

  /// Yes / maybe / no to [neededBy]; null when no date was given.
  final CanMeet? canMeet;

  /// The two days the server counted (the customer's page only).
  final ArrivalRange? arrival;

  /// Guinea -> USA by air (docs/GUINEA_TO_USA.md) as staff read it; null on
  /// every other request.
  final ToUsBizRequest? toUsBiz;

  /// The same request as its customer reads it; null on every other one.
  final ToUsView? toUsView;

  /// Voice and typed messages (docs/REQUEST_VOICE.md): the summary and
  /// whether the conversation is open.
  final RequestMessagesView messages;

  /// Ask for a better price (docs/ASK_DISCOUNT.md): the customer's ask and
  /// the business's answer, and whether the customer may ask now.
  final BargainView bargain;

  /// The customer's number is hidden until they accept the price
  /// (docs/REQUEST_CONTACT.md): `sender.phoneE164` and `receiver.phoneE164`
  /// are empty while this is true. Names stay.
  final bool contactSealed;

  /// A business asked the customer for a photo of some pieces; null when
  /// none did.
  final RequestPhotoAsk? photoAsk;

  final String id;
  final String status;
  final String businessId;
  final String businessName;

  /// Only the public projection carries it.
  final String businessPhone;
  final String code;
  final String token;
  final String handoff;
  final RequestLocation? location;
  final String plannedDate;
  final RequestPickup? pickup;
  final String senderName;
  final String senderPhone;
  final String senderUid;
  final String receiverName;
  final String receiverPhone;
  final String destinationCountryId;
  final String destinationCountryName;
  final List<RequestPiece> pieces;
  final RequestEstimate? estimate;
  final List<RequestEstimate> estimateHistory;
  final int? confirmedVersion;
  final DateTime? confirmedAt;
  final String confirmedVia;
  final int? confirmedTotalCents;
  final bool priceDropped;
  final RequestLock? lock;
  final DateTime? expiresAt;
  final String lineId;
  final String trackingCode;

  /// Each line Received made (a package and every car), with its own
  /// tracking code. Empty before Received and from an older server.
  final List<ReceivedLine> lines;

  /// A bring-in with no day or time: the business contacts the customer to
  /// arrange the hand-over (docs/ONE_DOOR.md section 9).
  final bool handoffToArrange;

  /// Every tracking code (the single code when `lines` is missing).
  List<String> get trackingCodes => receivedCodes(lines, trackingCode);
  final DateTime? receivedAt;
  final String paymentTiming;
  final int paidCents;
  final bool isCardOrder;
  final String language;

  /// What staff are told the customer writes in; '' shows nothing
  /// (services/customer_language.dart).
  final String customerLanguage;
  final String declineReason;
  final bool whatsappUnreachable;
  final List<RequestHistoryEntry> history;
  final DateTime? createdAt;
  final DateTime? updatedAt;
  final String timeZone;

  /// What the customer chose: `sea` or `air`; '' on a request from before
  /// price lists (read as sea).
  final String shipMode;

  /// `laawol` (comparison) or `business` (its own link / QR); '' when old.
  final String foundVia;

  /// `web`, `app` or `whatsapp`; '' when old.
  final String channel;

  /// A bring-in's 2-hour window on [plannedDate], or null.
  final RequestTimeWindow? plannedWindow;

  /// The optional card link; null until the price is exact and the business
  /// has Pay now on.
  final RequestPayNow? payNow;

  /// The ask this request is a child of (docs/ASK_BUSINESSES.md), else ''.
  final String askId;

  /// What the business sees of an ask: null on an ordinary request.
  final RequestAskInfo? ask;

  /// "laawol" on a request Laawol collects prices for
  /// (docs/LAAWOL_HANDLES.md); '' otherwise.
  final String handledBy;
  final ChildHandling? handling;

  /// Laawol collects the prices for this request.
  bool get isHandled => handledBy == 'laawol' || handling != null;

  /// Open to several businesses and not chosen yet: the customer's name,
  /// number and street stay hidden.
  bool get isOpenAsk => ask?.state == askStateOpen;

  bool get isAirRequest => shipMode == 'air';

  /// How it travels, as the business's big Sea / Air label says it
  /// (docs/REQUEST_REMINDERS.md §3): air when the customer chose air, and a
  /// Guinea -> USA request (`direction: to_us`) always flies; else sea.
  bool get travelsByAir => isAirRequest || toUsBiz != null;

  bool get isCollect => handoff == requestHandoffCollect;
  bool get isBringIn => !isCollect;
  bool get isOpen => requestOpenStatuses.contains(status);
  int get version => estimate?.version ?? 0;

  /// What the customer owes on the latest estimate, or null with none.
  int? get totalCents => estimate?.totalCents;

  /// A piece's price on the latest estimate, else what the server prefilled.
  int? priceOf(RequestPiece piece) =>
      estimate?.pieceCents[piece.id] ?? piece.estimateCents;

  /// When the customer said they would come, or the pickup day asked for -
  /// or the day the business scheduled, once its estimate names one.
  String get handoffDay => isCollect
      ? (estimate?.pickupSchedule?.date ?? pickup?.date ?? '')
      : plannedDate;

  String get handoffWindow => isCollect
      ? (estimate?.pickupSchedule?.window ?? pickup?.window ?? '')
      : '';

  /// The customer's pickup note ("ring twice"): staff see it on every card
  /// that shows a collect request. Their words: never translated.
  String get pickupNote => isCollect ? (pickup?.note ?? '').trim() : '';
}

// ---------------------------------------------------------------------------
// Ask several businesses (docs/ASK_BUSINESSES.md §3).
// ---------------------------------------------------------------------------

/// A child request's `ask.state`.
const askStateOpen = 'open';
const askStateChosen = 'chosen';
const askStateLost = 'lost';
const askStateNoChoice = 'no_choice';
const askStateNoAnswer = 'no_answer';
const askStateDeclined = 'declined';
const askStateCancelled = 'cancelled';

/// The states `watchAskOutcomes` reads: asks that ended for the business.
const askClosedStates = <String>[
  askStateLost,
  askStateNoChoice,
  askStateNoAnswer,
];

/// A question a business asked the customer through Laawol.
class RequestAskQuestion {
  const RequestAskQuestion({
    required this.id,
    required this.text,
    this.byName = '',
    this.askedAtMs,
    this.answer = '',
    this.answeredAtMs,
    this.textFr = '',
    this.pieceId = '',
    this.asks = const [],
    this.photoAtMs,
  });

  static RequestAskQuestion? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    final id = _text(m['id']);
    if (id.isEmpty) return null;
    final photoAt = _intOrNull(m['photoAtMs']);
    return RequestAskQuestion(
      id: id,
      text: _text(m['text']),
      byName: _text(m['byName']),
      askedAtMs: _intOrNull(m['askedAtMs']),
      answer: _text(m['answer']),
      answeredAtMs: _intOrNull(m['answeredAtMs']),
      textFr: _text(m['textFr']),
      pieceId: _text(m['pieceId']),
      asks: [
        for (final a in _list(m['asks']))
          if (requestQuestionAsks.contains(_text(a))) _text(a),
      ],
      photoAtMs: photoAt != null && photoAt > 0 ? photoAt : null,
    );
  }

  /// The question in French (a question about one item is written in both
  /// languages by the server); empty for words a person typed.
  final String textFr;

  /// The item it is about (docs/REQUEST_FIXES.md §1), or ''.
  final String pieceId;

  /// The ready questions ticked: [requestQuestionAsks].
  final List<String> asks;

  /// When the customer sent the photo it asked for.
  final int? photoAtMs;

  /// The words for a reader in [languageCode].
  String textFor(String languageCode) =>
      languageCode == 'fr' && textFr.isNotEmpty ? textFr : text;

  final String id;
  final String text;
  final String byName;
  final int? askedAtMs;
  final String answer;
  final int? answeredAtMs;

  /// Answered by words, or by the photo it asked for.
  bool get answered => answer.isNotEmpty || photoAtMs != null;
}

/// "2nd lowest of 3".
class RequestAskRank {
  const RequestAskRank({required this.position, required this.of});

  static RequestAskRank? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    final position = _int(m['position']);
    final of = _int(m['of']);
    return position < 1 || of < 1
        ? null
        : RequestAskRank(position: position, of: of);
  }

  final int position;
  final int of;
}

/// The `ask` map of a child request: what the business may know of the ask
/// it is part of.
class RequestAskInfo {
  const RequestAskInfo({
    required this.state,
    this.count = 0,
    this.answerByMs,
    this.endsAtMs,
    this.listPriceAuto = false,
    this.areaLabel = '',
    this.rank,
    this.questions = const [],
    this.closedAtMs,
  });

  /// [handled]: Laawol collects the prices, so the company is never told
  /// where its price ranked (docs/LAAWOL_HANDLES.md: say less).
  static RequestAskInfo? fromMap(
    Object? value, {
    Object? closedAtMs,
    bool handled = false,
  }) {
    if (value is! Map) return null;
    final m = _map(value);
    return RequestAskInfo(
      state: _text(m['state']),
      count: _int(m['count']),
      answerByMs: _intOrNull(m['answerByMs']),
      endsAtMs: _intOrNull(m['endsAtMs']),
      listPriceAuto: _bool(m['listPriceAuto']),
      areaLabel: _text(m['areaLabel']),
      rank: handled ? null : RequestAskRank.fromMap(m['rank']),
      questions: [
        for (final q in _list(m['questions']))
          if (RequestAskQuestion.fromMap(q) case final RequestAskQuestion x) x,
      ],
      closedAtMs: _intOrNull(m['closedAtMs']) ?? _intOrNull(closedAtMs),
    );
  }

  final String state;

  /// How many businesses were asked.
  final int count;
  final int? answerByMs;
  final int? endsAtMs;

  /// The business's list price was sent for it.
  final bool listPriceAuto;

  /// "Bronx, NY 10456": the street is never here.
  final String areaLabel;
  final RequestAskRank? rank;
  final List<RequestAskQuestion> questions;
  final int? closedAtMs;

  bool get isOpen => state == askStateOpen;
  bool get isChosen => state == askStateChosen;
  bool get isClosed => askClosedStates.contains(state);

  DateTime? get answerBy => answerByMs == null
      ? null
      : DateTime.fromMillisecondsSinceEpoch(answerByMs!);
}

// ---------------------------------------------------------------------------
// listPackageRequestOptions.
// ---------------------------------------------------------------------------

class RequestBusiness {
  const RequestBusiness({
    required this.businessId,
    required this.name,
    this.phone = '',
    this.profileImageUrl = '',
    this.slug = '',
    this.acceptRequests = true,
  });

  static RequestBusiness? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    return RequestBusiness(
      businessId: _text(m['businessId']),
      name: _text(m['name']),
      phone: _text(m['phone']),
      profileImageUrl: _text(m['profileImageUrl']),
      slug: _text(m['slug']),
      acceptRequests: m['acceptRequests'] != false,
    );
  }

  final String businessId;
  final String name;
  final String phone;
  final String profileImageUrl;
  final String slug;
  final bool acceptRequests;
}

/// Where a business is: its city and 2-letter state (`area: {city, state}`
/// on an option). An older server sends none.
class RequestArea {
  const RequestArea({this.city = '', this.state = ''});

  /// Null-safe: anything that is not a `{city, state}` map reads as none.
  factory RequestArea.fromMap(Object? value) {
    if (value is! Map) return const RequestArea();
    final m = _map(value);
    return RequestArea(city: _text(m['city']), state: _text(m['state']));
  }

  final String city;
  final String state;

  bool get isEmpty => city.isEmpty && state.isEmpty;

  /// "Bronx, NY", "NY" or "" (never a street).
  String get text => [city, state].where((p) => p.isNotEmpty).join(', ');
}

/// One business × destination a customer may send to.
class RequestOption {
  const RequestOption({
    required this.businessId,
    required this.businessName,
    required this.countryId,
    required this.countryName,
    this.businessPhone = '',
    this.businessPhoneE164 = '',
    this.profileImageUrl = '',
    this.slug = '',
    this.barrelPriceCents,
    bool? takesBarrels,
    this.cardBarrelBooking = false,
    this.bringInAvailable = false,
    this.locations = const [],
    this.collectAvailable = false,
    this.collectAreas = '',
    this.timeZone = requestDefaultTimeZone,
    this.routes = const {},
    this.departures = const {},
    this.rating,
    this.reviewCount = 0,
    this.coversLoss = false,
    this.shipsByAir = false,
    this.shipsBySea = true,
    this.askAnswerRate,
    this.askSlow = false,
    this.takesCars = false,
    this.carsOnly = false,
    this.handoffToArrange = false,
    this.area = const RequestArea(),
  }) : _saysBarrels = takesBarrels;

  /// [namesHidden]: the rows the server sends while company names are hidden
  /// (docs/HIDE_BUSINESS_NAMES.md). They name no drop-off place: the address
  /// comes after the customer accepts a price.
  factory RequestOption.fromMap(Object? value, {bool namesHidden = false}) {
    final m = _map(value);
    final country = _map(m['country']);
    final bring = _map(m['bringIn']);
    final collect = _map(m['collect']);
    final zone = _text(m['timeZone']);
    final locations = [
      for (final l in _list(bring['locations'])) RequestLocation.fromMap(l),
    ].where((l) => l.id.isNotEmpty).toList();
    // A business with no hours of its own: the hand-over is arranged, at its
    // main address (docs/ONE_DOOR.md section 9). That address is the one
    // place to bring it to.
    final arrange = _bool(m['handoffToArrange']);
    final main = RequestLocation.fromMap(bring['mainLocation']);
    if (arrange && locations.isEmpty && main.id.isNotEmpty) {
      locations.add(main);
    }
    return RequestOption(
      businessId: _text(m['businessId']),
      businessName: _text(m['businessName']),
      businessPhone: _text(m['businessPhone']),
      businessPhoneE164: _text(m['businessPhoneE164']),
      profileImageUrl: _text(m['profileImageUrl']),
      slug: _text(m['slug']),
      countryId: _text(country['id']),
      countryName: _text(country['name']),
      barrelPriceCents: _intOrNull(m['barrelPriceCents']),
      takesBarrels: m['takesBarrels'] is bool
          ? m['takesBarrels'] as bool
          : null,
      cardBarrelBooking: _bool(m['cardBarrelBooking']),
      bringInAvailable:
          _bool(bring['available']) && (namesHidden || locations.isNotEmpty),
      locations: locations,
      collectAvailable: _bool(collect['available']),
      collectAreas: _text(collect['areas']),
      timeZone: zone.isEmpty ? requestDefaultTimeZone : zone,
      routes: {
        for (final mode in priceModes)
          if (_map(m['routes'])[mode] is Map)
            mode: _map(_map(m['routes'])[mode]),
      },
      departures: {
        for (final mode in priceModes)
          if (_map(m['departures'])[mode] is Map)
            mode: DepartureResult.fromMap(_map(m['departures'])[mode]),
      },
      rating: m['rating'] is num && (m['rating'] as num).isFinite
          ? (m['rating'] as num).toDouble()
          : null,
      reviewCount: _int(m['reviewCount']),
      coversLoss: _bool(m['coversLoss']),
      shipsByAir: _bool(m['shipsByAir']),
      // An older server sends nothing: it ships by sea.
      shipsBySea: m['shipsBySea'] != false,
      askAnswerRate: _map(m['ask'])['answerRate'] is num
          ? (_map(m['ask'])['answerRate'] as num).toDouble()
          : null,
      askSlow: _bool(_map(m['ask'])['slow']),
      // Missing reads as no: an older server never offers a car.
      takesCars: m['takesCars'] == true,
      // A business that never set up "Send a package" but ships cars
      // (docs/ONE_DOOR.md section 9). Missing reads as no.
      carsOnly: m['carsOnly'] == true,
      handoffToArrange: arrange,
      area: RequestArea.fromMap(m['area']),
    );
  }

  /// Where the business is ("Bronx, NY"); empty from an older server.
  final RequestArea area;

  final String businessId;
  final String businessName;

  /// The company's number as saved, and as +E.164 for WhatsApp
  /// (docs/BUSINESS_NUMBERS.md): both '' for a guest, and the +E.164 one ''
  /// from an older server.
  final String businessPhone;
  final String businessPhoneE164;
  final String profileImageUrl;
  final String slug;
  final String countryId;
  final String countryName;

  /// Null: barrels need an estimate for this destination, or Laawol hides
  /// the price until the request is sent ([barrelPriceHidden]).
  final int? barrelPriceCents;

  /// What the server said about barrels (`takesBarrels`); null from an older
  /// one, where a barrel price is what says it.
  final bool? _saysBarrels;

  /// The business takes barrels to this country, whether or not it shows
  /// what they cost (docs/HIDE_BARREL_PRICES.md).
  bool get takesBarrels => _saysBarrels ?? (barrelPriceCents ?? 0) > 0;

  /// It sells barrels but their price is not shown before Send: the customer
  /// gets it with the request and accepts it there.
  bool get barrelPriceHidden => takesBarrels && (barrelPriceCents ?? 0) <= 0;
  final bool cardBarrelBooking;
  final bool bringInAvailable;
  final List<RequestLocation> locations;
  final bool collectAvailable;
  final String collectAreas;
  final String timeZone;

  /// The business's public price route per mode (`sea` / `air`): `{items,
  /// perLbCents}` as `listPackageRequestOptions` sends it. A mode it never
  /// priced is absent. The rules that read it are in `package_price_list.dart`.
  final Map<String, Map<String, dynamic>> routes;

  /// The next departure per mode (docs/PACKAGE_PRICE_LIST.md decision 5).
  final Map<String, DepartureResult> departures;

  /// 0..5, or null with no reviews.
  final double? rating;
  final int reviewCount;

  /// "Pays back if lost".
  final bool coversLoss;

  /// Offered for Air: it has an air route or says it ships by air.
  final bool shipsByAir;

  /// False only for an air-only business (an older server sends none: true).
  final bool shipsBySea;

  /// Share of asks this business answered (0..1), null with too few.
  final double? askAnswerRate;

  /// "Often slow to answer": "Select all" skips it, "Best match" ranks it
  /// last.
  final bool askSlow;

  /// This business takes cars to this country (`takesCars`, docs/
  /// ONE_DOOR.md §2). A multi-business ask sends the car only to those.
  final bool takesCars;

  /// This business ships cars only (`carsOnly`, docs/ONE_DOOR.md section 9):
  /// it is shown only when the basket holds a car, priced and sent the cars
  /// alone, never ranked ahead of one that takes everything, and never
  /// counted as shipping packages.
  final bool carsOnly;

  /// No opening hours of its own: a bring-in has no day or time, the
  /// business contacts the customer to arrange the hand-over
  /// (`locations` then holds its main address).
  final bool handoffToArrange;

  bool get anyHandoff => bringInAvailable || collectAvailable;

  /// The route priced for [mode], or null.
  Map<String, dynamic>? routeFor(String mode) => routes[mode];

  /// The next departure for [mode] (none when the server named none).
  DepartureResult departureFor(String mode) =>
      departures[mode] ?? const DepartureResult();

  bool get hasRating => rating != null && reviewCount > 0;
}

class RequestOptions {
  const RequestOptions({
    this.business,
    this.options = const [],
    this.askEnabled = false,
    this.aiCheck = false,
    this.aiReady = false,
    this.namesHidden = false,
    this.callsEnabled = false,
    this.laawolHandles = const LaawolHandlesConfig(),
  });

  factory RequestOptions.fromResponse(Object? data) {
    final m = _map(data);
    final business = RequestBusiness.fromMap(m['business']);
    final hidden = business == null && m['namesHidden'] == true;
    return RequestOptions(
      askEnabled: _bool(m['askEnabled']),
      aiCheck: m['aiCheck'] == true,
      aiReady: m['aiReady'] == true,
      namesHidden: hidden,
      callsEnabled: m['callsEnabled'] == true,
      laawolHandles: LaawolHandlesConfig.fromMap(m['laawolHandles']),
      business: business,
      options:
          [
                for (final o in _list(m['options']))
                  RequestOption.fromMap(o, namesHidden: hidden),
              ]
              .where(
                (o) =>
                    (hidden || o.businessId.isNotEmpty) &&
                    o.countryId.isNotEmpty &&
                    o.anyHandoff,
              )
              .toList(),
    );
  }

  /// The business a `/r/<slug>` link chose, else null.
  final RequestBusiness? business;
  final List<RequestOption> options;

  /// The server's `appConfig/packageAsks` gate: false (or missing) never
  /// shows tick boxes.
  final bool askEnabled;

  /// The check before Send (docs/AI_REQUEST_CHECK.md §2): only `true`
  /// switches it on; the form never calls `checkPackageRequestDraft`
  /// otherwise.
  final bool aiCheck;

  /// "Can a company price this?" (docs/AI_REQUEST_CHECK.md §10): every
  /// request checked with its photos, up to 3 questions that may block
  /// Send. Only `true` switches it on; otherwise the check is today's.
  final bool aiReady;

  /// The server hides the companies from this customer until they answer
  /// with a price (docs/HIDE_BUSINESS_NAMES.md): [options] then says what can
  /// be sent and how, with no company behind it, and Send asks everyone who
  /// can take it. Never with a business's own link, and only the server
  /// decides.
  final bool namesHidden;

  /// Calls through Laawol (docs/LAAWOL_CALLS.md): true only when the switch
  /// is on and the viewer is signed in; the rows then offer Call free.
  final bool callsEnabled;

  /// "Laawol gets my best price" (docs/LAAWOL_HANDLES.md): off unless the
  /// server says so.
  final LaawolHandlesConfig laawolHandles;

  /// Every destination on offer, each once, by name.
  List<({String id, String name})> get countries {
    final seen = <String, String>{};
    for (final o in options) {
      seen.putIfAbsent(o.countryId, () => o.countryName);
    }
    final list = [
      for (final e in seen.entries)
        (id: e.key, name: e.value.isEmpty ? e.key : e.value),
    ]..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()));
    return list;
  }

  /// The businesses shipping to [countryId], by name.
  List<RequestOption> forCountry(String countryId) =>
      [
        for (final o in options)
          if (o.countryId == countryId) o,
      ]..sort(
        (a, b) => a.businessName.toLowerCase().compareTo(
          b.businessName.toLowerCase(),
        ),
      );
}

/// One business's answer to "what does it cost to pick this up?"
/// (`listPackageRequestOptions {action: "pickup_quote"}`,
/// docs/PACKAGE_PRICE_LIST.md §4).
class PickupQuote {
  const PickupQuote({
    required this.businessId,
    this.available = false,
    this.priced = false,
    this.feeCents,
    this.distanceMiles,
    this.borough = '',
    this.reason = '',
  });

  factory PickupQuote.fromMap(Object? value) {
    final m = _map(value);
    return PickupQuote(
      businessId: _text(m['businessId']),
      available: _bool(m['available']),
      priced: _bool(m['priced']),
      feeCents: _intOrNull(m['feeCents']),
      distanceMiles: m['distanceMiles'] is num
          ? (m['distanceMiles'] as num).toDouble()
          : null,
      borough: _text(m['borough']),
      reason: _text(m['reason']),
    );
  }

  /// Every quote of an answer, by business id.
  static Map<String, PickupQuote> fromResponse(Object? data) => {
    for (final q in _list(_map(data)['quotes']))
      if (PickupQuote.fromMap(q) case final PickupQuote quote
          when quote.businessId.isNotEmpty)
        quote.businessId: quote,
  };

  final String businessId;

  /// False: it does not pick up there ([reason] says why).
  final bool available;

  /// False with [available]: it picks up but has no pickup plan - its staff
  /// set the fee.
  final bool priced;
  final int? feeCents;
  final double? distanceMiles;
  final String borough;

  /// `collect_unavailable`, `pickup_out_of_area`, `pickup_out_of_range`,
  /// `pickup_origin_missing`; '' when available.
  final String reason;

  /// The fee the customer is shown, or null when staff set it.
  int? get shownFeeCents => available && priced ? feeCents : null;
}

/// `confirmPackageEstimate {action: "reschedule"}`'s answer: the day and
/// window now on the request.
class RequestRescheduled {
  const RequestRescheduled({required this.plannedDate, this.window});

  factory RequestRescheduled.fromResponse(Object? data) {
    final m = _map(data);
    return RequestRescheduled(
      plannedDate: _text(m['plannedDate']),
      window: RequestTimeWindow.fromMap(m['plannedWindow']),
    );
  }

  final String plannedDate;
  final RequestTimeWindow? window;
}

// ---------------------------------------------------------------------------
// The customer's form: what it holds, the server's checks, the payload.
// ---------------------------------------------------------------------------

class RequestPieceDraft {
  const RequestPieceDraft({
    this.kind = requestPieceBarrel,
    this.description = '',
    this.photoPaths = const [],
    this.priceItemId = '',
    this.label = '',
    this.quantity,
    this.categoryId = '',
    this.weightLb,
    this.weightUnit = 'lb',
    this.sizePreset = '',
    this.boxSize = '',
    this.dimsIn,
    this.car,
    this.inside,
  });

  /// A car: `{kind: "car", car: {year, make, model, runs, vin?, transport?}}`
  /// (docs/ONE_DOOR.md §1). Always priced on request.
  const RequestPieceDraft.car(BasketCar this.car)
    : kind = requestPieceCar,
      description = '',
      photoPaths = const [],
      priceItemId = '',
      label = '',
      quantity = null,
      categoryId = '',
      weightLb = null,
      weightUnit = 'lb',
      sizePreset = '',
      boxSize = '',
      dimsIn = null,
      inside = null;

  /// A box of a size (or typed inches, which decide the size), [quantity]
  /// of it: `{kind: "box", boxSize, dimsIn?, quantity, photoPaths?}`
  /// (docs/PACKAGE_BOX_SIZES_PAY_NOW.md §2).
  const RequestPieceDraft.box({
    this.boxSize = '',
    this.dimsIn,
    required this.quantity,
    this.photoPaths = const [],
  }) : kind = requestPieceBox,
       description = '',
       priceItemId = '',
       label = '',
       categoryId = '',
       weightLb = null,
       weightUnit = 'lb',
       sizePreset = '',
       car = null,
       inside = null;

  /// An item from the business's price list, [quantity] of it.
  const RequestPieceDraft.item({
    required String itemId,
    required String itemLabel,
    required this.quantity,
  }) : kind = requestPieceOther,
       description = '',
       photoPaths = const [],
       priceItemId = itemId,
       label = itemLabel,
       categoryId = '',
       weightLb = null,
       weightUnit = 'lb',
       sizePreset = '',
       boxSize = '',
       dimsIn = null,
       car = null,
       inside = null;

  /// A category priced by the weight: [weightLb] is the number typed, in
  /// [weightUnit] ("lb" or "kg"; the name is legacy), which always travels
  /// with it so each business prices it in its own unit.
  const RequestPieceDraft.byWeight({
    required this.categoryId,
    required this.weightLb,
    this.weightUnit = 'lb',
    this.sizePreset = '',
  }) : kind = requestPieceOther,
       description = '',
       photoPaths = const [],
       priceItemId = '',
       label = '',
       quantity = null,
       boxSize = '',
       dimsIn = null,
       car = null,
       inside = null;

  final String kind;
  final String description;

  /// Uploaded photos (Storage paths) for this piece.
  final List<String> photoPaths;

  /// docs/PACKAGE_PRICE_LIST.md: `priceItemId` + [quantity] (an item), or
  /// [categoryId] + [weightLb] (by the pound). Such a piece says what it is
  /// and needs no description.
  final String priceItemId;
  final String label;
  final int? quantity;
  final String categoryId;
  final double? weightLb;

  /// The unit [weightLb] was typed in: "lb" or "kg".
  final String weightUnit;
  final String sizePreset;

  /// A box piece: its size id and/or the inches typed.
  final String boxSize;
  final RequestSize? dimsIn;

  /// The car, for a `kind: "car"` piece.
  final BasketCar? car;

  /// Air: what is inside (docs/PACKAGE_INSIDE.md), the server's shape.
  final Map<String, Object?>? inside;

  bool get isCar => kind == requestPieceCar && car != null;

  /// A sized box line (the old described box has no quantity).
  bool get isBox => kind == requestPieceBox && quantity != null;
  bool get isItem => priceItemId.isNotEmpty;
  bool get isByWeight => !isItem && categoryId.isNotEmpty && weightLb != null;

  /// Priced from a list rather than described by the customer.
  bool get fromList => isItem || isByWeight || isBox;

  RequestPieceDraft copyWith({
    String? kind,
    String? description,
    List<String>? photoPaths,
  }) => RequestPieceDraft(
    kind: kind ?? this.kind,
    description: description ?? this.description,
    photoPaths: photoPaths ?? this.photoPaths,
    priceItemId: priceItemId,
    label: label,
    quantity: quantity,
    categoryId: categoryId,
    weightLb: weightLb,
    weightUnit: weightUnit,
    sizePreset: sizePreset,
    boxSize: boxSize,
    dimsIn: dimsIn,
    car: car,
    inside: inside,
  );
}

class RequestDraft {
  const RequestDraft({
    required this.businessId,
    required this.destinationCountryId,
    required this.handoff,
    this.locationId = '',
    this.plannedDate = '',
    this.pickupAddress = '',
    this.pickupDate = '',
    this.pickupWindow = '',
    this.pickupNote = '',
    this.senderName = '',
    this.senderPhone = '',
    this.receiverName = '',
    this.receiverPhone = '',
    this.pieces = const [],
    this.language = 'en',
    this.idempotencyKey = '',
    this.shipMode = '',
    this.foundVia = '',
    this.channel = '',
    this.plannedWindow,
    this.arrangeHandover = false,
    this.neededBy,
  });

  /// "When do you need it?" (docs/ARRIVE_BY.md); null = No rush, nothing is
  /// sent.
  final NeededBy? neededBy;

  final String businessId;
  final String destinationCountryId;
  final String handoff;
  final String locationId;
  final String plannedDate;
  final String pickupAddress;
  final String pickupDate;
  final String pickupWindow;
  final String pickupNote;
  final String senderName;
  final String senderPhone;
  final String receiverName;
  final String receiverPhone;
  final List<RequestPieceDraft> pieces;
  final String language;
  final String idempotencyKey;

  /// `sea` or `air` (docs/PACKAGE_PRICE_LIST.md); '' sends none (an old
  /// client: the server reads sea).
  final String shipMode;

  /// `laawol` (found in the comparison) or `business` (its own link / QR);
  /// sent with [channel].
  final String foundVia;

  /// Where it was sent from (`app`); '' sends none, which keeps the
  /// request on the estimate flow instead of pricing it from the list.
  final String channel;

  /// A bring-in to a business with no hours: no day or time is sent, the
  /// business arranges the hand-over (docs/ONE_DOOR.md section 9).
  final bool arrangeHandover;

  /// A bring-in's 2-hour window on [plannedDate].
  final RequestTimeWindow? plannedWindow;
}

/// Whether a bring-in to [option] is arranged by the business: no day or
/// time to pick. Mirrors `arrangesHandover` on the website.
bool arrangesHandover(RequestOption? option, String handoff) =>
    option != null &&
    option.handoffToArrange &&
    handoff == requestHandoffBringIn;

final _e164 = RegExp(r'^\+[1-9]\d{7,14}$');
bool isRequestPhone(String value) => _e164.hasMatch(value.trim());

final _idempotencyKey = RegExp(r'^[A-Za-z0-9_-]{8,80}$');

/// A fresh key for one press of Send: the same key sent again within ten
/// minutes returns the first request instead of a second one.
String newRequestIdempotencyKey([Random? random]) {
  const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  final r = random ?? Random.secure();
  return 'app_${List.generate(24, (_) => alphabet[r.nextInt(alphabet.length)]).join()}';
}

/// The checks `submitPackageRequest` makes, in its codes, against the option
/// the customer picked. [today] is today in the business's zone.
List<String> validateRequestDraft(
  RequestDraft draft, {
  required RequestOption option,
  required DateTime today,
  bool requireWindow = false,

  /// An ask to several businesses: the day and time come after the customer
  /// chooses one (docs/ASK_BUSINESSES.md §2), so they are not checked here.
  bool skipWhen = false,
}) {
  final reasons = <String>[];
  void add(String code) {
    if (!reasons.contains(code)) reasons.add(code);
  }

  final todayDay = DateTime(today.year, today.month, today.day);
  final lastDay = requestLastPlannedDay(todayDay);
  bool inWindow(DateTime d) => !d.isBefore(todayDay) && !d.isAfter(lastDay);

  if (skipWhen) {
    if (draft.handoff == requestHandoffBringIn) {
      if (!option.bringInAvailable) add('location_invalid');
    } else if (draft.handoff == requestHandoffCollect) {
      if (draft.pickupAddress.trim().isEmpty) add('pickup_address_required');
      if (draft.pickupAddress.trim().length > requestMaxAddress) {
        add('text_too_long');
      }
    } else {
      add('handoff_invalid');
    }
  } else if (arrangesHandover(option, draft.handoff)) {
    // No day or time: the business arranges it (a location is all it needs).
    if (option.locations.where((l) => l.id == draft.locationId).isEmpty) {
      add('location_invalid');
    }
  } else if (draft.handoff == requestHandoffBringIn) {
    final location = option.locations
        .where((l) => l.id == draft.locationId)
        .firstOrNull;
    if (!option.bringInAvailable || location == null) {
      add('location_invalid');
    }
    final day = requestDayFromKey(draft.plannedDate);
    if (day == null || !inWindow(day)) {
      add('planned_date_invalid');
    } else if (location?.hours != null && !location!.hours!.forDate(day).open) {
      add('planned_day_closed');
    } else {
      final window = draft.plannedWindow;
      if (window == null) {
        if (requireWindow) add('window_invalid');
      } else if (!requestWindowFits(
        window.from,
        window.to,
        location?.hours?.forDate(day),
      )) {
        add('window_invalid');
      }
    }
  } else if (draft.handoff == requestHandoffCollect) {
    if (draft.pickupAddress.trim().isEmpty) add('pickup_address_required');
    if (draft.pickupAddress.trim().length > requestMaxAddress) {
      add('text_too_long');
    }
    final day = requestDayFromKey(draft.pickupDate);
    if (day == null || !inWindow(day)) add('pickup_date_invalid');
    if (!requestPickupWindows.contains(draft.pickupWindow) &&
        requestPickupRange(draft.pickupWindow) == null) {
      add('pickup_window_invalid');
    }
    if (draft.pickupNote.trim().length > requestMaxNote) add('text_too_long');
  } else {
    add('handoff_invalid');
  }

  if (draft.senderName.trim().isEmpty) add('sender_name_required');
  if (draft.senderName.trim().length > requestMaxName) add('text_too_long');
  if (!isRequestPhone(draft.senderPhone)) add('sender_phone_invalid');
  if (draft.receiverName.trim().isEmpty) add('receiver_name_required');
  if (draft.receiverName.trim().length > requestMaxName) add('text_too_long');
  if (!isRequestPhone(draft.receiverPhone)) add('receiver_phone_invalid');

  if (draft.pieces.isEmpty) add('pieces_required');
  if (draft.pieces.length > requestMaxPieces) add('too_many_pieces');
  if (draft.shipMode.isNotEmpty && !priceModes.contains(draft.shipMode)) {
    add('ship_mode_invalid');
  } else if (draft.shipMode == 'air' && !option.shipsByAir) {
    add('air_unavailable');
  }
  if (draft.channel.isNotEmpty && !requestChannels.contains(draft.channel)) {
    add('channel_invalid');
  }
  final cars = [
    for (final piece in draft.pieces)
      if (piece.kind == requestPieceCar) piece.car ?? const BasketCar(),
  ];
  if (cars.isNotEmpty) {
    // A car to a business that does not take cars is refused, never dropped.
    if (!option.takesCars) add('car_not_offered');
    carsProblems(cars).forEach(add);
  }
  for (final piece in draft.pieces) {
    if (!requestPieceKinds.contains(piece.kind)) add('piece_kind_invalid');
    final description = piece.description.trim();
    if (piece.kind == requestPieceCar) {
      // Checked above (carsProblems): a car has no description or weight,
      // and its photo is its own rule.
      continue;
    }
    if (piece.isBox) {
      final quantity = piece.quantity ?? 0;
      if (quantity < 1 || quantity > requestMaxQuantity) {
        add('quantity_invalid');
      }
      final dims = piece.dimsIn;
      if (dims != null &&
          !(_inchesOk(dims.l) && _inchesOk(dims.w) && _inchesOk(dims.h))) {
        add('dims_invalid');
      } else if (dims == null && !boxSizeIds.contains(piece.boxSize)) {
        add('box_size_invalid');
      }
      if (piece.photoPaths.length > requestMaxPhotosPerBox) {
        add('too_many_photos');
      }
    } else if (piece.isItem) {
      final quantity = piece.quantity ?? 0;
      if (quantity < 1 || quantity > requestMaxQuantity) {
        add('quantity_invalid');
      }
    } else if (piece.categoryId.isNotEmpty || piece.weightLb != null) {
      final weight = piece.weightLb;
      if (priceCategoryOf(piece.categoryId) == null) add('category_invalid');
      final kilos = piece.weightUnit == 'kg';
      if (weight == null ||
          !(weight >= 0.1 &&
              weight <= (kilos ? requestMaxWeightKg : requestMaxWeightLb))) {
        add(kilos ? 'weight_kg_invalid' : 'weight_invalid');
      }
    } else if (piece.inside != null) {
      // Air: the pictures say what it is; the server checks them
      // (docs/PACKAGE_INSIDE.md) and writes the words.
    } else if (piece.kind != requestPieceBarrel && description.isEmpty) {
      add('piece_description_required');
    }
    if (description.length > requestMaxDescription) add('text_too_long');
    if (piece.photoPaths.length > requestMaxPhotosPerPiece) {
      add('too_many_photos');
    }
  }
  if (draft.language != 'en' && draft.language != 'fr') {
    add('language_invalid');
  }
  if (!_idempotencyKey.hasMatch(draft.idempotencyKey)) {
    add('idempotency_key_invalid');
  }
  return reasons;
}

bool _inchesOk(double side) => side.isFinite && side >= 1 && side <= 120;

/// Which piece fields a reason code points at, for the form to flag them.
bool pieceNeedsDescription(RequestPieceDraft piece) =>
    !piece.fromList &&
    piece.inside == null &&
    piece.kind != requestPieceBarrel &&
    piece.description.trim().isEmpty;

/// The `submitPackageRequest` body (§8.5). Only the handoff's own fields are
/// sent: a pickup address never rides along with a drop-off.
Map<String, Object?> submitRequestPayload(
  RequestDraft draft, {
  bool photoLater = false,
  bool barrelPriceUnseen = false,
}) {
  final bring = draft.handoff == requestHandoffBringIn;
  final note = draft.pickupNote.trim();
  final window = draft.plannedWindow;
  return {
    'businessId': draft.businessId,
    'destinationCountryId': draft.destinationCountryId,
    'handoff': draft.handoff,
    if (draft.shipMode.isNotEmpty) 'shipMode': draft.shipMode,
    if (draft.channel.isNotEmpty) 'channel': draft.channel,
    if (draft.channel.isNotEmpty) 'foundVia': draft.foundVia,
    if (draft.neededBy != null) 'neededBy': draft.neededBy!.toJson(),
    if (bring) 'locationId': draft.locationId,
    if (bring && !draft.arrangeHandover) 'plannedDate': draft.plannedDate,
    if (bring && !draft.arrangeHandover && window != null)
      'plannedWindow': {'from': window.from, 'to': window.to},
    if (!bring)
      'pickup': {
        'address': draft.pickupAddress.trim(),
        'date': draft.pickupDate,
        'window': draft.pickupWindow,
        if (note.isNotEmpty) 'note': note,
      },
    'sender': {
      'name': draft.senderName.trim(),
      'phoneE164': draft.senderPhone.trim(),
    },
    'receiver': {
      'name': draft.receiverName.trim(),
      'phoneE164': draft.receiverPhone.trim(),
    },
    'pieces': [for (final p in draft.pieces) requestPiecePayload(p)],
    'language': draft.language,
    'idempotencyKey': draft.idempotencyKey,
    // "Send now, add the photo later": the server stores a customer-sourced
    // photoAsk for the pieces that need one.
    if (photoLater) 'photoLater': true,
    // This app can show a barrel price after Send and have it accepted
    // (docs/HIDE_BARREL_PRICES.md); and, when this form never showed it, the
    // server sends it as a price to accept instead of booking it.
    'hidesBarrelPrice': true,
    if (barrelPriceUnseen) 'barrelPriceUnseen': true,
  };
}

/// What the form tells `listPackageRequestOptions` it can do: show a hidden
/// barrel price after Send, and ask every company without naming one. The
/// server alone decides whether anything is hidden.
const requestOptionsAbilities = <String, Object?>{
  'hidesBarrelPrice': true,
  'hidesBusinessNames': true,
};

/// One piece as `submitPackageRequest` takes it (docs/PACKAGE_PRICE_LIST.md
/// §4): `{priceItemId, quantity}`, `{categoryId, weightLb, weightUnit,
/// sizePreset}`,
/// `{kind: "barrel"}`, `{kind: "box", boxSize, dimsIn?, quantity,
/// photoPaths?}`, or `{kind, description, photoPaths}`.
Map<String, Object?> requestPiecePayload(RequestPieceDraft p) {
  if (p.kind == requestPieceCar) {
    return carPiecePayload(p.car ?? const BasketCar());
  }
  if (p.isBox) {
    return {
      'kind': requestPieceBox,
      if (p.boxSize.isNotEmpty) 'boxSize': p.boxSize,
      if (p.dimsIn != null) 'dimsIn': p.dimsIn!.toMap(),
      'quantity': p.quantity,
      if (p.photoPaths.isNotEmpty) 'photoPaths': p.photoPaths,
    };
  }
  if (p.isItem) {
    return {
      'priceItemId': p.priceItemId,
      'quantity': p.quantity,
      if (p.label.trim().isNotEmpty) 'label': p.label.trim(),
    };
  }
  if (p.isByWeight) {
    return {
      'categoryId': p.categoryId,
      'weightLb': p.weightLb,
      'weightUnit': p.weightUnit,
      if (p.sizePreset.isNotEmpty) 'sizePreset': p.sizePreset,
    };
  }
  return {
    'kind': p.kind,
    if (p.description.trim().isNotEmpty) 'description': p.description.trim(),
    if (p.photoPaths.isNotEmpty) 'photoPaths': p.photoPaths,
    if (p.inside != null) 'inside': p.inside,
  };
}

class RequestSubmitted {
  const RequestSubmitted({
    required this.requestId,
    required this.code,
    required this.token,
    required this.status,
    this.totalCents,
    this.replayed = false,
  });

  factory RequestSubmitted.fromResponse(Object? data) {
    final m = _map(data);
    return RequestSubmitted(
      requestId: _text(m['requestId']),
      code: _text(m['code']),
      token: _text(m['token']),
      status: _text(m['status']),
      totalCents: _intOrNull(m['totalCents']),
      replayed: _bool(m['replayed']),
    );
  }

  final String requestId;
  final String code;
  final String token;
  final String status;
  final int? totalCents;
  final bool replayed;
}

// ---------------------------------------------------------------------------
// Pieces in words.
// ---------------------------------------------------------------------------

class PieceCounts {
  const PieceCounts({
    this.barrels = 0,
    this.boxes = 0,
    this.others = 0,
    this.cars = 0,
  });

  final int barrels;
  final int boxes;
  final int others;
  final int cars;

  int get total => barrels + boxes + others + cars;
}

PieceCounts countPieceKinds(Iterable<String> kinds) {
  var barrels = 0, boxes = 0, others = 0, cars = 0;
  for (final kind in kinds) {
    switch (kind) {
      case requestPieceBarrel:
        barrels++;
      case requestPieceBox:
        boxes++;
      case requestPieceCar:
        cars++;
      default:
        others++;
    }
  }
  return PieceCounts(
    barrels: barrels,
    boxes: boxes,
    others: others,
    cars: cars,
  );
}

PieceCounts countRequestPieces(PackageRequest request) =>
    countPieceKinds(request.pieces.map((p) => p.kind));

// ---------------------------------------------------------------------------
// Where a request stands.
// ---------------------------------------------------------------------------

/// The customer's page states (§8.5 "Page states").
enum CustomerRequestState {
  waitingForEstimate,
  awaitingConfirmation,
  confirmed,
  received,
  declined,
  cancelled,
  customerDeclined,
  expired,
}

CustomerRequestState customerStateOf(PackageRequest request) =>
    switch (request.status) {
      requestStatusEstimateSent => CustomerRequestState.awaitingConfirmation,
      requestStatusConfirmed => CustomerRequestState.confirmed,
      requestStatusReceived => CustomerRequestState.received,
      requestStatusDeclined => CustomerRequestState.declined,
      requestStatusCancelled => CustomerRequestState.cancelled,
      requestStatusCustomerDeclined => CustomerRequestState.customerDeclined,
      requestStatusExpired => CustomerRequestState.expired,
      // `new`, and anything newer than this app: nothing to act on yet.
      _ => CustomerRequestState.waitingForEstimate,
    };

/// Whether the customer can say yes or no now.
bool customerCanAnswer(PackageRequest request) =>
    request.status == requestStatusEstimateSent && request.estimate != null;

/// Whether the customer can still say "No thanks" (any open request but a
/// card-paid one, which is cancelled through its card order instead).
bool customerCanDecline(PackageRequest request) =>
    request.isOpen &&
    !request.isCardOrder &&
    request.status != requestStatusConfirmed;

/// The business's lists: the Requests tab's two chips and the Waiting
/// list's Expected section.
enum BusinessRequestStage {
  needsEstimate,
  waitingForCustomer,
  expected,
  closed,
}

/// A price is out but the customer asked for a better one and the business
/// has not answered (docs/ASK_DISCOUNT.md): it needs the business again.
bool requestHasWaitingBargain(PackageRequest request) =>
    request.status == requestStatusEstimateSent &&
    bargainNeedsAnswer(request.bargain.bargain);

BusinessRequestStage businessStageOf(PackageRequest request) =>
    switch (request.status) {
      requestStatusNew => BusinessRequestStage.needsEstimate,
      requestStatusEstimateSent when requestHasWaitingBargain(request) =>
        BusinessRequestStage.needsEstimate,
      requestStatusEstimateSent => BusinessRequestStage.waitingForCustomer,
      requestStatusConfirmed => BusinessRequestStage.expected,
      _ => BusinessRequestStage.closed,
    };

/// Newest first; a request with no time yet (just written) on top.
List<PackageRequest> sortRequestsNewestFirst(Iterable<PackageRequest> list) {
  final out = list.toList();
  out.sort((a, b) {
    final at = a.createdAt, bt = b.createdAt;
    if (at == null && bt == null) return a.id.compareTo(b.id);
    if (at == null) return -1;
    if (bt == null) return 1;
    return bt.compareTo(at);
  });
  return out;
}

List<PackageRequest> requestsInStage(
  Iterable<PackageRequest> list,
  BusinessRequestStage stage,
) => sortRequestsNewestFirst(list.where((r) => businessStageOf(r) == stage));

/// Expected requests read soonest first: the one due today on top.
List<PackageRequest> expectedRequests(Iterable<PackageRequest> list) {
  final out = list
      .where((r) => businessStageOf(r) == BusinessRequestStage.expected)
      .toList();
  out.sort((a, b) {
    final ad = a.handoffDay, bd = b.handoffDay;
    if (ad.isEmpty != bd.isEmpty) return ad.isEmpty ? 1 : -1;
    final byDay = ad.compareTo(bd);
    return byDay != 0 ? byDay : a.id.compareTo(b.id);
  });
  return out;
}

// ---------------------------------------------------------------------------
// The estimate lock.
// ---------------------------------------------------------------------------

enum LockHolder {
  /// No one is writing the estimate.
  nobody,

  /// This person holds it.
  me,

  /// Someone else is writing it now: read only.
  someoneElse,

  /// Someone else held it and let it lapse: it may be taken over.
  lapsed,
}

LockHolder lockHolderOf(
  RequestLock? lock, {
  required String myUid,
  required int nowMs,
}) {
  if (lock == null) return LockHolder.nobody;
  if (lock.uid == myUid) {
    return lock.isLive(nowMs) ? LockHolder.me : LockHolder.nobody;
  }
  return lock.isLive(nowMs) ? LockHolder.someoneElse : LockHolder.lapsed;
}

// ---------------------------------------------------------------------------
// The estimate editor.
// ---------------------------------------------------------------------------

/// A typed price in cents ("45", "45.5", "45,50"), or null when it cannot
/// be read: the reader every price field of the editor uses.
int? readRequestCents(String text) => _readCents(text);

/// "120" or "120.50" for a price field, from cents.
String requestCentsToInput(int cents) =>
    cents % 100 == 0 ? '${cents ~/ 100}' : (cents / 100).toStringAsFixed(2);

/// Where each piece's price field starts: the latest estimate's price, else
/// the business's barrel price the server prefilled, else empty.
Map<String, String> estimatePrefill(PackageRequest request) => {
  for (final piece in request.pieces)
    piece.id: switch (request.priceOf(piece)) {
      final int cents => requestCentsToInput(cents),
      null => '',
    },
};

/// The parts of the request form, top to bottom.
enum RequestFormSection { items, handoff, when, people }

const _sectionOfReason = <String, RequestFormSection>{
  'pieces_required': RequestFormSection.items,
  'too_many_pieces': RequestFormSection.items,
  'piece_kind_invalid': RequestFormSection.items,
  'piece_description_required': RequestFormSection.items,
  'inside_invalid': RequestFormSection.items,
  'inside_empty': RequestFormSection.items,
  'inside_quantity_invalid': RequestFormSection.items,
  'inside_paid_required': RequestFormSection.items,
  'inside_paid_invalid': RequestFormSection.items,
  'inside_condition_required': RequestFormSection.items,
  'inside_condition_invalid': RequestFormSection.items,
  'inside_model_required': RequestFormSection.items,
  'inside_other_required': RequestFormSection.items,
  'quantity_invalid': RequestFormSection.items,
  'category_invalid': RequestFormSection.items,
  'weight_invalid': RequestFormSection.items,
  'weight_kg_invalid': RequestFormSection.items,
  'box_size_invalid': RequestFormSection.items,
  'dims_invalid': RequestFormSection.items,
  'size_invalid': RequestFormSection.items,
  'car_invalid': RequestFormSection.items,
  'car_vin_invalid': RequestFormSection.items,
  'car_photo_required': RequestFormSection.items,
  'car_not_offered': RequestFormSection.items,
  'too_many_cars': RequestFormSection.items,
  'ship_mode_invalid': RequestFormSection.items,
  'air_unavailable': RequestFormSection.items,
  'handoff_invalid': RequestFormSection.handoff,
  'pickup_address_required': RequestFormSection.handoff,
  'location_invalid': RequestFormSection.when,
  'planned_date_invalid': RequestFormSection.when,
  'planned_day_closed': RequestFormSection.when,
  'window_invalid': RequestFormSection.when,
  'pickup_date_invalid': RequestFormSection.when,
  'pickup_window_invalid': RequestFormSection.when,
  'sender_name_required': RequestFormSection.people,
  'sender_phone_invalid': RequestFormSection.people,
  'receiver_name_required': RequestFormSection.people,
  'receiver_phone_invalid': RequestFormSection.people,
  'text_too_long': RequestFormSection.people,
};

/// The highest part of the form that holds one of [reasons], or null when
/// none of them belongs to a part (a general refusal): where a refused Send
/// scrolls to.
RequestFormSection? firstProblemSection(Iterable<String> reasons) {
  RequestFormSection? first;
  for (final reason in reasons) {
    final section = _sectionOfReason[reason];
    if (section != null && (first == null || section.index < first.index)) {
      first = section;
    }
  }
  return first;
}

/// What a piece costs as far as the customer's page knows, from the price
/// snapshot the server sends (the website's `listPriceCents`): an item or
/// box is its unit price times the quantity, a per-pound piece its rate
/// times the weight, a barrel its price. The public view carries no
/// `estimateCents`, so this is how a piece priced from the list shows its
/// price while the request waits for the business to price the rest. Null
/// for a piece nobody priced (a car, a piece to quote).
int? requestPieceKnownCents(RequestPiece piece) {
  final price = piece.price;
  if (price != null) {
    int? whole(Object? v) =>
        v is num && v.isFinite && v >= 0 ? v.round() : null;
    final unit = whole(price['unitCents']);
    final quantity = price['quantity'] is num && (price['quantity'] as num) > 0
        ? (price['quantity'] as num).round()
        : 1;
    switch (price['source']) {
      case 'item' || 'box_size':
        if (unit != null) return unit * quantity;
      case 'per_lb':
        final rate = whole(price['perLbCents']);
        final weight = price['weightLb'];
        if (rate != null && weight is num && weight > 0) {
          return (rate * weight).round();
        }
      case 'barrel':
        if (unit != null) return unit;
    }
  }
  final kept = piece.listCents ?? piece.estimateCents;
  return kept != null && kept >= 0 ? kept : null;
}

/// A piece's list price (the server's `listCentsOf`,
/// functions/estimate_display.js): the kept `listCents`, else the first
/// automatic estimate's, else the prefilled price while no person priced it.
int? requestListCents(PackageRequest request, RequestPiece piece) {
  final kept = piece.listCents;
  if (kept != null && kept >= 0) return kept;
  final versions = [...request.estimateHistory, ?request.estimate];
  for (final e in versions) {
    if (!e.auto) continue;
    final cents = e.pieceCents[piece.id];
    if (cents != null && cents >= 0) return cents;
  }
  final priced = versions.any((e) => !e.auto);
  final prefilled = piece.estimateCents;
  if (!priced && prefilled != null && prefilled >= 0) return prefilled;
  return null;
}

/// The discount the customer will see for what is typed (the server's
/// estimateSavings): the normal items total and the saving, or null when
/// there is none.
({int normalCents, int itemsCents, int savedCents})? estimateDiscountPreview(
  PackageRequest request,
  EstimateCheck check,
) {
  int? normalOf(RequestPiece piece) =>
      requestListCents(request, piece) ?? check.normalCents[piece.id];
  if (check.oneTotal) {
    final items = check.itemsCents;
    if (items == null || request.pieces.isEmpty) return null;
    var normal = 0;
    for (final piece in request.pieces) {
      final n = normalOf(piece);
      if (n == null) return null;
      normal += n;
    }
    return normal > items
        ? (normalCents: normal, itemsCents: items, savedCents: normal - items)
        : null;
  }
  var items = 0;
  var saved = 0;
  for (final piece in request.pieces) {
    final cents = check.pieceCents[piece.id];
    if (cents == null) return null;
    items += cents;
    final n = normalOf(piece);
    if (n != null && n > cents) saved += n - cents;
  }
  return saved > 0
      ? (normalCents: items + saved, itemsCents: items, savedCents: saved)
      : null;
}

/// Typed dollars to cents through the app's one money reader.
int? _readCents(String text) => parseMoneyCents(text);

/// The estimate as typed: every piece's cents, the fee, and what is wrong.
// ---------------------------------------------------------------------------
// docs/REQUEST_FIXES.md: a question about one item, a refused line, a raise.
// ---------------------------------------------------------------------------

/// The ready questions of "Ask about this item", in the server's order.
const requestQuestionAsks = <String>['what', 'photo', 'count', 'size'];

/// Why a price went up, in the server's words.
const requestRaiseReasons = <String>['more_items', 'bigger', 'typo', 'other'];

/// The longest "say why".
const requestRaiseTextMax = 120;

/// The reason sent with a higher price.
class EstimateRaise {
  const EstimateRaise({required this.reason, this.text = ''});

  final String reason;
  final String text;
}

/// Whether sending [newTotalCents] is a raise that needs a reason: above
/// the last total a person sent, unless it is higher only because a line
/// refused before is taken now. Mirrors the server's `raiseDecision`.
bool estimateIsRaise({
  required PackageRequest request,
  required int newTotalCents,
  Set<String> declinedIds = const {},
}) {
  final last = request.estimate;
  if (last == null || last.totalCents <= 0) return false;
  if (newTotalCents <= last.totalCents) return false;
  final takenBack = last.declinedIds.any((id) => !declinedIds.contains(id));
  return !takenBack;
}

/// Null when the reason can be sent; else the server's code.
String? estimateRaiseProblem(EstimateRaise? raise) {
  if (raise == null || raise.reason.isEmpty) return 'raise_reason_required';
  if (!requestRaiseReasons.contains(raise.reason)) {
    return 'raise_reason_invalid';
  }
  final words = raise.text.trim();
  if (words.length > requestRaiseTextMax) return 'raise_reason_invalid';
  if (raise.reason == 'other' && words.isEmpty) return 'raise_reason_required';
  return null;
}

/// A line may be refused when the request has several lines and the
/// customer has not agreed yet (`decline_after_agreed`).
bool requestMayDeclineLines(PackageRequest request) =>
    request.pieces.length > 1 && request.status != requestStatusConfirmed;

/// The questions asked about [pieceId], oldest first.
List<RequestAskQuestion> requestQuestionsAbout(
  PackageRequest request,
  String pieceId,
) => [
  for (final q in request.ask?.questions ?? const <RequestAskQuestion>[])
    if (q.pieceId == pieceId) q,
];

/// "Ask about this item" shows on an open ask, under the limit, while no
/// question about that item waits for its answer (`ask_question_open`).
bool requestMayAskAbout(
  PackageRequest request,
  String pieceId, {
  required int limit,
}) {
  final ask = request.ask;
  if (ask == null || !ask.isOpen) return false;
  if (ask.questions.length >= limit) return false;
  return !requestQuestionsAbout(request, pieceId).any((q) => !q.answered);
}

/// The `sendPackageEstimate` body of a question about one item.
Map<String, Object?> itemQuestionPayload({
  required String businessId,
  required String requestId,
  required String pieceId,
  required Iterable<String> asks,
  String text = '',
}) => {
  'businessId': businessId,
  'requestId': requestId,
  'action': 'question',
  'pieceId': pieceId,
  'asks': [
    for (final a in requestQuestionAsks)
      if (asks.contains(a)) a,
  ],
  if (text.trim().isNotEmpty) 'text': text.trim(),
};

class EstimateCheck {
  const EstimateCheck({
    required this.pieceCents,
    required this.missing,
    required this.invalid,
    required this.pickupFeeCents,
    required this.pickupFeeInvalid,
    required this.noteTooLong,
    this.scheduleInvalid = false,
    this.freeIds = const {},
    this.zero = const {},
    this.normalCents = const {},
    this.normalBelow = const {},
    this.oneTotal = false,
    this.itemsCents,
    this.totalMissing = false,
    this.declinedIds = const {},
    this.allDeclined = false,
    this.perKgIds = const {},
  });

  final Map<String, int> pieceCents;

  /// The pieces a price per kg covers (docs/PRICE_PER_KG.md): no price of
  /// their own here, and left out of `pieces` when sending.
  final Set<String> perKgIds;
  final Set<String> missing;
  final Set<String> invalid;

  /// Lines the business cannot take (docs/REQUEST_FIXES.md §3): no price,
  /// sent as `{id, declined: true}`.
  final Set<String> declinedIds;

  /// Every line is refused: the server's `estimate_all_declined` ("Not for
  /// us" is the way to refuse a whole request).
  final bool allDeclined;

  /// docs/PRICE_CLARITY.md: lines given away ("Free", sent as $0).
  final Set<String> freeIds;

  /// Lines typed as $0 without Free: the server's `piece_price_required`.
  final Set<String> zero;

  /// A quoted line's "Normal price", by piece id.
  final Map<String, int> normalCents;

  /// Lines whose normal price is below the price: `normal_price_below`.
  final Set<String> normalBelow;

  /// One price for everything: [itemsCents] is that price, shared equally
  /// by the server; the line prices are not sent.
  final bool oneTotal;
  final int? itemsCents;

  /// One price for everything with no price: `total_required`.
  final bool totalMissing;
  final int? pickupFeeCents;
  final bool pickupFeeInvalid;
  final bool noteTooLong;

  /// The pickup day/window the business set fails the server's
  /// `pickup_schedule_invalid` ([estimateScheduleProblem]).
  final bool scheduleInvalid;

  int get totalCents =>
      (oneTotal
          ? (itemsCents ?? 0)
          : pieceCents.values.fold(0, (a, b) => a + b)) +
      (pickupFeeCents ?? 0);

  /// The server's codes for what is wrong, in its order.
  List<String> get reasons => [
    if (allDeclined) 'estimate_all_declined',
    if (missing.isNotEmpty) 'estimate_piece_missing',
    if (invalid.isNotEmpty) 'amount_invalid',
    if (zero.isNotEmpty) 'piece_price_required',
    if (totalMissing) 'total_required',
    if (normalBelow.isNotEmpty) 'normal_price_below',
    if (pickupFeeInvalid) 'pickup_fee_invalid',
    if (scheduleInvalid) 'pickup_schedule_invalid',
    if (noteTooLong) 'text_too_long',
  ];

  bool get ok => reasons.isEmpty;
}

/// The server's `pickup_schedule_invalid` rule (functions
/// package_requests.js `cleanEstimateInput`), checked before sending, the
/// same as the console's `estimateScheduleProblem`: no day sends no
/// schedule; a day must be today .. +60 days, with a window.
bool estimateScheduleInvalid({
  required String date,
  required String window,
  required DateTime now,
  String timeZone = requestDefaultTimeZone,
}) {
  if (date.trim().isEmpty) return false;
  final day = requestDayFromKey(date);
  if (day == null) return true;
  final today = requestToday(now, timeZone: timeZone);
  if (day.isBefore(today) || day.isAfter(requestLastPlannedDay(today))) {
    return true;
  }
  return !requestPickupWindows.contains(window);
}

EstimateCheck checkEstimate({
  required PackageRequest request,
  required Map<String, String> inputs,
  String pickupFee = '',
  String note = '',
  String scheduleDate = '',
  String scheduleWindow = '',
  DateTime? now,
  Set<String> freeIds = const {},
  Map<String, String> normalInputs = const {},
  bool oneTotal = false,
  String totalInput = '',
  Set<String> declinedIds = const {},
  Set<String> perKgIds = const {},
}) {
  // The server's cleanEstimateInput rules (docs/PRICE_CLARITY.md), checked
  // before sending. A price per kg is one price for its pieces: one price
  // for everything does not go with it.
  final one = oneTotal && perKgIds.isEmpty;
  final declined = {
    for (final piece in request.pieces)
      if (declinedIds.contains(piece.id)) piece.id,
  };
  final allDeclined =
      request.pieces.isNotEmpty && declined.length == request.pieces.length;
  final cents = <String, int>{};
  final missing = <String>{};
  final invalid = <String>{};
  final zero = <String>{};
  final free = <String>{};
  final normals = <String, int>{};
  final normalBelow = <String>{};
  for (final piece in request.pieces) {
    // A refused line has no price to check; the price per kg prices its own.
    if (declined.contains(piece.id)) continue;
    if (perKgIds.contains(piece.id)) continue;
    final normalText = (normalInputs[piece.id] ?? '').trim();
    if (normalText.isNotEmpty) {
      final normal = _readCents(normalText);
      if (normal == null || normal < 1 || normal > requestMaxCents) {
        // Its own key: the error shows under the normal price field.
        invalid.add('normal:${piece.id}');
        continue;
      }
      normals[piece.id] = normal;
    }
    if (one) continue;
    if (freeIds.contains(piece.id)) {
      free.add(piece.id);
      cents[piece.id] = 0;
      continue;
    }
    final text = (inputs[piece.id] ?? '').trim();
    if (text.isEmpty) {
      missing.add(piece.id);
      continue;
    }
    final value = _readCents(text);
    if (value == null || value < 0 || value > requestMaxCents) {
      invalid.add(piece.id);
      continue;
    }
    if (value == 0) {
      zero.add(piece.id);
      continue;
    }
    cents[piece.id] = value;
    final normal = normals[piece.id];
    if (normal != null &&
        requestListCents(request, piece) == null &&
        normal < value) {
      normalBelow.add(piece.id);
    }
  }
  int? items;
  var totalMissing = false;
  if (one && !allDeclined) {
    final text = totalInput.trim();
    final value = text.isEmpty ? null : _readCents(text);
    if (text.isNotEmpty && value == null) {
      invalid.add('total');
    } else if (value == null || value < 1 || value > requestMaxCents) {
      totalMissing = true;
    } else {
      items = value;
    }
  }
  int? fee;
  var feeInvalid = false;
  if (request.isCollect && pickupFee.trim().isNotEmpty) {
    fee = _readCents(pickupFee);
    if (fee == null || fee < 0 || fee > requestMaxCents) {
      feeInvalid = true;
      fee = null;
    }
  }
  return EstimateCheck(
    pieceCents: cents,
    missing: missing,
    invalid: invalid,
    freeIds: free,
    zero: zero,
    normalCents: normals,
    normalBelow: normalBelow,
    oneTotal: one,
    itemsCents: items,
    totalMissing: totalMissing,
    declinedIds: declined,
    allDeclined: allDeclined,
    perKgIds: {
      for (final id in perKgIds)
        if (!declined.contains(id)) id,
    },
    pickupFeeCents: fee,
    pickupFeeInvalid: feeInvalid,
    noteTooLong: note.trim().length > requestMaxNote,
    scheduleInvalid:
        request.isCollect &&
        estimateScheduleInvalid(
          date: scheduleDate,
          window: scheduleWindow,
          now: now ?? DateTime.now(),
          timeZone: request.timeZone,
        ),
  );
}

/// The `sendPackageEstimate` body.
Map<String, Object?> sendEstimatePayload({
  required String businessId,
  required PackageRequest request,
  required int baseVersion,
  required EstimateCheck check,
  String note = '',
  RequestSchedule? pickupSchedule,
  bool forAll = false,
  EstimateRaise? raise,
  Map<String, Object?>? perKg,
  Transit? transit,
  CanMeet? canMeet,
}) => {
  'businessId': businessId,
  'requestId': request.id,
  'baseVersion': baseVersion,
  'pieces': [
    // Pieces priced by `perKg` are left out (the server skips them; the
    // website leaves them out too).
    for (final piece in request.pieces)
      if (perKg == null || !check.perKgIds.contains(piece.id))
        if (check.declinedIds.contains(piece.id))
          {'id': piece.id, 'declined': true}
        else
          {
            'id': piece.id,
            'cents': check.oneTotal ? 0 : (check.pieceCents[piece.id] ?? 0),
            if (!check.oneTotal && check.freeIds.contains(piece.id))
              'free': true,
            if (check.normalCents[piece.id] case final int normal)
              'normalCents': normal,
          },
  ],
  // docs/REQUEST_FIXES.md §2: a higher price says why.
  if (raise != null)
    'raise': {
      'reason': raise.reason,
      if (raise.text.trim().isNotEmpty) 'text': raise.text.trim(),
    },
  // docs/ARRIVE_BY.md: "Arrives in about" and, when the customer gave a
  // day, whether it can arrive by then. Old servers read neither.
  if (transit != null) 'transit': transit.toJson(),
  if (transit != null && canMeet != null) 'canMeet': canMeet.wire,
  if (check.oneTotal) 'oneTotal': true,
  if (check.oneTotal) 'itemsCents': check.itemsCents,
  // docs/PRICE_PER_KG.md: the price per kg and each device's price.
  'perKg': ?perKg,
  // The server keeps it only when the customer is shown a saving.
  if (forAll) 'forAll': true,
  if (request.isCollect && check.pickupFeeCents != null)
    'pickupFeeCents': check.pickupFeeCents,
  if (request.isCollect && pickupSchedule != null)
    'pickupSchedule': pickupSchedule.toMap(),
  if (note.trim().isNotEmpty) 'note': note.trim(),
};

class EstimateSent {
  const EstimateSent({
    required this.version,
    required this.status,
    required this.totalCents,
    this.reconfirmRequired = false,
    this.priceDropped = false,
    this.bestPriceAsk,
  });

  factory EstimateSent.fromResponse(Object? data) {
    final m = _map(data);
    return EstimateSent(
      version: _int(m['version']),
      status: _text(m['status']),
      totalCents: _int(m['totalCents']),
      reconfirmRequired: _bool(m['reconfirmRequired']),
      priceDropped: _bool(m['priceDropped']),
      bestPriceAsk: BestPriceAsk.fromMap(m['bestPriceAsk']),
    );
  }

  /// A first price on a "ready" request Laawol handles: asked at once.
  final BestPriceAsk? bestPriceAsk;

  final int version;
  final String status;
  final int totalCents;
  final bool reconfirmRequired;
  final bool priceDropped;
}

// ---------------------------------------------------------------------------
// Received.
// ---------------------------------------------------------------------------

/// What each request piece is priced at when the Received sheet opens: the
/// estimate's price, else the piece's own `estimateCents`. The pickup fee is
/// NOT in here: it is the line's own amount beside the pieces
/// ([receivePrefillPickupFeeCents]; owner decision 2026-10-18), so the bill
/// reads "Barrel $90 · Box $40 · Pickup fee $20 · Total $150". Mirrors
/// `receivePrefillCents` in functions/request_receive.js and the console's
/// package-requests.ts.
///
/// With [partial] (a requested piece did not come) and a discount "only if
/// they send everything" (docs/DISCOUNT_FOR_EVERYTHING.md), what came opens
/// at the normal price. A price staff typed is never touched by this.
Map<String, int?> receivePrefillCents(
  PackageRequest request, {
  bool partial = false,
}) {
  final stored = request.estimate?.raw;
  final normals = <String, int>{};
  if (partial && discountIsForAll(stored)) {
    final oneTotal = stored?['oneTotal'] == true;
    for (final raw in _list(stored?['pieces'])) {
      final row = _map(raw);
      normals[_text(row['id'])] = normalPriceOfRow(row, oneTotal);
    }
  }
  return {
    for (final piece in request.pieces)
      piece.id: normals[piece.id] ?? request.priceOf(piece),
  };
}

/// What the discount "only if they send everything" is worth, in cents; 0
/// when the price is not for everything.
int requestForAllSavedCents(PackageRequest request) {
  final stored = request.estimate?.raw;
  return discountIsForAll(stored) ? estimateSavings(stored).savedCents : 0;
}

/// Whether the business's estimate form opens with "Only if they send
/// everything" ticked: on, unless the last price was a discount sent without
/// it (the web's `estimateDraftExtras`).
bool estimateForAllDefault(PackageRequest request) {
  final estimate = request.estimate;
  if (estimate == null) return true;
  final sent = estimate.version > 0 && !estimate.auto;
  return !(sent &&
      estimate.raw['forAll'] != true &&
      estimateSavings(estimate.raw).savedCents > 0);
}

/// The customer took items off a list whose discount was for everything
/// (`estimate.listChange`): what the business is shown until it sends a new
/// price. Null when the current price is not that automatic one.
({int savedCents, int fromTotalCents, int totalCents})? requestListChange(
  PackageRequest request,
) {
  final estimate = request.estimate;
  final change = estimate?.raw['listChange'];
  if (estimate == null || change is! Map) return null;
  final m = _map(change);
  return (
    savedCents: _int(m['savedCents']),
    fromTotalCents: _int(m['fromTotalCents']),
    totalCents: estimate.totalCents,
  );
}

/// The pickup fee the Received sheet opens on: the estimate's, for a
/// collected request; a request brought in has none (and no field). Mirrors
/// `receivePrefillPickupFeeCents` in functions/request_receive.js.
int receivePrefillPickupFeeCents(PackageRequest request) =>
    request.isCollect ? lp.pickupFeeOf(request.estimate?.pickupFeeCents) : 0;

/// A request's pieces as phase 1's line pieces, so staff screens say what a
/// request holds the way they say what a line holds (`containerPiecesSummary`)
/// and the Received editor opens on them. [prices] by piece id, else none.
List<lp.LinePiece> requestLinePieces(
  PackageRequest request, [
  Map<String, int?> prices = const {},
]) => [
  for (final piece in request.pieces)
    lp.LinePiece(
      id: piece.id,
      kind: lp.pieceKinds.contains(piece.kind) ? piece.kind : 'other',
      description: piece.description,
      sizeIn: piece.sizeIn == null
          ? null
          : lp.PieceSize(piece.sizeIn!.l, piece.sizeIn!.w, piece.sizeIn!.h),
      priceCents: prices[piece.id],
    ),
];

final _boxCountInWords = RegExp(r'^(\d{1,2}) ×');

/// How many boxes a sized box line of a request stands for ("50 × Large
/// box" is one line): its price block's quantity, else the count its words
/// open with, else 1. Any other piece is 1.
int requestBoxQuantity(RequestPiece piece) {
  if (!piece.isSizedBox) return 1;
  final fromPrice = piece.price?['quantity'];
  if (fromPrice is int && fromPrice >= 1) return fromPrice;
  final match = _boxCountInWords.firstMatch(piece.description);
  final fromWords = match == null ? 1 : int.tryParse(match.group(1)!) ?? 1;
  return fromWords < 1 ? 1 : fromWords;
}

/// What a request holds, for its card and its lists ("50 boxes, Glove"):
/// [requestLinePieces] with each box line counted for the boxes it holds. A
/// card that counted lines said "1 box" for 50 (R-WB2SJ, 2026-12-18: a
/// business priced 50 boxes as one). Only for the summary line: Received
/// and labels keep [requestLinePieces].
List<lp.LinePiece> requestSummaryPieces(PackageRequest request) {
  final byId = {for (final piece in request.pieces) piece.id: piece};
  return [
    for (final line in requestLinePieces(request))
      for (
        var i = 0;
        i < (byId[line.id] == null ? 1 : requestBoxQuantity(byId[line.id]!));
        i++
      )
        line,
  ];
}

/// Where the Received sheet starts, as phase 1's pieces editor takes it: the
/// request's pieces, ids kept, priced by [receivePrefillCents].
///
/// A car is not here: it becomes its own car line, with its own VIN and price
/// ([receiveCarDraftsFrom]).
List<lp.LinePiece> receivePrefillPieces(PackageRequest request) {
  final cars = {
    for (final piece in request.pieces)
      if (piece.isCar) piece.id,
  };
  return [
    for (final piece in requestLinePieces(
      request,
      receivePrefillCents(request),
    ))
      if (!cars.contains(piece.id)) piece,
  ];
}

/// One car of the request at Received: it becomes its own car line, with the
/// VIN and the price staff confirm (docs/ONE_DOOR.md section 5).
class ReceiveCarDraft {
  const ReceiveCarDraft({
    required this.id,
    required this.name,
    this.vin = '',
    this.price = '',
  });

  /// The request piece's id.
  final String id;

  /// "2015 Toyota Camry".
  final String name;

  /// As typed (the customer's VIN prefills).
  final String vin;

  /// Dollars as typed; blank until the car is priced.
  final String price;

  ReceiveCarDraft copyWith({String? vin, String? price}) => ReceiveCarDraft(
    id: id,
    name: name,
    vin: vin ?? this.vin,
    price: price ?? this.price,
  );

  /// The VIN as sent: letters and digits, capitals.
  String get cleanVinText => cleanVin(vin);

  /// The price in cents, null when blank or not money.
  int? get priceCents => _readCents(price);
}

/// The cars of a request as the Received sheet opens on them: the customer's
/// VIN (blank when none) and the car's estimate (blank when none).
List<ReceiveCarDraft> receiveCarDraftsFrom(PackageRequest request) {
  final prices = receivePrefillCents(request);
  return [
    for (final piece in request.pieces)
      if (piece.isCar)
        ReceiveCarDraft(
          id: piece.id,
          name: _carName(piece),
          vin: piece.car?.vin ?? '',
          price: switch (prices[piece.id]) {
            final int cents => requestCentsToInput(cents),
            null => '',
          },
        ),
  ];
}

String _carName(RequestPiece piece) {
  final car = piece.car;
  if (car == null) return piece.description;
  final name = carDescription(
    year: car.year > 0 ? car.year : '',
    make: car.make,
    model: car.model,
  );
  return name.isEmpty ? piece.description : name;
}

/// The shortest and longest VIN a car line takes (the counter's own rule).
const receiveMinVin = 6;
const receiveMaxVin = 17;

/// Each car needs a VIN of 6 to 17 characters (`vin_required`), not shared
/// with another car of the request (`vin_duplicate`), and a price over $0
/// (`price_required`). Each code once, in the order a person meets them.
List<String> receiveCarProblems(List<ReceiveCarDraft> cars) {
  final codes = <String>[];
  void add(String code) {
    if (!codes.contains(code)) codes.add(code);
  }

  final seen = <String>{};
  for (final car in cars) {
    final vin = car.cleanVinText;
    if (vin.length < receiveMinVin || vin.length > receiveMaxVin) {
      add('vin_required');
    } else if (!seen.add(vin)) {
      add('vin_duplicate');
    }
    final cents = car.priceCents;
    if (cents == null || cents <= 0) add('price_required');
  }
  return codes;
}

class ReceiveCheck {
  const ReceiveCheck({
    required this.pieces,
    required this.reasons,
    required this.totalCents,
    this.pickupFeeCents,
    this.cars = const [],
  });

  /// The pieces as `receivePackageRequest` takes them: a request piece by
  /// its id with what it turned out to be, a piece brought on top without
  /// an id (the server numbers it). Cars are not here: see [cars].
  final List<Map<String, Object?>> pieces;

  /// Each car as the server takes it: `{id, kind: 'car', vin, priceCents}`.
  /// Every car becomes its own line (docs/ONE_DOOR.md section 5).
  final List<Map<String, Object?>> cars;

  /// Everything the payload's `pieces` holds: the package's pieces, then the
  /// cars.
  List<Map<String, Object?>> get payloadPieces => [...pieces, ...cars];

  /// Every problem, as the server names it: phase 1's piece codes, then
  /// `too_many_pieces` (a request holds 20), `price_required` (a piece has no
  /// price) and `package_price_required` (every price is $0).
  final List<String> reasons;

  /// The line's price: the pieces plus the pickup fee, null while no piece
  /// is priced.
  final int? totalCents;

  /// A collected request's pickup fee as sent (its own amount); null for a
  /// request brought in, which sends none.
  final int? pickupFeeCents;

  bool get ok => reasons.isEmpty;
}

/// The checks `receivePackageRequest` makes on the editor's pieces
/// ([lp.pieceErrors] for each piece, at most [requestMaxPieces], every piece
/// priced and the pieces over $0) and, for a collected request, on its pickup fee
/// ([pickupFeeCents]; [pickupFeeInvalid] when what was typed is not money).
ReceiveCheck checkReceive(
  List<Map<String, Object?>> drafts, {
  int? pickupFeeCents,
  bool pickupFeeInvalid = false,
  List<ReceiveCarDraft> cars = const [],
}) {
  // A cars-only request has no package line: nothing to check in the editor.
  final carsOnly = drafts.isEmpty && cars.isNotEmpty;
  final reasons = <String>[
    if (!carsOnly) ...lp.pieceErrors(drafts, requestMaxPieces),
  ];
  if (reasons.remove('pieces_too_many')) reasons.add('too_many_pieces');
  if (drafts.length + cars.length > requestMaxPieces &&
      !reasons.contains('too_many_pieces')) {
    reasons.add('too_many_pieces');
  }
  final pieces = <Map<String, Object?>>[];
  for (final draft in drafts) {
    final clean = lp.normalizePieces([draft]).first;
    pieces.add({
      'id': (draft['id'] ?? '').toString(),
      'kind': clean.kind,
      'description': clean.description,
      'sizeIn': clean.sizeIn?.toMap(),
      'priceCents': clean.priceCents,
    });
  }
  // Every piece is priced and the package is more than $0
  // (docs/PACKAGE_PRICE_REQUIRED.md): a request is always a customer's. A
  // price typed wrong already has its own reason. Mirrors the server, which
  // names a piece with no price `price_required`.
  if (!carsOnly && !reasons.contains('piece_price_invalid')) {
    for (final code in lp.piecePriceRequiredErrors(pieces)) {
      reasons.add(code == 'piece_price_required' ? 'price_required' : code);
    }
  }
  for (final code in receiveCarProblems(cars)) {
    if (!reasons.contains(code)) reasons.add(code);
  }
  if (pickupFeeInvalid) reasons.add('pickup_fee_invalid');
  final carMaps = [
    for (final car in cars)
      {
        'id': car.id,
        'kind': requestPieceCar,
        'vin': car.cleanVinText,
        'priceCents': car.priceCents,
      },
  ];
  // The total is the package line's plus every car's own price; a collect
  // fee on a cars-only request goes to the first car (the server's rule),
  // inside the same total.
  final carsTotal = [
    for (final car in cars)
      if (car.priceCents != null) car.priceCents!,
  ].fold<int>(0, (a, b) => a + b);
  final packageTotal = carsOnly
      ? null
      : lp.lineTotalCents(pieces, pickupFeeCents ?? 0);
  final total = packageTotal == null && carsTotal == 0
      ? null
      : (packageTotal ?? 0) +
            carsTotal +
            (carsOnly ? lp.pickupFeeOf(pickupFeeCents ?? 0) : 0);
  return ReceiveCheck(
    pieces: pieces,
    cars: carMaps,
    reasons: reasons,
    totalCents: total,
    pickupFeeCents: pickupFeeCents,
  );
}

/// The `receivePackageRequest` body (§8.6): the pieces as they arrived.
Map<String, Object?> receivePayload({
  required String businessId,
  required String requestId,
  required ReceiveCheck check,
  bool payOnArrival = false,
  Map<String, Object?>? payment,
  Map<String, Object?> proof = const {},
  String? shipMode,
}) => {
  'businessId': businessId,
  'requestId': requestId,
  // The package line's pieces by id, then each car as
  // {id, kind: 'car', vin, priceCents}: every car becomes its own line.
  'pieces': check.payloadPieces,
  'pickupFeeCents': ?check.pickupFeeCents,
  if (payOnArrival) 'payOnArrival': true,
  'payment': ?payment,
  // Proof on the package (docs/AIR_PACKAGES.md §4.2): photos staff took,
  // what is inside, weight and declared value, at the top level as
  // receivePackageRequest reads them. The request's own photos are copied
  // by the server ahead of these.
  ...proof,
  // "Ships by" (docs/AIR_PACKAGES.md §7): sent when the business ships by
  // air; the server reads none as sea.
  'shipMode': ?shipMode,
};

class RequestReceived {
  const RequestReceived({
    required this.lineId,
    required this.trackingCode,
    this.paidCents = 0,
    this.alreadyReceived = false,
    this.pieces = const [],
    this.pickupFeeCents,
    this.lines = const [],
  });

  factory RequestReceived.fromResponse(Object? data) {
    final m = _map(data);
    return RequestReceived(
      lineId: _text(m['lineId']),
      trackingCode: _text(m['trackingCode']),
      paidCents: _int(m['paidCents']),
      alreadyReceived: _bool(m['alreadyReceived']),
      lines: receivedLinesFrom(m['lines']),
    );
  }

  /// Every line Received made (a package line and one per car), each with
  /// its own code. Empty from an older server: the one [lineId] /
  /// [trackingCode] then stands for all.
  final List<ReceivedLine> lines;

  /// Every tracking code, in line order (the single code from an older
  /// server).
  List<String> get trackingCodes => receivedCodes(lines, trackingCode);

  final String lineId;
  final String trackingCode;
  final int paidCents;
  final bool alreadyReceived;

  /// The pieces the sheet sent (not part of the server's answer): the line's
  /// pieces until the waiting feed has the line itself, so its labels sheet
  /// counts what actually arrived.
  final List<Map<String, Object?>> pieces;

  /// The pickup fee the sheet sent with them (a collected request's).
  final int? pickupFeeCents;

  RequestReceived withPieces(
    List<Map<String, Object?>> sent, {
    int? pickupFeeCents,
  }) => RequestReceived(
    lineId: lineId,
    trackingCode: trackingCode,
    paidCents: paidCents,
    alreadyReceived: alreadyReceived,
    pieces: sent,
    pickupFeeCents: pickupFeeCents,
    lines: lines,
  );
}

/// One line Received made: a package line or a car line.
class ReceivedLine {
  const ReceivedLine({
    required this.trackingCode,
    this.lineId = '',
    this.kind = 'package',
    this.label = '',
    this.pieceIds = const [],
  });

  factory ReceivedLine.fromMap(Object? value) {
    final m = _map(value);
    return ReceivedLine(
      lineId: _text(m['lineId']),
      trackingCode: _text(m['trackingCode']),
      kind: _text(m['kind']) == requestPieceCar ? requestPieceCar : 'package',
      label: _text(m['label']),
      pieceIds: [for (final id in _list(m['pieceIds'])) _text(id)],
    );
  }

  final String lineId;
  final String trackingCode;

  /// `package` or `car`.
  final String kind;

  /// What the line holds ("2015 Toyota Camry", "2 barrels").
  final String label;
  final List<String> pieceIds;

  bool get isCar => kind == requestPieceCar;
}

/// A line Received just made, as the labels sheet reads it until the waiting
/// list has the real one: its id and code, waiting, and (for a package) the
/// pieces as they arrived or (for a car) the car's name.
class ReceivedLineStub {
  const ReceivedLineStub({
    required this.lineId,
    required this.trackingCode,
    this.isCar = false,
    this.label = '',
    this.pieces = const [],
    this.pickupFeeCents,
  });

  final String lineId;
  final String trackingCode;
  final bool isCar;
  final String label;
  final List<Map<String, Object?>> pieces;
  final int? pickupFeeCents;

  /// The fields of a waiting line (the caller adds the customer, receiver
  /// and destination).
  Map<String, Object?> get fields => {
    'containerId': '',
    'containerStatus': 'waiting',
    'trackingCode': trackingCode,
    if (isCar) ...{
      'kind': requestPieceCar,
      'carMake': '',
      'carModel': label,
      'carYear': '',
      'pieceCount': 1,
    } else
      ...lp.piecesLineFields(pieces, pickupFeeCents),
  };
}

/// The lines Received made, one stub each, in the answer's order: the package
/// line (the pieces as they arrived) and one per car. An older server
/// answers one line only (`lines` empty): the single stub as before.
List<ReceivedLineStub> receivedLineStubs(
  RequestReceived result, {
  required List<Map<String, Object?>> packagePieces,
  int? pickupFeeCents,
}) {
  final lines = result.lines;
  if (lines.length <= 1 && !lines.any((line) => line.isCar)) {
    return [
      ReceivedLineStub(
        lineId: result.lineId,
        trackingCode: result.trackingCode,
        pieces: packagePieces,
        pickupFeeCents: pickupFeeCents,
      ),
    ];
  }
  return [
    for (final line in lines)
      ReceivedLineStub(
        lineId: line.lineId,
        trackingCode: line.trackingCode,
        isCar: line.isCar,
        label: line.label,
        pieces: line.isCar ? const [] : packagePieces,
        pickupFeeCents: line.isCar ? null : pickupFeeCents,
      ),
  ];
}

/// The lines of a server answer (`lines`, or a request's `receivedLines`),
/// those with a tracking code, at most 25.
List<ReceivedLine> receivedLinesFrom(Object? raw) => [
  for (final entry in _list(raw).take(25))
    if (ReceivedLine.fromMap(entry) case final line
        when line.trackingCode.isNotEmpty)
      line,
];

/// Every tracking code of a received request: each line's own, else the
/// request's single [fallback] code (an older server), else none.
List<String> receivedCodes(List<ReceivedLine> lines, String fallback) {
  final codes = [
    for (final line in lines)
      if (line.trackingCode.isNotEmpty) line.trackingCode,
  ];
  if (codes.isNotEmpty) return codes;
  return fallback.isEmpty ? const [] : [fallback];
}

// ---------------------------------------------------------------------------
// A reason (decline, cancel, "No thanks").
// ---------------------------------------------------------------------------

/// Null when [reason] is acceptable; else the server's code.
String? reasonProblem(String reason, {bool required = true}) {
  final text = reason.trim();
  if (required && text.isEmpty) return 'reason_required';
  if (text.length > requestMaxReason) return 'text_too_long';
  return null;
}

// ---------------------------------------------------------------------------
// Refusals.
// ---------------------------------------------------------------------------

/// A refusal from any request callable, read from its code and `details`.
class RequestRefusal {
  const RequestRefusal({
    required this.code,
    this.reasons = const [],
    this.currentVersion,
    this.lockedByName = '',
    this.untilMs,
    this.status = '',
    this.vin = '',
    this.retryAtMs,
    this.triesLeft,
    this.floorCents,
  });

  /// `best_price_too_low`: `details.floorCents`.
  final int? floorCents;

  /// `bargain_too_low`: `details.triesLeft`, too-low tries left (0 = closed).
  final int? triesLeft;

  /// `details.retryAtMs`: when "Ask again" for a photo opens.
  final int? retryAtMs;

  /// The VIN a Received refusal names (`vin_already_loaded`), else ''.
  final String vin;

  /// The Functions code: `failed-precondition`, `invalid-argument`,
  /// `unauthenticated`, `unavailable`...
  final String code;

  /// `details.reasons`, else `[details.reason]`; empty when none came.
  final List<String> reasons;
  final int? currentVersion;
  final String lockedByName;
  final int? untilMs;
  final String status;

  String get reason => reasons.isEmpty ? '' : reasons.first;
  bool has(String reason) => reasons.contains(reason);
}

RequestRefusal parseRequestRefusal(
  String code,
  Object? details, {
  String message = '',
}) {
  final d = _map(details);
  final reasons = <String>[];
  for (final r in _list(d['reasons'])) {
    final text = _text(r);
    if (text.isNotEmpty && !reasons.contains(text)) reasons.add(text);
  }
  final single = _text(d['reason']);
  if (single.isNotEmpty && !reasons.contains(single)) reasons.insert(0, single);
  // The photo callables name their refusal in `details.code`, or only in the
  // message (`photo_not_asked`): read either as a reason.
  for (final named in [_text(d['code']), message.trim()]) {
    if (_reasonLike.hasMatch(named) && !reasons.contains(named)) {
      reasons.add(named);
    }
  }
  return RequestRefusal(
    retryAtMs: _intOrNull(d['retryAtMs']),
    triesLeft: _intOrNull(d['triesLeft']),
    floorCents: _intOrNull(d['floorCents']),
    code: code.trim().toLowerCase(),
    reasons: reasons,
    currentVersion: _intOrNull(d['currentVersion']),
    lockedByName: _text(d['lockedByName']),
    untilMs: _intOrNull(d['untilMs']),
    status: _text(d['status']),
    vin: _text(d['vin']),
  );
}

final RegExp _reasonLike = RegExp(r'^photo_[a-z_]+$|^request_closed$');

/// How a refusal reads when its reason is not one this app knows.
enum RequestFailureKind {
  offline,
  appCheck,
  permission,
  notFound,
  rateLimited,
  generic,
}

RequestFailureKind requestFailureKind(String code) =>
    switch (code.trim().toLowerCase()) {
      'unavailable' ||
      'deadline-exceeded' ||
      'network-request-failed' => RequestFailureKind.offline,
      'unauthenticated' => RequestFailureKind.appCheck,
      'permission-denied' => RequestFailureKind.permission,
      'not-found' => RequestFailureKind.notFound,
      'resource-exhausted' => RequestFailureKind.rateLimited,
      _ => RequestFailureKind.generic,
    };

// ---------------------------------------------------------------------------
// Links that open these screens (§8.8).
// ---------------------------------------------------------------------------

sealed class PackageRequestLink {
  const PackageRequestLink();
}

/// `/e/<token>`: the estimate page.
class EstimateRequestLink extends PackageRequestLink {
  const EstimateRequestLink(this.token);
  final String token;

  @override
  bool operator ==(Object other) =>
      other is EstimateRequestLink && other.token == token;

  @override
  int get hashCode => token.hashCode;
}

/// `/r/<slug>`: the request form with that business chosen; an empty slug
/// is the form from the country step.
class FormRequestLink extends PackageRequestLink {
  const FormRequestLink(this.slug);
  final String slug;

  @override
  bool operator ==(Object other) =>
      other is FormRequestLink && other.slug == slug;

  @override
  int get hashCode => slug.hashCode;
}

/// `/a/<token>`: the page of an ask sent to several businesses.
class AskRequestLink extends PackageRequestLink {
  const AskRequestLink(this.token);
  final String token;

  @override
  bool operator ==(Object other) =>
      other is AskRequestLink && other.token == token;

  @override
  int get hashCode => token.hashCode ^ 0x41;
}

final _token = RegExp(r'^[A-Za-z0-9_-]{16,128}$');
final _slug = RegExp(r'^[a-z0-9-]{3,40}$');

bool isRequestSlug(String slug) => _slug.hasMatch(slug);

/// The request link [uri] carries, or null when it is not one of ours.
PackageRequestLink? packageRequestLinkFromUri(Uri? uri) {
  if (uri == null) return null;
  final scheme = uri.scheme.toLowerCase();
  if (scheme != 'https' && scheme != 'http') return null;
  final host = uri.host.toLowerCase();
  final customerHost = host == packageLinkHost;
  final siteHost = host == requestLinkHost || host == 'www.$requestLinkHost';
  if (!customerHost && !siteHost) return null;
  final segments = uri.pathSegments.where((s) => s.isNotEmpty).toList();
  if (segments.length == 2) {
    final head = segments.first.toLowerCase();
    if (head == 'e' && customerHost && _token.hasMatch(segments[1])) {
      return EstimateRequestLink(segments[1]);
    }
    if (head == 'a' && customerHost && _token.hasMatch(segments[1])) {
      return AskRequestLink(segments[1]);
    }
    if (head == 'r') {
      final slug = segments[1].toLowerCase();
      if (_slug.hasMatch(slug)) return FormRequestLink(slug);
    }
    return null;
  }
  if (segments.isEmpty && customerHost) {
    final service = uri.queryParameters['service'] ?? '';
    if (service == 'package-estimate') {
      final token = uri.queryParameters['t'] ?? '';
      return _token.hasMatch(token) ? EstimateRequestLink(token) : null;
    }
    if (service == 'package-ask') {
      final token = uri.queryParameters['a'] ?? '';
      return _token.hasMatch(token) ? AskRequestLink(token) : null;
    }
    if (service == 'package-request') {
      final slug = (uri.queryParameters['r'] ?? '').toLowerCase();
      if (slug.isEmpty) return const FormRequestLink('');
      return _slug.hasMatch(slug) ? FormRequestLink(slug) : null;
    }
  }
  return null;
}

/// Whether [uri] is shaped like a link to a request or an ask (`/e/...`,
/// `/a/...` on the customer site, or their `?service=` forms) even when its
/// code cannot be read: the app then says so instead of opening on nothing
/// (2026-12-16: a link with a short code opened the app and showed nothing).
bool isRequestLinkAttempt(Uri? uri) {
  if (uri == null) return false;
  final scheme = uri.scheme.toLowerCase();
  if (scheme != 'https' && scheme != 'http') return false;
  if (uri.host.toLowerCase() != packageLinkHost) return false;
  final segments = uri.pathSegments.where((s) => s.isNotEmpty).toList();
  if (segments.isNotEmpty) {
    final head = segments.first.toLowerCase();
    return head == 'e' || head == 'a';
  }
  final service = (uri.queryParameters['service'] ?? '').toLowerCase();
  return service == 'package-estimate' || service == 'package-ask';
}

// ---------------------------------------------------------------------------
// Photos (§8.4).
// ---------------------------------------------------------------------------

/// Under the rule's 2 MB ceiling with room to spare; the picker compresses
/// to about 1.5 MB, and a photo that still comes out larger is refused here.
const requestPhotoMaxBytes = 2000000;

/// The picker's settings that bring a phone photo near 1.5 MB.
const requestPhotoMaxWidth = 1600.0;
const requestPhotoQuality = 70;

/// The image type [bytes] really hold (`image/jpeg`, `image/png`,
/// `image/webp`), or null for anything else.
String? sniffRequestPhotoType(List<int> bytes) {
  if (bytes.length >= 3 &&
      bytes[0] == 0xFF &&
      bytes[1] == 0xD8 &&
      bytes[2] == 0xFF) {
    return 'image/jpeg';
  }
  if (bytes.length >= 8 &&
      bytes[0] == 0x89 &&
      bytes[1] == 0x50 &&
      bytes[2] == 0x4E &&
      bytes[3] == 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 12 &&
      bytes[0] == 0x52 &&
      bytes[1] == 0x49 &&
      bytes[2] == 0x46 &&
      bytes[3] == 0x46 &&
      bytes[8] == 0x57 &&
      bytes[9] == 0x45 &&
      bytes[10] == 0x42 &&
      bytes[11] == 0x50) {
    return 'image/webp';
  }
  return null;
}

String requestPhotoExtension(String contentType) => switch (contentType) {
  'image/png' => 'png',
  'image/webp' => 'webp',
  _ => 'jpg',
};

/// Why a photo cannot be sent, or null when it can.
String? requestPhotoProblem(List<int> bytes) {
  if (sniffRequestPhotoType(bytes) == null) return 'photo_invalid';
  if (bytes.length >= requestPhotoMaxBytes) return 'photo_too_large';
  return null;
}

/// `packageRequestPhotos/{businessId}/{uploaderUid}/{fileId}.{ext}`.
String requestPhotoPath({
  required String businessId,
  required String uploaderUid,
  required String fileId,
  required String contentType,
}) =>
    'packageRequestPhotos/$businessId/$uploaderUid/$fileId.${requestPhotoExtension(contentType)}';

String newRequestPhotoId([Random? random]) {
  const alphabet =
      'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  final r = random ?? Random.secure();
  return List.generate(20, (_) => alphabet[r.nextInt(alphabet.length)]).join();
}

// ---------------------------------------------------------------------------
// Business settings (§8.3 / §8.6 `setPackageRequestSettings`).
// ---------------------------------------------------------------------------

/// The location id opening hours use for the headquarters address when the
/// business keeps no separate locations.
const requestDefaultLocationId = 'default';

/// The business's three proof switches (docs/AIR_PACKAGES.md §1.3, §2
/// `businesses/{id}.packageProofSettings`): anything missing is off.
/// Mirrors `package_proof.proofSettingsOf` / `validateProofSettings`.
/// Saved through `setPackageRequestSettings` as its `proof` key and echoed
/// back as `proof`.
class PackageProofSettings {
  const PackageProofSettings({
    this.photosRequired = false,
    this.senderConfirm = false,
    this.pickupCode = false,
    this.shipsByAir = false,
    this.packagePriceMode = packagePriceModePiece,
  });

  /// From the stored map (`packageProofSettings`) or the callable's echo.
  factory PackageProofSettings.fromMap(Object? value) {
    final m = _map(value);
    return PackageProofSettings(
      photosRequired: _bool(m['photosRequired']),
      senderConfirm: _bool(m['senderConfirm']),
      pickupCode: _bool(m['pickupCode']),
    );
  }

  /// From the `businesses/{id}` document.
  factory PackageProofSettings.fromBusiness(Map<String, dynamic> business) =>
      PackageProofSettings.fromMap(business['packageProofSettings']).copyWith(
        shipsByAir: business['shipsByAir'] == true,
        packagePriceMode: packagePriceModeOf(business),
      );

  /// Photos required at drop-off (counter packages only).
  final bool photosRequired;

  /// Ask the sender to confirm by WhatsApp right after drop-off.
  final bool senderConfirm;

  /// A pickup code is minted per package and asked at delivery.
  final bool pickupCode;

  /// `businesses/{id}.shipsByAir` (docs/AIR_PACKAGES.md §7), set by the
  /// server the first time the business starts a flight: its package forms
  /// offer "Ships by: Sea · Air". Not a switch: never in [toMap].
  final bool shipsByAir;

  /// `businesses/{id}.packagePriceSettings.mode` (docs/PACKAGE_ONE_PRICE.md):
  /// how the package forms price a package, [packagePriceModePiece] or
  /// [packagePriceModePackage]. Read with the other switches so every form
  /// that already has them knows it; not one of the proof switches, so never
  /// in [toMap] and never part of [anyOn].
  final String packagePriceMode;

  bool get anyOn => photosRequired || senderConfirm || pickupCode;

  /// The `proof` key of `setPackageRequestSettings`: every switch named.
  Map<String, Object?> toMap() => {
    'photosRequired': photosRequired,
    'senderConfirm': senderConfirm,
    'pickupCode': pickupCode,
  };

  PackageProofSettings copyWith({
    bool? photosRequired,
    bool? senderConfirm,
    bool? pickupCode,
    bool? shipsByAir,
    String? packagePriceMode,
  }) => PackageProofSettings(
    photosRequired: photosRequired ?? this.photosRequired,
    senderConfirm: senderConfirm ?? this.senderConfirm,
    pickupCode: pickupCode ?? this.pickupCode,
    shipsByAir: shipsByAir ?? this.shipsByAir,
    packagePriceMode: packagePriceMode ?? this.packagePriceMode,
  );

  @override
  bool operator ==(Object other) =>
      other is PackageProofSettings &&
      other.photosRequired == photosRequired &&
      other.senderConfirm == senderConfirm &&
      other.pickupCode == pickupCode &&
      other.shipsByAir == shipsByAir &&
      other.packagePriceMode == packagePriceMode;

  @override
  int get hashCode => Object.hash(
    photosRequired,
    senderConfirm,
    pickupCode,
    shipsByAir,
    packagePriceMode,
  );
}

/// A request code as the counter types or scans it (docs/AIR_PACKAGES.md
/// §4.10): "r k7m4p", "RK7M4P", "R-K7M4P" all mean "R-K7M4P". "" when what
/// was typed is not five code characters. Mirrors `normalizeRequestCode`.
String normalizeRequestCode(String raw) {
  // "R" is also a code letter: drop the prefix only when six characters
  // were typed, so "RK7M4" stays "R-RK7M4".
  final typed = raw.toUpperCase().replaceAll(RegExp(r'[\s-]+'), '');
  final body = typed.length == 6 && typed.startsWith('R')
      ? typed.substring(1)
      : typed;
  return RegExp(r'^[A-Z0-9]{5}$').hasMatch(body) ? 'R-$body' : '';
}

/// `receivePackageRequest` with `action: lookup_code` (§4.10): the
/// counter's look-up of a request by the code the customer brought.
Map<String, Object?> lookupRequestCodePayload({
  required String businessId,
  required String code,
}) => {
  'businessId': businessId,
  'action': 'lookup_code',
  'code': normalizeRequestCode(code),
};

/// The request the look-up answers (`{success, request: {id, ...}}`), the
/// stored document's shape with callable timestamps.
PackageRequest requestFromLookup(Object? data) {
  final request = callableMap(callableMap(data)['request']);
  return PackageRequest.fromMap(_text(request['id']), request);
}

class PackageRequestSettings {
  const PackageRequestSettings({
    this.acceptRequests = false,
    this.openingHours = const {},
    this.pickupEnabled = false,
    this.pickupAreas = '',
    this.cardBarrelBooking = false,
    this.payNow = false,
    this.timeZone = requestDefaultTimeZone,
    this.requestSlug = '',
    this.requestSlugEdits = 0,
    this.proof = const PackageProofSettings(),
    this.bargain = const BargainSettings(),
  });

  /// From the `businesses/{id}` document.
  factory PackageRequestSettings.fromBusiness(Map<String, dynamic> business) {
    final s = _map(business['packageRequestSettings']);
    final hours = _map(s['openingHours']);
    final pickup = _map(s['pickup']);
    final zone = _text(s['timeZone']);
    return PackageRequestSettings(
      acceptRequests: _bool(s['acceptRequests']),
      openingHours: {
        for (final e in hours.entries) e.key: RequestWeekHours.fromMap(e.value),
      },
      pickupEnabled: _bool(pickup['enabled']),
      pickupAreas: _text(pickup['areas']),
      cardBarrelBooking: _bool(s['cardBarrelBooking']),
      // One switch: `payNow`, else the old card switch it extends.
      payNow: s['payNow'] is bool
          ? s['payNow'] == true
          : _bool(s['cardBarrelBooking']),
      timeZone: zone.isEmpty ? requestDefaultTimeZone : zone,
      requestSlug: _text(business['requestSlug']),
      requestSlugEdits: _int(business['requestSlugEdits']),
      proof: PackageProofSettings.fromBusiness(business),
      bargain: BargainSettings.fromBusiness(business),
    );
  }

  /// "Bargaining" (docs/ASK_DISCOUNT.md): on and up to N% off; a business
  /// that never set it reads as on, 10%.
  final BargainSettings bargain;

  final bool acceptRequests;
  final Map<String, RequestWeekHours> openingHours;
  final bool pickupEnabled;
  final String pickupAreas;
  final bool cardBarrelBooking;

  /// Pay now (docs/PACKAGE_BOX_SIZES_PAY_NOW.md decision 6): customers get
  /// an optional card link once the price is final. Off by default.
  final bool payNow;
  final String timeZone;
  final String requestSlug;
  final int requestSlugEdits;

  /// The proof switches, kept on the business beside these settings.
  final PackageProofSettings proof;

  /// The owner may change the slug once.
  bool get slugEditable => requestSlug.isEmpty || requestSlugEdits < 1;

  String get requestLink =>
      requestSlug.isEmpty ? '' : requestLinkForSlug(requestSlug);
}

/// The settings checks, in the server's codes.
List<String> validateRequestSettings({
  required Map<String, RequestWeekHours> openingHours,
  required bool pickupEnabled,
  required String pickupAreas,
  String slug = '',
  String currentSlug = '',
}) {
  final reasons = <String>[];
  for (final week in openingHours.values) {
    for (final day in requestWeekdays) {
      final hours = week.day(day);
      if (!hours.open) continue;
      final from = requestMinutesOf(hours.from);
      final to = requestMinutesOf(hours.to);
      if (from == null || to == null || from >= to) {
        if (!reasons.contains('hours_invalid')) reasons.add('hours_invalid');
      }
    }
  }
  if (pickupEnabled && pickupAreas.trim().isEmpty) {
    reasons.add('pickup_areas_required');
  }
  if (pickupAreas.trim().length > requestMaxAreas) reasons.add('text_too_long');
  final s = slug.trim().toLowerCase();
  if (s.isNotEmpty && s != currentSlug && !_slug.hasMatch(s)) {
    reasons.add('slug_invalid');
  }
  return reasons;
}

Map<String, Object?> requestSettingsPayload({
  required String businessId,
  required bool acceptRequests,
  required Map<String, RequestWeekHours> openingHours,
  required bool pickupEnabled,
  required String pickupAreas,
  required bool cardBarrelBooking,
  bool? payNow,
  String slug = '',
  String currentSlug = '',
  PackageProofSettings? proof,
  BargainSettings? bargain,
}) {
  final s = slug.trim().toLowerCase();
  return {
    'businessId': businessId,
    'acceptRequests': acceptRequests,
    'openingHours': {
      for (final e in openingHours.entries) e.key: e.value.toMap(),
    },
    'pickup': {'enabled': pickupEnabled, 'areas': pickupAreas.trim()},
    // The two names are one switch: a save writes both the same.
    'cardBarrelBooking': payNow ?? cardBarrelBooking,
    'payNow': payNow ?? cardBarrelBooking,
    if (s.isNotEmpty && s != currentSlug) 'requestSlug': s,
    // Left out, the server keeps the switches as they are.
    if (proof != null) 'proof': proof.toMap(),
    if (bargain != null) 'bargain': bargain.toMap(),
  };
}
