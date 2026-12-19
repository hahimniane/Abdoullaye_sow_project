import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Nobody who uses the app may learn how many businesses ship to a country
/// (owner, 2026-12-15). No customer-facing string says "N businesses", "N of
/// M selected", "Ask all N" or "Sent to N businesses". Business-facing
/// screens (the business's own view of an ask) may.
void main() {
  // Business-facing, or an answered count (not how many accept requests).
  const allowed = {'askOpenTo', 'askRankSentence', 'guestQuoteManyAnswers'};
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
            RegExp(
              r'(business|entreprise|compan)',
              caseSensitive: false,
            ).hasMatch(value) &&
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

  Map<String, dynamic> arb(String lang) =>
      jsonDecode(File('lib/l10n/app_$lang.arb').readAsStringSync())
          as Map<String, dynamic>;

  test('French puts the country first, never "pour {country}"', () {
    final fr = arb('fr');
    expect(fr['pfcAcceptingOne'], startsWith('{country} :'));
    expect(fr['pfcAcceptingMany'], startsWith('{country} :'));
    final bad = <String>[];
    fr.forEach((k, v) {
      if (v is! String || !RegExp(r'^(spk|prq|cwl|pfc|ask)').hasMatch(k)) {
        return;
      }
      if (RegExp(r'\b(pour|vers|en|à|au) \{country\}').hasMatch(v)) {
        bad.add('$k: $v');
      }
    });
    expect(bad, isEmpty);
  });

  test('the sent page names the business and says the price comes in the '
      'app, no "to quote"', () {
    // Inside the app the answer arrives in the app (push + My activity),
    // not on WhatsApp (website parity, 2026-12-19).
    for (final lang in ['en', 'fr']) {
      final a = arb(lang);
      final inApp = lang == 'fr' ? 'dans l’application' : 'in the app';
      expect(a['spkSentToQuote'], contains('{business}'));
      expect(a['spkSentToQuote'], contains(inApp));
      expect(a['spkSentRest'], contains(inApp));
      expect(a['spkSentToQuote'], isNot(contains('WhatsApp')));
      expect(a['spkSentRest'], isNot(contains('WhatsApp')));
      expect(a['spkSentToQuote'], isNot(contains('to quote')));
    }
    expect(arb('fr')['prqBringIn'], 'Je le dépose sur place');
    expect(arb('fr')['spkPickUp'], 'Collecte chez moi');
  });

  test('no customer string repeats an old payment sentence', () {
    final old = RegExp(
      r"(You pay (when|at)|pay there|payez (au|à la|sur)|Vous payez au)",
      caseSensitive: false,
    );
    for (final lang in ['en', 'fr']) {
      final bad = <String>[];
      arb(lang).forEach((k, v) {
        if (v is String &&
            RegExp(
              r'^(prqNext3|prqEstimateNote|prqPayAt|spkSend|spkSent)',
            ).hasMatch(k) &&
            old.hasMatch(v) &&
            !k.startsWith('prqPayAt')) {
          bad.add('$k: $v');
        }
      });
      expect(bad, isEmpty, reason: lang);
    }
  });
}
