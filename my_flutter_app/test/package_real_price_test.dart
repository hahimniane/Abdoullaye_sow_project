// "The real price" of air electronics (docs/PACKAGE_INSIDE.md): what the
// customer reads under the price box, and the business's "See today's price".
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_inside_picker.dart';

InsideItem _row(String model, {String condition = '', int quantity = 1}) => (
  id: 'phone',
  quantity: quantity,
  paidCents: 20000,
  currency: '',
  model: model,
  condition: condition,
);

Future<void> _pump(
  WidgetTester tester,
  String lang,
  double width,
  Widget child,
) async {
  tester.view
    ..physicalSize = Size(width, 4000)
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: Locale(lang),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: child,
        ),
      ),
    ),
  );
}

void main() {
  test('today\'s price is searched by the model, never by anything else', () {
    // The same cases as the website's package-inside.test.ts.
    String? q(InsideItem row) => marketPriceUrl(row)?.queryParameters['q'];
    expect(
      q(_row('Samsung Galaxy S24', condition: 'used')),
      'Samsung Galaxy S24 used price',
    );
    expect(
      q(_row('iPhone 13 & case', condition: 'new', quantity: 2)),
      'iPhone 13 & case price',
    );
    expect(marketPriceUrl(_row('')), isNull);
    for (final brand in const ['Samsung', ' samsung ', 'Xiaomi / Redmi']) {
      expect(marketPriceUrl(_row(brand)), isNull, reason: brand);
    }
    expect(
      '${marketPriceUrl(_row('iPhone 13 & case', condition: 'used'))}',
      'https://www.google.com/search?q=iPhone%2013%20%26%20case%20used%20price',
    );
  });

  for (final (lang, real, limit, error, see, failed) in const [
    (
      'en',
      'Write the real price you paid. The business can check it.',
      'If it gets lost, you cannot get back more than this price.',
      'Write the price you paid.',
      'See today’s price',
      'That could not be opened on this phone.',
    ),
    (
      'fr',
      'Écrivez le vrai prix payé. L’entreprise peut le vérifier.',
      'En cas de perte, on ne peut pas vous rembourser plus que ce prix.',
      'Écrivez le prix payé.',
      'Voir le prix d’aujourd’hui',
      null,
    ),
  ]) {
    testWidgets('under every price box in $lang, the error first', (
      tester,
    ) async {
      for (final width in const [375.0, 320.0]) {
        final draft = InsideDraft()..toggle('clothes');
        for (final id in insideElectronics) {
          draft.toggle(id);
        }
        await _pump(
          tester,
          lang,
          width,
          PackageInsidePicker(
            draft: draft,
            onChanged: () {},
            keyPrefix: 'inside',
            showErrors: true,
          ),
        );
        // One each, and none for the clothes.
        for (final words in [error, real, limit]) {
          expect(find.text(words), findsNWidgets(4), reason: words);
        }
        for (final (i, id) in insideElectronics.indexed) {
          final box = tester.getRect(find.byKey(Key('inside:paid:$id')));
          final red = tester.getRect(find.text(error).at(i));
          final help = tester.getRect(find.text(real).at(i));
          final note = find.byKey(Key('inside:cover:$id'));
          expect(red.bottom, lessThanOrEqualTo(box.bottom));
          expect(help.top, greaterThanOrEqualTo(box.bottom));
          expect(tester.getRect(note).top, greaterThan(help.bottom));
          expect(
            find.descendant(of: note, matching: find.byType(Icon)),
            findsOneWidget,
          );
        }
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('the business opens today\'s price in $lang', (tester) async {
      for (final width in const [375.0, 320.0]) {
        final opened = <Uri>[];
        await _pump(
          tester,
          lang,
          width,
          InsideStaffDetail(
            inside: InsideView(
              electronics: [
                _row('Samsung'),
                _row('Samsung Galaxy S24', condition: 'used'),
                _row(''),
              ],
              goods: const ['clothes'],
            ),
            openLink: (uri) async {
              opened.add(uri);
              return lang == 'fr';
            },
          ),
        );
        // Only the phone with a model has it.
        final link = find.ancestor(
          of: find.text(see),
          matching: find.byType(InkWell),
        );
        expect(link, findsOneWidget);
        expect(tester.getSize(link).height, greaterThanOrEqualTo(44));
        await tester.tap(link);
        await tester.pump();
        expect(
          opened.single.queryParameters['q'],
          'Samsung Galaxy S24 used price',
        );
        // A phone that cannot open it says so.
        if (failed != null) expect(find.text(failed), findsOneWidget);
        expect(find.byType(SnackBar), findsNWidgets(failed == null ? 0 : 1));
        expect(tester.takeException(), isNull);
      }
    });
  }
}
