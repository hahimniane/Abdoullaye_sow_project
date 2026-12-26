// A phone, tablet or laptop needs its brand or model before a request is
// sent (R-XNVZF reached three companies as "Phone (model not given)").
// The twin of admin_web/src/lib/package-inside.ts modelGiven and the
// server's modelIsPrice (functions/package_inside.js).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/services/to_us_route.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_inside_picker.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart'
    show requestReasonText;

/// A phone bought for $1,300, second hand, with [model] as "Which one?".
InsideDraft _device(String id, String? model, {String paid = '1300'}) {
  final d = InsideDraft()..toggle(id);
  d.paid[id] = paid;
  d.conditions[id] = 'used';
  if (model != null) d.models[id] = model;
  return d;
}

Widget _app(Locale locale, InsideDraft draft) => MaterialApp(
  theme: AppTheme.light,
  locale: locale,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  supportedLocales: AppLocalizations.supportedLocales,
  home: Scaffold(
    body: SingleChildScrollView(
      padding: const EdgeInsets.all(16),
      child: PackageInsidePicker(
        draft: draft,
        onChanged: () {},
        keyPrefix: 'inside',
        showErrors: true,
      ),
    ),
  ),
);

void main() {
  group('the rule', () {
    test('a phone with no model fails', () {
      expect(_device('phone', null).problems(), ['inside_model_required']);
      expect(_device('phone', '   ').problems(), ['inside_model_required']);
      expect(_device('phone', null).firstProblemField(), 'model:phone');
    });

    test('a phone with its price as the model fails', () {
      for (final typed in ['1300', r'$1,300', '1 300', '1300.00', '1300 USD']) {
        expect(_device('phone', typed).problems(), [
          'inside_model_required',
        ], reason: typed);
      }
      // A number that is not the price is words the business can read.
      expect(_device('phone', '13').problems(), isEmpty);
    });

    test('a phone with "iPhone 13" passes; a brand alone passes', () {
      expect(_device('phone', 'iPhone 13').problems(), isEmpty);
      expect(_device('phone', 'Samsung').problems(), isEmpty);
      expect(_device('phone', 'iPhone 13').firstProblemField(), '');
    });

    test('a tablet and a laptop need it too', () {
      expect(_device('tablet', '').problems(), ['inside_model_required']);
      expect(_device('laptop', null).problems(), ['inside_model_required']);
      expect(_device('tablet', 'Samsung Tab A9').problems(), isEmpty);
      expect(_device('laptop', 'HP 15').problems(), isEmpty);
    });

    test('a generic "electronics" row with no model passes', () {
      expect(_device('electronics', null).problems(), isEmpty);
      expect(insideModelGiven('electronics', '', 130000), isTrue);
    });

    test('the price in francs as the model fails as well', () {
      final d = _device('phone', '8 000 000', paid: '8 000 000')
        ..currencies['phone'] = 'GNF';
      expect(d.problems(), ['inside_model_required']);
    });

    test('modelIsPrice reads like the server', () {
      expect(insideModelIsPrice('1300', 130000), isTrue);
      expect(insideModelIsPrice('1.300', 130000), isTrue);
      expect(insideModelIsPrice('1300,50', 130050), isTrue);
      expect(insideModelIsPrice('1300 dollars', 130000), isTrue);
      expect(insideModelIsPrice('1300', 120000), isFalse);
      expect(insideModelIsPrice('iPhone 13', 1300), isFalse);
    });
  });

  group('Guinea to USA', () {
    ToUsContents phone(String? model) {
      final c = ToUsContents()..setCount('phone', 1);
      c.inside
        ..paid['phone'] = '8 000 000'
        ..currencies['phone'] = 'GNF'
        ..conditions['phone'] = 'used';
      if (model != null) c.inside.models['phone'] = model;
      return c;
    }

    test('the same rule, on the price screen', () {
      expect(phone(null).priceProblems(), ['inside_model_required']);
      expect(phone('8 000 000').priceProblems(), ['inside_model_required']);
      expect(phone('iPhone 13').priceProblems(), isEmpty);
      expect(phone('Samsung').priceProblems(), isEmpty);
      expect(toUsErrorStep['inside_model_required'], ToUsStep.prices);
    });

    test('electronics with no model passes', () {
      final c = ToUsContents()..setCount('electronics', 1);
      c.inside
        ..paid['electronics'] = '500'
        ..currencies['electronics'] = 'USD'
        ..conditions['electronics'] = 'new';
      expect(c.priceProblems(), isEmpty);
    });
  });

  group('the words', () {
    test('the whole-form message, in English and French', () {
      expect(
        requestReasonText(
          lookupAppLocalizations(const Locale('en')),
          'inside_model_required',
        ),
        'Write the brand and model of each phone, tablet or laptop.',
      );
      expect(
        requestReasonText(
          lookupAppLocalizations(const Locale('fr')),
          'inside_model_required',
        ),
        'Écrivez la marque et le modèle de chaque téléphone, tablette ou '
        'ordinateur.',
      );
    });

    for (final (lang, words) in [
      ('en', 'Choose or write the brand and model.'),
      ('fr', 'Choisissez ou écrivez la marque et le modèle.'),
    ]) {
      testWidgets(
        'red words on the model box of a laptop and a phone ($lang)',
        (tester) async {
          await tester.binding.setSurfaceSize(const Size(420, 2400));
          addTearDown(() => tester.binding.setSurfaceSize(null));
          final draft = InsideDraft()
            ..toggle('phone')
            ..toggle('laptop')
            ..toggle('electronics');
          for (final id in ['phone', 'laptop', 'electronics']) {
            draft.paid[id] = '300';
            draft.conditions[id] = 'new';
          }
          await tester.pumpWidget(_app(Locale(lang), draft));
          await tester.pumpAndSettle();
          // Phone and laptop, not the generic electronics.
          expect(find.text(words), findsNWidgets(2));
          final laptop = tester.widget<TextField>(
            find.byKey(const Key('inside:model:laptop')),
          );
          expect(laptop.decoration?.errorText, words);
          expect(laptop.decoration?.labelText, isNot(contains('optional')));
          expect(laptop.decoration?.labelText, isNot(contains('facultatif')));
          final other = tester.widget<TextField>(
            find.byKey(const Key('inside:model:electronics')),
          );
          expect(other.decoration?.errorText, isNull);
          expect(tester.takeException(), isNull);
        },
      );
    }

    testWidgets('a model given: no red words', (tester) async {
      await tester.binding.setSurfaceSize(const Size(420, 2400));
      addTearDown(() => tester.binding.setSurfaceSize(null));
      final draft = _device('laptop', 'HP 15');
      await tester.pumpWidget(_app(const Locale('en'), draft));
      await tester.pumpAndSettle();
      expect(find.text('Choose or write the brand and model.'), findsNothing);
    });

    test('"Which one?" no longer says optional in either language', () {
      for (final lang in ['en', 'fr']) {
        final l10n = lookupAppLocalizations(Locale(lang));
        for (final words in [l10n.toUsFormWhichOne, l10n.insModelLabel]) {
          expect(words.toLowerCase(), isNot(contains('optional')));
          expect(words.toLowerCase(), isNot(contains('facultatif')));
        }
      }
    });
  });
}
