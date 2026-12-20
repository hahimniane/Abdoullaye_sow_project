/// The check before Send (docs/AI_REQUEST_CHECK.md), the app's side: the
/// items as the contract sends them (item facts only), the word list and the
/// validation (a copy of functions/request_ai_check.js and
/// admin_web/src/lib/request-check.ts; all three run
/// functions/test/fixtures/request-ai-check-cases.json), and what a tapped
/// answer does to the form.
///
/// Pure: no Firebase, no widgets.
library;

import 'dart:convert';

import '../l10n/app_localizations.dart';
import 'package_inside.dart';
import 'package_price_list.dart' show foldAccents;

const maxCheckQuestions = 2;

/// The longest a tap on Send waits for the check before sending anyway.
const checkWait = Duration(seconds: 3);

const checkItemKinds = [
  'barrel',
  'box',
  'item',
  'weight',
  'other',
  'package',
  'car',
];
const _insideIds = [
  'phone',
  'laptop',
  'tablet',
  'electronics',
  'clothes',
  'shoes',
  'food',
  'beauty',
  'medicine',
  'other',
];

/// Every air picture a "Something else / Other" can move to (never `other`).
final checkAirTargets = [
  for (final id in _insideIds)
    if (id != 'other') id,
];
const checkSeaTargets = ['barrel', 'box', 'car'];
final checkSetKinds = [...checkAirTargets, ...checkSeaTargets];
const checkFields = ['description', 'model', 'paid', 'car', 'mode'];

/// Things priced on what the customer paid (owner 12/19: a phone with no
/// price never goes through).
const checkPricedKinds = ['phone', 'laptop', 'tablet', 'electronics'];

/// True when a question asks whether something is a phone / laptop / tablet /
/// electronics: then there is no "Send anyway", the customer answers Yes
/// (and writes the price) or No (owner 12/19, same as the website).
bool checkMustAnswer(List<CheckQuestion> questions) => questions.any(
  (q) => q.choices.any(
    (c) =>
        c.action.type == 'set_kind' && checkPricedKinds.contains(c.action.kind),
  ),
);

const _limitItems = 30;
const _limitDescription = 200;
const _limitOtherText = 60;
const _limitCount = 50;
const _limitText = 140;
const _limitLabel = 40;
const _limitChoices = 3;

// ---------------------------------------------------------------------------
// The shapes (docs/AI_REQUEST_CHECK.md §3).
// ---------------------------------------------------------------------------

/// `set_kind` (with [kind]), `focus_field` (with [field]) or `keep`.
class CheckAction {
  const CheckAction.setKind(this.kind) : type = 'set_kind', field = '';
  const CheckAction.focusField(this.field) : type = 'focus_field', kind = '';
  const CheckAction.keep() : type = 'keep', kind = '', field = '';

  final String type;
  final String kind;
  final String field;

  bool get isKeep => type == 'keep';

  Map<String, Object?> toJson() => switch (type) {
    'set_kind' => {'type': type, 'kind': kind},
    'focus_field' => {'type': type, 'field': field},
    _ => {'type': type},
  };

  @override
  bool operator ==(Object other) =>
      other is CheckAction &&
      other.type == type &&
      other.kind == kind &&
      other.field == field;

  @override
  int get hashCode => Object.hash(type, kind, field);
}

class CheckChoice {
  const CheckChoice(this.label, this.action);

  final String label;
  final CheckAction action;

  Map<String, Object?> toJson() => {'label': label, 'action': action.toJson()};
}

class CheckQuestion {
  const CheckQuestion({
    required this.id,
    required this.itemId,
    required this.text,
    required this.choices,
  });

  final String id;

  /// An input item id; null only for a question about Sea or Air.
  final String? itemId;
  final String text;
  final List<CheckChoice> choices;

  Map<String, Object?> toJson() => {
    'id': id,
    'itemId': itemId,
    'text': text,
    'choices': [for (final c in choices) c.toJson()],
  };
}

/// One electronic row of a package's `inside`.
typedef CheckElectronic = ({
  String id,
  int quantity,
  int paidCents,
  String model,
});

class CheckInside {
  const CheckInside({
    this.picks = const [],
    this.otherText = '',
    this.electronics = const [],
    this.weight,
  });

  final List<String> picks;
  final String otherText;
  final List<CheckElectronic> electronics;
  final ({num value, String unit})? weight;

  Map<String, Object?> toJson() => {
    'picks': picks,
    if (otherText.isNotEmpty) 'otherText': otherText,
    'electronics': [
      for (final e in electronics)
        {
          'id': e.id,
          'quantity': e.quantity,
          'paidCents': e.paidCents,
          if (e.model.isNotEmpty) 'model': e.model,
        },
    ],
    if (weight case final w?) 'weight': {'value': w.value, 'unit': w.unit},
  };

  static CheckInside fromJson(Object? raw) {
    final m = raw is Map ? raw : const {};
    final picks = m['picks'];
    final weight = m['weight'];
    return CheckInside(
      picks: [
        if (picks is List)
          for (final p in picks)
            if (p is String) p,
      ],
      otherText: m['otherText'] is String ? m['otherText'] as String : '',
      electronics: [
        if (m['electronics'] case final List list)
          for (final e in list)
            if (e is Map)
              (
                id: '${e['id'] ?? ''}',
                quantity: e['quantity'] is num
                    ? (e['quantity'] as num).toInt()
                    : 1,
                paidCents: e['paidCents'] is num
                    ? (e['paidCents'] as num).toInt()
                    : 0,
                model: e['model'] is String ? e['model'] as String : '',
              ),
      ],
      weight: weight is Map && weight['value'] is num
          ? (
              value: weight['value'] as num,
              unit: weight['unit'] == 'kg' ? 'kg' : 'lb',
            )
          : null,
    );
  }
}

class CheckItem {
  const CheckItem({
    required this.id,
    required this.kind,
    this.description = '',
    this.count = 1,
    this.inside,
    this.weight,
    this.box,
    this.car,
  });

  /// The form's own line id (unique, at most 64 characters).
  final String id;

  /// One of [checkItemKinds].
  final String kind;
  final String description;
  final int count;
  final CheckInside? inside;
  final ({num value, String unit})? weight;
  final ({String size, List<num>? dimsIn})? box;
  final ({String year, String make, String model, bool? runs})? car;

  List<String> get picks =>
      kind == 'package' ? inside?.picks ?? const [] : const [];

  Map<String, Object?> toJson() => {
    'id': id,
    'kind': kind,
    'description': description,
    'count': count,
    if (inside case final i?) 'inside': i.toJson(),
    if (weight case final w?) 'weight': {'value': w.value, 'unit': w.unit},
    if (box case final b?)
      'box': {
        'size': b.size,
        if (b.dimsIn case final d? when d.length == 3)
          'dimsIn': {'l': d[0], 'w': d[1], 'h': d[2]},
      },
    if (car case final c?)
      'car': {
        'year': c.year,
        'make': c.make,
        'model': c.model,
        if (c.runs != null) 'runs': c.runs,
      },
  };

  /// An item as the fixtures write it (the tests' way in).
  static CheckItem fromJson(Object? raw) {
    final m = raw is Map ? raw : const {};
    final weight = m['weight'];
    final car = m['car'];
    return CheckItem(
      id: '${m['id'] ?? ''}',
      kind: '${m['kind'] ?? ''}',
      description: m['description'] is String ? m['description'] as String : '',
      count: m['count'] is num ? (m['count'] as num).toInt() : 1,
      inside: m['inside'] == null ? null : CheckInside.fromJson(m['inside']),
      weight: weight is Map && weight['value'] is num
          ? (
              value: weight['value'] as num,
              unit: weight['unit'] == 'kg' ? 'kg' : 'lb',
            )
          : null,
      car: car is Map
          ? (
              year: '${car['year'] ?? ''}',
              make: '${car['make'] ?? ''}',
              model: '${car['model'] ?? ''}',
              runs: car['runs'] is bool ? car['runs'] as bool : null,
            )
          : null,
    );
  }
}

class CheckInput {
  const CheckInput({
    required this.lang,
    required this.mode,
    required this.items,
    this.country,
    this.direction = 'to_africa',
    this.draftId = '',
    this.kinds,
    this.stage = '',
  });

  /// "en" or "fr".
  final String lang;

  /// "sea", "air" or null.
  final String? mode;
  final String? country;
  final String? direction;
  final String draftId;

  /// The set_kind targets the form offers right now; null = any.
  final List<String>? kinds;

  /// [electronicsStage] while the form is filled in (§9), '' before Send.
  final String stage;
  final List<CheckItem> items;

  Map<String, Object?> toJson() => {
    'lang': lang,
    'mode': mode,
    'country': country,
    'direction': direction,
    if (draftId.isNotEmpty) 'draftId': draftId,
    if (kinds != null) 'kinds': kinds,
    if (stage.isNotEmpty) 'stage': stage,
    'items': [for (final i in items) i.toJson()],
  };

  /// The same form, other lines (the electronics stage keeps some of them).
  CheckInput _with(List<CheckItem> items, {String? stage}) => CheckInput(
    lang: lang,
    mode: mode,
    country: country,
    direction: direction,
    draftId: draftId,
    kinds: kinds,
    stage: stage ?? this.stage,
    items: items,
  );

  /// The same basket asks the same check (the draft id aside).
  String get signature => jsonEncode({...toJson(), 'draftId': ''});

  /// The fixtures' input, as the server cleans it.
  static CheckInput fromJson(Map<String, Object?> raw) {
    final kinds = raw['kinds'];
    return CheckInput(
      lang: raw['lang'] == 'fr' ? 'fr' : 'en',
      mode: raw['mode'] == 'sea' || raw['mode'] == 'air'
          ? raw['mode'] as String
          : null,
      country: raw['country'] is String ? raw['country'] as String : null,
      direction: raw['direction'] == 'to_africa' ? 'to_africa' : null,
      kinds: kinds is List
          ? [
              for (final k in checkSetKinds)
                if (kinds.contains(k)) k,
            ]
          : null,
      items: [
        if (raw['items'] case final List list)
          for (final i in list) CheckItem.fromJson(i),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// The form's lines as the contract sends them (§3.1): item facts only.
// ---------------------------------------------------------------------------

/// The set_kind targets this form offers right now (§4.1).
List<String> offeredCheckKinds(
  String mode, {
  required bool barrel,
  required bool cars,
}) {
  if (mode == 'air') return [...checkAirTargets];
  return [if (barrel) 'barrel', 'box', if (cars) 'car'];
}

String _oneLine(String value, int max) {
  final text = value.replaceAll(RegExp(r'\s+'), ' ').trim();
  return text.length > max ? text.substring(0, max) : text;
}

int _count(int n) => n.clamp(1, _limitCount);

CheckItem checkBarrelItem(String id, int quantity) =>
    CheckItem(id: id, kind: 'barrel', count: _count(quantity));

CheckItem checkListItem(String id, String label, int quantity) => CheckItem(
  id: id,
  kind: 'item',
  description: _oneLine(label, _limitDescription),
  count: _count(quantity),
);

/// [categoryName] in English, as the website sends it.
CheckItem checkWeightItem(
  String id,
  String categoryName, {
  num? value,
  String unit = 'lb',
}) => CheckItem(
  id: id,
  kind: 'weight',
  description: categoryName,
  weight: value == null ? null : (value: value, unit: unit),
);

CheckItem checkBoxItem(
  String id, {
  required String size,
  List<num>? dimsIn,
  int quantity = 1,
}) => CheckItem(
  id: id,
  kind: 'box',
  count: _count(quantity),
  box: (size: size, dimsIn: dimsIn),
);

/// Never the VIN.
CheckItem checkCarItem(
  String id, {
  required String year,
  required String make,
  required String model,
  bool? runs,
}) => CheckItem(
  id: id,
  kind: 'car',
  car: (
    year: RegExp(r'^\d{4}$').hasMatch(year) ? year : '',
    make: _oneLine(make, 40),
    model: _oneLine(model, 40),
    runs: runs,
  ),
);

/// "Something else": by sea the words typed; by air a package with its
/// pictures (never a photo).
CheckItem checkElseItem(
  String id, {
  required bool air,
  String description = '',
  InsideDraft? inside,
}) {
  if (!air) {
    return CheckItem(
      id: id,
      kind: 'other',
      description: _oneLine(description, _limitDescription),
    );
  }
  final d = inside ?? InsideDraft();
  final payload = d.toPayload();
  final weight = payload['weight'];
  return CheckItem(
    id: id,
    kind: 'package',
    inside: CheckInside(
      picks: [
        for (final p in _insideIds)
          if (d.picks.contains(p)) p,
      ],
      otherText: d.picks.contains('other')
          ? _oneLine(d.otherText, _limitOtherText)
          : '',
      electronics: [
        for (final e in payload['electronics'] as List)
          if (e is Map)
            (
              id: '${e['id']}',
              quantity: e['quantity'] as int,
              paidCents: e['paidCents'] as int,
              model: e['model'] is String ? e['model'] as String : '',
            ),
      ],
      weight: weight is Map
          ? (value: weight['value'] as num, unit: '${weight['unit']}')
          : null,
    ),
  );
}

/// The callable's input for these lines (§3.1).
CheckInput checkInputFor(
  List<CheckItem> items, {
  required String lang,
  required String mode,
  required String countryId,
  required String draftId,
  required List<String> kinds,
}) => CheckInput(
  lang: lang == 'fr' ? 'fr' : 'en',
  mode: mode == 'sea' || mode == 'air' ? mode : null,
  country: RegExp(r'^[a-z]{2,3}$', caseSensitive: false).hasMatch(countryId)
      ? countryId.toLowerCase()
      : null,
  direction: 'to_africa',
  draftId: draftId,
  kinds: kinds,
  items: items.length > _limitItems ? items.sublist(0, _limitItems) : items,
);

// ---------------------------------------------------------------------------
// What each item may be asked (§4) - as functions/request_ai_check.js.
// ---------------------------------------------------------------------------

List<String> checkSetKindTargets(CheckInput input, CheckItem item) {
  bool offered(String kind) => input.kinds?.contains(kind) ?? true;
  final picks = item.picks;
  if (input.mode == 'air' && picks.contains('other')) {
    return [
      for (final k in checkAirTargets)
        if (offered(k) && !picks.contains(k)) k,
    ];
  }
  if (input.mode == 'sea' && item.kind == 'other') {
    return [
      for (final k in checkSeaTargets)
        if (offered(k)) k,
    ];
  }
  return const [];
}

List<String> checkFocusFields(CheckInput input, CheckItem? item) {
  if (item == null) return const ['mode'];
  final picks = item.picks;
  return [
    if (item.kind == 'other' || picks.contains('other')) 'description',
    if (picks.any(isInsideElectronic)) ...['model', 'paid'],
    if (item.kind == 'car') 'car',
    'mode',
  ];
}

// ---------------------------------------------------------------------------
// The word list (no AI) - as functions/request_ai_check.js.
// ---------------------------------------------------------------------------

/// Whole words, lower case, accents removed.
List<String> checkWordsOf(String text) => foldAccents(
  text,
).split(RegExp(r'[^a-z0-9]+')).where((w) => w.isNotEmpty).toList();

bool _hasWord(List<String> words, List<String> list) => words.any(
  (w) =>
      list.contains(w) ||
      (w.length > 3 &&
          w.endsWith('s') &&
          list.contains(w.substring(0, w.length - 1))),
);

typedef _Rule = ({String kind, List<String> words, List<String> unless});

const _tvWords = ['tv', 'tvs', 'tele', 'television', 'televiseur'];
const List<_Rule> _airRules = [
  (kind: 'electronics', words: _tvWords, unless: []),
  (
    kind: 'laptop',
    words: [
      'laptop',
      'ordinateur',
      'ordi',
      'computer',
      'macbook',
      'chromebook',
      'pc',
    ],
    unless: [],
  ),
  (
    kind: 'tablet',
    words: ['tablet', 'tablette', 'ipad'],
    unless: [
      'chocolat',
      'chocolate',
      'medicament',
      'medicine',
      'vitamin',
      'vitamine',
      'paracetamol',
    ],
  ),
  (
    kind: 'phone',
    words: [
      'phone',
      'telephone',
      'iphone',
      'smartphone',
      'samsung',
      'galaxy',
      'portable',
      'cellphone',
      'cellulaire',
      'tecno',
      'infinix',
      'itel',
      'huawei',
    ],
    unless: [
      'charger',
      'chargeur',
      'coque',
      'case',
      'cable',
      'ecouteur',
      'earphone',
      'earbud',
      'accessoire',
      'accessory',
    ],
  ),
  (
    kind: 'clothes',
    words: ['clothes', 'clothing', 'vetement', 'habit'],
    unless: [],
  ),
  (
    kind: 'shoes',
    words: ['shoes', 'shoe', 'chaussure', 'sneakers', 'sandale', 'sandal'],
    unless: [],
  ),
  (kind: 'food', words: ['food', 'nourriture', 'aliment'], unless: []),
  (
    kind: 'medicine',
    words: ['medicine', 'medicament', 'medication'],
    unless: [],
  ),
  (
    kind: 'beauty',
    words: [
      'cosmetics',
      'cosmetique',
      'maquillage',
      'makeup',
      'parfum',
      'perfume',
    ],
    unless: [],
  ),
];
const List<_Rule> _seaRules = [
  (
    kind: 'car',
    words: [
      'car',
      'voiture',
      'vehicule',
      'vehicle',
      'toyota',
      'honda',
      'nissan',
      'lexus',
      'hyundai',
      'mercedes',
    ],
    unless: [
      'part',
      'piece',
      'pneu',
      'tire',
      'tyre',
      'moteur',
      'engine',
      'jante',
      'rim',
      'jouet',
      'toy',
    ],
  ),
  (kind: 'barrel', words: ['barrel', 'baril', 'fut', 'drum'], unless: []),
  (
    kind: 'box',
    words: ['box', 'boxes', 'carton', 'boite', 'caisse'],
    unless: [],
  ),
];

/// The word-list questions in the reader's language: ARB strings, pinned to
/// the server's by the shared fixture.
class CheckCopy {
  const CheckCopy(
    this._ask,
    this.no, {
    required this.electronic,
    required this.anotherDevice,
  });

  /// "Is this a phone?" / "Yes, a phone" for a set_kind target.
  final (String, String) Function(String kind) _ask;
  final String no;

  /// "Is this electronic?" / "Yes" (§9.3).
  final (String, String) electronic;

  /// "Yes, another device" (§9.3).
  final String anotherDevice;

  (String, String) ask(String kind) => _ask(kind);

  factory CheckCopy.of(AppLocalizations l10n) => CheckCopy(
    (kind) => switch (kind) {
      'phone' => (l10n.rqcAskPhone, l10n.rqcYesPhone),
      'laptop' => (l10n.rqcAskLaptop, l10n.rqcYesLaptop),
      'tablet' => (l10n.rqcAskTablet, l10n.rqcYesTablet),
      'electronics' => (l10n.rqcAskTv, l10n.rqcYesTv),
      'clothes' => (l10n.rqcAskClothes, l10n.rqcYesClothes),
      'shoes' => (l10n.rqcAskShoes, l10n.rqcYesShoes),
      'food' => (l10n.rqcAskFood, l10n.rqcYesFood),
      'medicine' => (l10n.rqcAskMedicine, l10n.rqcYesMedicine),
      'beauty' => (l10n.rqcAskBeauty, l10n.rqcYesBeauty),
      'barrel' => (l10n.rqcAskBarrel, l10n.rqcYesBarrel),
      'box' => (l10n.rqcAskBox, l10n.rqcYesBox),
      _ => (l10n.rqcAskCar, l10n.rqcYesCar),
    },
    l10n.rqcNo,
    electronic: (l10n.rqcAskElectronic, l10n.rqcYes),
    anotherDevice: l10n.rqcYesAnotherDevice,
  );
}

/// The picture the words ask about; null when it is already ticked, unless
/// [evenTicked].
String? _wordListKind(
  CheckInput input,
  CheckItem item, {
  bool evenTicked = false,
}) {
  String text;
  List<_Rule> rules;
  if (input.mode == 'air' && item.picks.contains('other')) {
    text = item.inside?.otherText ?? '';
    rules = _airRules;
  } else if (input.mode == 'sea' && item.kind == 'other') {
    text = item.description;
    rules = _seaRules;
    if (_hasWord(checkWordsOf(text), _tvWords)) return null;
  } else {
    return null;
  }
  final words = checkWordsOf(text);
  if (words.isEmpty) return null;
  final targets = checkSetKindTargets(input, item);
  for (final rule in rules) {
    if (!_hasWord(words, rule.words)) continue;
    if (rule.unless.isNotEmpty && _hasWord(words, rule.unless)) continue;
    return evenTicked || targets.contains(rule.kind) ? rule.kind : null;
  }
  return null;
}

/// The word-list questions (at most 2, in item order), in [copy]'s language.
List<CheckQuestion> wordListQuestions(CheckInput input, CheckCopy copy) {
  final out = <CheckQuestion>[];
  for (final item in input.items) {
    if (out.length >= maxCheckQuestions) break;
    final kind = _wordListKind(input, item);
    if (kind == null) continue;
    final (text, yes) = copy.ask(kind);
    out.add(
      CheckQuestion(
        id: 'wl-${item.id}',
        itemId: item.id,
        text: text,
        choices: [
          CheckChoice(yes, CheckAction.setKind(kind)),
          CheckChoice(copy.no, const CheckAction.keep()),
        ],
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// "Is it electronic?" while filling in (§9): asked right under the Other
// field, misspelled or not.
// ---------------------------------------------------------------------------

const electronicsStage = 'electronics';

/// The words under Other, however they are spaced or capitalised.
String _sameWords(CheckItem item) =>
    _oneLine(item.inside?.otherText ?? '', _limitOtherText).toLowerCase();

/// Only the air packages whose Other has words; null when there is nothing
/// to ask about.
CheckInput? electronicsInput(CheckInput input) {
  if (input.mode != 'air') return null;
  final items = [
    for (final item in input.items)
      if (item.picks.contains('other') && _sameWords(item).isNotEmpty) item,
  ];
  return items.isEmpty ? null : input._with(items, stage: electronicsStage);
}

/// Which lines are a device (line id -> phone, laptop, tablet or
/// electronics; a line that is not there is not electronic), and whether the
/// AI read the words.
typedef ElectronicsReading = ({bool checked, Map<String, String> kinds});

/// The callable's answer for [input]; null when it cannot be used (an old
/// server answers without `electronics`). Unknown lines and kinds are left
/// out.
ElectronicsReading? readElectronics(Object? raw, CheckInput input) {
  final rows = raw is Map ? raw['electronics'] : null;
  if (rows is! List) return null;
  final ids = {for (final item in input.items) item.id};
  final kinds = <String, String>{};
  for (final row in rows) {
    if (row is! Map) continue;
    final id = row['id'];
    final kind = row['kind'];
    if (id is String &&
        kind is String &&
        ids.contains(id) &&
        checkPricedKinds.contains(kind)) {
      kinds.putIfAbsent(id, () => kind);
    }
  }
  return (checked: (raw as Map)['checked'] == true, kinds: kinds);
}

/// The word list's reading, the four device kinds only: when the call failed
/// or is slow.
ElectronicsReading wordListElectronics(CheckInput input) {
  final kinds = <String, String>{};
  for (final item in input.items) {
    final kind = _wordListKind(input, item, evenTicked: true);
    if (kind != null && checkPricedKinds.contains(kind)) kinds[item.id] = kind;
  }
  return (checked: false, kinds: kinds);
}

/// "Is this a phone?" with "Yes, a phone", "Yes, another device" (the guess
/// can be the wrong device: a "No" must never let a phone through) and "No".
/// A picture already ticked in this package becomes "Is this electronic?";
/// null when that one is ticked too.
CheckQuestion? electronicsQuestion(
  CheckItem item,
  String kind,
  CheckCopy copy,
) {
  if (!checkPricedKinds.contains(kind)) return null;
  final ticked = item.picks;
  final target = ticked.contains(kind) ? 'electronics' : kind;
  if (ticked.contains(target)) return null;
  final (text, yes) = target == 'electronics'
      ? copy.electronic
      : copy.ask(target);
  return CheckQuestion(
    id: 'el-${item.id}',
    itemId: item.id,
    text: text,
    choices: [
      CheckChoice(yes, CheckAction.setKind(target)),
      if (target != 'electronics' && !ticked.contains('electronics'))
        CheckChoice(
          copy.anotherDevice,
          const CheckAction.setKind('electronics'),
        ),
      CheckChoice(copy.no, const CheckAction.keep()),
    ],
  );
}

class _ElectronicsRow {
  /// Null while the answer is on its way; '' = not electronic.
  String? kind;
  bool checked = false;
  bool answered = false;
}

/// What is known about each line's words: the same words on the same line
/// are never asked about twice, and other words start afresh.
class ElectronicsMemory {
  final _rows = <String, _ElectronicsRow>{};

  static String _key(CheckItem item) => '${item.id}\n${_sameWords(item)}';

  /// The lines of [input] nobody asked about yet, now marked as asked; null
  /// when there is none.
  CheckInput? start(CheckInput input) {
    final asked = electronicsInput(input);
    if (asked == null) return null;
    final fresh = [
      for (final item in asked.items)
        if (!_rows.containsKey(_key(item))) item,
    ];
    for (final item in fresh) {
      _rows[_key(item)] = _ElectronicsRow();
    }
    return fresh.isEmpty ? null : asked._with(fresh);
  }

  /// The answer for [input]'s lines; null = the call failed or is slow. What
  /// the AI did not read is looked up in the word list as well. An answer
  /// that comes later never changes a question already on the screen or
  /// answered.
  void settle(CheckInput input, ElectronicsReading? reading) {
    final words = wordListElectronics(input);
    final checked = reading?.checked ?? false;
    for (final item in input.items) {
      final row = _rows[_key(item)];
      if (row == null || row.answered || (row.kind ?? '').isNotEmpty) continue;
      final kind = reading?.kinds[item.id];
      row
        ..kind = kind ?? (checked ? '' : words.kinds[item.id] ?? '')
        ..checked = checked;
    }
  }

  /// The question open under this line's words, or null.
  CheckQuestion? question(CheckItem item, CheckCopy copy) {
    if (!item.picks.contains('other')) return null;
    final row = _rows[_key(item)];
    if (row == null || row.answered) return null;
    return electronicsQuestion(item, row.kind ?? '', copy);
  }

  /// "No": the customer said it is not a device (here or before Send). A
  /// "Yes" is not kept: the words leave Other, and typed there again they
  /// are asked about again.
  void answeredNo(CheckItem item) =>
      (_rows[_key(item)] ??= _ElectronicsRow()).answered = true;

  /// Nothing more to ask about a device for these words: the customer said
  /// No, or the AI read them and they are not electronic.
  bool isSettled(CheckItem item) {
    final row = _rows[_key(item)];
    return row != null && (row.answered || (row.checked && row.kind == ''));
  }

  /// The questions before Send without the device ones already settled here.
  List<CheckQuestion> keepOpen(
    List<CheckQuestion> questions,
    CheckInput input,
  ) => [
    for (final q in questions)
      if (!checkMustAnswer([q]) ||
          !input.items.any((item) => item.id == q.itemId && isSettled(item)))
        q,
  ];
}

const _genericWords = {
  'un',
  'une',
  'le',
  'la',
  'mon',
  'ma',
  'my',
  'a',
  'an',
  'the',
  'de',
  'des',
  'phone',
  'telephone',
  'portable',
  'smartphone',
  'cellphone',
  'laptop',
  'ordinateur',
  'ordi',
  'computer',
  'pc',
  'tablet',
  'tablette',
  'tv',
  'tele',
  'television',
  'televiseur',
};

/// The typed words worth keeping in "Which one?" ("samsung s23"), '' when
/// they only name the thing ("un téléphone").
String modelFromWords(String text) {
  bool generic(String word) =>
      _genericWords.contains(word) ||
      (word.endsWith('s') &&
          _genericWords.contains(word.substring(0, word.length - 1)));
  return checkWordsOf(text).every(generic)
      ? ''
      : _oneLine(text, insideMaxModel).trim();
}

// ---------------------------------------------------------------------------
// Validation (any answer is checked again here: never trust the wire).
// ---------------------------------------------------------------------------

final _banned = RegExp(
  [
    r'[$€£]',
    r'\b\d+\s*(?:usd|dollars?|cfa|fcfa|gnf)\b',
    r'\bf\s?cfa\b',
    r'\bco[uû]ts?\b',
    r'\bcosts?\b',
    r'\btarif',
    r'\bcheap',
    r'\bcher\b',
    r'\bd[ée]part',
    r'\bleaves? on\b',
    r'\bpartira',
    r'\bpart le\b',
    r'\bship(?:s|ping)? date\b',
  ].join('|'),
  caseSensitive: false,
);

CheckAction? _cleanAction(Object? raw) {
  if (raw is! Map) return null;
  final kind = raw['kind'];
  final field = raw['field'];
  return switch (raw['type']) {
    'set_kind' when kind is String && checkSetKinds.contains(kind) =>
      CheckAction.setKind(kind),
    'focus_field' when field is String && checkFields.contains(field) =>
      CheckAction.focusField(field),
    'keep' => const CheckAction.keep(),
    _ => null,
  };
}

bool _actionFits(CheckInput input, CheckItem? item, CheckAction action) {
  if (action.isKeep) return true;
  if (action.type == 'set_kind') {
    return item != null &&
        checkSetKindTargets(input, item).contains(action.kind);
  }
  return checkFocusFields(input, item).contains(action.field);
}

String _squash(Object? value) =>
    value is String ? value.replaceAll(RegExp(r'\s+'), ' ').trim() : '';

/// Only questions that fit the contract and this basket; anything else is
/// dropped (never repaired).
List<CheckQuestion> validateCheckQuestions(
  Object? raw,
  CheckInput input, {
  List<String> exclude = const [],
  int max = maxCheckQuestions,
  String idPrefix = 'ai',
}) {
  final list = raw is Map && raw['questions'] is List
      ? raw['questions'] as List
      : const [];
  final asked = {...exclude};
  final out = <CheckQuestion>[];
  for (final entry in list.take(6)) {
    if (out.length >= max) break;
    if (entry is! Map) continue;
    final rawId = entry['itemId'];
    final itemId = rawId is String && rawId.trim().isNotEmpty
        ? rawId.trim()
        : null;
    CheckItem? item;
    if (itemId != null) {
      for (final row in input.items) {
        if (row.id == itemId) {
          item = row;
          break;
        }
      }
      if (item == null) continue;
    }
    final key = itemId ?? '';
    if (asked.contains(key)) continue;
    final text = _squash(entry['text']);
    if (text.length < 3 || text.length > _limitText || _banned.hasMatch(text)) {
      continue;
    }
    final choices = <CheckChoice>[];
    final labels = <String>{};
    final rawChoices = entry['choices'] is List
        ? (entry['choices'] as List).take(6)
        : const [];
    for (final c in rawChoices) {
      if (choices.length >= _limitChoices) break;
      final choice = c is Map ? c : const {};
      final label = _squash(choice['label']);
      final action = _cleanAction(choice['action']);
      if (label.isEmpty ||
          label.length > _limitLabel ||
          _banned.hasMatch(label) ||
          action == null ||
          labels.contains(label.toLowerCase()) ||
          !_actionFits(input, item, action)) {
        continue;
      }
      labels.add(label.toLowerCase());
      choices.add(CheckChoice(label, action));
    }
    final fixes = choices.where((c) => !c.action.isKeep).toList();
    if (fixes.isEmpty) continue;
    if (item == null &&
        fixes.any(
          (c) => c.action.type != 'focus_field' || c.action.field != 'mode',
        )) {
      continue;
    }
    asked.add(key);
    out.add(
      CheckQuestion(
        id: '$idPrefix-${out.length + 1}',
        itemId: itemId,
        text: text,
        choices: choices,
      ),
    );
  }
  return out;
}

/// The callable's answer, checked again against the basket it was asked
/// about.
List<CheckQuestion> readCheckResult(Object? raw, CheckInput input) =>
    validateCheckQuestions(raw, input, idPrefix: 'q');

// ---------------------------------------------------------------------------
// What a tapped answer does to the form (§4).
// ---------------------------------------------------------------------------

enum CheckFixKind {
  /// Nothing changes ("No", or an answer that no longer fits).
  none,

  /// Back to "Sea or Air?".
  mode,

  /// Open the items on [CheckFix.itemId]'s [CheckFix.field] (no change).
  focus,

  /// Air: swap the Other picture for [CheckFix.target], clear its words.
  movePicture,

  /// Sea: remove the line, one more barrel.
  toBarrel,

  /// Sea: the line becomes a box (photos kept), opened on the items.
  toBox,

  /// Sea: the line becomes a car (photos kept), opened on the items.
  toCar,
}

class CheckFix {
  const CheckFix(
    this.kind, {
    this.itemId = '',
    this.target = '',
    this.field = '',
    this.insideId = '',
  });

  static const none = CheckFix(CheckFixKind.none);

  final CheckFixKind kind;
  final String itemId;

  /// The picture a [CheckFixKind.movePicture] moves to.
  final String target;

  /// The field opened after the fix ('' = stay on the last look):
  /// description, model, paid, car, box.
  final String field;

  /// The electronic picture [field] belongs to (model / paid).
  final String insideId;

  /// The fix needs typing: the items open on [field].
  bool get opensItems => field.isNotEmpty;
}

/// What one answer does. An answer that no longer fits the form changes
/// nothing (as `applyCheckAction` on the website).
CheckFix planCheckFix(CheckInput input, String? itemId, CheckAction action) {
  if (action.isKeep) return CheckFix.none;
  if (action.type == 'focus_field' && action.field == 'mode') {
    return const CheckFix(CheckFixKind.mode);
  }
  CheckItem? item;
  for (final row in input.items) {
    if (row.id == itemId) item = row;
  }
  if (item == null) return CheckFix.none;
  if (action.type == 'focus_field') {
    final first = action.field == 'model' || action.field == 'paid'
        ? item.picks.where(isInsideElectronic).firstOrNull ?? ''
        : '';
    return CheckFix(
      CheckFixKind.focus,
      itemId: item.id,
      field: action.field,
      insideId: first,
    );
  }
  if (action.type != 'set_kind') return CheckFix.none;
  if (input.mode == 'air') {
    if (item.kind != 'package' ||
        !item.picks.contains('other') ||
        !checkAirTargets.contains(action.kind)) {
      return CheckFix.none;
    }
    // Electronics are priced on what was paid: that field is required, so
    // it opens.
    final electronic = isInsideElectronic(action.kind);
    return CheckFix(
      CheckFixKind.movePicture,
      itemId: item.id,
      target: action.kind,
      field: electronic ? 'paid' : '',
      insideId: electronic ? action.kind : '',
    );
  }
  if (item.kind != 'other') return CheckFix.none;
  return switch (action.kind) {
    'barrel' => CheckFix(CheckFixKind.toBarrel, itemId: item.id),
    'box' => CheckFix(CheckFixKind.toBox, itemId: item.id, field: 'box'),
    'car' => CheckFix(CheckFixKind.toCar, itemId: item.id, field: 'car'),
    _ => CheckFix.none,
  };
}

/// Air: the Other picture becomes [kind] (kept last, as the website does)
/// and the words under Other are cleared. "samsung s23" is kept as the
/// device's "Which one?" (§9.4), never over a model already typed.
void moveInsidePicture(InsideDraft draft, String kind) {
  if (draft.picked('other') &&
      isInsideElectronic(kind) &&
      draft.modelOf(kind).isEmpty) {
    final model = modelFromWords(draft.otherText);
    if (model.isNotEmpty) {
      draft.models[kind] = model;
      // The two phone lists read these words, not what was there before.
      if (kind == 'phone') draft.phoneStep = '';
    }
  }
  final keep = [
    for (final p in draft.picks)
      if (p != 'other' && p != kind) p,
  ];
  draft.picks
    ..clear()
    ..addAll([...keep, kind]);
  draft.otherText = '';
}
