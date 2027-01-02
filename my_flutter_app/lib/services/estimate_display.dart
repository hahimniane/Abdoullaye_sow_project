// Mirror of functions/estimate_display.js and admin_web/src/lib/estimate-display.ts
// (docs/PRICE_CLARITY.md): Free, quoted and list lines, the normal price and
// what the customer saves. Same fixture: functions/test/fixtures/estimate-display-cases.json.

/// One line of what the customer is shown.
class ClarityLine {
  const ClarityLine({
    required this.id,
    required this.cents,
    required this.free,
    required this.quoted,
    required this.normalCents,
    required this.savedCents,
  });

  final String id;
  final int cents;
  final bool free;
  final bool quoted;
  final int? normalCents;
  final int savedCents;
}

/// What the customer is shown for an estimate.
class Clarity {
  const Clarity({
    required this.oneTotal,
    required this.itemsCents,
    required this.lines,
    required this.normalItemsCents,
    required this.savedCents,
    this.forAll = false,
  });

  final bool oneTotal;
  final int itemsCents;
  final List<ClarityLine> lines;
  final int? normalItemsCents;
  final int savedCents;

  /// The price holds only while everything on the list is sent
  /// (docs/DISCOUNT_FOR_EVERYTHING.md); the server sets it on an offer's
  /// `clarity`.
  final bool forAll;

  ClarityLine? lineOf(String id) {
    for (final line in lines) {
      if (line.id == id) return line;
    }
    return null;
  }
}

/// The same price with no normal price and no saving: on a request Laawol
/// handles each company's FINAL price shows alone, never a "was" from the
/// best-price round (docs/LAAWOL_HANDLES.md: say less).
Clarity? withoutSavings(Clarity? clarity) => clarity == null
    ? null
    : Clarity(
        oneTotal: clarity.oneTotal,
        itemsCents: clarity.itemsCents,
        lines: [
          for (final l in clarity.lines)
            ClarityLine(
              id: l.id,
              cents: l.cents,
              free: l.free,
              quoted: l.quoted,
              normalCents: null,
              savedCents: 0,
            ),
        ],
        normalItemsCents: null,
        savedCents: 0,
      );

bool _isCents(Object? v) => v is num && v == v.truncate() && v >= 0;

int? _centsOrNull(Object? v) => _isCents(v) ? (v as num).toInt() : null;

Map<String, Object?> _rowOf(Object? v) =>
    v is Map ? v.map((k, val) => MapEntry('$k', val)) : const {};

List<Object?> _rowsOf(Object? v) => v is List ? v : const [];

/// A piece's list price (the server's listCentsOf).
int? listCentsOf(Map<String, Object?>? request, Map<String, Object?>? piece) {
  final own = _centsOrNull(piece?['listCents']);
  if (own != null) return own;
  final versions = <Map<String, Object?>>[
    for (final e in _rowsOf(request?['estimateHistory']))
      if (e is Map) _rowOf(e),
    if (request?['estimate'] is Map) _rowOf(request?['estimate']),
  ];
  for (final e in versions) {
    if (e['auto'] == true) {
      for (final r in _rowsOf(e['pieces'])) {
        final row = _rowOf(r);
        if (row['id'] == piece?['id']) {
          final c = _centsOrNull(row['cents']);
          if (c != null) return c;
          break;
        }
      }
      break;
    }
  }
  final priced = versions.any((e) => e['auto'] != true);
  if (!priced) return _centsOrNull(piece?['estimateCents']);
  return null;
}

/// A row's normal price: the list price, else the typed "Normal price".
int? normalCentsOf(Map<String, Object?>? row) {
  final list = _centsOrNull(row?['listCents']);
  if (list != null) return list;
  final normal = _centsOrNull(row?['normalCents']);
  if (normal != null && normal > 0) return normal;
  return null;
}

/// What the customer is shown for an estimate (the server's estimateSavings).
Clarity estimateSavings(Map<String, Object?>? estimate) {
  final rows = [for (final r in _rowsOf(estimate?['pieces'])) _rowOf(r)];
  final oneTotal = estimate?['oneTotal'] == true;
  final itemsCents = rows.fold<int>(
    0,
    (sum, r) => sum + (_centsOrNull(r['cents']) ?? 0),
  );
  final lines = <ClarityLine>[
    for (final row in rows)
      () {
        final cents = _centsOrNull(row['cents']) ?? 0;
        final normal = normalCentsOf(row);
        final saved = !oneTotal && normal != null && normal > cents
            ? normal - cents
            : 0;
        return ClarityLine(
          id: '${row['id'] ?? ''}',
          cents: cents,
          free: row['free'] == true,
          quoted: _centsOrNull(row['listCents']) == null,
          normalCents: saved > 0 ? normal : null,
          savedCents: saved,
        );
      }(),
  ];
  if (oneTotal) {
    final normals = rows.map(normalCentsOf).toList();
    final known = rows.isNotEmpty && normals.every((n) => n != null);
    final normalItems = known ? normals.fold<int>(0, (s, n) => s + n!) : null;
    final saved = normalItems != null && normalItems > itemsCents
        ? normalItems - itemsCents
        : 0;
    return Clarity(
      oneTotal: true,
      itemsCents: itemsCents,
      lines: lines,
      normalItemsCents: saved > 0 ? normalItems : null,
      savedCents: saved,
    );
  }
  final saved = lines.fold<int>(0, (s, l) => s + l.savedCents);
  return Clarity(
    oneTotal: false,
    itemsCents: itemsCents,
    lines: lines,
    normalItemsCents: saved > 0 ? itemsCents + saved : null,
    savedCents: saved,
  );
}

/// The `clarity` the server puts on a customer view, read defensively.
Clarity? clarityOf(Object? raw) {
  if (raw is! Map) return null;
  final value = _rowOf(raw);
  final pieces = [for (final p in _rowsOf(value['pieces'])) _rowOf(p)];
  return Clarity(
    oneTotal: value['oneTotal'] == true,
    itemsCents: pieces.fold<int>(
      0,
      (s, p) => s + (_centsOrNull(p['cents']) ?? 0),
    ),
    normalItemsCents: _centsOrNull(value['normalItemsCents']),
    savedCents: _centsOrNull(value['savedCents']) ?? 0,
    forAll: value['forAll'] == true,
    lines: [
      for (final p in pieces)
        ClarityLine(
          id: '${p['id'] ?? ''}',
          cents: _centsOrNull(p['cents']) ?? 0,
          free: p['free'] == true,
          quoted: p['quoted'] == true,
          normalCents: _centsOrNull(p['normalCents']),
          savedCents: _centsOrNull(p['savedCents']) ?? 0,
        ),
    ],
  );
}

// ---------------------------------------------------------------------------
// Discount only if they send everything (docs/DISCOUNT_FOR_EVERYTHING.md).
// Mirrors admin_web/src/lib/estimate-display.ts and the server's
// estimate_display.js; the shared cases are
// functions/test/fixtures/discount-for-everything-cases.json.
// ---------------------------------------------------------------------------

/// Whether the discount holds only while the customer sends everything:
/// ticked by the business AND a real saving is shown.
bool discountIsForAll(Map<String, Object?>? estimate) =>
    estimate?['forAll'] == true && estimateSavings(estimate).savedCents > 0;

/// A row's price once the discount no longer holds (`normalPriceOfRow`).
int normalPriceOfRow(Map<String, Object?>? row, bool oneTotal) {
  final cents = _centsOrNull(row?['cents']) ?? 0;
  final normal = normalCentsOf(row);
  if (normal == null) return cents;
  return oneTotal || normal > cents ? normal : cents;
}

/// One row "I will send less" may lower: how many it holds (`max`) and its
/// whole price at the normal price.
class SendLessRow {
  const SendLessRow({
    required this.id,
    required this.max,
    required this.normalCents,
  });

  final String id;
  final int max;
  final int normalCents;
}

/// What "I will send less" may keep, as the server sends it
/// (`estimate.sendLess`).
class SendLessOptions {
  const SendLessOptions({
    required this.pickupFeeCents,
    required this.savedCents,
    required this.rows,
  });

  final int pickupFeeCents;
  final int savedCents;
  final List<SendLessRow> rows;
}

/// Reads `estimate.sendLess`; null when the server offers nothing.
SendLessOptions? sendLessOf(Object? raw) {
  if (raw is! Map) return null;
  final value = _rowOf(raw);
  final rows = <SendLessRow>[];
  for (final r in _rowsOf(value['rows'])) {
    final row = _rowOf(r);
    final id = '${row['id'] ?? ''}';
    if (id.isEmpty) continue;
    final max = row['max'];
    rows.add(
      SendLessRow(
        id: id,
        max: max is int && max > 0 ? max : 1,
        normalCents: _centsOrNull(row['normalCents']) ?? 0,
      ),
    );
  }
  if (rows.isEmpty) return null;
  return SendLessOptions(
    pickupFeeCents: _centsOrNull(value['pickupFeeCents']) ?? 0,
    savedCents: _centsOrNull(value['savedCents']) ?? 0,
    rows: rows,
  );
}

int _keptOf(SendLessRow row, Map<String, int> kept) {
  final n = kept[row.id] ?? 0;
  return n < 0 ? 0 : (n > row.max ? row.max : n);
}

/// The price of what is kept (the server's `sendLessPlan` total); [kept] is
/// how many of each row.
int sendLessTotal(SendLessOptions options, Map<String, int> kept) {
  var sum = options.pickupFeeCents;
  for (final row in options.rows) {
    final quantity = _keptOf(row, kept);
    if (quantity < 1) continue;
    sum += quantity >= row.max
        ? row.normalCents
        // JS Math.round: halves go up.
        : (row.normalCents * quantity / row.max + 0.5).floor();
  }
  return sum;
}

/// Whether the customer took something off: fewer of a row, or a row gone.
bool sendLessChanged(SendLessOptions options, Map<String, int> kept) =>
    options.rows.any((row) => (kept[row.id] ?? 0) < row.max);

/// How many things are kept in all.
int sendLessCount(SendLessOptions options, Map<String, int> kept) =>
    options.rows.fold<int>(0, (sum, row) => sum + _keptOf(row, kept));
