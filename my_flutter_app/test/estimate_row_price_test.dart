import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/estimate_row_price.dart';
import 'package:my_flutter_app/services/package_requests.dart';

/// A quoted line of several boxes is priced "Each" or "All N together"
/// (docs/PRICE_CLARITY.md). Mirrors
/// `admin_web/src/lib/estimate-row-price.test.ts`.
RequestPiece _piece(Map<String, dynamic> m) => RequestPiece.fromMap(m);

void main() {
  final threeLarge = _piece({
    'id': 'p1',
    'kind': 'box',
    'boxSize': 'large',
    'description': '3 × Large box',
  });

  test('a line counts as several only when the business types its price', () {
    expect(quotedRowQuantity(threeLarge, null), 3);
    // Priced from the price list: the system already multiplies.
    expect(quotedRowQuantity(threeLarge, 12000), 1);
    expect(
      quotedRowQuantity(
        _piece({'id': 'p2', 'kind': 'box', 'boxSize': 'large', 'description': 'Large box'}),
        null,
      ),
      1,
    );
    expect(
      quotedRowQuantity(
        _piece({'id': 'p3', 'kind': 'other', 'description': '3 × chairs'}),
        null,
      ),
      1,
    );
    expect(
      quotedRowQuantity(
        _piece({
          'id': 'p4',
          'kind': 'box',
          'boxSize': 'medium',
          'description': '4 × Boîte moyenne',
        }),
        null,
      ),
      4,
    );
  });

  test('a request card counts the boxes in a line, not the lines', () {
    // R-WB2SJ: "50 × Large box" read "1 box" on the card.
    final request = PackageRequest.fromMap('a', {
      'businessId': 'b1',
      'status': 'new',
      'pieces': [
        {
          'id': 'p1',
          'kind': 'box',
          'boxSize': 'large',
          'description': '50 × Large box',
          'price': {'boxSize': 'large', 'quantity': 50},
        },
        {'id': 'p2', 'kind': 'other', 'description': 'Glove'},
        {'id': 'p3', 'kind': 'barrel'},
      ],
    });
    final summary = requestSummaryPieces(request);
    expect(summary.where((p) => p.kind == 'box').length, 50);
    expect(summary.where((p) => p.kind == 'other').length, 1);
    expect(summary.where((p) => p.kind == 'barrel').length, 1);
    // Received and labels still get one row per line.
    expect(requestLinePieces(request).length, 3);
    expect(requestBoxQuantity(threeLarge), 3);
  });

  test('the price of one is multiplied; the price of all is taken as it is', () {
    expect(rowTotalCents('40', RowPriceMode.each, 3), 12000);
    expect(rowTotalCents('40', RowPriceMode.all, 3), 4000);
    expect(rowTotalCents('33,50', RowPriceMode.each, 2), 6700);
    expect(rowTotalCents('abc', RowPriceMode.each, 3), isNull);
    expect(rowTotalText('40', RowPriceMode.each, 3), '120');
    expect(rowTotalText('40.50', RowPriceMode.each, 3), '121.50');
    expect(rowTotalText('40', RowPriceMode.all, 3), '40');
    // Blank stays blank and nonsense is passed on: the usual check speaks.
    expect(rowTotalText('', RowPriceMode.each, 3), '');
    expect(rowTotalText('abc', RowPriceMode.each, 3), 'abc');
    expect(rowTotalText('40', RowPriceMode.each, 1), '40');
  });

  test('the line says what it comes to', () {
    expect(rowSum('40', RowPriceMode.each, 3), (eachCents: 4000, totalCents: 12000));
    expect(rowSum('40', RowPriceMode.all, 3), isNull);
    expect(rowSum('', RowPriceMode.each, 3), isNull);
    expect(rowSum('0', RowPriceMode.each, 3), isNull);
  });

  test('a saved total opens as Each when it divides evenly, else whole', () {
    void opens(List<String> totals, int count, RowPriceMode mode, List<String> typed) {
      final opened = rowDraftFromTotals(totals, count);
      expect(opened.mode, mode, reason: '$totals');
      expect(opened.typed, typed, reason: '$totals');
    }

    opens(['120', ''], 3, RowPriceMode.each, ['40', '']);
    opens(['100', ''], 3, RowPriceMode.all, ['100', '']);
    // The price divides but the normal price does not: the line stays whole.
    opens(['120', '200'], 3, RowPriceMode.all, ['120', '200']);
    opens(['120', '150'], 3, RowPriceMode.each, ['40', '50']);
    // Nothing saved yet: a business thinks per box.
    opens(['', ''], 3, RowPriceMode.each, ['', '']);
    opens(['45'], 1, RowPriceMode.all, ['45']);
  });
}
