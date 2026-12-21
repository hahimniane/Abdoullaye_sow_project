import 'package:my_flutter_app/data/country_catalog.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/models/destination_country.dart';
import 'package:my_flutter_app/widgets/searchable_destination_country_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  Future<List<DestinationCountry>> open(
    WidgetTester tester,
    String lang, {
    DestinationCountry? value,
  }) async {
    final picked = <DestinationCountry>[];
    await tester.pumpWidget(
      MaterialApp(
        locale: Locale(lang),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: Scaffold(
          body: SearchableDestinationCountryField(
            countries: CountryCatalog.all,
            value: value,
            label: 'Home',
            requiredMessage: 'Choose',
            onChanged: picked.add,
          ),
        ),
      ),
    );
    if (value == null) {
      await tester.tap(find.byType(InputDecorator));
      await tester.pumpAndSettle();
    }
    return picked;
  }

  for (final typed in ['Guinée', 'guinee', 'Guinea', 'GN']) {
    testWidgets('a French phone finds Guinée by "$typed"', (tester) async {
      final picked = await open(tester, 'fr');
      expect(find.text('Rechercher un pays'), findsOneWidget);
      await tester.enterText(find.byType(TextField), typed);
      await tester.pumpAndSettle();
      await tester.tap(find.widgetWithText(ListTile, 'Guinée'));
      await tester.pumpAndSettle();
      expect(picked.single.displayCode, 'GN');
    });
  }

  testWidgets('the French list is in French order', (tester) async {
    await open(tester, 'fr');
    await tester.enterText(find.byType(TextField), 'al');
    await tester.pumpAndSettle();
    final names = [
      for (final tile in tester.widgetList<ListTile>(find.byType(ListTile)))
        foldForSearch((tile.title! as Text).data!),
    ];
    expect(names.length, greaterThan(3));
    expect(names, [...names]..sort());
  });

  testWidgets('an English phone keeps the English names', (tester) async {
    await open(tester, 'en');
    await tester.enterText(find.byType(TextField), 'Guinea');
    await tester.pumpAndSettle();
    expect(find.widgetWithText(ListTile, 'Guinea'), findsOneWidget);
    expect(find.text('Guinée'), findsNothing);
  });

  testWidgets('the chosen country is shown in French', (tester) async {
    final guinea = CountryCatalog.all.firstWhere((c) => c.displayCode == 'GN');
    await open(tester, 'fr', value: guinea);
    expect(find.text('Guinée (GN)'), findsOneWidget);
  });
}
