import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Nobody who uses the app may learn how many businesses ship to a country
/// (owner, 2026-12-15). No customer-facing string says "N businesses", "N of
/// M selected", "Ask all N" or "Sent to N businesses". Business-facing
/// screens (the business's own view of an ask) may.
void main() {
  // Business-facing, or an answered count (not how many accept requests).
  const allowed = {
    'askOpenTo',
    'askRankSentence',
    'guestQuoteManyAnswers',
  };
  final requestKeys = RegExp(r'^(ask|spk|pfc|prq|odr|freight|pcl|cwl)');
  final photoKeys = RegExp(r'Photo');
  final pattern = RegExp(
    r'(\{(count|total|selected|n)\}\s*(of|sur)\b)|'
    r'(\{count\}\s*(businesses|entreprises|companies))|'
    r'(\b(Ask all|Demander un prix à)\s*\{count\})|'
    r'(\b(of|sur)\s*\{total\}\s*(businesses|entreprises))',
    caseSensitive: false,
  );
  for (final lang in ['en', 'fr']) {
    test('no business count in any $lang string a customer sees', () {
      final arb =
          jsonDecode(File('lib/l10n/app_$lang.arb').readAsStringSync())
              as Map<String, dynamic>;
      final bad = <String>[];
      arb.forEach((key, value) {
        if (key.startsWith('@') || value is! String) return;
        if (allowed.contains(key) || !requestKeys.hasMatch(key)) return;
        if (photoKeys.hasMatch(key)) return;
        // The ICU plural forms that print the number of businesses.
        final plural =
            RegExp(r'\{(count|n), plural,').hasMatch(value) &&
            RegExp(r'(business|entreprise|compan)', caseSensitive: false)
                .hasMatch(value) &&
            !key.startsWith('askAnswered');
        if (pattern.hasMatch(value) || plural) bad.add('$key: $value');
      });
      expect(bad, isEmpty);
    });
  }

  test('the replacement words exist in both languages', () {
    for (final lang in ['en', 'fr']) {
      final arb =
          jsonDecode(File('lib/l10n/app_$lang.arb').readAsStringSync())
              as Map<String, dynamic>;
      for (final key in [
        'pfcAcceptingOne',
        'pfcAcceptingMany',
        'pfcAskThese',
        'pfcSendMyRequest',
        'pfcRequestSent',
        'pfcShowMore',
        'pfcPaymentNote',
        'pfcTrustOne',
        'pfcTrustMany',
      ]) {
        expect(arb[key], isA<String>(), reason: '$lang $key');
      }
    }
  });

  test('French says collecte and boîte, never ramassage or carton', () {
    final arb =
        jsonDecode(File('lib/l10n/app_fr.arb').readAsStringSync())
            as Map<String, dynamic>;
    final bad = <String>[];
    arb.forEach((key, value) {
      if (value is! String) return;
      if (!key.startsWith(RegExp(r'(spk|prq|ask|odr|pcl|box|pfc|cwl)'))) {
        return;
      }
      if (RegExp(r'ramass|carton', caseSensitive: false).hasMatch(value)) {
        bad.add('$key: $value');
      }
    });
    expect(bad, isEmpty);
  });
}
