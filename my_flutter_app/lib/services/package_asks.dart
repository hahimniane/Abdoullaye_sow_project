/// Ask several businesses for a price (docs/ASK_BUSINESSES.md).
///
/// One request goes to several businesses; each sends a price and the
/// customer picks one. Everything here is pure: reading what the server
/// answers (`getPackageRequestByToken {askToken}`, the `packageAsks` and
/// `packageAskStats` documents), the tick-box rules of the comparison, the
/// payloads of the `ask` actions, and the small words-free decisions the
/// screens make (time left, sort, which button, which state). The screens are
/// thin glue over it, tested in `test/package_asks_test.dart`.
///
/// The server is the authority: every check here is advisory, and a refusal
/// is mapped from its `details.reason`, never from its English message.
library;

import 'arrive_by.dart';
import 'estimate_display.dart';
import 'laawol_handles.dart';
import 'eastern_clock.dart' show easternWall;
import 'package_request_compare.dart' show ComparisonRow;
import 'package_bargain.dart';
import 'package_per_kg.dart' show PerKgOffer;
import 'package_requests.dart';
import 'request_messages.dart';

// ---------------------------------------------------------------------------
// Limits (docs/ASK_BUSINESSES.md §4 `ASK_TIMER`).
// ---------------------------------------------------------------------------

const askMinBusinesses = 2;
const askMaxBusinesses = 20;

/// A business's question to the customer.
const askQuestionMax = 300;

/// The customer's answer.
const askAnswerMax = 500;
const askQuestionsPerBusiness = 6;

/// Every price is held this long from the moment the customer asked.
const askHold = Duration(hours: 48);

/// A business answers within this long.
const askAnswerWindow = Duration(hours: 24);

/// The ask page reads itself again this often while it is open.
const askRefreshEvery = Duration(seconds: 30);

/// The refusal reasons of an ask (docs/ASK_BUSINESSES.md §9): each has words
/// in `requestReasonText`.
const askRefusalReasons = <String>[
  'ask_unavailable',
  'ask_too_few',
  'ask_too_many',
  // docs/HIDE_BUSINESS_NAMES.md: no company can take it yet.
  'ask_nobody',
  'ask_open',
  'ask_not_found',
  'ask_closed',
  'ask_offer_unavailable',
  'ask_switch_closed',
  'ask_paid',
  'ask_answer_late',
  'ask_no_contact',
  'ask_question_limit',
  'question_required',
  'ask_not_chosen',
  // docs/REQUEST_FIXES.md
  'ask_question_open',
  'question_piece_unknown',
  'answer_required',
  'estimate_all_declined',
  'decline_after_agreed',
  'raise_reason_required',
  'raise_reason_invalid',
];

// ---------------------------------------------------------------------------
// Small readers.
// ---------------------------------------------------------------------------

String _text(Object? value) => value == null ? '' : value.toString().trim();

int? _intOrNull(Object? value) {
  if (value is int) return value;
  if (value is num && value.isFinite) return value.toInt();
  return int.tryParse(_text(value));
}

int _int(Object? value) => _intOrNull(value) ?? 0;

bool _bool(Object? value) => value == true;

Map<String, dynamic> _map(Object? value) => value is Map
    ? {for (final e in value.entries) e.key.toString(): e.value}
    : <String, dynamic>{};

List<Object?> _list(Object? value) =>
    value is List ? List<Object?>.of(value) : const [];

// ---------------------------------------------------------------------------
// Vocabulary.
// ---------------------------------------------------------------------------

/// `packageAsks.status`.
enum AskStatus {
  open,
  chosen,
  ended,
  cancelled;

  static AskStatus of(String value) => switch (value) {
    'chosen' => AskStatus.chosen,
    'ended' => AskStatus.ended,
    'cancelled' => AskStatus.cancelled,
    _ => AskStatus.open,
  };
}

/// What one business's card on the ask page says (`offerState` on the
/// server).
enum AskOfferState {
  waiting,
  priced,
  declined,
  noAnswer,
  chosen,
  notChosen,
  closed;

  static AskOfferState of(String value) => switch (value) {
    'priced' => AskOfferState.priced,
    'declined' => AskOfferState.declined,
    'no_answer' => AskOfferState.noAnswer,
    'chosen' => AskOfferState.chosen,
    'not_chosen' => AskOfferState.notChosen,
    'closed' => AskOfferState.closed,
    _ => AskOfferState.waiting,
  };

  /// It has a price the customer can read.
  bool get hasPrice =>
      this == AskOfferState.priced ||
      this == AskOfferState.chosen ||
      this == AskOfferState.notChosen ||
      this == AskOfferState.closed;
}

/// The sorts of the prices list.
const askSorts = <String>['price', 'rating', 'soonest'];

// ---------------------------------------------------------------------------
// The ask page (§5.3).
// ---------------------------------------------------------------------------

class AskQuestion {
  const AskQuestion({
    required this.id,
    required this.text,
    this.askedAt,
    this.answer = '',
    this.answeredAt,
    this.textFr = '',
    this.pieceId = '',
    this.asks = const [],
    this.photo = false,
  });

  static AskQuestion? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    final id = _text(m['id']);
    if (id.isEmpty) return null;
    return AskQuestion(
      id: id,
      text: _text(m['text']),
      askedAt: requestTime(m['askedAt']),
      answer: _text(m['answer']),
      answeredAt: requestTime(m['answeredAt']),
      textFr: _text(m['textFr']),
      pieceId: _text(m['pieceId']),
      asks: [
        for (final a in _list(m['asks']))
          if (requestQuestionAsks.contains(_text(a))) _text(a),
      ],
      photo: _bool(m['photo']),
    );
  }

  final String id;
  final String text;
  final DateTime? askedAt;
  final String answer;
  final DateTime? answeredAt;

  /// The question in French: a question about one item is written in both
  /// languages by the server (docs/REQUEST_FIXES.md §1).
  final String textFr;

  /// The item it is about, or ''.
  final String pieceId;

  /// The ready questions the business ticked ([requestQuestionAsks]).
  final List<String> asks;

  /// The customer sent the photo it asked for.
  final bool photo;

  /// The words for a reader in [languageCode].
  String textFor(String languageCode) =>
      languageCode == 'fr' && textFr.isNotEmpty ? textFr : text;

  /// It asks for a photo of one item, and none came yet.
  bool get wantsPhoto => pieceId.isNotEmpty && asks.contains('photo') && !photo;

  /// It still needs words: not answered, and not a photo-only question.
  bool get wantsWords =>
      answer.isEmpty &&
      !(pieceId.isNotEmpty && asks.length == 1 && asks.first == 'photo');

  /// Answered by words, or by the photo it asked for.
  bool get answered => answer.isNotEmpty || photo;
}

/// A line a business cannot take (docs/REQUEST_FIXES.md §3).
class AskDeclinedLine {
  const AskDeclinedLine({
    required this.id,
    this.kind = '',
    this.description = '',
  });

  static List<AskDeclinedLine> listOf(Object? value) => [
    for (final d in _list(value))
      if (d is Map && _text(d['id']).isNotEmpty)
        AskDeclinedLine(
          id: _text(d['id']),
          kind: _text(d['kind']),
          description: _text(d['description']),
        ),
  ];

  final String id;
  final String kind;
  final String description;
}

/// A price that went up: old price, new price and why
/// (docs/REQUEST_FIXES.md §2).
class AskPriceRaise {
  const AskPriceRaise({
    required this.fromCents,
    required this.toCents,
    this.reason = '',
    this.text = '',
  });

  static List<AskPriceRaise> listOf(Object? value) => [
    for (final r in _list(value))
      if (r is Map && (_intOrNull(r['fromCents']) ?? 0) > 0)
        AskPriceRaise(
          fromCents: _int(r['fromCents']),
          toCents: _int(r['toCents']),
          reason: requestRaiseReasons.contains(_text(r['reason']))
              ? _text(r['reason'])
              : '',
          text: _text(r['text']),
        ),
  ];

  final int fromCents;
  final int toCents;
  final String reason;
  final String text;
}

/// The raise shown beside a price: the latest one the price still stands
/// above (a price lowered back under it is no longer "corrected").
AskPriceRaise? currentPriceRaise(List<AskPriceRaise> raises, int? totalCents) {
  if (totalCents == null) return null;
  for (var i = raises.length - 1; i >= 0; i -= 1) {
    if (raises[i].fromCents < totalCents) return raises[i];
  }
  return null;
}

class AskOfferPiece {
  const AskOfferPiece({required this.id, required this.cents});

  final String id;
  final int cents;
}

/// Where and when a business takes the package: what the customer picks
/// from after choosing it.
class AskWhen {
  const AskWhen({
    this.timeZone = requestDefaultTimeZone,
    this.locations = const [],
  });

  factory AskWhen.fromMap(Object? value) {
    final m = _map(value);
    final zone = _text(m['timeZone']);
    return AskWhen(
      timeZone: zone.isEmpty ? requestDefaultTimeZone : zone,
      locations: [
        for (final l in _list(m['locations']))
          if (RequestLocation.fromMap(l) case final RequestLocation x)
            if (x.id.isNotEmpty) x,
      ],
    );
  }

  final String timeZone;
  final List<RequestLocation> locations;
}

/// One business's answer.
class AskOffer {
  const AskOffer({
    required this.requestId,
    required this.businessId,
    required this.businessName,
    this.profileImageUrl = '',
    this.rating,
    this.reviewCount = 0,
    this.coversLoss = false,
    this.departureKey = '',
    this.slow = false,
    this.state = AskOfferState.waiting,
    this.auto = false,
    this.version = 0,
    this.totalCents,
    this.itemsCents,
    this.pickupFeeCents,
    this.pieces = const [],
    this.note = '',
    this.sentAt,
    this.choosable = false,
    this.questions = const [],
    this.when = const AskWhen(),
    this.clarity,
    this.declined = const [],
    this.takesCount = 0,
    this.takesOf = 0,
    this.raises = const [],
    this.bargain = BargainView.none,
    this.messages = RequestMessagesView.none,
    this.anonymous = false,
    this.leftOut = '',
    this.perKg,
    this.transit,
    this.canMeet,
    this.arrival,
    this.businessPhone = '',
    this.businessPhoneE164 = '',
  });

  /// [handled]: the ask is Laawol's, so only the final price shows.
  factory AskOffer.fromMap(Object? value, {bool handled = false}) {
    final m = _map(value);
    return AskOffer(
      requestId: _text(m['requestId']),
      businessId: _text(m['businessId']),
      businessName: _text(m['businessName']),
      profileImageUrl: _text(m['profileImageUrl']),
      rating: m['rating'] is num && (m['rating'] as num).isFinite
          ? (m['rating'] as num).toDouble()
          : null,
      reviewCount: _int(m['reviewCount']),
      coversLoss: _bool(m['coversLoss']),
      departureKey: _text(m['departureKey']),
      slow: _bool(m['slow']),
      state: AskOfferState.of(_text(m['state'])),
      auto: _bool(m['auto']),
      version: _int(m['version']),
      totalCents: _intOrNull(m['totalCents']),
      itemsCents: _intOrNull(m['itemsCents']),
      pickupFeeCents: _intOrNull(m['pickupFeeCents']),
      pieces: [
        for (final p in _list(m['pieces']))
          if (p is Map && _text(p['id']).isNotEmpty)
            AskOfferPiece(id: _text(p['id']), cents: _int(p['cents'])),
      ],
      note: _text(m['note']),
      sentAt: requestTime(m['sentAt']),
      choosable: _bool(m['choosable']),
      questions: [
        for (final q in _list(m['questions']))
          if (AskQuestion.fromMap(q) case final AskQuestion x) x,
      ],
      when: AskWhen.fromMap(m['when']),
      clarity: handled
          ? withoutSavings(clarityOf(m['clarity']))
          : clarityOf(m['clarity']),
      declined: AskDeclinedLine.listOf(m['declined']),
      takesCount: _int(_map(m['takes'])['count']),
      takesOf: _int(_map(m['takes'])['of']),
      raises: AskPriceRaise.listOf(m['raises']),
      bargain: BargainView.fromMap(m),
      messages: RequestMessagesView.fromMap(m),
      anonymous: _bool(m['anonymous']),
      leftOut: const ['cars', 'packages'].contains(_text(m['leftOut']))
          ? _text(m['leftOut'])
          : '',
      perKg: PerKgOffer.read(m['perKg']),
      transit: Transit.read(m['transit']),
      canMeet: CanMeet.read(m['canMeet']),
      arrival: ArrivalRange.read(m['arrival']),
      businessPhone: _text(m['businessPhone']),
      businessPhoneE164: _text(m['businessPhoneE164']),
    );
  }

  /// The company's number as saved and as +E.164 (docs/BUSINESS_NUMBERS.md):
  /// only for the ask's signed-in owner, '' for anyone else and from an
  /// older server.
  final String businessPhone;
  final String businessPhoneE164;

  /// A price per kg (docs/PRICE_PER_KG.md), with each device's price; null
  /// for one price. Then [totalCents] is for the customer's weight, or for
  /// 10 kg while nobody knows it.
  final PerKgOffer? perKg;

  /// "Arrives in about" (docs/ARRIVE_BY.md): null from a business app that
  /// does not send it.
  final Transit? transit;

  /// Whether it can arrive by the day the customer needs it; null when she
  /// gave none.
  final CanMeet? canMeet;

  /// The two days the server counted.
  final ArrivalRange? arrival;

  /// A company that asked something and has not answered with a price: the
  /// server says nothing else about it, not even its name (docs/
  /// HIDE_BUSINESS_NAMES.md).
  final bool anonymous;

  /// What it was never asked to price, because it does not take it: `cars`,
  /// `packages` or ''. Its price is for the rest only.
  final String leftOut;

  /// Voice and typed messages with this business (docs/REQUEST_VOICE.md).
  final RequestMessagesView messages;

  /// Ask for a better price (docs/ASK_DISCOUNT.md) on this business's price.
  final BargainView bargain;

  /// The lines this business cannot take: its price is for the rest only.
  final List<AskDeclinedLine> declined;

  /// "Takes [takesCount] of [takesOf] items".
  final int takesCount;
  final int takesOf;

  /// Its price went up: old price, new price and the reason.
  final List<AskPriceRaise> raises;

  /// Its price leaves items out.
  bool get partial => declined.isNotEmpty;

  /// Its price is for everything the customer sends.
  bool get forEverything => !partial && leftOut.isEmpty;

  /// The raise to show beside its price now.
  AskPriceRaise? get raise => currentPriceRaise(raises, totalCents);

  /// What the customer saves on this price (docs/PRICE_CLARITY.md), when the
  /// server sends it.
  final Clarity? clarity;

  final String requestId;
  final String businessId;
  final String businessName;
  final String profileImageUrl;
  final double? rating;
  final int reviewCount;
  final bool coversLoss;

  /// The next departure's day key, '' when none.
  final String departureKey;
  final bool slow;
  final AskOfferState state;

  /// Sent for the business from its price list.
  final bool auto;
  final int version;
  final int? totalCents;
  final int? itemsCents;
  final int? pickupFeeCents;
  final List<AskOfferPiece> pieces;
  final String note;
  final DateTime? sentAt;

  /// The customer may choose it right now.
  final bool choosable;
  final List<AskQuestion> questions;
  final AskWhen when;

  bool get hasRating => rating != null && reviewCount > 0;
  bool get hasPrice => state.hasPrice && totalCents != null;

  /// A question waiting for the customer's answer.
  AskQuestion? get openQuestion {
    for (final q in questions) {
      if (!q.answered) return q;
    }
    return null;
  }
}

/// The business the customer chose.
class AskChosen {
  const AskChosen({
    required this.requestId,
    required this.businessId,
    required this.businessName,
    this.businessPhone = '',
    this.businessPhoneE164 = '',
    this.token = '',
    this.code = '',
    this.status = '',
    this.totalCents,
    this.plannedDate = '',
    this.plannedWindow,
    this.pickupDate = '',
    this.pickupWindow = '',
    this.locationLabel = '',
    this.locationAddress = '',
    this.perKg,
  });

  static AskChosen? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    final requestId = _text(m['requestId']);
    if (requestId.isEmpty) return null;
    final pickup = _map(m['pickup']);
    final location = _map(m['location']);
    return AskChosen(
      requestId: requestId,
      businessId: _text(m['businessId']),
      businessName: _text(m['businessName']),
      businessPhone: _text(m['businessPhone']),
      businessPhoneE164: _text(m['businessPhoneE164']),
      token: _text(m['token']),
      code: _text(m['code']),
      status: _text(m['status']),
      totalCents: _intOrNull(m['totalCents']),
      plannedDate: _text(m['plannedDate']),
      plannedWindow: RequestTimeWindow.fromMap(m['plannedWindow']),
      pickupDate: _text(pickup['date']),
      pickupWindow: _text(pickup['window']),
      locationLabel: _text(location['label']),
      locationAddress: _text(location['address']),
      perKg: PerKgOffer.read(m['perKg']),
    );
  }

  final String requestId;
  final String businessId;
  final String businessName;
  final String businessPhone;

  /// The same number as +E.164 for WhatsApp; '' when it is not a clear
  /// number, and from an older server (docs/BUSINESS_NUMBERS.md).
  final String businessPhoneE164;

  /// The chosen request's own token: "See your request" opens it.
  final String token;
  final String code;
  final String status;
  final int? totalCents;

  /// A bring-in: the day and 2-hour window.
  final String plannedDate;
  final RequestTimeWindow? plannedWindow;

  /// A pickup: the day and window (`"HH:MM-HH:MM"`).
  final String pickupDate;
  final String pickupWindow;
  final String locationLabel;
  final String locationAddress;

  /// A price per kg (docs/PRICE_PER_KG.md); null for one price.
  final PerKgOffer? perKg;

  String get day => pickupDate.isNotEmpty ? pickupDate : plannedDate;

  /// The window as `"HH:MM-HH:MM"`, '' when none.
  String get window {
    if (pickupWindow.isNotEmpty) return pickupWindow;
    final w = plannedWindow;
    return w == null ? '' : '${w.from}-${w.to}';
  }
}

/// The customer's page of an ask (`getPackageRequestByToken {askToken}`).
class PackageAsk {
  const PackageAsk({
    required this.id,
    required this.token,
    this.status = AskStatus.open,
    this.endReason = '',
    this.language = 'en',
    this.shipMode = '',
    this.handoff = '',
    this.destinationId = '',
    this.destinationName = '',
    this.senderName = '',
    this.receiverName = '',
    this.pickupAddress = '',
    this.pieces = const [],
    this.count = 0,
    this.answeredCount = 0,
    this.pricedCount = 0,
    this.lowestCents,
    this.createdAt,
    this.answerBy,
    this.endsAt,
    this.now,
    this.offers = const [],
    this.chosen,
    this.canChoose = false,
    this.canSwitch = false,
    this.canAskAgain = false,
    this.canCancel = false,
    this.nextAskToken = '',
    this.photoAskOpen = false,
    this.namesHidden = false,
    this.neededBy,
    this.skew = Duration.zero,
    this.phonesForAccount,
    this.callsEnabled = false,
    this.callsOn = false,
    this.handling,
  });

  /// [deviceNow] is the phone's clock when the answer arrived: the page then
  /// counts time from the server's `now`, not from a clock a customer may
  /// have set wrong.
  factory PackageAsk.fromMap(Object? value, {DateTime? deviceNow}) {
    final m = _map(value);
    final destination = _map(m['destination']);
    final serverNow = requestTime(m['now']);
    return PackageAsk(
      id: _text(m['id']),
      token: _text(m['token']),
      status: AskStatus.of(_text(m['status'])),
      endReason: _text(m['endReason']),
      language: _text(m['language']).isEmpty ? 'en' : _text(m['language']),
      shipMode: _text(m['shipMode']),
      handoff: _text(m['handoff']),
      destinationId: _text(destination['id']),
      destinationName: _text(destination['name']),
      senderName: _text(_map(m['sender'])['name']),
      receiverName: _text(_map(m['receiver'])['name']),
      pickupAddress: _text(m['pickupAddress']),
      pieces: [for (final p in _list(m['pieces'])) RequestPiece.fromMap(p)],
      count: _int(m['count']),
      answeredCount: _int(m['answeredCount']),
      pricedCount: _int(m['pricedCount']),
      lowestCents: _intOrNull(m['lowestCents']),
      createdAt: requestTime(m['createdAt']),
      answerBy: requestTime(m['answerBy']),
      endsAt: requestTime(m['endsAt']),
      now: serverNow,
      offers: [
        for (final o in _list(m['offers']))
          if (o is Map) AskOffer.fromMap(o, handled: m['handling'] is Map),
      ],
      chosen: AskChosen.fromMap(m['chosen']),
      canChoose: _bool(m['canChoose']),
      canSwitch: _bool(m['canSwitch']),
      canAskAgain: _bool(m['canAskAgain']),
      canCancel: _bool(m['canCancel']),
      nextAskToken: _text(m['nextAskToken']),
      photoAskOpen: _bool(m['photoAskOpen']),
      namesHidden: _bool(m['namesHidden']),
      neededBy: NeededBy.read(m['neededBy']),
      phonesForAccount: m['phonesForAccount'] is bool
          ? m['phonesForAccount'] as bool
          : null,
      callsEnabled: m['callsEnabled'] == true,
      callsOn: m['callsEnabled'] == true || m['callsOn'] == true,
      handling: HandledAskView.fromMap(m['handling']),
      skew: serverNow == null || deviceNow == null
          ? Duration.zero
          : serverNow.difference(deviceNow),
    );
  }

  final String id;
  final String token;
  final AskStatus status;

  /// `no_choice`, `no_prices` or ''.
  final String endReason;
  final String language;
  final String shipMode;
  final String handoff;
  final String destinationId;
  final String destinationName;
  final String senderName;
  final String receiverName;
  final String pickupAddress;
  final List<RequestPiece> pieces;
  final int count;
  final int answeredCount;
  final int pricedCount;
  final int? lowestCents;
  final DateTime? createdAt;
  final DateTime? answerBy;
  final DateTime? endsAt;

  /// The server's clock when it answered.
  final DateTime? now;
  final List<AskOffer> offers;
  final AskChosen? chosen;
  final bool canChoose;
  final bool canSwitch;
  final bool canAskAgain;
  final bool canCancel;

  /// The ask this one was replaced by ("Ask again" was pressed).
  final String nextAskToken;

  /// The customer sent "now, photo later" and no photo has arrived yet:
  /// the page offers to add it (`addPackageRequestPhotoByToken {askToken}`).
  final bool photoAskOpen;

  /// The companies are not named before they answer with a price, and who was
  /// asked is never said (docs/HIDE_BUSINESS_NAMES.md).
  final bool namesHidden;

  /// When the customer needs it (docs/ARRIVE_BY.md); null = no rush.
  final NeededBy? neededBy;

  /// The companies' numbers are on the offers (docs/BUSINESS_NUMBERS.md):
  /// true for the ask's signed-in owner, false for anyone else (the page
  /// then offers to sign in), null from an older server (nothing is said).
  final bool? phonesForAccount;

  /// A guest's price cards say "Sign in to see their phone number".
  bool get phonesNeedSignIn => phonesForAccount == false;

  /// Calls through Laawol (docs/LAAWOL_CALLS.md): the switch is on and the
  /// viewer is the ask's signed-in owner, so the cards offer Call free.
  final bool callsEnabled;

  /// The switch is on, whoever is looking: a guest's sign-in line then says
  /// "Sign in to call". The server's `callsEnabled` is false for a guest,
  /// so this reads its optional `callsOn` too (false when absent).
  final bool callsOn;

  /// Laawol collects the prices and gives one (docs/LAAWOL_HANDLES.md);
  /// null for an ordinary ask.
  final HandledAskView? handling;

  /// The code the customer is shown for the chosen company: the ask's L-
  /// code on a handled ask (never the company's R- code).
  String get chosenCode {
    final code = handling?.code ?? '';
    return code.isNotEmpty ? code : (chosen?.code ?? '');
  }

  /// Nobody sent a price yet and nothing may be said about who was asked:
  /// there is nothing to sort, hold or choose.
  bool get stillAsking => namesHidden && pricedCount <= 0;

  /// Server time minus the phone's at the moment it answered.
  final Duration skew;

  bool get isCollect => handoff == requestHandoffCollect;
  bool get isOpen => status == AskStatus.open;
  bool get isChosen => status == AskStatus.chosen;
  bool get isEnded =>
      status == AskStatus.ended || status == AskStatus.cancelled;
  bool get noPrices => endReason == 'no_prices';

  AskOffer? offerOf(String requestId) {
    for (final o in offers) {
      if (o.requestId == requestId) return o;
    }
    return null;
  }

  /// The offers that carry a price.
  List<AskOffer> get priced => [
    for (final o in offers)
      if (o.hasPrice) o,
  ];

  /// Time left to choose at [deviceNow] (the phone's clock), counted from
  /// the server's clock; zero when over or unknown.
  Duration timeLeft(DateTime deviceNow) =>
      askTimeLeft(endsAt: endsAt, serverNow: deviceNow.add(skew));

  /// Time left for businesses to answer.
  Duration answerTimeLeft(DateTime deviceNow) =>
      askTimeLeft(endsAt: answerBy, serverNow: deviceNow.add(skew));
}

/// [endsAt] minus [serverNow], never below zero; zero when [endsAt] is
/// unknown.
Duration askTimeLeft({required DateTime? endsAt, required DateTime serverNow}) {
  if (endsAt == null) return Duration.zero;
  final left = endsAt.difference(serverNow);
  return left.isNegative ? Duration.zero : left;
}

/// Whole hours and the minutes after them ("5 h 12 min"); minutes round up
/// so the last minute never reads 0.
({int hours, int minutes}) askTimeParts(Duration left) {
  final total = left.inSeconds <= 0 ? 0 : (left.inSeconds + 59) ~/ 60;
  return (hours: total ~/ 60, minutes: total % 60);
}

// ---------------------------------------------------------------------------
// Sorting the prices.
// ---------------------------------------------------------------------------

/// The offers in the order the page shows them: those with a price first
/// (by [sort]: `price` lowest first, `rating` best first, `soonest` earliest
/// departure first), then those still waiting, then the rest (did not
/// answer, not for them). Each group keeps the server's order for ties.
List<AskOffer> sortOffers(Iterable<AskOffer> offers, {String sort = 'price'}) {
  final list = offers.toList();
  int groupOf(AskOffer o) => o.hasPrice
      ? 0
      : o.state == AskOfferState.waiting
      ? 1
      : 2;
  int total(AskOffer o) => o.totalCents ?? 1 << 52;
  double rating(AskOffer o) => o.hasRating ? o.rating! : -1;
  String departure(AskOffer o) =>
      o.departureKey.isEmpty ? '9999-99-99' : o.departureKey;
  int Function(AskOffer, AskOffer) within;
  switch (sort) {
    case 'rating':
      within = (a, b) {
        var c = rating(b).compareTo(rating(a));
        if (c != 0) return c;
        c = b.reviewCount - a.reviewCount;
        return c != 0 ? c : total(a) - total(b);
      };
    case 'soonest':
      within = (a, b) {
        final c = departure(a).compareTo(departure(b));
        return c != 0 ? c : total(a) - total(b);
      };
    default:
      // A price for everything before a price for some of it
      // (docs/REQUEST_FIXES.md §3): they are not the same offer.
      within = (a, b) {
        final c = (a.forEverything ? 0 : 1) - (b.forEverything ? 0 : 1);
        return c != 0 ? c : total(a) - total(b);
      };
  }
  final indexed = [for (final (i, o) in list.indexed) (i, o)];
  indexed.sort((a, b) {
    var c = groupOf(a.$2) - groupOf(b.$2);
    if (c != 0) return c;
    if (groupOf(a.$2) == 0) {
      c = within(a.$2, b.$2);
      if (c != 0) return c;
    }
    return a.$1 - b.$1;
  });
  return [for (final e in indexed) e.$2];
}

/// What a price card is tagged with: the lowest price, the earliest
/// departure, the best rating among [offers] that carry a price. Null for a
/// tag nobody earns (a single price is not "the lowest").
class AskHighlights {
  const AskHighlights({this.lowest, this.leavesFirst, this.bestRated});

  factory AskHighlights.of(Iterable<AskOffer> offers) {
    final priced = [
      for (final o in offers)
        if (o.hasPrice) o,
    ];
    if (priced.length < 2) return const AskHighlights();
    // "Lowest price" goes to a price for everything when there is one.
    final whole = [
      for (final o in priced)
        if (o.forEverything) o,
    ];
    final lowest = (whole.isEmpty ? priced : whole).reduce(
      (a, b) => (b.totalCents ?? 1 << 52) < (a.totalCents ?? 1 << 52) ? b : a,
    );
    final withDeparture = [
      for (final o in priced)
        if (o.departureKey.isNotEmpty) o,
    ];
    final first = withDeparture.isEmpty
        ? null
        : withDeparture.reduce(
            (a, b) => b.departureKey.compareTo(a.departureKey) < 0 ? b : a,
          );
    final rated = [
      for (final o in priced)
        if (o.hasRating) o,
    ];
    final best = rated.isEmpty
        ? null
        : rated.reduce((a, b) => b.rating! > a.rating! ? b : a);
    return AskHighlights(
      lowest: lowest.requestId,
      leavesFirst: first?.requestId,
      bestRated: best?.requestId,
    );
  }

  final String? lowest;
  final String? leavesFirst;
  final String? bestRated;
}

/// The page's headline changed between two reads: the ask opened, was
/// chosen, switched to another business, ended or was cancelled. The page
/// then shows its top again, wherever the customer had scrolled to. A first
/// read ([before] null) changes nothing: the page opens at its top.
bool askHeadlineChanged(PackageAsk? before, PackageAsk after) =>
    before != null &&
    (before.status != after.status ||
        before.chosen?.requestId != after.chosen?.requestId);

// ---------------------------------------------------------------------------
// The tick boxes of the comparison (§8.1).
// ---------------------------------------------------------------------------

/// The rules of which businesses are ticked. [rows] are in the order shown.
class AskPicks {
  const AskPicks._();

  /// An ask needs 2 or more businesses; the customer can choose at least
  /// this many to be asking at all.
  static bool offered({
    required bool askEnabled,
    required bool fromBusinessLink,
    required Iterable<ComparisonRow> rows,
  }) =>
      askEnabled &&
      !fromBusinessLink &&
      rows.where((r) => r.available).length >= askMinBusinesses;

  /// The businesses the customer can tick: those they can choose at all.
  static List<String> availableIds(Iterable<ComparisonRow> rows) => [
    for (final r in rows)
      if (r.available) r.option.businessId,
  ];

  /// What "Select all" ticks: every available business that is not "often
  /// slow to answer" (docs/ASK_BUSINESSES.md decision 10), the first
  /// [askMaxBusinesses]. When every one is slow it ticks them all, so the
  /// button never does nothing.
  static Set<String> selectAllIds(Iterable<ComparisonRow> rows) {
    final available = [
      for (final r in rows)
        if (r.available) r,
    ];
    final steady = [
      for (final r in available)
        if (!r.option.askSlow) r.option.businessId,
    ];
    final ids = steady.isEmpty
        ? [for (final r in available) r.option.businessId]
        : steady;
    return ids.take(askMaxBusinesses).toSet();
  }

  /// What is ticked: the customer's own choice ([explicit], once they touch a
  /// box) else "Select all", limited to businesses still available.
  static Set<String> ticked(
    Set<String>? explicit,
    Iterable<ComparisonRow> rows,
  ) {
    final available = availableIds(rows).toSet();
    return (explicit ?? selectAllIds(rows)).intersection(available);
  }

  /// The "Select all" box is on when everything it would tick is ticked.
  static bool allSelected(Set<String> ticked, Iterable<ComparisonRow> rows) {
    final ids = selectAllIds(rows);
    return ids.isNotEmpty && ids.every(ticked.contains);
  }

  /// The ticks after the customer taps one box. A business beyond
  /// [askMaxBusinesses] stays unticked.
  static Set<String> toggle(Set<String> ticked, String businessId) {
    if (ticked.contains(businessId)) {
      return {...ticked}..remove(businessId);
    }
    if (ticked.length >= askMaxBusinesses) return ticked;
    return {...ticked, businessId};
  }

  /// The ticks after "Select all": all off when all are on, else all on.
  static Set<String> toggleAll(
    Set<String> ticked,
    Iterable<ComparisonRow> rows,
  ) => allSelected(ticked, rows) ? <String>{} : selectAllIds(rows);

  /// The ticked rows, in the order shown.
  static List<ComparisonRow> pickedRows(
    Set<String> ticked,
    Iterable<ComparisonRow> rows,
  ) => [
    for (final r in rows)
      if (r.available && ticked.contains(r.option.businessId)) r,
  ];
}

/// Which text the comparison's button carries (§8.1).
enum AskButtonKind {
  /// "Select a business first".
  none,

  /// One business, priced in full: "Continue with Company B" (today's flow).
  continueOne,

  /// One business, price on request: "Ask Company C for its price" (today's
  /// flow).
  askOne,

  /// Every business offered: "Ask all 4 for their price".
  askAll,

  /// Some of them: "Ask 3 businesses for their price".
  askSome,
}

class AskButton {
  const AskButton(this.kind, {this.count = 0, this.name = ''});

  final AskButtonKind kind;

  /// How many are ticked.
  final int count;

  /// The business's name, for one.
  final String name;

  /// Two or more: the ask flow.
  bool get isAsk =>
      kind == AskButtonKind.askAll || kind == AskButtonKind.askSome;
}

/// [picked] are the ticked rows; [offered] how many businesses the customer
/// could have ticked.
AskButton askButtonFor({
  required List<ComparisonRow> picked,
  required int offered,
}) {
  if (picked.isEmpty) return const AskButton(AskButtonKind.none);
  if (picked.length == 1) {
    final row = picked.single;
    final priced = row.basket.allPriced && !row.feePending;
    return AskButton(
      priced ? AskButtonKind.continueOne : AskButtonKind.askOne,
      count: 1,
      name: row.option.businessName,
    );
  }
  return AskButton(
    picked.length >= offered ? AskButtonKind.askAll : AskButtonKind.askSome,
    count: picked.length,
  );
}

// ---------------------------------------------------------------------------
// Sending an ask (§5.2).
// ---------------------------------------------------------------------------

/// The `submitPackageRequest` body of an ask. [drafts] hold one
/// [RequestDraft] per ticked business (each built for that business by the
/// same `basketDrafts` a single request uses); the people, handoff and key
/// are the same in all of them. [photoBusinessId] is the one business whose
/// folder the photos were uploaded to.
Map<String, Object?> submitAskPayload(
  List<RequestDraft> drafts, {
  required String photoBusinessId,
  bool photoLater = false,
}) {
  assert(drafts.isNotEmpty);
  return {
    ..._askCommon(drafts.first, photoLater: photoLater),
    'businessIds': [for (final d in drafts) d.businessId],
    'piecesByBusiness': {
      for (final d in drafts)
        d.businessId: [for (final p in d.pieces) requestPiecePayload(p)],
    },
    'photoBusinessId': photoBusinessId,
  };
}

/// The folder the photos of a request to every company go to: no company is
/// known when they are added (docs/HIDE_BUSINESS_NAMES.md).
const askAllPhotoFolder = 'all';

/// The body of a request to every company that can take it, while their names
/// are hidden: one list of pieces and no company in it. The server picks who
/// is asked and what each one prices.
Map<String, Object?> submitAskAllPayload(
  RequestDraft draft, {
  bool photoLater = false,
}) => {
  ..._askCommon(draft, photoLater: photoLater),
  'askAll': true,
  'pieces': [for (final p in draft.pieces) requestPiecePayload(p)],
  'photoBusinessId': askAllPhotoFolder,
};

/// What both kinds of ask say: where, how, who, in which language.
Map<String, Object?> _askCommon(
  RequestDraft first, {
  required bool photoLater,
}) {
  final collect = first.handoff == requestHandoffCollect;
  return {
    'ask': true,
    'destinationCountryId': first.destinationCountryId,
    'handoff': first.handoff,
    if (first.shipMode.isNotEmpty) 'shipMode': first.shipMode,
    if (first.neededBy != null) 'neededBy': first.neededBy!.toJson(),
    'channel': first.channel.isEmpty ? 'app' : first.channel,
    if (collect) 'pickup': {'address': first.pickupAddress.trim()},
    'sender': {
      'name': first.senderName.trim(),
      'phoneE164': first.senderPhone.trim(),
    },
    'receiver': {
      'name': first.receiverName.trim(),
      'phoneE164': first.receiverPhone.trim(),
    },
    'language': first.language,
    'idempotencyKey': first.idempotencyKey,
    if (photoLater) 'photoLater': true,
  };
}

/// What `submitPackageRequest {ask: true}` and `ask_again` answer.
class AskSubmitted {
  const AskSubmitted({
    required this.askId,
    required this.token,
    this.count = 0,
    this.pricedCount = 0,
    this.lowestCents,
    this.answerByMs,
    this.endsAtMs,
    this.skipped = const [],
    this.replayed = false,
    this.namesHidden = false,
    this.handled = false,
  });

  factory AskSubmitted.fromResponse(Object? data) {
    final m = _map(data);
    return AskSubmitted(
      askId: _text(m['askId']),
      token: _text(m['token']),
      count: _int(m['count']),
      pricedCount: _int(m['pricedCount']),
      lowestCents: _intOrNull(m['lowestCents']),
      answerByMs: _intOrNull(m['answerByMs']),
      endsAtMs: _intOrNull(m['endsAtMs']),
      skipped: [
        for (final s in _list(m['skipped']))
          if (s is Map)
            AskSkipped(
              businessId: _text(s['businessId']),
              reason: _text(s['reason']),
            ),
      ],
      replayed: _bool(m['replayed']),
      namesHidden: _bool(m['namesHidden']),
      handled: m['handling'] is Map,
    );
  }

  /// Laawol collects the prices for this one.
  final bool handled;

  final String askId;
  final String token;

  /// How many businesses were asked after the skips.
  final int count;
  final int pricedCount;
  final int? lowestCents;
  final int? answerByMs;
  final int? endsAtMs;
  final List<AskSkipped> skipped;
  final bool replayed;

  /// Nobody may be told who was asked, nor how many ([count] is then 0).
  final bool namesHidden;

  DateTime? get answerBy => answerByMs == null
      ? null
      : DateTime.fromMillisecondsSinceEpoch(answerByMs!);
  DateTime? get endsAt =>
      endsAtMs == null ? null : DateTime.fromMillisecondsSinceEpoch(endsAtMs!);
}

/// A business the server left out (it stopped taking requests, does not
/// offer the handoff or mode, or cannot pick up at the address).
class AskSkipped {
  const AskSkipped({required this.businessId, this.reason = ''});

  final String businessId;
  final String reason;
}

// ---------------------------------------------------------------------------
// Choosing, asking again, cancelling, answering (§5.4).
// ---------------------------------------------------------------------------

/// The day and time the customer picks for the business they chose.
class AskWhenChoice {
  const AskWhenChoice.bringIn({
    required this.locationId,
    required this.day,
    required this.window,
  }) : note = '',
       isPickup = false;

  const AskWhenChoice.pickup({
    required this.day,
    required this.window,
    this.note = '',
  }) : locationId = '',
       isPickup = true;

  final bool isPickup;
  final String locationId;

  /// "YYYY-MM-DD".
  final String day;

  /// `"HH:MM-HH:MM"` (`requestWindowKey`).
  final String window;
  final String note;

  RequestTimeWindow? get timeWindow {
    final parts = window.split('-');
    return parts.length == 2
        ? RequestTimeWindow(from: parts[0], to: parts[1])
        : null;
  }

  /// Null when the day or time is missing: the codes `cleanWhen` would say.
  String? get problem {
    if (requestDayFromKey(day) == null) {
      return isPickup ? 'pickup_date_invalid' : 'planned_date_invalid';
    }
    if (timeWindow == null) {
      return isPickup ? 'pickup_window_invalid' : 'window_invalid';
    }
    if (!isPickup && locationId.isEmpty) return 'location_invalid';
    return null;
  }

  Map<String, Object?> toMap() {
    final window = timeWindow;
    return isPickup
        ? {
            'pickup': {
              'date': day,
              'window': this.window,
              if (note.trim().isNotEmpty) 'note': note.trim(),
            },
          }
        : {
            'locationId': locationId,
            'plannedDate': day,
            'plannedWindow': {'from': window?.from, 'to': window?.to},
          };
  }
}

Map<String, Object?> chooseOfferPayload({
  required String token,
  required String requestId,
  required int version,
  required AskWhenChoice when,
}) => {
  'askToken': token,
  'action': 'choose',
  'requestId': requestId,
  'version': version,
  'when': when.toMap(),
};

Map<String, Object?> askAgainPayload(String token) => {
  'askToken': token,
  'action': 'ask_again',
};

Map<String, Object?> cancelAskPayload(String token) => {
  'askToken': token,
  'action': 'cancel',
};

Map<String, Object?> answerQuestionPayload({
  required String token,
  required String requestId,
  required String questionId,
  required String text,
}) => {
  'askToken': token,
  'action': 'answer',
  'requestId': requestId,
  'questionId': questionId,
  'text': text.trim(),
};

/// The business's question (`sendPackageEstimate {action: "question"}`).
Map<String, Object?> askQuestionPayload({
  required String businessId,
  required String requestId,
  required String text,
}) => {
  'action': 'question',
  'businessId': businessId,
  'requestId': requestId,
  'text': text.trim(),
};

/// What `{action: "choose"}` answers.
class AskChosenResult {
  const AskChosenResult({
    required this.requestId,
    this.token = '',
    this.code = '',
    this.switched = false,
  });

  factory AskChosenResult.fromResponse(Object? data) {
    final m = _map(data);
    return AskChosenResult(
      requestId: _text(m['requestId']),
      token: _text(m['token']),
      code: _text(m['code']),
      switched: _bool(m['switched']),
    );
  }

  final String requestId;
  final String token;
  final String code;
  final bool switched;
}

// ---------------------------------------------------------------------------
// Words a person types.
// ---------------------------------------------------------------------------

final _digitsRun = RegExp(r'(?:\d[\s().-]*){7,}');
final _linkLike = RegExp(
  r'https?:|www\.|\.(com|net|org|io|co)\b',
  caseSensitive: false,
);

/// A phone number (7+ digits), a link, an email or an "@": the server
/// refuses a business's question or note that carries one
/// (`ask_no_contact`). Mirrors `hasContact`.
bool askTextHasContact(String text) =>
    text.contains('@') || _digitsRun.hasMatch(text) || _linkLike.hasMatch(text);

/// Null when a business's question is acceptable; else the server's code.
String? askQuestionProblem(String text) {
  final t = text.trim();
  if (t.isEmpty) return 'question_required';
  if (t.length > askQuestionMax) return 'text_too_long';
  if (askTextHasContact(t)) return 'ask_no_contact';
  return null;
}

/// Null when the customer's answer is acceptable.
String? askAnswerProblem(String text) {
  final t = text.trim();
  if (t.isEmpty) return 'question_required';
  if (t.length > askAnswerMax) return 'text_too_long';
  return null;
}

// ---------------------------------------------------------------------------
// The customer's asks (`packageAsks`, read by `sender.uid`).
// ---------------------------------------------------------------------------

/// One ask in "My requests": no prices (the document holds none).
class AskSummary {
  const AskSummary({
    required this.id,
    required this.token,
    this.status = AskStatus.open,
    this.destinationName = '',
    this.destinationId = '',
    this.count = 0,
    this.createdAtMs,
    this.endsAtMs,
    this.chosenBusinessName = '',
    this.pricesIn = false,
    this.handled = false,
    this.handledSent = false,
    this.handledDeadlineMs,
    this.handledCode = '',
  });

  factory AskSummary.fromMap(String id, Map<String, dynamic> d) {
    final chosenId = _text(d['chosenBusinessId']);
    final children = _map(d['children']);
    return AskSummary(
      id: id,
      token: _text(d['token']),
      status: AskStatus.of(_text(d['status'])),
      destinationName: _text(d['destinationCountryName']),
      destinationId: _text(d['destinationCountryId']),
      count: _int(d['count']),
      createdAtMs: _intOrNull(d['createdAtMs']),
      endsAtMs: _intOrNull(d['endsAtMs']),
      chosenBusinessName: chosenId.isEmpty
          ? ''
          : _text(_map(children[chosenId])['businessName']),
      // The server stamps messages.firstAtMs in the same step that finds the
      // first price (askStep "first"), so the sender's own document says a
      // price is in without naming who sent it.
      pricesIn: (_intOrNull(_map(d['messages'])['firstAtMs']) ?? 0) > 0,
      handled: _text(_map(d['handling'])['by']) == 'laawol',
      handledSent: (_intOrNull(_map(d['handling'])['sentAtMs']) ?? 0) > 0,
      handledDeadlineMs: _intOrNull(_map(d['handling'])['deadlineMs']),
      handledCode: _text(_map(d['handling'])['code']),
    );
  }

  final String id;
  final String token;
  final AskStatus status;
  final String destinationName;
  final String destinationId;
  final int count;
  final int? createdAtMs;
  final int? endsAtMs;
  final String chosenBusinessName;

  /// At least one business has sent a price: the card says "Prices are in",
  /// not "Waiting for prices" (1.0.53 simulator test).
  final bool pricesIn;

  /// Laawol collects the prices (docs/LAAWOL_HANDLES.md), whether the one
  /// price was sent, and when it is due.
  final bool handled;
  final bool handledSent;
  final int? handledDeadlineMs;

  /// The handled ask's "L-" code, shown on its card as on the website's
  /// "My packages" row (display only, never a lookup key).
  final String handledCode;

  DateTime? get createdAt => createdAtMs == null
      ? null
      : DateTime.fromMillisecondsSinceEpoch(createdAtMs!);
  DateTime? get endsAt =>
      endsAtMs == null ? null : DateTime.fromMillisecondsSinceEpoch(endsAtMs!);

  /// Open and chosen asks are the ones worth a card above the requests: an
  /// ended or cancelled ask has nothing left to do, and a chosen one is
  /// already a request of its own.
  bool get isLive => status == AskStatus.open;
}

/// The asks "My requests" lists above the requests: still open for
/// choosing, newest first.
List<AskSummary> liveAsks(Iterable<AskSummary> asks) {
  final list = [
    for (final a in asks)
      if (a.isLive && a.token.isNotEmpty) a,
  ];
  list.sort((a, b) => (b.createdAtMs ?? 0).compareTo(a.createdAtMs ?? 0));
  return list;
}

// ---------------------------------------------------------------------------
// The business side: counters and the usual range.
// ---------------------------------------------------------------------------

/// `startPackageEstimate`'s `usualRange` for a child of an ask.
class AskUsualRange {
  const AskUsualRange({required this.lowCents, required this.highCents});

  static AskUsualRange? fromMap(Object? value) {
    if (value is! Map) return null;
    final m = _map(value);
    final low = _intOrNull(m['lowCents']);
    final high = _intOrNull(m['highCents']);
    if (low == null || high == null || high < low) return null;
    return AskUsualRange(lowCents: low, highCents: high);
  }

  final int lowCents;
  final int highCents;
}

/// One month of `packageAskStats/{businessId}.months`.
class AskMonth {
  const AskMonth({
    this.asked = 0,
    this.priced = 0,
    this.declined = 0,
    this.missed = 0,
    this.won = 0,
  });

  factory AskMonth.fromMap(Object? value) {
    final m = _map(value);
    return AskMonth(
      asked: _int(m['asked']),
      priced: _int(m['priced']),
      declined: _int(m['declined']),
      missed: _int(m['missed']),
      won: _int(m['won']),
    );
  }

  final int asked;
  final int priced;
  final int declined;
  final int missed;
  final int won;
}

/// A business's own counters (`packageAskStats/{businessId}`).
class AskStats {
  const AskStats({this.missStreak = 0, this.months = const {}});

  factory AskStats.fromMap(Map<String, dynamic>? d) {
    final m = d ?? const <String, dynamic>{};
    return AskStats(
      missStreak: _int(m['missStreak']),
      months: {
        for (final e in _map(m['months']).entries)
          e.key: AskMonth.fromMap(e.value),
      },
    );
  }

  final int missStreak;
  final Map<String, AskMonth> months;

  /// "Often slow to answer": 5 unanswered asks in a row.
  bool get isSlow => missStreak >= 5;

  AskMonth month(String key) => months[key] ?? const AskMonth();

  /// Prices sent this month.
  int pricedIn(String monthKey) => month(monthKey).priced;

  /// Requests the customer chose this business for, this month.
  int wonIn(String monthKey) => month(monthKey).won;

  /// (priced + declined) / (priced + declined + missed) over [monthKey] and
  /// the two months before it; null under 3 closed asks.
  double? answerRate(String monthKey) {
    var answered = 0, missed = 0;
    for (final key in askMonthKeys(monthKey, 3)) {
      final month = this.month(key);
      answered += month.priced + month.declined;
      missed += month.missed;
    }
    final closed = answered + missed;
    return closed < 3 ? null : answered / closed;
  }
}

/// "YYYY-MM" of [instant] in the shop's zone (the business zone the stats
/// are keyed by).
String askMonthKey(DateTime instant) {
  final wall = easternWall(instant);
  return '${wall.year.toString().padLeft(4, '0')}-'
      '${wall.month.toString().padLeft(2, '0')}';
}

/// [monthKey] and the [count] - 1 months before it, newest first.
List<String> askMonthKeys(String monthKey, int count) {
  final parts = monthKey.split('-');
  var year = int.tryParse(parts.first) ?? 0;
  var month = parts.length == 2 ? int.tryParse(parts[1]) ?? 1 : 1;
  final out = <String>[];
  for (var i = 0; i < count; i++) {
    out.add(
      '${year.toString().padLeft(4, '0')}-${month.toString().padLeft(2, '0')}',
    );
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return out;
}

/// What a closed child says to the business (`ask.state`).
enum AskOutcome { lost, noChoice, noAnswer }

AskOutcome? askOutcomeOf(String state) => switch (state) {
  askStateLost => AskOutcome.lost,
  askStateNoChoice => AskOutcome.noChoice,
  askStateNoAnswer => AskOutcome.noAnswer,
  _ => null,
};

/// The price a business sent on a request: the last estimate's total, else
/// null.
int? askPriceSent(PackageRequest request) =>
    request.estimate?.totalCents ?? request.confirmedTotalCents;

/// A request the business still waits on, or has to answer, as a child of
/// an ask: open to several businesses and not chosen.
bool isOpenAskChild(PackageRequest request) =>
    request.ask?.state == askStateOpen;

/// The customer chose this business: it is a normal confirmed request now.
bool isChosenAskChild(PackageRequest request) =>
    request.ask?.state == askStateChosen;

/// "Answer by ..." shows while the business has not answered yet.
bool askShowsAnswerBy(PackageRequest request) =>
    isOpenAskChild(request) &&
    request.status == requestStatusNew &&
    request.ask?.answerByMs != null;

/// The business's price is with the customer, who has not chosen yet: sent
/// for it from its price list, or sent by hand. "Change my price" from here,
/// never "Send price" again.
bool askPriceWaiting(PackageRequest request) =>
    isOpenAskChild(request) && request.status == requestStatusEstimateSent;

/// The opening hours to show while the customer picks a day for the business
/// they chose. Only when they bring the package in: on a pickup the business
/// comes to them, and "come any time in those hours" would send them wrong.
RequestDayHours? askChooseHours({
  required bool collect,
  required DateTime? day,
  required RequestLocation? location,
}) => collect || day == null ? null : location?.hours?.forDate(day);

/// A list price was sent for the business and nothing else changed:
/// "Your list price was sent for you" and "Change my price".
bool askListPriceSent(PackageRequest request) =>
    isOpenAskChild(request) &&
    request.ask!.listPriceAuto &&
    request.status == requestStatusEstimateSent;
