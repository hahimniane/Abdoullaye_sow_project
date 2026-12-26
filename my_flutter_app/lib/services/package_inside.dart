/// "What is inside?" on an air package (docs/PACKAGE_INSIDE.md).
///
/// Mirrors functions/package_inside.js and admin_web/src/lib/package-inside.ts:
/// phones and other electronics say how many and the price paid for one (air
/// prices them on value); everything else is a plain pick, weighed at
/// drop-off, with an optional weight the customer may know.
library;

import 'phone_catalog.dart';

const insideElectronics = ['phone', 'laptop', 'tablet', 'electronics'];
const insideGoods = ['clothes', 'shoes', 'food', 'beauty', 'medicine', 'other'];

const insideMaxQuantity = 50;
const insideMaxPaidCents = 10000000;

/// 1,000,000,000 GNF, kept in hundredths like every price paid.
const insideMaxPaidCentsGnf = 100000000000;
const insideMaxOtherText = 60;
const insideMaxModel = 40;
const insideMaxWeightLb = 2000.0;
const insideMaxWeightKg = 900.0;

/// New or second hand (owner 12/19): required for every phone or electronic
/// item, like its price.
const insideConditions = ['new', 'used'];

bool isInsideElectronic(String id) => insideElectronics.contains(id);

/// Names a picture in the reader's language (the form passes its l10n).
typedef InsideLabel = String Function(String id);

/// What a number box keeps of what was typed or pasted: figures, commas and
/// one point, never letters (the website's numbersOnly).
String numbersOnly(String typed) {
  final kept = typed.replaceAll(RegExp(r'[^0-9.,]'), '');
  final point = kept.indexOf('.');
  return point < 0
      ? kept
      : kept.substring(0, point + 1) +
            kept.substring(point + 1).replaceAll('.', '');
}

/// "900", "$1,200", "450,50" to cents, or null when it does not read as a
/// price.
int? readPaidCents(String typed) {
  var raw = typed.replaceAll(RegExp(r'[$\s]'), '');
  raw = raw.replaceFirstMapped(RegExp(r',(\d{1,2})$'), (m) => '.${m[1]}');
  raw = raw.replaceAll(',', '');
  if (!RegExp(r'^\d+(\.\d{1,2})?$').hasMatch(raw)) return null;
  final cents = (double.parse(raw) * 100).round();
  return cents >= 1 && cents <= insideMaxPaidCents ? cents : null;
}

/// A price typed in Guinean francs ("8000000", "8 000 000", "8.000.000") to
/// hundredths of a franc (the server keeps every price that way), or null.
/// Francs are whole: no decimals.
int? readPaidGnf(String typed) {
  final raw = typed
      .replaceAll(RegExp('GNF', caseSensitive: false), '')
      .replaceAll(RegExp('[\\s.,\u00a0\u202f]'), '');
  if (raw.length > 12 || !RegExp(r'^\d+$').hasMatch(raw)) return null;
  final cents = int.parse(raw) * 100;
  return cents >= 100 && cents <= insideMaxPaidCentsGnf ? cents : null;
}

/// A typed price in its money: `GNF` (hundredths of a franc) or dollars.
int? readPaidIn(String typed, String? currency) =>
    currency == 'GNF' ? readPaidGnf(typed) : readPaidCents(typed);

/// A phone, tablet or laptop is priced on its model: it needs at least the
/// brand ("Samsung"). Other electronics stay optional (R-XNVZF, 2026-12-21;
/// the server's NEEDS_MODEL).
const insideNeedsModel = ['phone', 'laptop', 'tablet'];

/// The model's words, spaces made single ('' when none).
String cleanInsideModel(String? typed) =>
    (typed ?? '').replaceAll(RegExp(r'\s+'), ' ').trim();

/// Whether the "model" is only the price again ("1300" under a phone bought
/// for $1,300). The server's modelIsPrice, rule for rule.
bool insideModelIsPrice(String model, int paidCents) {
  final bare = model
      .replaceAll(RegExp(r'USD|GNF|dollars?|[$\s]', caseSensitive: false), '')
      .replaceFirstMapped(RegExp(r'[.,](\d{1,2})$'), (m) => '.${m[1]}')
      .replaceAll(RegExp(r'[.,](?=\d{3})'), '');
  if (!RegExp(r'^\d+(\.\d{1,2})?$').hasMatch(bare)) return false;
  return (double.parse(bare) * 100).round() == paidCents;
}

/// Whether [id] has the model it needs: always for one that needs none; else
/// some words that are not just the price paid ([paidCents], in the money
/// typed; null when there is no readable price).
bool insideModelGiven(String id, String? typed, int? paidCents) {
  if (!insideNeedsModel.contains(id)) return true;
  final model = cleanInsideModel(typed);
  return model.isNotEmpty &&
      !(paidCents != null && insideModelIsPrice(model, paidCents));
}

/// A typed weight ("10", "10,5") to a tenth, or null when blank or out of
/// range.
double? readInsideWeight(String typed, String unit) {
  final raw = typed.trim().replaceFirst(',', '.');
  if (!RegExp(r'^\d+(\.\d+)?$').hasMatch(raw)) return null;
  final value = (double.parse(raw) * 10).round() / 10;
  final max = unit == 'kg' ? insideMaxWeightKg : insideMaxWeightLb;
  return value >= 0.1 && value <= max ? value : null;
}

/// What the customer tapped and typed, as the form keeps it.
class InsideDraft {
  InsideDraft({this.weightUnit = 'lb'});

  final picks = <String>[];
  final counts = <String, int>{};
  final paid = <String, String>{};

  /// The money each price is typed in: `GNF`, or dollars when absent (only
  /// the Guinea -> USA form asks, docs/GUINEA_TO_USA.md).
  final currencies = <String, String>{};

  /// "Which one?" per electronic (optional), as typed.
  final models = <String, String>{};

  /// "Which phone?" where [models] alone cannot say it: `typed` when the box
  /// to write in is open, `choose` when a brand has no model answer yet, and
  /// the brand it is about. '' = read the words.
  String phoneStep = '';
  String phoneBrand = '';

  /// What the two phone lists show.
  PhoneChoice get phoneChoice => phoneStep.isEmpty
      ? readPhone(models['phone'] ?? '')
      : (brand: phoneBrand, model: '', typed: phoneStep == 'typed');

  /// `new` or `used` per electronic, as tapped.
  final conditions = <String, String>{};
  String otherText = '';
  String weight = '';
  String weightUnit;

  /// Kept in a saved form (package_request_draft.dart): what was typed,
  /// as typed.
  Map<String, Object?> toJson() => {
    'picks': [...picks],
    'counts': {...counts},
    'paid': {...paid},
    if (currencies.isNotEmpty) 'currencies': {...currencies},
    'models': {...models},
    if (phoneStep.isNotEmpty) 'phoneStep': phoneStep,
    if (phoneStep.isNotEmpty) 'phoneBrand': phoneBrand,
    'conditions': {...conditions},
    'otherText': otherText,
    'weight': weight,
    'weightUnit': weightUnit,
  };

  /// A saved one back; anything unreadable is left out, never a crash.
  static InsideDraft fromJson(Object? raw) {
    final d = InsideDraft();
    if (raw is! Map) return d;
    final known = {...insideElectronics, ...insideGoods};
    final picks = raw['picks'];
    if (picks is List) {
      for (final p in picks) {
        if (known.contains(p) && !d.picks.contains(p)) d.picks.add(p as String);
      }
    }
    final counts = raw['counts'];
    if (counts is Map) {
      counts.forEach((k, v) {
        if (isInsideElectronic('$k') && v is int) {
          d.counts['$k'] = v.clamp(1, insideMaxQuantity);
        }
      });
    }
    final paid = raw['paid'];
    if (paid is Map) {
      paid.forEach((k, v) {
        if (isInsideElectronic('$k') && v is String && v.length <= 20) {
          d.paid['$k'] = numbersOnly(v);
        }
      });
    }
    final currencies = raw['currencies'];
    if (currencies is Map) {
      currencies.forEach((k, v) {
        if (isInsideElectronic('$k') && (v == 'GNF' || v == 'USD')) {
          d.currencies['$k'] = v as String;
        }
      });
    }
    final models = raw['models'];
    if (models is Map) {
      models.forEach((k, v) {
        if (isInsideElectronic('$k') && v is String) {
          d.models['$k'] = v.length > insideMaxModel
              ? v.substring(0, insideMaxModel)
              : v;
        }
      });
    }
    final step = raw['phoneStep'];
    final brand = raw['phoneBrand'];
    final listed = brand is String && phoneBrandById(brand) != null;
    if (step == 'typed' && (listed || brand == otherPhoneBrand) ||
        step == 'choose' && listed) {
      d
        ..phoneStep = step as String
        ..phoneBrand = brand as String;
    }
    final conditions = raw['conditions'];
    if (conditions is Map) {
      conditions.forEach((k, v) {
        if (isInsideElectronic('$k') && insideConditions.contains(v)) {
          d.conditions['$k'] = v as String;
        }
      });
    }
    String text(Object? v, int max) =>
        v is String ? (v.length > max ? v.substring(0, max) : v) : '';
    d
      ..otherText = text(raw['otherText'], insideMaxOtherText)
      ..weight = numbersOnly(text(raw['weight'], 10))
      ..weightUnit = raw['weightUnit'] == 'kg' ? 'kg' : 'lb';
    return d;
  }

  /// What was typed for "Which one?", tidy and cut to the limit ('' if none).
  String modelOf(String id) {
    final m = (models[id] ?? '').replaceAll(RegExp(r'\s+'), ' ').trim();
    return m.length > insideMaxModel
        ? m.substring(0, insideMaxModel).trim()
        : m;
  }

  bool picked(String id) => picks.contains(id);

  void toggle(String id) {
    if (!picks.remove(id)) picks.add(id);
  }

  int countOf(String id) {
    final n = counts[id];
    return n != null && n >= 1 ? n : 1;
  }

  bool get hasGoods => insideGoods.any(picks.contains);

  /// The first thing still missing, top to bottom, named as the picker's
  /// `focusField`: `paid:<id>` for a phone with no (or an unreadable) price,
  /// `condition:<id>` when nobody said new or second hand, `model:<id>` for a
  /// phone, tablet or laptop with no brand or model, `other` for an
  /// Other with no words, `weight` for one that does not read; '' when there
  /// is none.
  String firstProblemField() {
    for (final id in insideElectronics) {
      if (!picks.contains(id)) continue;
      if (readPaidIn((paid[id] ?? '').trim(), currencies[id]) == null) {
        return 'paid:$id';
      }
      if (!conditions.containsKey(id)) return 'condition:$id';
      final cents = readPaidIn((paid[id] ?? '').trim(), currencies[id]);
      if (!insideModelGiven(id, models[id], cents)) return 'model:$id';
    }
    if (picks.contains('other') && otherText.trim().isEmpty) return 'other';
    return weightUnreadable ? 'weight' : '';
  }

  /// A weight is typed but cannot be one (0, or far too heavy).
  bool get weightUnreadable =>
      weight.trim().isNotEmpty && readInsideWeight(weight, weightUnit) == null;

  /// What is wrong, as the server's codes (empty when it can be sent).
  List<String> problems() {
    final out = <String>[];
    void add(String code) {
      if (!out.contains(code)) out.add(code);
    }

    if (picks.isEmpty) add('inside_empty');
    for (final id in picks) {
      if (!isInsideElectronic(id)) continue;
      final typed = (paid[id] ?? '').trim();
      if (typed.isEmpty) {
        add('inside_paid_required');
      } else if (readPaidIn(typed, currencies[id]) == null) {
        add('inside_paid_invalid');
      }
      if (!conditions.containsKey(id)) add('inside_condition_required');
      if (!insideModelGiven(
        id,
        models[id],
        readPaidIn(typed, currencies[id]),
      )) {
        add('inside_model_required');
      }
    }
    for (final id in picks) {
      if (isInsideElectronic(id) && modelOf(id).length > insideMaxModel) {
        add('text_too_long');
      }
    }
    if (picks.contains('other') && otherText.trim().isEmpty) {
      add('inside_other_required');
    }
    if (otherText.trim().length > insideMaxOtherText) add('text_too_long');
    if (weightUnreadable) {
      add(weightUnit == 'kg' ? 'weight_kg_invalid' : 'weight_invalid');
    }
    return out;
  }

  /// The `inside` a piece sends, picks in the order of the pictures.
  Map<String, Object?> toPayload() {
    final goods = [
      for (final id in insideGoods)
        if (picks.contains(id)) id,
    ];
    final other = goods.contains('other')
        ? otherText.replaceAll(RegExp(r'\s+'), ' ').trim()
        : '';
    final w = readInsideWeight(weight, weightUnit);
    return {
      'electronics': [
        for (final id in insideElectronics)
          if (picks.contains(id))
            {
              'id': id,
              'quantity': countOf(id),
              'paidCents': readPaidIn(paid[id] ?? '', currencies[id]) ?? 0,
              if (currencies[id] == 'GNF') 'currency': 'GNF',
              if (modelOf(id).isNotEmpty) 'model': modelOf(id),
              'condition': ?conditions[id],
            },
      ],
      'goods': goods,
      if (other.isNotEmpty)
        'otherText': other.length > insideMaxOtherText
            ? other.substring(0, insideMaxOtherText)
            : other,
      if (w != null) 'weight': {'value': w, 'unit': weightUnit},
    };
  }

  /// "Phone, Clothes": what a row or a reminder calls this package.
  String names(InsideLabel label) => [
    for (final id in [...insideElectronics, ...insideGoods])
      if (picks.contains(id))
        id == 'other' && otherText.trim().isNotEmpty
            ? otherText.trim()
            : isInsideElectronic(id) && modelOf(id).isNotEmpty
            ? '${label(id)} (${modelOf(id)})'
            : label(id),
  ].join(', ');
}

/// One electronic row of a stored `inside`; [model] is '' when not typed,
/// [condition] `new`, `used` or '' (an app from before it was asked).
/// [currency] is `GNF` when [paidCents] are hundredths of a Guinean franc
/// (Guinea -> USA, docs/GUINEA_TO_USA.md section 12), else '' = dollars.
typedef InsideItem = ({
  String id,
  int quantity,
  int paidCents,
  String currency,
  String model,
  String condition,
});

/// Where a business sees what the item sells for today (owner 12/19: some
/// customers write $200 for a $400 phone). Only the model goes in the search;
/// null when there is none, or when it is a phone brand alone. The website's
/// marketPriceUrl.
Uri? marketPriceUrl(InsideItem row) {
  final model = row.model.trim();
  if (model.isEmpty ||
      phoneBrands.any((b) => b.name.toLowerCase() == model.toLowerCase())) {
    return null;
  }
  final words = '$model ${row.condition == 'used' ? 'used price' : 'price'}';
  return Uri.parse(
    'https://www.google.com/search?q=${Uri.encodeComponent(words)}',
  );
}

/// A stored `inside` as staff read it.
class InsideView {
  const InsideView({
    required this.electronics,
    required this.goods,
    this.otherText = '',
    this.weight,
    this.weightUnit = 'lb',
  });

  final List<InsideItem> electronics;
  final List<String> goods;
  final String otherText;
  final double? weight;
  final String weightUnit;

  /// Null when there is nothing readable.
  static InsideView? from(Object? raw) {
    if (raw is! Map) return null;
    final electronics = <InsideItem>[];
    for (final e
        in raw['electronics'] is List ? raw['electronics'] as List : const []) {
      if (e is! Map) continue;
      final id = (e['id'] ?? '').toString();
      final q = e['quantity'];
      final p = e['paidCents'];
      if (isInsideElectronic(id) && q is num && p is num) {
        final m = e['model'];
        electronics.add((
          id: id,
          quantity: q.toInt(),
          paidCents: p.toInt(),
          currency: e['currency'] == 'GNF' ? 'GNF' : '',
          model: m is String ? m.trim() : '',
          condition: insideConditions.contains(e['condition'])
              ? e['condition'] as String
              : '',
        ));
      }
    }
    final goods = [
      for (final g in raw['goods'] is List ? raw['goods'] as List : const [])
        if (insideGoods.contains(g.toString())) g.toString(),
    ];
    if (electronics.isEmpty && goods.isEmpty) return null;
    final w = raw['weight'];
    return InsideView(
      electronics: electronics,
      goods: goods,
      otherText: (raw['otherText'] ?? '').toString(),
      weight: w is Map && w['value'] is num
          ? (w['value'] as num).toDouble()
          : null,
      weightUnit: w is Map && w['unit'] == 'kg' ? 'kg' : 'lb',
    );
  }

  static String _dollars(int cents) {
    final whole = cents % 100 == 0;
    final dollars = cents ~/ 100;
    final grouped = dollars.toString().replaceAllMapped(
      RegExp(r'(\d)(?=(\d{3})+$)'),
      (m) => '${m[1]},',
    );
    return whole
        ? '\$$grouped'
        : '\$$grouped.${(cents % 100).toString().padLeft(2, '0')}';
  }

  /// "\$900", "\$1,200.50".
  static String dollars(int cents) => _dollars(cents);

  /// A price paid in its money: "\$900", or "8,000,000 GNF" ("8 000 000 GNF"
  /// in French): the website's paidText.
  static String paidText(InsideItem row, String lang) {
    if (row.currency != 'GNF') return _dollars(row.paidCents);
    final francs = (row.paidCents / 100).round().toString().replaceAllMapped(
      RegExp(r'(\d)(?=(\d{3})+$)'),
      (m) => '${m[1]}${lang.startsWith('fr') ? '\u00a0' : ','}',
    );
    return '$francs GNF';
  }

  /// "2 × Phone" or "Phone".
  static String itemName(InsideItem row, InsideLabel label) {
    final name = row.model.isEmpty
        ? label(row.id)
        : '${label(row.id)} (${row.model})';
    return row.quantity > 1 ? '${row.quantity} × $name' : name;
  }

  /// "Clothes, Shoes".
  String goodsLine(InsideLabel label) => [
    for (final id in goods)
      id == 'other' && otherText.isNotEmpty ? otherText : label(id),
  ].join(', ');

  /// "2 × Phone, Clothes": what a row calls this package.
  String names(InsideLabel label) => [
    for (final row in electronics) itemName(row, label),
    if (goods.isNotEmpty) goodsLine(label),
  ].join(', ');

  /// The weight number as the reader writes it ("40.5" / "40,5"), or ''.
  String weightText(String lang) {
    final w = weight;
    if (w == null) return '';
    final s = w == w.roundToDouble() ? w.toInt().toString() : w.toString();
    return lang == 'fr' ? s.replaceAll('.', ',') : s;
  }
}
