/// The price per kg a business answers an air request with, and one price
/// for each kind of device beside it (docs/PRICE_PER_KG.md, owner
/// 2026-12-21; R-3DXQF: a phone and a tablet do not cost the same).
///
/// Mirrors functions/package_per_kg.js (the authority) and
/// admin_web/src/lib/package-per-kg.ts, same cases
/// (functions/test/fixtures/per-kg-cases.json, copied into
/// test/package_per_kg_test.dart). Weights are whole tenths of a kilo.
/// Pure: no widgets, no Firebase.
library;

import 'package_inside.dart' show insideElectronics;
import 'package_requests.dart'
    show PackageRequest, RequestPiece, formatRequestCents, requestListCents;

/// What the total stands for while nobody knows the weight.
const perKgExampleTenths = 100;
const perKgSecondExampleTenths = 250;
const perKgMaxTenths = 9000;
const perKgMaxCents = 100000;
const perKgMaxDevicesCents = 10000000;
const _kgPerLb = 0.45359237;

bool _whole(Object? value, int min, int max) =>
    value is int && value >= min && value <= max;

/// A whole number sent as a double (JSON from a callable) reads as one.
Object? _num(Object? value) =>
    value is double && value.isFinite && value == value.roundToDouble()
    ? value.toInt()
    : value;

Map<String, dynamic> _map(Object? value) => value is Map
    ? {for (final e in value.entries) e.key.toString(): e.value}
    : const {};

List<Object?> _list(Object? value) => value is List ? value : const [];

List<String> _ids(Object? value) => [
  for (final v in _list(value))
    if (v != null && v.toString().isNotEmpty) v.toString(),
];

// ---------------------------------------------------------------------------
// The price and what a weight costs.
// ---------------------------------------------------------------------------

/// The lower price from [fromTenths] on.
class KgLower {
  const KgLower({required this.fromTenths, required this.cents});

  final int fromTenths;
  final int cents;

  Map<String, Object?> toMap() => {'fromTenths': fromTenths, 'cents': cents};

  @override
  bool operator ==(Object other) =>
      other is KgLower &&
      other.fromTenths == fromTenths &&
      other.cents == cents;

  @override
  int get hashCode => Object.hash(fromTenths, cents);
}

/// A price per kg and its lower price for more kilos.
class KgPrice {
  const KgPrice({required this.cents, this.lower});

  final int cents;
  final KgLower? lower;

  /// The `cents` / `lower` of a stored or sent price, or null.
  static KgPrice? read(Object? raw) {
    final m = _map(raw);
    final cents = _num(m['cents']);
    if (!_whole(cents, 1, perKgMaxCents)) return null;
    final lower = _map(m['lower']);
    final from = _num(lower['fromTenths']);
    final lowerCents = _num(lower['cents']);
    return KgPrice(
      cents: cents as int,
      lower:
          _whole(from, 1, perKgMaxTenths) &&
              _whole(lowerCents, 1, perKgMaxCents)
          ? KgLower(fromTenths: from as int, cents: lowerCents as int)
          : null,
    );
  }
}

/// What a weight costs: `rateCents` is the price of each kilo, null when
/// the lower price's first kilo set the amount.
typedef KgCost = ({int cents, int? rateCents, bool lowerUsed});

/// What [tenths] cost. Under the lower price's first kilo it never costs
/// more than that first kilo would: 19 kg is not dearer than 20 kg.
KgCost perKgCostOf(KgPrice price, int tenths) {
  int at(int rate, int weight) => (rate * weight / 10).round();
  final plain = (
    cents: at(price.cents, tenths),
    rateCents: price.cents,
    lowerUsed: false,
  );
  final lower = price.lower;
  if (lower == null) return plain;
  if (tenths >= lower.fromTenths) {
    return (
      cents: at(lower.cents, tenths),
      rateCents: lower.cents,
      lowerUsed: true,
    );
  }
  final cap = at(lower.cents, lower.fromTenths);
  return plain.cents > cap
      ? (cents: cap, rateCents: null, lowerUsed: true)
      : plain;
}

// ---------------------------------------------------------------------------
// Which pieces the scale prices, and the devices beside it.
// ---------------------------------------------------------------------------

/// One kind of device in one piece: each has its own price.
class PerKgDeviceRow {
  const PerKgDeviceRow({
    required this.pieceId,
    required this.id,
    this.quantity = 1,
    this.model = '',
  });

  final String pieceId;

  /// `phone`, `laptop`, `tablet` or `electronics`.
  final String id;
  final int quantity;

  /// As the customer typed it ("iPhone 18 Pro Max"); never translated.
  final String model;

  /// Its place in the form's device boxes.
  String get key => '$pieceId|$id';
}

class PerKgScope {
  const PerKgScope({
    this.weighedIds = const [],
    this.deviceIds = const [],
    this.deviceRows = const [],
    this.tenths,
  });

  /// The pieces the scale prices.
  final List<String> weighedIds;

  /// The pieces that hold electronics.
  final List<String> deviceIds;
  final List<PerKgDeviceRow> deviceRows;

  /// The weight the customer gave for every weighed piece; null when one
  /// is missing.
  final int? tenths;

  /// A price per kg can be given.
  bool get offered => weighedIds.isNotEmpty;

  /// Every piece the price per kg covers.
  Set<String> get coveredIds => {...weighedIds, ...deviceIds};
}

List<Map<String, dynamic>> _electronics(RequestPiece piece) => [
  for (final row in _list(_map(piece.inside)['electronics']))
    if (insideElectronics.contains(_map(row)['id'])) _map(row),
];

bool _hasDevices(RequestPiece piece) => _electronics(piece).isNotEmpty;

bool _hasGoods(RequestPiece piece) =>
    _list(_map(piece.inside)['goods']).isNotEmpty;

/// The server's `perKgScope`: air only; not a car, not a piece the price
/// list priced, not a declined piece. A piece of only electronics is not
/// weighed.
PerKgScope perKgScope(
  PackageRequest request, {
  Set<String> declined = const {},
}) {
  if (request.shipMode != 'air') return const PerKgScope();
  final pieces = [
    for (final piece in request.pieces)
      if (!declined.contains(piece.id) &&
          !piece.isCar &&
          requestListCents(request, piece) == null)
        piece,
  ];
  final deviceIds = [
    for (final p in pieces)
      if (_hasDevices(p)) p.id,
  ];
  final deviceRows = [
    for (final p in pieces)
      for (final row in _electronics(p))
        PerKgDeviceRow(
          pieceId: p.id,
          id: row['id'].toString(),
          quantity: _num(row['quantity']) is int && (row['quantity'] as num) > 0
              ? _num(row['quantity']) as int
              : 1,
          model: (row['model'] ?? '').toString().trim(),
        ),
  ];
  final weighed = [
    for (final p in pieces)
      if (!_hasDevices(p) || _hasGoods(p)) p,
  ];
  if (weighed.isEmpty) return const PerKgScope();
  int? tenths = 0;
  for (final piece in weighed) {
    final weight = _map(_map(piece.inside)['weight']);
    final value = weight['value'];
    if (value is! num || !(value > 0)) {
      tenths = null;
      break;
    }
    final kg = weight['unit'] == 'kg' ? value : value * _kgPerLb;
    final part = (kg * 10).round();
    tenths = tenths! + (part < 1 ? 1 : part);
  }
  if (tenths != null && tenths > perKgMaxTenths) tenths = null;
  return PerKgScope(
    weighedIds: [for (final p in weighed) p.id],
    deviceIds: deviceIds,
    deviceRows: deviceRows,
    tenths: tenths,
  );
}

// ---------------------------------------------------------------------------
// A price per kg as stored, sent or shown.
// ---------------------------------------------------------------------------

/// A device's own price.
class PerKgDevicePrice {
  const PerKgDevicePrice({
    required this.id,
    required this.cents,
    this.pieceId = '',
    this.quantity = 1,
    this.normalCents,
  });

  final String pieceId;
  final String id;
  final int quantity;
  final int cents;

  /// What it usually costs, shown crossed out beside [cents] (owner
  /// 2026-12-21: a discount on each device); null when not given. Only
  /// ever above [cents].
  final int? normalCents;
}

List<PerKgDevicePrice> _readDevices(Object? value) => [
  for (final raw in _list(value))
    if (_map(raw) case final m
        when insideElectronics.contains(m['id']) &&
            _whole(_num(m['cents']), 0, perKgMaxDevicesCents))
      PerKgDevicePrice(
        pieceId: (m['pieceId'] ?? '').toString(),
        id: m['id'].toString(),
        quantity: _num(m['quantity']) is int && (m['quantity'] as num) > 0
            ? _num(m['quantity']) as int
            : 1,
        cents: _num(m['cents']) as int,
        normalCents: switch (_num(m['normalCents'])) {
          final int n
              when _whole(n, 1, perKgMaxDevicesCents) &&
                  n > (_num(m['cents']) as int) =>
            n,
          _ => null,
        },
      ),
];

/// A price per kg: the stored `estimate.perKg`, what the form makes, and
/// what the customer's page shows.
class PerKgOffer extends KgPrice {
  const PerKgOffer({
    required super.cents,
    super.lower,
    this.tenths,
    this.weighedIds = const [],
    this.deviceIds = const [],
    this.devicesCents = 0,
    this.devices = const [],
    this.fixedCents = 0,
  });

  /// The weight the customer gave; null = the total is for 10 kg.
  final int? tenths;
  final List<String> weighedIds;
  final List<String> deviceIds;

  /// The devices' prices together.
  final int devicesCents;

  /// Each device's price; empty for a price sent before each had its own.
  final List<PerKgDevicePrice> devices;

  /// Everything in the total that the scale does not change (devices,
  /// other items, the pickup fee).
  final int fixedCents;

  bool get weightKnown => tenths != null;

  /// The whole price for a weight.
  int totalAt(int tenths) => perKgCostOf(this, tenths).cents + fixedCents;

  /// What is fixed that is not a device: other items and pickup.
  int get otherCents => fixedCents - devicesCents;

  /// Reads the customer's view (`perKg` with `fixedCents`) and the stored
  /// estimate (`estimate.perKg`, where [totalCents] gives what is fixed).
  /// Null when there is no price per kg.
  static PerKgOffer? read(Object? raw, {int? totalCents}) {
    final price = KgPrice.read(raw);
    if (price == null) return null;
    final m = _map(raw);
    final tenths = _num(m['tenths']);
    final devicesCents = _num(m['devicesCents']);
    final known = _whole(tenths, 1, perKgMaxTenths) ? tenths as int : null;
    final fixed = _num(m['fixedCents']);
    final base = PerKgOffer(
      cents: price.cents,
      lower: price.lower,
      tenths: known,
      weighedIds: _ids(m['weighedIds']),
      deviceIds: _ids(m['deviceIds']),
      devicesCents: _whole(devicesCents, 0, perKgMaxDevicesCents)
          ? devicesCents as int
          : 0,
      devices: _readDevices(m['devices']),
    );
    final int fixedCents;
    if (fixed is int) {
      fixedCents = fixed < 0 ? 0 : fixed;
    } else if (totalCents != null) {
      final rest =
          totalCents - perKgCostOf(base, known ?? perKgExampleTenths).cents;
      fixedCents = rest < 0 ? 0 : rest;
    } else {
      fixedCents = base.devicesCents;
    }
    return PerKgOffer(
      cents: base.cents,
      lower: base.lower,
      tenths: base.tenths,
      weighedIds: base.weighedIds,
      deviceIds: base.deviceIds,
      devicesCents: base.devicesCents,
      devices: base.devices,
      fixedCents: fixedCents,
    );
  }
}

/// The last price per kg sent on [request], or null.
PerKgOffer? storedPerKg(PackageRequest request) {
  final estimate = request.estimate;
  if (estimate == null) return null;
  return PerKgOffer.read(
    estimate.raw['perKg'],
    totalCents: estimate.totalCents,
  );
}

/// The server's `neverHigher`: whatever the scale says, [after] is never
/// above [before]. Both are per kg ([before] read with its total).
bool perKgNeverHigher({
  required PerKgOffer before,
  required int beforeTotalCents,
  required PerKgOffer after,
  required int afterTotalCents,
}) {
  int fixed(PerKgOffer o, int total) =>
      total - perKgCostOf(o, o.tenths ?? perKgExampleTenths).cents;
  final corners = [
    1,
    perKgExampleTenths,
    perKgSecondExampleTenths,
    perKgMaxTenths,
  ];
  for (final o in [before, after]) {
    final lower = o.lower;
    if (lower == null) continue;
    final from = lower.fromTenths;
    final cap = (from * lower.cents) ~/ o.cents;
    corners.addAll([
      from,
      from - 1 < 1 ? 1 : from - 1,
      cap < 1 ? 1 : cap,
      cap + 1,
    ]);
  }
  final fa = fixed(after, afterTotalCents);
  final fb = fixed(before, beforeTotalCents);
  return corners.every(
    (t) =>
        perKgCostOf(after, t).cents + fa <= perKgCostOf(before, t).cents + fb,
  );
}

// ---------------------------------------------------------------------------
// The business's form.
// ---------------------------------------------------------------------------

/// What a money or kilo box keeps of what was typed or pasted: figures and
/// one decimal mark ("." or "," for French), never letters.
String kgNumbersOnly(String typed) {
  final out = StringBuffer();
  var mark = false;
  for (final ch in typed.split('')) {
    if (RegExp(r'\d').hasMatch(ch)) {
      out.write(ch);
    } else if ((ch == '.' || ch == ',') && !mark) {
      mark = true;
      out.write(ch);
    }
  }
  return out.toString();
}

/// Typed dollars to cents ("12", "12.5", "12,50"), null when it is not an
/// amount.
int? readKgDollars(String typed) {
  final raw = typed.trim().replaceFirst(',', '.');
  if (!RegExp(r'^\d{1,6}(\.\d{1,2})?$').hasMatch(raw)) return null;
  return (double.parse(raw) * 100).round();
}

/// Typed kilos to tenths ("23.5", "23,5"), null when it is not a weight up
/// to 900 kg.
int? readKgTenths(String typed) {
  final raw = typed.trim().replaceFirst(',', '.');
  if (!RegExp(r'^\d{1,4}(\.\d{1,2})?$').hasMatch(raw)) return null;
  final tenths = (double.parse(raw) * 10).round();
  return tenths >= 1 && tenths <= perKgMaxTenths ? tenths : null;
}

/// Cents back in a box: "12", "12.50" ("12,50" in French).
String kgDollarsInput(int cents, String lang) {
  final value = cents % 100 == 0
      ? '${cents ~/ 100}'
      : (cents / 100).toStringAsFixed(2);
  return lang == 'fr' ? value.replaceFirst('.', ',') : value;
}

/// Tenths back in a box: "20", "23.5".
String kgTenthsInput(int tenths, String lang) => kgNumber(tenths, lang);

/// What the form holds, as typed.
class PerKgDraft {
  const PerKgDraft({
    this.on = true,
    this.price = '',
    this.lowerOn = false,
    this.from = '',
    this.lowerPrice = '',
    this.devices = const {},
    this.normals = const {},
    this.remember = true,
  });

  /// "Price per kg" (true) or "One price".
  final bool on;
  final String price;
  final bool lowerOn;
  final String from;
  final String lowerPrice;

  /// By [PerKgDeviceRow.key].
  final Map<String, String> devices;

  /// Each device's "Normal price ($, optional)", by [PerKgDeviceRow.key].
  final Map<String, String> normals;
  final bool remember;

  PerKgDraft copyWith({
    bool? on,
    String? price,
    bool? lowerOn,
    String? from,
    String? lowerPrice,
    Map<String, String>? devices,
    Map<String, String>? normals,
    bool? remember,
  }) => PerKgDraft(
    on: on ?? this.on,
    price: price ?? this.price,
    lowerOn: lowerOn ?? this.lowerOn,
    from: from ?? this.from,
    lowerPrice: lowerPrice ?? this.lowerPrice,
    devices: devices ?? this.devices,
    normals: normals ?? this.normals,
    remember: remember ?? this.remember,
  );

  /// A price put back in the boxes (the last one sent, or the remembered
  /// one); the devices stay as they are.
  PerKgDraft withPrice(KgPrice price, String lang) => copyWith(
    price: kgDollarsInput(price.cents, lang),
    lowerOn: price.lower != null,
    from: price.lower == null
        ? ''
        : kgTenthsInput(price.lower!.fromTenths, lang),
    lowerPrice: price.lower == null
        ? ''
        : kgDollarsInput(price.lower!.cents, lang),
  );
}

/// What the form opens with: the price sent before, else per kg with empty
/// boxes - unless a person sent one price before.
PerKgDraft openPerKgDraft(PackageRequest request, String lang) {
  final estimate = request.estimate;
  final last = storedPerKg(request);
  final sentByPerson =
      estimate != null && estimate.version > 0 && !estimate.auto;
  var draft = PerKgDraft(on: last != null || !sentByPerson);
  if (last == null) return draft;
  draft = draft.withPrice(last, lang);
  final rows = perKgScope(request).deviceRows;
  final devices = <String, String>{};
  if (last.devices.isNotEmpty) {
    for (final d in last.devices) {
      devices['${d.pieceId}|${d.id}'] = kgDollarsInput(d.cents, lang);
    }
  } else if (rows.length == 1 && last.deviceIds.isNotEmpty) {
    // One price for several devices cannot be split: only a single one
    // goes back in its box.
    devices[rows.first.key] = kgDollarsInput(last.devicesCents, lang);
  }
  return draft.copyWith(
    devices: devices,
    normals: {
      for (final d in last.devices)
        if (d.normalCents != null)
          '${d.pieceId}|${d.id}': kgDollarsInput(d.normalCents!, lang),
    },
  );
}

/// The form as a price, or the first problem (the server's code).
({PerKgOffer? perKg, String error}) readPerKgDraft(
  PerKgDraft draft,
  PerKgScope scope,
) {
  ({PerKgOffer? perKg, String error}) fail(String code) =>
      (perKg: null, error: code);
  final cents = readKgDollars(draft.price);
  if (!_whole(cents, 1, perKgMaxCents)) return fail('per_kg_invalid');
  KgLower? lower;
  if (draft.lowerOn) {
    final from = readKgTenths(draft.from);
    final lowerCents = readKgDollars(draft.lowerPrice);
    if (from == null || !_whole(lowerCents, 1, perKgMaxCents)) {
      return fail('per_kg_lower_invalid');
    }
    if (lowerCents! >= cents!) return fail('per_kg_lower_not_lower');
    lower = KgLower(fromTenths: from, cents: lowerCents);
  }
  final devices = <PerKgDevicePrice>[];
  for (final row in scope.deviceRows) {
    final typed = readKgDollars(draft.devices[row.key] ?? '');
    if (!_whole(typed, 0, perKgMaxDevicesCents)) {
      return fail('per_kg_devices_required');
    }
    // Optional; when typed it is never below the price, and it is kept
    // only when it is higher (the server's rule).
    final normalTyped = (draft.normals[row.key] ?? '').trim();
    final normal = normalTyped.isEmpty ? null : readKgDollars(normalTyped);
    if (normalTyped.isNotEmpty &&
        (!_whole(normal, 1, perKgMaxDevicesCents) || normal! < typed!)) {
      return fail('normal_price_below');
    }
    devices.add(
      PerKgDevicePrice(
        pieceId: row.pieceId,
        id: row.id,
        quantity: row.quantity,
        cents: typed!,
        normalCents: normal != null && normal > typed ? normal : null,
      ),
    );
  }
  final devicesCents = devices.fold(0, (sum, d) => sum + d.cents);
  if (devicesCents > perKgMaxDevicesCents) {
    return fail('per_kg_devices_required');
  }
  return (
    perKg: PerKgOffer(
      cents: cents!,
      lower: lower,
      tenths: scope.tenths,
      weighedIds: scope.weighedIds,
      deviceIds: scope.deviceIds,
      devicesCents: devicesCents,
      devices: devices,
      fixedCents: devicesCents,
    ),
    error: '',
  );
}

/// `sendPackageEstimate`'s `perKg`.
Map<String, Object?> perKgPayload(PerKgOffer perKg, {bool remember = true}) => {
  'cents': perKg.cents,
  if (perKg.lower != null) 'lower': perKg.lower!.toMap(),
  if (perKg.devices.isNotEmpty)
    'devices': [
      for (final d in perKg.devices)
        {
          'pieceId': d.pieceId,
          'id': d.id,
          'cents': d.cents,
          'normalCents': ?d.normalCents,
        },
    ],
  'remember': remember,
};

/// The estimate total the form adds up: the kilos (for the customer's
/// weight, else 10 kg), the devices, and [restCents] (the other pieces
/// and the pickup fee).
int perKgFormTotal(PerKgOffer perKg, int restCents) =>
    perKgCostOf(perKg, perKg.tenths ?? perKgExampleTenths).cents +
    perKg.devicesCents +
    restCents;

// ---------------------------------------------------------------------------
// Words (amounts and weights; the sentences are in the ARB files).
// ---------------------------------------------------------------------------

/// "$15", "$34.82", "15 $", "34,82 $": cents only when there are some.
String perKgMoney(int cents) => formatRequestCents(
  cents < 0 ? 0 : cents,
).replaceFirst(RegExp(r'[.,]00(?=\s\$$|$)'), '');

/// "20", "23.5", "23,5".
String kgNumber(int tenths, String lang) {
  final value = tenths % 10 == 0
      ? '${tenths ~/ 10}'
      : (tenths / 10).toStringAsFixed(1);
  return lang == 'fr' ? value.replaceFirst('.', ',') : value;
}

/// "20 kg", "23,5 kg".
String kgText(int tenths, String lang) => '${kgNumber(tenths, lang)} kg';

/// One line of a price for its devices: "Phone", "2 × Tablet".
typedef PerKgDeviceLine = ({
  String id,
  int quantity,
  int cents,
  int? normalCents,
});

/// The lines of a price for its devices: one each, or one for all of an
/// older price (its `id` is '').
List<PerKgDeviceLine> perKgDeviceLines(PerKgOffer price) {
  if (price.devices.isNotEmpty) {
    return [
      for (final d in price.devices)
        (
          id: d.id,
          quantity: d.quantity,
          cents: d.cents,
          normalCents: d.normalCents,
        ),
    ];
  }
  return price.devicesCents > 0
      ? [(id: '', quantity: 1, cents: price.devicesCents, normalCents: null)]
      : const [];
}
