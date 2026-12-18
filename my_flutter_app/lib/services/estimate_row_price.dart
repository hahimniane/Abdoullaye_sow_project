/// A quoted line that holds several of the same thing ("3 × Large box"): the
/// business types the price of ONE ("Each") or of the whole line ("All 3
/// together") and sees what the line comes to. Pure, no widgets. Everything
/// downstream (the check, the total, the payload, the server) still works on
/// the line's total. Mirrors `admin_web/src/lib/estimate-row-price.ts`
/// (docs/PRICE_CLARITY.md, "A quoted line of several").
///
/// Nothing is stored about how a line was typed: a saved total that divides
/// evenly opens as "Each", any other as "All together".
library;

import 'package_requests.dart';

enum RowPriceMode { each, all }

final _countInDescription = RegExp(r'^(\d{1,2}) ×');

/// How many identical things a line the business prices itself holds: a
/// sized box line's quantity when it is more than one, else 1. A line priced
/// from the price list ([listCents] not null) is never typed, so it is 1.
int quotedRowQuantity(RequestPiece piece, int? listCents) {
  if (listCents != null || !piece.isSizedBox) return 1;
  final fromPrice = piece.price?['quantity'];
  if (fromPrice is int && fromPrice >= 1) return fromPrice > 1 ? fromPrice : 1;
  final match = _countInDescription.firstMatch(piece.description);
  final fromText = match == null ? 1 : int.tryParse(match.group(1)!) ?? 1;
  return fromText > 1 ? fromText : 1;
}

/// What the typed number makes for the whole line, in cents; null when it
/// cannot be read.
int? rowTotalCents(String typed, RowPriceMode mode, int quantity) {
  final cents = readRequestCents(typed.trim());
  if (cents == null) return null;
  return mode == RowPriceMode.each && quantity > 1 ? cents * quantity : cents;
}

/// The line's total as the rest of the editor reads it. Blank stays blank and
/// an unreadable number is passed through untouched, so the usual checks
/// still speak.
String rowTotalText(String typed, RowPriceMode mode, int quantity) {
  if (mode != RowPriceMode.each || quantity <= 1 || typed.trim().isEmpty) {
    return typed;
  }
  final total = rowTotalCents(typed, mode, quantity);
  return total == null ? typed : requestCentsToInput(total);
}

/// How saved line totals open: "Each" (the totals divided) when every one of
/// them divides evenly by the quantity - or none is saved yet - else "All
/// together" with the totals as they are.
({RowPriceMode mode, List<String> typed}) rowDraftFromTotals(
  List<String> totals,
  int quantity,
) {
  if (quantity <= 1) return (mode: RowPriceMode.all, typed: totals);
  final cents = [
    for (final value in totals)
      value.trim().isEmpty ? -1 : (readRequestCents(value.trim()) ?? -2),
  ];
  final even = cents.every((c) => c == -1 || (c >= 0 && c % quantity == 0));
  if (!even) return (mode: RowPriceMode.all, typed: totals);
  return (
    mode: RowPriceMode.each,
    typed: [
      for (var i = 0; i < totals.length; i++)
        cents[i] >= 0 ? requestCentsToInput(cents[i] ~/ quantity) : totals[i],
    ],
  );
}

/// The two amounts of "3 × $40.00 = $120.00" (one, all), or null when there
/// is nothing to add up. The screen formats them.
({int eachCents, int totalCents})? rowSum(
  String typed,
  RowPriceMode mode,
  int quantity,
) {
  if (mode != RowPriceMode.each || quantity <= 1 || typed.trim().isEmpty) {
    return null;
  }
  final each = readRequestCents(typed.trim());
  if (each == null || each <= 0) return null;
  return (eachCents: each, totalCents: each * quantity);
}
