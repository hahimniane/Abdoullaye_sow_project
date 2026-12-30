/// Guinea -> USA by air (docs/GUINEA_TO_USA.md), the customer's side: the
/// route's options, the draft and its problems, the payload and the reading
/// of a request on the customer's page.
///
/// Mirrors admin_web/src/lib/to-us-route.ts. Pure: no Firebase, no widgets,
/// no clock. The sentences built from data are in `to_us_words.dart`. The
/// server (functions/to_us_route.js) stays the authority.
library;

import '../data/us_locations.dart' show usStateNames;
import '../models/structured_address.dart';
import 'arrive_by.dart' show NeededBy;
import 'package_inside.dart';
import 'package_price_list.dart' show DepartureResult;
import 'package_request_compare.dart';
import 'package_requests.dart';

const toUsDirection = 'to_us';

/// What every read that may return a Guinea -> USA request says, so the
/// server knows this app can show it.
const toUsDirections = <String>[toUsDirection];

/// Where every such request goes (country catalog id).
const toUsCountryId = 'united-states';

/// The longest "Apt, suite, floor" the server keeps.
const toUsMaxApartment = 60;
const toUsMaxCity = 80;
const toUsMaxStreet = 200;

Map<String, dynamic> _row(Object? value) => value is Map
    ? {for (final e in value.entries) e.key.toString(): e.value}
    : const {};

String _text(Object? value, [int max = 200]) {
  final t = (value ?? '').toString().trim();
  return t.length > max ? t.substring(0, max) : t;
}

String _tidy(String value) => value.replaceAll(RegExp(r'\s+'), ' ').trim();

/// A number as the server takes it (`+224620000000`), or ''.
String toUsPhone(Object? value) {
  final compact = _text(value, 40).replaceAll(RegExp(r'[\s().-]'), '');
  return isRequestPhone(compact) ? compact : '';
}

// ---------------------------------------------------------------------------
// The options (`listPackageRequestOptions {direction: "to_us"}`).
// ---------------------------------------------------------------------------

/// A start country: its names, the city packages are dropped off in, its
/// flag and calling code.
class ToUsOrigin {
  const ToUsOrigin({
    required this.id,
    required this.name,
    this.nameFr = '',
    this.city = '',
    this.code = '',
  });

  /// What the app knows of each start country; an unknown one still shows by
  /// name.
  static const _codes = {'guinea': 'GN'};

  static ToUsOrigin? fromMap(Object? raw) {
    final row = _row(raw);
    final id = _text(row['id'], 60).toLowerCase();
    if (id.isEmpty) return null;
    final name = _text(row['name'], 80);
    final nameFr = _text(row['nameFr'], 80);
    return ToUsOrigin(
      id: id,
      name: name.isEmpty ? id : name,
      nameFr: nameFr.isNotEmpty
          ? nameFr
          : name.isEmpty
          ? id
          : name,
      city: _text(row['city'], 80),
      code: _codes[id] ?? '',
    );
  }

  final String id;
  final String name;
  final String nameFr;
  final String city;

  /// ISO code ("GN"), '' when unknown.
  final String code;

  String get callingCountry => code.isEmpty ? 'GN' : code;

  String nameIn(String lang) =>
      lang.startsWith('fr') && nameFr.isNotEmpty ? nameFr : name;
}

typedef ToUsPlace = ({String city, String state});

/// The business's office in the start country.
class ToUsDropoff {
  const ToUsDropoff({
    this.id = '',
    this.label = '',
    this.address = '',
    this.phoneE164 = '',
    this.hours,
  });

  factory ToUsDropoff.fromMap(Object? raw) {
    final row = _row(raw);
    final hours = row['hours'] is Map
        ? RequestWeekHours.fromMap(row['hours'])
        : null;
    return ToUsDropoff(
      id: _text(row['id'], 80),
      label: _text(row['label'], 80),
      address: _text(row['address']),
      phoneE164: toUsPhone(row['phoneE164']),
      hours: hours != null && hours.anyOpen ? hours : null,
    );
  }

  final String id;
  final String label;
  final String address;
  final String phoneE164;
  final RequestWeekHours? hours;
}

ToUsPlace _placeFrom(Object? raw) {
  final row = _row(raw);
  return (
    city: _text(row['city'], 80),
    state: _text(row['state'], 2).toUpperCase(),
  );
}

class ToUsOption {
  const ToUsOption({
    required this.businessId,
    required this.businessName,
    required this.origin,
    required this.arrival,
    this.businessPhone = '',
    this.businessPhoneE164 = '',
    this.profileImageUrl = '',
    this.slug = '',
    this.dropoff = const ToUsDropoff(),
    this.air = const {'items': <Object?>[], 'perLbCents': <String, Object?>{}},
    this.departure = const DepartureResult(),
    this.rating,
    this.reviewCount = 0,
    this.coversLoss = false,
    this.timeZone = requestDefaultTimeZone,
    this.companyHidden = false,
  });

  /// Null for anything that is not a Guinea -> USA row: an older server
  /// ignores `direction` and answers with today's USA -> Africa rows, which
  /// must never pass as this route.
  static ToUsOption? fromMap(Object? raw) {
    final row = _row(raw);
    if (_text(row['direction'], 20) != toUsDirection) return null;
    final origin = ToUsOrigin.fromMap(row['origin']);
    final businessId = _text(row['businessId'], 128);
    final arrival = _placeFrom(row['arrival']);
    if (origin == null || businessId.isEmpty || arrival.city.isEmpty) {
      return null;
    }
    final hidden = row['companyHidden'] == true;
    final name = _text(row['businessName'], 120);
    final air = _row(_row(row['routes'])['air']);
    final reviews = row['reviewCount'];
    final reviewCount = reviews is num && reviews > 0 ? reviews.toInt() : 0;
    final zone = _text(row['timeZone'], 60);
    return ToUsOption(
      businessId: businessId,
      // A hidden company is never named by its id.
      businessName: name.isNotEmpty || hidden ? name : businessId,
      businessPhone: _text(row['businessPhone'], 40),
      businessPhoneE164: _text(row['businessPhoneE164'], 40),
      profileImageUrl: _text(row['profileImageUrl'], 1000),
      slug: _text(row['slug'], 40),
      origin: origin,
      dropoff: ToUsDropoff.fromMap(row['dropoff']),
      arrival: arrival,
      air: {
        'items': air['items'] is List ? air['items'] : const <Object?>[],
        'perLbCents': _row(air['perLbCents']),
        if (air['unit'] == 'kg') 'unit': 'kg',
      },
      departure: _row(row['departures'])['air'] is Map
          ? DepartureResult.fromMap(_row(_row(row['departures'])['air']))
          : const DepartureResult(),
      rating: row['rating'] is num && reviewCount > 0
          ? (row['rating'] as num).toDouble()
          : null,
      reviewCount: reviewCount,
      coversLoss: row['coversLoss'] == true,
      timeZone: zone.isEmpty ? requestDefaultTimeZone : zone,
      companyHidden: hidden,
    );
  }

  final String businessId;
  final String businessName;
  final String businessPhone;

  /// +E.164 for WhatsApp (docs/BUSINESS_NUMBERS.md); '' for a guest and from
  /// an older server.
  final String businessPhoneE164;
  final String profileImageUrl;
  final String slug;
  final ToUsOrigin origin;
  final ToUsDropoff dropoff;
  final ToUsPlace arrival;

  /// The air price list, in the shape `package_price_list.dart` reads.
  final Map<String, dynamic> air;
  final DepartureResult departure;
  final double? rating;
  final int reviewCount;
  final bool coversLoss;
  final String timeZone;

  /// A guest does not learn which company it is until it sends a price
  /// (docs/HIDE_BUSINESS_NAMES.md).
  final bool companyHidden;

  /// The option as the shared basket code reads it: one drop-off at the
  /// office, no day or time, by air only, priced by the route.
  RequestOption toRequestOption() => RequestOption(
    businessId: businessId,
    businessName: businessName,
    businessPhone: businessPhone,
    businessPhoneE164: businessPhoneE164,
    profileImageUrl: profileImageUrl,
    slug: slug,
    countryId: toUsCountryId,
    countryName: 'United States',
    takesBarrels: false,
    bringInAvailable: true,
    locations: [
      RequestLocation(
        id: dropoff.id,
        label: dropoff.label,
        address: dropoff.address,
        hours: dropoff.hours,
      ),
    ],
    timeZone: timeZone,
    routes: {'air': air},
    departures: {'air': departure},
    rating: rating,
    reviewCount: reviewCount,
    coversLoss: coversLoss,
    shipsByAir: true,
    shipsBySea: false,
    handoffToArrange: true,
  );
}

/// The callable's answer, read defensively.
class ToUsAnswer {
  const ToUsAnswer({
    this.businessId = '',
    this.origins = const [],
    this.options = const [],
    this.callsEnabled = false,
  });

  factory ToUsAnswer.fromResponse(Object? raw) {
    final row = _row(raw);
    if (_text(row['direction'], 20) != toUsDirection) return const ToUsAnswer();
    List<T> read<T>(Object? list, T? Function(Object?) one) => [
      for (final item in list is List ? list : const [])
        if (one(item) case final T value) value,
    ];
    final options = read(row['options'], ToUsOption.fromMap);
    final offered = {for (final o in options) o.origin.id: o.origin};
    // Only a start country some business really flies from.
    final listed = [
      for (final o in read(row['origins'], ToUsOrigin.fromMap))
        if (offered.containsKey(o.id)) o,
    ];
    return ToUsAnswer(
      businessId: _text(_row(row['business'])['businessId'], 128),
      origins: listed.isEmpty ? offered.values.toList() : listed,
      options: options,
      callsEnabled: row['callsEnabled'] == true,
    );
  }

  /// Calls through Laawol (docs/LAAWOL_CALLS.md): the switch is on and the
  /// viewer is signed in.
  final bool callsEnabled;

  /// The business whose own link was opened, else ''.
  final String businessId;
  final List<ToUsOrigin> origins;
  final List<ToUsOption> options;

  bool get offered => options.isNotEmpty;

  /// The first start country (Guinea today).
  ToUsOrigin? get origin => origins.firstOrNull ?? options.firstOrNull?.origin;
}

/// The arrival cities the businesses fly to, once each ("New York").
List<ToUsPlace> toUsArrivals(Iterable<ToUsOption> options) {
  final seen = <String, ToUsPlace>{};
  for (final o in options) {
    seen.putIfAbsent(
      '${o.arrival.city.toLowerCase()}|${o.arrival.state}',
      () => o.arrival,
    );
  }
  return seen.values.toList();
}

// ---------------------------------------------------------------------------
// Which way, and the steps.
// ---------------------------------------------------------------------------

/// Did the customer already start the USA -> Africa form (so "which way?" is
/// not asked)? A country they chose, a later step or a kept form says yes.
/// The one country a business's own link fills in by itself ([filledCountry])
/// does not.
bool fromUsStarted({
  required String countryId,
  required String filledCountry,
  required bool pastFirstStep,
  required bool resuming,
}) =>
    (countryId.isNotEmpty && countryId != filledCountry) ||
    pastFirstStep ||
    resuming;

const toUsSender = 'sender';
const toUsReceiver = 'receiver';

/// What the receiver asked for: pick it up in the arrival city, or mail it.
const toUsPickup = 'pickup';
const toUsMail = 'mail';

/// The screens in order; the choice of the way comes before them.
enum ToUsStep { who, guinea, usa, pays, items, prices, business, review }

const toUsStepTotal = 7;

/// "Step N of 7": the way is 1 and the last look always 7. The price paid and
/// "Pick a business" are part of step 6, so the total never changes. Null is
/// the choice of the way.
int toUsStepNumber(ToUsStep? step) => switch (step) {
  null => 1,
  ToUsStep.who => 2,
  ToUsStep.guinea => 3,
  ToUsStep.usa => 4,
  ToUsStep.pays => 5,
  ToUsStep.items || ToUsStep.prices || ToUsStep.business => 6,
  ToUsStep.review => 7,
};

/// The screen each refusal of the server sends the customer back to.
const toUsErrorStep = <String, ToUsStep>{
  'started_by_invalid': ToUsStep.who,
  'origin_invalid': ToUsStep.who,
  'sender_name_required': ToUsStep.guinea,
  'sender_phone_invalid': ToUsStep.guinea,
  'receiver_name_required': ToUsStep.usa,
  'receiver_phone_invalid': ToUsStep.usa,
  'receiver_city_required': ToUsStep.usa,
  'receiver_state_invalid': ToUsStep.usa,
  'receiver_zip_invalid': ToUsStep.usa,
  'handover_wish_invalid': ToUsStep.usa,
  'payer_invalid': ToUsStep.pays,
  'to_us_route_unavailable': ToUsStep.business,
  'business_unavailable': ToUsStep.business,
  'pieces_required': ToUsStep.items,
  'too_many_pieces': ToUsStep.items,
  'inside_invalid': ToUsStep.items,
  'inside_empty': ToUsStep.items,
  'inside_quantity_invalid': ToUsStep.items,
  'inside_paid_required': ToUsStep.prices,
  'inside_condition_required': ToUsStep.prices,
  'inside_model_required': ToUsStep.prices,
  'inside_condition_invalid': ToUsStep.prices,
  'inside_paid_invalid': ToUsStep.prices,
  'inside_other_required': ToUsStep.items,
  'weight_invalid': ToUsStep.items,
  'weight_required': ToUsStep.items,
  'weight_kg_invalid': ToUsStep.items,
  'unit_invalid': ToUsStep.items,
  'quantity_invalid': ToUsStep.items,
  'category_invalid': ToUsStep.items,
  'too_many_photos': ToUsStep.items,
  'photo_invalid': ToUsStep.items,
};

// ---------------------------------------------------------------------------
// "What's inside?": rows with a stepper.
// ---------------------------------------------------------------------------

/// Boxes and bags are the pieces; the rest says what is in them. Electronics
/// keep the ids of "What is inside" (package_inside.dart).
const toUsContentRows = [
  'box',
  'bag',
  'clothes',
  'food',
  'documents',
  'phone',
  'laptop',
  'tablet',
  'electronics',
  'other',
];

/// Each of these is a piece the business receives.
const toUsContainerRows = ['box', 'bag'];

/// "Documents" rides in "Other"'s words (the server's goods have none), so
/// room is left for it.
const toUsMaxOtherText = insideMaxOtherText - 'Documents, '.length;

/// The words a piece is described with, in the reader's language.
typedef ToUsContentWords = ({
  String Function(String id) label,

  /// `new` / `used`.
  String Function(String condition) condition,

  /// "about 20 kg" for "20".
  String Function(String kg) about,

  /// "Weight not known".
  String unknownWeight,
  String lang,
});

class ToUsContents {
  /// How many of each row.
  final counts = <String, int>{};

  /// The price paid, its money, "Which one?" and new or second hand for each
  /// electronic, Other's words and the weight, as the shared pickers keep
  /// them.
  final InsideDraft inside = InsideDraft(weightUnit: 'kg');

  int countOf(String id) => counts[id] ?? 0;

  /// A stepper tap: 0 to 50 of a thing, 0 to 20 boxes or bags.
  void setCount(String id, int value) {
    final most = toUsMaxOf(id);
    counts[id] = value.clamp(0, most);
  }

  /// The electronic rows with at least one: each asks the price paid.
  List<String> get electronics => [
    for (final id in insideElectronics)
      if (countOf(id) > 0) id,
  ];

  int get containers =>
      toUsContainerRows.fold(0, (sum, id) => sum + countOf(id));

  bool get hasInside => toUsContentRows.any(
    (id) => !toUsContainerRows.contains(id) && countOf(id) > 0,
  );

  bool get isEmpty => containers == 0 && !hasInside;

  /// A box or a bag was picked, and nothing that is in it yet.
  bool get wantsInside => containers > 0 && !hasInside;

  /// The pieces these make: one per box and bag, at least one when anything
  /// is inside.
  int get pieceCount => isEmpty
      ? 0
      : containers < 1
      ? 1
      : containers;

  /// "I don't know" was tapped: the business is told, and weighs it.
  bool weightUnknown = false;

  /// Whether anything here is priced by its weight: all but the electronics,
  /// which are priced on what they cost.
  bool get asksWeight =>
      toUsContentRows.any((id) => !isInsideElectronic(id) && countOf(id) > 0);

  /// A weight tapped or typed takes "I don't know" back; an empty one asks
  /// again.
  void setWeight(String typed) {
    inside.weight = typed;
    weightUnknown = false;
  }

  /// "I don't know" clears what was typed; a second tap takes it back.
  void toggleWeightUnknown() {
    inside.weight = '';
    weightUnknown = !weightUnknown;
  }

  /// The weight the request carries: none for electronics alone, none when
  /// the customer does not know.
  double? get weightKg => asksWeight && !weightUnknown
      ? readInsideWeight(inside.weight, 'kg')
      : null;

  /// The customer said they do not know: said first to the business.
  bool get saysWeightUnknown => asksWeight && weightUnknown;

  /// What is wrong on the contents screen, in the server's codes.
  /// [pricedItems]: rows of the business's own list, enough by themselves.
  List<String> problems({int pricedItems = 0}) => [
    if (isEmpty && pricedItems == 0) 'pieces_required',
    if (wantsInside) 'inside_empty',
    if (countOf('other') > 0 && inside.otherText.trim().isEmpty)
      'inside_other_required',
    if (inside.otherText.trim().length > toUsMaxOtherText) 'text_too_long',
    if (asksWeight && !weightUnknown && weightKg == null)
      inside.weight.trim().isEmpty ? 'weight_required' : 'weight_kg_invalid',
    if (pieceCount + pricedItems > requestMaxPieces) 'too_many_pieces',
  ];

  /// What is wrong on the price-paid screen: every electronic needs its price
  /// (francs or dollars) and new or second hand; a phone, tablet or laptop
  /// its brand or model.
  List<String> priceProblems() {
    final out = <String>{};
    for (final id in electronics) {
      final typed = (inside.paid[id] ?? '').trim();
      if (typed.isEmpty) {
        out.add('inside_paid_required');
      } else if (readPaidIn(typed, inside.currencies[id]) == null) {
        out.add('inside_paid_invalid');
      }
      if (!insideConditions.contains(inside.conditions[id])) {
        out.add('inside_condition_required');
      }
      final cents = readPaidIn(typed, inside.currencies[id]);
      if (!insideModelGiven(id, inside.models[id], cents)) {
        out.add('inside_model_required');
      }
    }
    return out.toList();
  }

  String _otherWords(ToUsContentWords words) {
    final text = [
      if (countOf('documents') > 0) words.label('documents'),
      if (countOf('other') > 0) _tidy(inside.otherText),
    ].where((t) => t.isNotEmpty).join(', ');
    return text.length > insideMaxOtherText
        ? text.substring(0, insideMaxOtherText)
        : text;
  }

  /// The `inside` of the first piece.
  Map<String, Object?> insidePayload(ToUsContentWords words) {
    final other = _otherWords(words);
    final weight = weightKg;
    return {
      'electronics': [
        for (final id in electronics)
          {
            'id': id,
            'quantity': countOf(id),
            'paidCents':
                readPaidIn(inside.paid[id] ?? '', inside.currencies[id]) ?? 0,
            // Dollars are never named: absent means dollars.
            if (inside.currencies[id] == 'GNF') 'currency': 'GNF',
            if (inside.modelOf(id).isNotEmpty) 'model': inside.modelOf(id),
            'condition': ?inside.conditions[id],
          },
      ],
      'goods': [
        if (countOf('clothes') > 0) 'clothes',
        if (countOf('food') > 0) 'food',
        if (other.isNotEmpty) 'other',
      ],
      if (other.isNotEmpty) 'otherText': other,
      if (weight != null) 'weight': {'value': weight, 'unit': 'kg'},
    };
  }

  String _line(String id, ToUsContentWords words) {
    final n = countOf(id);
    if (!isInsideElectronic(id)) {
      final typed = id == 'other' ? _tidy(inside.otherText) : '';
      return '$n × ${typed.isEmpty ? words.label(id) : typed}';
    }
    final model = inside.modelOf(id);
    final cents = readPaidIn(inside.paid[id] ?? '', inside.currencies[id]);
    final condition = inside.conditions[id] ?? '';
    return [
      '$n × ${model.isEmpty ? words.label(id) : '${words.label(id)} ($model)'}',
      if (condition.isNotEmpty) words.condition(condition),
      if (cents != null)
        InsideView.paidText((
          id: id,
          quantity: n,
          paidCents: cents,
          currency: inside.currencies[id] == 'GNF' ? 'GNF' : '',
          model: '',
          condition: '',
        ), words.lang),
    ].join(' · ');
  }

  /// One short line per row picked: "2 × Box", "1 × Phone (iPhone 13) ·
  /// second hand · 8,000,000 GNF".
  List<String> lines(ToUsContentWords words) => [
    for (final id in toUsContentRows)
      if (countOf(id) > 0) _line(id, words),
  ];

  /// The weight typed, as the reader writes it ("2.5" / "2,5"), or ''.
  String weightText(String lang) {
    final w = weightKg;
    if (w == null) return '';
    final s = w == w.roundToDouble() ? '${w.toInt()}' : '$w';
    return lang.startsWith('fr') ? s.replaceAll('.', ',') : s;
  }

  /// The words of the first piece, within the server's 120.
  String description(ToUsContentWords words) {
    final weight = weightText(words.lang);
    final text = [
      // First, so that a long list never cuts it off.
      if (saysWeightUnknown) words.unknownWeight,
      for (final id in toUsContentRows)
        if (!toUsContainerRows.contains(id) && countOf(id) > 0)
          _line(id, words),
      if (weight.isNotEmpty) words.about(weight),
    ].join(' · ');
    return text.length > requestMaxDescription
        ? '${text.substring(0, requestMaxDescription - 1)}…'
        : text;
  }
}

/// The most of a row the stepper allows.
int toUsMaxOf(String id) =>
    toUsContainerRows.contains(id) ? requestMaxPieces : insideMaxQuantity;

// ---------------------------------------------------------------------------
// The customer's draft.
// ---------------------------------------------------------------------------

class ToUsDraft {
  /// `sender` (in Guinea) or `receiver` (in the USA); '' before an answer.
  String startedBy = '';
  String payer = '';
  String businessId = '';

  /// The business's own priced items, by catalog key.
  final items = <String, int>{};
  String senderName = '';
  String senderPhone = '';
  String receiverName = '';
  String receiverPhone = '';
  String receiverState = '';
  String receiverCity = '';
  String receiverStreet = '';
  String receiverApartment = '';
  String receiverZip = '';

  /// [toUsPickup], [toUsMail] or '' (not asked, or not answered yet).
  String handoverWish = '';

  /// "When do you need it?" (docs/ARRIVE_BY.md); null = No rush.
  NeededBy? neededBy;
  final contents = ToUsContents();

  int get pricedItems => items.values.where((n) => n > 0).length;

  /// "Who are you?": the side the person filling the form is on. A signed-in
  /// customer's own name and number go on their side, unless something was
  /// already typed there.
  void chooseStarter(String side, {String name = '', String phone = ''}) {
    startedBy = side;
    if (side == toUsSender &&
        senderName.trim().isEmpty &&
        senderPhone.trim().isEmpty) {
      senderName = _text(name, requestMaxName);
      senderPhone = _text(phone, 40);
    }
    if (side == toUsReceiver &&
        receiverName.trim().isEmpty &&
        receiverPhone.trim().isEmpty) {
      receiverName = _text(name, requestMaxName);
      receiverPhone = _text(phone, 40);
    }
  }

  /// "Who pays?": the starter ([me]) or the other person.
  void choosePayer({required bool me}) => payer = startedBy.isEmpty
      ? ''
      : me
      ? startedBy
      : startedBy == toUsSender
      ? toUsReceiver
      : toUsSender;

  /// Whether the starter pays; null before an answer.
  bool? get iPay =>
      startedBy.isEmpty || payer.isEmpty ? null : payer == startedBy;

  String get payerName =>
      (payer == toUsReceiver ? receiverName : senderName).trim();

  List<String> guineaProblems() => [
    if (senderName.trim().isEmpty)
      'sender_name_required'
    else if (senderName.trim().length > requestMaxName)
      'text_too_long',
    if (toUsPhone(senderPhone).isEmpty) 'sender_phone_invalid',
  ];

  /// [arrival]: the city every business flies to, when it is known already;
  /// far from it, how the package reaches the receiver must be answered.
  List<String> usaProblems([ToUsPlace? arrival]) => [
    if (receiverName.trim().isEmpty) 'receiver_name_required',
    if (toUsPhone(receiverPhone).isEmpty) 'receiver_phone_invalid',
    if (toUsStateCode(receiverState).isEmpty) 'receiver_state_invalid',
    if (receiverCity.trim().isEmpty) 'receiver_city_required',
    if (receiverZip.trim().isNotEmpty && !_zip.hasMatch(receiverZip.trim()))
      'receiver_zip_invalid',
    if (receiverName.trim().length > requestMaxName ||
        receiverCity.trim().length > toUsMaxCity ||
        receiverStreet.trim().length > toUsMaxStreet ||
        receiverApartment.trim().length > toUsMaxApartment)
      'text_too_long',
    if (livesFar(receiverState, arrival) &&
        handoverWish != toUsPickup &&
        handoverWish != toUsMail)
      'handover_wish_invalid',
  ];

  /// A state is picked: near the arrival city only pickup is offered (already
  /// chosen); far, the receiver's own answer is kept. The city stays when the
  /// new state has it.
  void chooseState(
    String code,
    ToUsPlace? arrival, {
    List<String> cities = const [],
  }) {
    receiverState = code;
    if (!cities.contains(receiverCity)) receiverCity = '';
    handoverWish = wishForState(handoverWish, code, arrival);
  }

  /// The receiver's address in one line, the apartment after the street.
  String get receiverAddress => StructuredAddress(
    streetLine: receiverStreet,
    apartment: receiverApartment,
    city: receiverCity,
    state: toUsStateCode(receiverState),
    postalCode: receiverZip,
  ).composeLine();
}

final _zip = RegExp(r'^\d{5}(-\d{4})?$');

/// The US state code a picker holds, or ''.
String toUsStateCode(String value) {
  final raw = _text(value, 40).toUpperCase();
  return usStateNames.containsKey(raw) ? raw : '';
}

/// Whether the receiver lives in another state than the arrival city's.
bool livesFar(String receiverState, ToUsPlace? arrival) {
  final state = toUsStateCode(receiverState);
  return state.isNotEmpty &&
      arrival != null &&
      arrival.state.isNotEmpty &&
      state != arrival.state.toUpperCase();
}

String wishForState(String wish, String receiverState, ToUsPlace? arrival) {
  if (arrival == null || toUsStateCode(receiverState).isEmpty) return wish;
  return livesFar(receiverState, arrival) ? wish : toUsPickup;
}

/// Digits and one dash only, as a US ZIP is typed.
String typeZip(String typed) {
  final kept = typed.replaceAll(RegExp(r'[^\d-]'), '');
  return kept.length > 10 ? kept.substring(0, 10) : kept;
}

/// The pieces: the business's priced list items as they are, then one piece
/// per box and bag. The first carries what is inside and the photos; the
/// others say only what they are, so a price paid is never counted twice.
List<Map<String, Object?>> toUsPieces(
  ToUsDraft draft,
  ToUsOption option,
  ToUsContentWords words, {
  RequestCatalog catalog = const RequestCatalog(),
  List<String> photoPaths = const [],
}) {
  final contents = draft.contents;
  final kinds = [
    for (final id in toUsContainerRows)
      for (var i = 0; i < contents.countOf(id); i++) id,
  ];
  return [
    for (final piece in basketDrafts(
      RequestBasket(
        items: {
          for (final e in draft.items.entries)
            if (e.value > 0) e.key: e.value,
        },
      ),
      catalog,
      option.toRequestOption(),
      'air',
    ))
      requestPiecePayload(piece),
    for (var i = 0; i < contents.pieceCount; i++)
      {
        'kind': (kinds.elementAtOrNull(i) ?? 'box') == 'bag'
            ? requestPieceOther
            : requestPieceBox,
        'description': i == 0
            ? contents.description(words)
            : words.label(kinds[i]),
        'photoPaths': i == 0 ? photoPaths : const <String>[],
        if (i == 0) 'inside': contents.insidePayload(words),
      },
  ];
}

/// The `submitPackageRequest` payload (docs/GUINEA_TO_USA.md §4.2): no
/// hand-over place, day or mode, the server sets them.
Map<String, Object?> toUsPayload(
  ToUsDraft draft,
  ToUsOption option,
  ToUsContentWords words, {
  required String idempotencyKey,
  required bool viaBusiness,
  RequestCatalog catalog = const RequestCatalog(),
  List<String> photoPaths = const [],
}) {
  final street = _tidy(draft.receiverStreet);
  final apartment = _tidy(draft.receiverApartment);
  final zip = draft.receiverZip.trim();
  return {
    'direction': toUsDirection,
    'businessId': option.businessId,
    'originCountryId': option.origin.id,
    'startedBy': draft.startedBy,
    'payer': draft.payer,
    'sender': {
      'name': draft.senderName.trim(),
      'phoneE164': toUsPhone(draft.senderPhone),
    },
    'receiver': {
      'name': draft.receiverName.trim(),
      'phoneE164': toUsPhone(draft.receiverPhone),
      'address': {
        'city': draft.receiverCity.trim(),
        'state': toUsStateCode(draft.receiverState),
        if (street.isNotEmpty) 'street': street,
        if (apartment.isNotEmpty) 'apartment': apartment,
        if (zip.isNotEmpty) 'zip': zip,
      },
    },
    if (draft.handoverWish.isNotEmpty) 'handoverWish': draft.handoverWish,
    if (draft.neededBy != null) 'neededBy': draft.neededBy!.toJson(),
    'pieces': toUsPieces(
      draft,
      option,
      words,
      catalog: catalog,
      photoPaths: photoPaths,
    ),
    'channel': 'app',
    'foundVia': viaBusiness ? 'business' : 'laawol',
    'language': words.lang.startsWith('fr') ? 'fr' : 'en',
    'idempotencyKey': idempotencyKey,
  };
}

// ---------------------------------------------------------------------------
// Links and places.
// ---------------------------------------------------------------------------

/// "New York, NY" (the city alone when the state is unknown).
String toUsPlaceText(String city, String state) => [
  _text(city, 80),
  _text(state, 2).toUpperCase(),
].where((p) => p.isNotEmpty).join(', ');

/// "Kaloum office, Conakry": each part once.
String toUsOfficeText(String office, String city) =>
    {_text(office, 80), _text(city, 80)}.where((p) => p.isNotEmpty).join(', ');

/// The office with its address for a message; the city is said once.
String toUsFullOfficeText(String office, String address, String city) {
  bool named(String part) => part
      .toLowerCase()
      .split(RegExp(r',\s*'))
      .contains(city.trim().toLowerCase());
  final o = _text(office, 80);
  final a = _text(address);
  return {
    o,
    a,
    if (!named(o) && !named(a)) _text(city, 80),
  }.where((p) => p.isNotEmpty).join(', ');
}

/// WhatsApp with [message] written: to [phone] when it is known, else
/// WhatsApp asks who to send it to. Free: Laawol sends nothing.
Uri toUsWhatsAppLink(String phone, String message) => Uri.parse(
  'https://wa.me/${toUsPhone(phone).replaceAll('+', '')}'
  '?text=${Uri.encodeComponent(message)}',
);

/// A map search for the office, or null with no address.
Uri? toUsMapsLink(String address, [String city = '']) {
  final a = _text(address);
  final c = _text(city, 80);
  final where = [
    if (a.isNotEmpty) a,
    if (c.isNotEmpty && !a.toLowerCase().contains(c.toLowerCase())) c,
  ].join(', ');
  return where.isEmpty
      ? null
      : Uri.parse(
          'https://www.google.com/maps/search/?api=1'
          '&query=${Uri.encodeComponent(where)}',
        );
}

// ---------------------------------------------------------------------------
// The customer's page of a sent request.
// ---------------------------------------------------------------------------

/// A Guinea -> USA request as the customer reads it: from
/// `getPackageRequestByToken`, or from their own document.
class ToUsView {
  const ToUsView({
    this.originId = '',
    this.originName = '',
    this.startedBy = toUsSender,
    this.payer = toUsSender,
    this.receiverCity = '',
    this.receiverState = '',
    this.dropoff = const ToUsDropoff(),
    this.arrival = (city: '', state: ''),
    this.handoverMode = '',
    this.mailCents,
    this.handoverWish = '',
    this.dropoffMessageSent = false,
    this.companyHidden = false,
  });

  /// Null for any other request.
  static ToUsView? fromMap(Object? raw) {
    final r = _row(raw);
    if (_text(r['direction'], 20) != toUsDirection) return null;
    final toUs = _row(r['toUs']);
    final origin = _row(r['origin']);
    final address = _row(_row(r['receiver'])['address']);
    final handover = _row(toUs['handover']);
    String side(Object? v) => v == toUsReceiver ? toUsReceiver : toUsSender;
    String way(Object? v) => v == toUsPickup || v == toUsMail ? '$v' : '';
    String first(Object? a, Object? b, int max) {
      final t = _text(a, max);
      return t.isEmpty ? _text(b, max) : t;
    }

    final mailCents = handover['mailCents'];
    // The page's answer says so; a guest's own document still names the
    // company until it sends a price (docs/HIDE_BUSINESS_NAMES.md, rule 4).
    final total = _row(r['estimate'])['totalCents'];
    final hidden =
        toUs['companyHidden'] == true ||
        (toUs['namesHidden'] == true && !(total is num && total > 0));
    return ToUsView(
      originId: first(origin['id'], r['originCountryId'], 60),
      originName: first(origin['name'], r['originCountryName'], 80),
      startedBy: side(r['startedBy']),
      payer: side(r['payer']),
      receiverCity: first(r['receiverCity'], address['city'], 80),
      receiverState: first(
        r['receiverState'],
        address['state'],
        2,
      ).toUpperCase(),
      dropoff: hidden
          ? const ToUsDropoff()
          : ToUsDropoff.fromMap(toUs['dropoff']),
      companyHidden: hidden,
      arrival: _placeFrom(toUs['arrival']),
      handoverMode: way(handover['mode']),
      mailCents: mailCents is num ? mailCents.toInt() : null,
      handoverWish: way(toUs['handoverWish']),
      dropoffMessageSent:
          toUs['dropoffMessageSent'] == true ||
          _row(toUs['dropoffMessage'])['status'] == 'queued',
    );
  }

  final String originId;
  final String originName;
  final String startedBy;
  final String payer;
  final String receiverCity;
  final String receiverState;
  final ToUsDropoff dropoff;
  final ToUsPlace arrival;

  /// What the business decided: [toUsPickup], [toUsMail] or '' (not yet).
  final String handoverMode;
  final int? mailCents;

  /// What the receiver asked for on the form.
  final String handoverWish;
  final bool dropoffMessageSent;

  /// Not named, nor its office shown, until it sends a price.
  final bool companyHidden;

  /// The start country's city.
  String get originCity => originId == 'guinea' ? 'Conakry' : '';
  String get originCode => ToUsOrigin._codes[originId] ?? 'GN';

  /// It is mailed on: the business said so or, before it decides, the
  /// receiver asked for it.
  bool get mailed =>
      handoverMode == toUsMail ||
      (handoverMode.isEmpty && handoverWish == toUsMail);
}

enum ToUsMark { sent, office, plane, arrived, end }

typedef ToUsMarkState = ({ToUsMark mark, bool done, bool current});

/// The line on the request's page: request sent, brought to the office, on
/// the plane, arrived, handed over. [stage] is the tracking's wire word.
List<ToUsMarkState> toUsTimeline({
  required bool received,
  required String stage,
}) {
  const stages = [
    'waiting_container',
    'booked',
    'in_transit',
    'arrived',
    'delivered',
  ];
  final at = stages.indexOf(stage);
  final done = [true, received || at >= 0, at >= 2, at >= 3, at >= 4];
  final last = done.lastIndexOf(true);
  return [
    for (final mark in ToUsMark.values)
      (mark: mark, done: done[mark.index], current: mark.index == last),
  ];
}
