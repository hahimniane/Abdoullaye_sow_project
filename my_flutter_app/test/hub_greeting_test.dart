import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/providers/auth_provider.dart';
import 'package:my_flutter_app/screens/services_hub_screen.dart';

/// 1.0.53 simulator test: a phone-only account with no name read
/// "Bonsoir Customer" on the customer home. With no name the greeting stands
/// alone, in English and French; a real name still shows under it.
void main() {
  test('the known name: profile, then account name, then e-mail, else none', () {
    expect(AuthProvider.knownNameFrom(profileName: ' Awa '), 'Awa');
    expect(AuthProvider.knownNameFrom(displayName: 'Mamadou'), 'Mamadou');
    expect(AuthProvider.knownNameFrom(email: 'awa.diallo@example.com'), 'awa.diallo');
    expect(AuthProvider.knownNameFrom(), '');
    expect(AuthProvider.knownNameFrom(profileName: '  ', email: ' '), '');
  });

  Future<AppLocalizations> pump(
    WidgetTester tester,
    String lang, {
    required String name,
  }) async {
    await tester.pumpWidget(
      MaterialApp(
        locale: Locale(lang),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: Scaffold(body: HubGreetingHeader(signedIn: true, name: name)),
      ),
    );
    await tester.pump();
    return lookupAppLocalizations(Locale(lang));
  }

  for (final lang in ['en', 'fr']) {
    testWidgets('[$lang] no name: the greeting alone, never Customer', (
      tester,
    ) async {
      final l10n = await pump(tester, lang, name: '');
      final shown = tester.widget<Text>(find.byKey(const Key('hub-greeting-name')));
      expect(
        [l10n.goodMorning, l10n.goodAfternoon, l10n.goodEvening],
        contains(shown.data),
      );
      expect(find.textContaining('Customer'), findsNothing);
      expect(find.textContaining('Client'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('[$lang] a name shows under the greeting', (tester) async {
      await pump(tester, lang, name: 'Awa');
      expect(find.text('Awa'), findsOneWidget);
      expect(find.text('A'), findsOneWidget);
    });
  }
}
