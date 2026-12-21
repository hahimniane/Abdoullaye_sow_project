/// Guinea -> USA by air, the business's side (docs/GUINEA_TO_USA.md): what a
/// stored request says about the route, how the package reaches its receiver,
/// and the business's own route settings.
///
/// Pure: no Firebase, no Flutter, no words (the widgets take them from the
/// l10n). Mirrors the console half of admin_web/src/lib/to-us-route.ts; the
/// server (functions/to_us_route.js) has the last word.
library;

import 'dart:convert';

import '../data/us_locations.dart' show usStateNames;
import 'business_price_list.dart';
import 'package_price_list.dart' show validateRoute;
import 'package_requests.dart';

/// `packageRequests.direction` of a request on this route.
const toUsBizDirection = 'to_us';

/// The one start country today (`toUsRoutes` key).
const toUsBizOriginId = 'guinea';

const toUsBizUndecided = 'undecided';
const toUsBizPickup = 'pickup';
const toUsBizMail = 'mail';

/// `toUs.dropoffMessage.status`: the sender has to be told where to bring the
/// package and Laawol sends nothing, so staff share the address themselves.
const toUsBizDropoffSwitchedOff = 'switched_off';

/// The mailing price goes up to $10,000 (the server's LIMIT.MAIL_CENTS).
const toUsBizMaxMailCents = 1000000;

const toUsBizMaxLabel = 80;
const toUsBizMaxAddress = 200;
const toUsBizMaxCity = 80;

Map<String, Object?> _map(Object? value) => value is Map
    ? {for (final e in value.entries) e.key.toString(): e.value}
    : const {};

String _text(Object? value, [int max = 200]) {
  final text = (value ?? '').toString().trim();
  return text.length > max ? text.substring(0, max) : text;
}

int? _int(Object? value) =>
    value is num && value.isFinite && value == value.roundToDouble()
    ? value.toInt()
    : null;

/// A typed or stored number as "+224620000000", or '' when it is not one.
String toUsBizPhone(String typed) {
  final compact = typed.trim().replaceAll(RegExp(r'[\s().-]'), '');
  return isRequestPhone(compact) ? compact : '';
}

// ---------------------------------------------------------------------------
// A stored request.
// ---------------------------------------------------------------------------

/// The hand-over staff saved: picked up in the arrival city, or mailed on.
class ToUsBizHandover {
  const ToUsBizHandover({
    this.mode = toUsBizUndecided,
    this.mailCents,
    this.byName = '',
    this.atMs = 0,
  });

  factory ToUsBizHandover.fromMap(Object? value) {
    final m = _map(value);
    final mode = _text(m['mode'], 20);
    return ToUsBizHandover(
      mode: mode == toUsBizPickup || mode == toUsBizMail
          ? mode
          : toUsBizUndecided,
      mailCents: _int(m['mailCents']),
      byName: _text(m['byName'], 80),
      atMs: _int(m['atMs']) ?? 0,
    );
  }

  final String mode;

  /// What the receiver pays for the mailing; null = not priced yet.
  final int? mailCents;
  final String byName;
  final int atMs;
}

/// A request on this route as staff read it.
class ToUsBizRequest {
  const ToUsBizRequest({
    required this.originId,
    required this.originName,
    required this.receiverStarted,
    required this.receiverPays,
    this.receiverCity = '',
    this.receiverState = '',
    this.receiverAddress = '',
    this.wish = '',
    this.arrivalCity = '',
    this.arrivalState = '',
    this.officeLabel = '',
    this.officeAddress = '',
    this.livesFar = false,
    this.handover = const ToUsBizHandover(),
    this.dropoffStatus = '',
  });

  /// Null for any request that is not on this route.
  static ToUsBizRequest? from(Map<Object?, Object?> row) {
    if (_text(row['direction'], 20) != toUsBizDirection) return null;
    final toUs = _map(row['toUs']);
    final address = _map(_map(row['receiver'])['address']);
    final arrival = _map(toUs['arrival']);
    final dropoff = _map(toUs['dropoff']);
    final city = _text(address['city'], toUsBizMaxCity);
    final state = _text(address['state'], 2).toUpperCase();
    final wish = _text(toUs['handoverWish'], 20);
    return ToUsBizRequest(
      originId: _text(row['originCountryId'], 60),
      originName: _text(row['originCountryName'], 80),
      receiverStarted: _text(row['startedBy'], 20) == 'receiver',
      receiverPays: _text(row['payer'], 20) == 'receiver',
      receiverCity: city,
      receiverState: state,
      receiverAddress: [
        _text(address['street']),
        _text(address['apartment'], 60),
        city,
        // One segment ("NY 11201"), as on an envelope.
        [
          state,
          _text(address['zip'], 10),
        ].where((part) => part.isNotEmpty).join(' '),
      ].where((part) => part.isNotEmpty).join(', '),
      wish: wish == toUsBizPickup || wish == toUsBizMail ? wish : '',
      arrivalCity: _text(arrival['city'], toUsBizMaxCity),
      arrivalState: _text(arrival['state'], 2).toUpperCase(),
      officeLabel: _text(dropoff['label'], toUsBizMaxLabel),
      officeAddress: _text(dropoff['address'], toUsBizMaxAddress),
      livesFar: toUs['receiverOutsideArrivalState'] == true,
      handover: ToUsBizHandover.fromMap(toUs['handover']),
      dropoffStatus: _text(_map(toUs['dropoffMessage'])['status'], 30),
    );
  }

  final String originId;
  final String originName;

  /// The person in the USA filled the form (else the sender in Guinea).
  final bool receiverStarted;
  final bool receiverPays;
  final String receiverCity;
  final String receiverState;

  /// Street, apartment, city, state and ZIP in one line (staff only).
  final String receiverAddress;

  /// What the receiver asked for on the form: `pickup`, `mail` or ''.
  final String wish;
  final String arrivalCity;
  final String arrivalState;
  final String officeLabel;
  final String officeAddress;

  /// The receiver lives in another state than the arrival city.
  final bool livesFar;
  final ToUsBizHandover handover;
  final String dropoffStatus;

  /// "Phoenix, AZ".
  String get receiverPlace =>
      [receiverCity, receiverState].where((part) => part.isNotEmpty).join(', ');

  /// Staff have to tell the sender where to bring the package.
  bool get mustTellSender =>
      dropoffStatus == toUsBizDropoffSwitchedOff && officeAddress.isNotEmpty;
}

/// The words the share button puts in the staff member's own WhatsApp: both
/// languages, the reader's first (the sender may read either). Free: Laawol
/// sends nothing.
String toUsBizShareText({
  required String office,
  required String address,
  required String code,
  required bool french,
}) {
  final place = {
    for (final part in [office.trim(), address.trim()])
      if (part.isNotEmpty) part,
  }.join(', ');
  final c = code.trim();
  final en = 'Bring the package to $place.${c.isEmpty ? '' : ' Request $c.'}';
  final fr = 'Apportez le colis à $place.${c.isEmpty ? '' : ' Demande $c.'}';
  return french ? '$fr\n$en' : '$en\n$fr';
}

/// A wa.me link: to that number when it is known, else WhatsApp asks who.
Uri toUsBizWhatsAppLink(String phone, String message) => Uri.parse(
  'https://wa.me/${toUsBizPhone(phone).replaceAll('+', '')}'
  '?text=${Uri.encodeComponent(message)}',
);

/// The hand-over as staff are choosing it.
class ToUsBizHandoverDraft {
  const ToUsBizHandoverDraft({
    this.mode = toUsBizUndecided,
    this.mailPrice = '',
  });

  /// The saved choice, or, while undecided, what the receiver asked for on
  /// the form (staff start from it and may change it).
  factory ToUsBizHandoverDraft.of(
    ToUsBizHandover handover, {
    String wish = '',
  }) => handover.mode == toUsBizUndecided && wish.isNotEmpty
      ? ToUsBizHandoverDraft(mode: wish)
      : ToUsBizHandoverDraft(
          mode: handover.mode,
          mailPrice: handover.mode == toUsBizMail && handover.mailCents != null
              ? requestCentsToInput(handover.mailCents!)
              : '',
        );

  final String mode;

  /// As typed; '' = not priced yet.
  final String mailPrice;

  /// Whether Save has something to send.
  bool differsFrom(ToUsBizHandover saved) {
    final before = ToUsBizHandoverDraft.of(saved);
    return mode != before.mode ||
        (mode == toUsBizMail && mailPrice.trim() != before.mailPrice);
  }
}

/// The `to_us_handover` payload, or the refusal code. The mailing price is
/// optional and only goes with "Mail it on".
({Map<String, Object?>? payload, String error}) toUsBizHandoverPayload({
  required String businessId,
  required String requestId,
  required ToUsBizHandoverDraft draft,
}) {
  if (draft.mode != toUsBizPickup && draft.mode != toUsBizMail) {
    return (payload: null, error: 'handover_invalid');
  }
  final base = {
    'action': 'to_us_handover',
    'businessId': businessId,
    'requestId': requestId,
    'mode': draft.mode,
  };
  if (draft.mode != toUsBizMail || draft.mailPrice.trim().isEmpty) {
    return (payload: base, error: '');
  }
  final cents = readRequestCents(draft.mailPrice);
  if (cents == null || cents < 0 || cents > toUsBizMaxMailCents) {
    return (payload: null, error: 'mail_price_invalid');
  }
  return (payload: {...base, 'mailCents': cents}, error: '');
}

// ---------------------------------------------------------------------------
// The business's route settings.
// ---------------------------------------------------------------------------

/// The week the editor opens on when the office has no hours: all closed.
RequestWeekHours toUsBizClosedWeek() => RequestWeekHours({
  for (final day in requestWeekdays)
    day: const RequestDayHours(from: '09:00', to: '18:00'),
});

/// The route settings as typed (and as stored: a stored route is the draft
/// it opens on).
class ToUsBizRouteDraft {
  const ToUsBizRouteDraft({
    this.on = false,
    this.label = '',
    this.address = '',
    this.phone = '',
    this.arrivalCity = '',
    this.arrivalState = '',
    this.hours = const RequestWeekHours({}),
    this.air = const PriceRouteDraft(),
    this.unit = 'lb',
  });

  final bool on;
  final String label;
  final String address;
  final String phone;
  final String arrivalCity;

  /// A two-letter code, or ''.
  final String arrivalState;
  final RequestWeekHours hours;

  /// The air prices for this route, in the price list editor's own draft.
  final PriceRouteDraft air;
  final String unit;

  ToUsBizRouteDraft copyWith({
    bool? on,
    String? label,
    String? address,
    String? phone,
    String? arrivalCity,
    String? arrivalState,
    RequestWeekHours? hours,
    PriceRouteDraft? air,
    String? unit,
  }) => ToUsBizRouteDraft(
    on: on ?? this.on,
    label: label ?? this.label,
    address: address ?? this.address,
    phone: phone ?? this.phone,
    arrivalCity: arrivalCity ?? this.arrivalCity,
    arrivalState: arrivalState ?? this.arrivalState,
    hours: hours ?? this.hours,
    air: air ?? this.air,
    unit: unit ?? this.unit,
  );
}

/// `businesses/{id}.toUsRoutes[guinea]` as the settings card holds it.
class ToUsBizRoute {
  const ToUsBizRoute({
    this.draft = const ToUsBizRouteDraft(),
    this.updatedByLaawol = false,
  });

  /// [routes] is `toUsRoutes`, from the business document or the answer of a
  /// save; a business with no route reads as off and empty.
  factory ToUsBizRoute.fromRoutes(
    Object? routes, {
    String originId = toUsBizOriginId,
  }) {
    final route = _map(_map(routes)[originId]);
    final dropoff = _map(route['dropoff']);
    final arrival = _map(route['arrival']);
    final air = route['air'];
    final hours = dropoff['hours'] is Map
        ? RequestWeekHours.fromMap(dropoff['hours'])
        : null;
    return ToUsBizRoute(
      draft: ToUsBizRouteDraft(
        on: route['on'] == true,
        label: _text(dropoff['label'], toUsBizMaxLabel),
        address: _text(dropoff['address'], toUsBizMaxAddress),
        phone: _text(dropoff['phoneE164'], 40),
        arrivalCity: _text(arrival['city'], toUsBizMaxCity),
        arrivalState: _text(arrival['state'], 2).toUpperCase(),
        hours: hours != null && hours.anyOpen ? hours : toUsBizClosedWeek(),
        air: air is Map
            ? PriceRouteDraft.of(PriceRoute.fromMap(air))
            : const PriceRouteDraft(),
        unit: route['weightUnit'] == 'kg' || _map(air)['unit'] == 'kg'
            ? 'kg'
            : 'lb',
      ),
      updatedByLaawol: route['updatedByLaawol'] == true,
    );
  }

  final ToUsBizRouteDraft draft;

  /// Prices were saved: changing their unit is worth a notice.
  bool get hasPrices => !draft.air.isEmpty;

  /// A Laawol admin set it up.
  final bool updatedByLaawol;

  /// Something was filled before, so the fields show even with it off.
  bool get wasSetUp => draft.address.isNotEmpty || draft.arrivalCity.isNotEmpty;
}

/// What the server would refuse, in its own codes and order: the prices and
/// hours as typed, then what a route that is on must have. Prices and hours
/// are optional.
List<String> toUsBizRouteProblems(ToUsBizRouteDraft draft) {
  final out = <String>[];
  final prices = draft.air.toPayload(sea: false);
  if (prices != null) {
    out.addAll(validateRoute(prices, mode: 'air', unit: draft.unit).errors);
  }
  if (draft.phone.trim().isNotEmpty && toUsBizPhone(draft.phone).isEmpty) {
    out.add('dropoff_phone_invalid');
  }
  final knownState = usStateNames.containsKey(draft.arrivalState);
  if (draft.arrivalState.isNotEmpty && !knownState) {
    out.add('arrival_state_invalid');
  }
  for (final day in requestWeekdays) {
    final hours = draft.hours.day(day);
    if (!hours.open) continue;
    final from = requestMinutesOf(hours.from), to = requestMinutesOf(hours.to);
    if (from == null || to == null || from >= to) {
      out.add('hours_invalid');
      break;
    }
  }
  if (!draft.on) return out;
  if (draft.address.trim().isEmpty) out.add('dropoff_address_required');
  if (draft.arrivalCity.trim().isEmpty) out.add('arrival_city_required');
  if (!knownState && !out.contains('arrival_state_invalid')) {
    out.add('arrival_state_invalid');
  }
  return out;
}

/// The `to_us_route` save payload. Hours go only when a day is open; no
/// prices is an empty list (every request then waits for the business).
Map<String, Object?> toUsBizRoutePayload(
  String businessId,
  ToUsBizRouteDraft draft, {
  String originId = toUsBizOriginId,
}) => {
  'action': 'to_us_route',
  'businessId': businessId,
  'originCountryId': originId,
  'on': draft.on,
  'dropoff': {
    'label': draft.label.trim(),
    'address': draft.address.trim(),
    'phoneE164': toUsBizPhone(draft.phone),
    if (draft.hours.anyOpen) 'hours': draft.hours.toMap(),
  },
  'arrival': {
    'city': draft.arrivalCity.trim(),
    'state': usStateNames.containsKey(draft.arrivalState)
        ? draft.arrivalState
        : '',
  },
  'weightUnit': draft.unit,
  'air':
      draft.air.toPayload(sea: false) ??
      const {'items': <Object?>[], 'perLbCents': <String, Object?>{}},
};

/// Whether what is typed differs from what is stored.
bool toUsBizRouteChanged(ToUsBizRouteDraft saved, ToUsBizRouteDraft draft) =>
    jsonEncode(toUsBizRoutePayload('', saved)) !=
    jsonEncode(toUsBizRoutePayload('', draft));
