// The app's French for server-written History sentences, against the shared
// cases the web console also runs (admin_web/src/lib/audit-summaries.ts).

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/audit_summaries.dart';

void main() {
  final cases = jsonDecode(
    File('functions/test/fixtures/audit-summary-cases.json').readAsStringSync(),
  ) as Map<String, dynamic>;
  final lookupTable = (cases['lookup'] as Map).cast<String, String>();
  String? lookup(String value) => lookupTable[value];

  group('shared History sentences', () {
    for (final c in cases['translate'] as List) {
      final english = c[0] as String;
      test(english, () {
        expect(translateAuditSummary(english, lookup: lookup), c[1]);
      });
    }
  });

  group('left as written', () {
    for (final english in (cases['untouched'] as List).cast<String>()) {
      test(english, () {
        expect(translateAuditSummary(english, lookup: lookup), isNull);
      });
    }
  });

  test('the reader\'s language decides, unknown shapes stay whole', () {
    const shipped = 'Shipped with 1 line, sailed Dec 3, 2026';
    expect(auditSummaryFor(shipped, 'en'), shipped);
    expect(auditSummaryFor(shipped, 'fr'),
        'Expédié avec 1 ligne, parti le 3 déc. 2026');
    expect(auditSummaryFor('Something new', 'fr'), 'Something new');
    expect(auditSummaryFor('', 'fr'), '');
  });

  test('the History lists show summaries through the translator', () {
    for (final path in [
      'lib/widgets/lot_sheets.dart',
      'lib/screens/business_today_screen.dart',
      'lib/screens/parked_car_details_screen.dart',
    ]) {
      expect(File(path).readAsStringSync(), contains('auditSummaryFor('),
          reason: path);
    }
  });
}
