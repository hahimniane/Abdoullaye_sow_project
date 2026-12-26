import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_ask_screen.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

/// "Request sent": the phone may not know a price the server used (barrel
/// prices hidden, docs/HIDE_BARREL_PRICES.md). Found on the simulator 12/20:
/// "2 have a price" over two rows that said "Waiting".

const _asked = [
  AskSentBusiness(businessId: 'a', name: 'Company A'),
  AskSentBusiness(businessId: 'b', name: 'Company B'),
];

Future<void> _pump(
  WidgetTester tester,
  AskSubmitted submitted, {
  List<AskSentBusiness> asked = _asked,
  Locale locale = const Locale('en'),
}) async {
  tester.view.physicalSize = const Size(430, 2000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: PackageAskSentScreen(
        submitted: submitted,
        asked: asked,
        clock: () => DateTime.utc(2026, 12, 20, 20),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

String _row(WidgetTester tester, String id) =>
    tester.widget<Text>(find.byKey(Key('ask-sent-row:$id'))).data ?? '';

void main() {
  testWidgets('every company priced by the server: "Price in", not Waiting', (
    tester,
  ) async {
    await _pump(
      tester,
      const AskSubmitted(askId: 'k', token: 't', count: 2, pricedCount: 2),
    );
    expect(find.text('2 have a price'), findsOneWidget);
    expect(_row(tester, 'a'), 'Price in');
    expect(_row(tester, 'b'), 'Price in');
    expect(find.text('Waiting'), findsNothing);
  });

  testWidgets('in French', (tester) async {
    await _pump(
      tester,
      const AskSubmitted(askId: 'k', token: 't', count: 2, pricedCount: 2),
      locale: const Locale('fr'),
    );
    expect(find.text('2 ont un prix'), findsOneWidget);
    expect(_row(tester, 'a'), 'Prix reçu');
    expect(find.text('En attente'), findsNothing);
  });

  testWidgets('one priced, not known which: no row says Waiting', (
    tester,
  ) async {
    await _pump(
      tester,
      const AskSubmitted(askId: 'k', token: 't', count: 2, pricedCount: 1),
    );
    expect(_row(tester, 'a'), '');
    expect(_row(tester, 'b'), '');
  });

  testWidgets('a price the phone knows shows; nobody priced says Waiting', (
    tester,
  ) async {
    await _pump(
      tester,
      const AskSubmitted(askId: 'k', token: 't', count: 2, pricedCount: 1),
      asked: const [
        AskSentBusiness(
          businessId: 'a',
          name: 'Company A',
          listPriceCents: 12000,
        ),
        AskSentBusiness(businessId: 'b', name: 'Company B'),
      ],
    );
    expect(_row(tester, 'a'), r'$120.00');
    expect(_row(tester, 'b'), 'Waiting');
  });
}
