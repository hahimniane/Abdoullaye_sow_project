import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/my_package_requests_screen.dart';
import 'package:my_flutter_app/services/package_asks.dart';

/// 1.0.53 simulator test: the customer's ask card said "En attente de prix"
/// after a price had arrived - the badge never changed. The server stamps
/// `messages.firstAtMs` on the ask when it finds the first price; the card
/// reads it, in English and French.
void main() {
  Map<String, dynamic> ask({int firstAtMs = 0}) => {
    'token': 'tok',
    'status': 'open',
    'destinationCountryName': 'Guinea',
    'destinationCountryId': 'guinea',
    'count': 3,
    'createdAtMs': 1,
    'messages': {'firstAtMs': firstAtMs, 'summaryAtMs': 0},
  };

  test('a price in is read from messages.firstAtMs', () {
    expect(AskSummary.fromMap('a1', ask()).pricesIn, isFalse);
    expect(AskSummary.fromMap('a1', ask(firstAtMs: 1767100000000)).pricesIn, isTrue);
    expect(AskSummary.fromMap('a1', {'token': 'tok'}).pricesIn, isFalse);
  });

  for (final lang in ['en', 'fr']) {
    testWidgets('[$lang] the card says waiting, then prices are in', (
      tester,
    ) async {
      final l10n = lookupAppLocalizations(Locale(lang));
      Future<void> pump(Map<String, dynamic> data) => tester.pumpWidget(
        MaterialApp(
          locale: Locale(lang),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: MyAskCard(ask: AskSummary.fromMap('a1', data), onTap: () {}),
          ),
        ),
      );
      await pump(ask());
      expect(find.text(l10n.askMineStatus), findsOneWidget);
      expect(find.text(l10n.askMinePricesIn), findsNothing);
      await pump(ask(firstAtMs: 1767100000000));
      await tester.pump();
      expect(find.text(l10n.askMinePricesIn), findsOneWidget);
      expect(find.text(l10n.askMineStatus), findsNothing);
      expect(tester.takeException(), isNull);
    });
  }
  // LAAWOL_HANDLES simulator test 2027-01-02: the handled ask card showed no
  // "L-" code while the website's row does ("Guinea · L-KVRZH4").
  for (final lang in ['en', 'fr']) {
    testWidgets('[$lang] a handled ask card shows its L- code', (tester) async {
      final l10n = lookupAppLocalizations(Locale(lang));
      final data = {
        ...ask(),
        'handling': {
          'by': 'laawol',
          'code': 'L-KVRZH4',
          'deadlineMs': 1767546000000,
          'sentAtMs': 0,
        },
      };
      await tester.pumpWidget(
        MaterialApp(
          locale: Locale(lang),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: MyAskCard(ask: AskSummary.fromMap('a1', data), onTap: () {}),
          ),
        ),
      );
      expect(AskSummary.fromMap('a1', data).handledCode, 'L-KVRZH4');
      expect(find.text(l10n.lhWaitingTitle), findsOneWidget);
      final where = tester.widget<Text>(find.byKey(const Key('my-ask-where:a1')));
      expect(where.data, endsWith(' · L-KVRZH4'));
      // An ordinary ask never shows a code.
      expect(AskSummary.fromMap('a2', ask()).handledCode, '');
      expect(tester.takeException(), isNull);
    });
  }
}
