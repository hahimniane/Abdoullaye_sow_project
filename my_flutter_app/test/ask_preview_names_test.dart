import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/widgets/package_inside_picker.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';

/// 12/30 tester: the last screen's "What they will see" said "1 piece" for
/// an air package holding a phone (the website). The app's line names the
/// device with its brand or model, as the item rows do, in both languages;
/// the website's twin is pieceSummaryLines (admin_web/src/lib/package-compare.ts).
void main() {
  for (final lang in ['en', 'fr']) {
    test('[$lang] an air phone is named, not counted', () {
      final l10n = lookupAppLocalizations(Locale(lang));
      final inside = InsideDraft()
        ..picks.add('phone')
        ..models['phone'] = 'iPhone 13 Pro';
      final names = inside.names((id) => insideName(l10n, id));
      final phone = lang == 'fr' ? 'Téléphone' : 'Phone';
      expect(names, '$phone (iPhone 13 Pro)');
      final line = requestPiecesSummary(
        l10n,
        const PieceCounts(others: 1),
        insides: [names],
      );
      expect(line, '$phone (iPhone 13 Pro)');
      expect(line, isNot(contains(l10n.prqOthersCount(1))));
    });
  }
}
