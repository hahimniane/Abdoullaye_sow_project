// "Which one?" under a picked electronic in the air "What is inside?" picker
// (docs/PACKAGE_INSIDE.md), its "New or second hand?" and the number boxes.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_inside_picker.dart';

Widget _app(Locale locale, InsideDraft draft, {bool showErrors = false}) =>
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        body: SingleChildScrollView(
          child: PackageInsidePicker(
            draft: draft,
            onChanged: () {},
            keyPrefix: 'inside',
            showErrors: showErrors,
          ),
        ),
      ),
    );

void main() {
  testWidgets('pick Laptop, type a model: the payload carries it', (
    tester,
  ) async {
    final draft = InsideDraft();
    await tester.binding.setSurfaceSize(const Size(420, 2400));
    await tester.pumpWidget(_app(const Locale('en'), draft));
    await tester.tap(find.byKey(const Key('inside:tile:laptop')));
    await tester.pump();
    expect(find.text('Which one?'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('inside:paid:laptop')), '600');
    await tester.enterText(
      find.byKey(const Key('inside:model:laptop')),
      ' HP 15 ',
    );
    await tester.pump();
    final e = (draft.toPayload()['electronics'] as List).single as Map;
    expect(e['model'], 'HP 15');
    expect(draft.problems(), ['inside_condition_required']);
    await tester.tap(find.byKey(const Key('inside:condition:laptop:new')));
    await tester.pump();
    expect(draft.problems(), isEmpty);
    // Left blank, no model is sent.
    await tester.enterText(find.byKey(const Key('inside:model:laptop')), '');
    await tester.pump();
    expect(
      ((draft.toPayload()['electronics'] as List).single as Map).containsKey(
        'model',
      ),
      isFalse,
    );
  });

  testWidgets('the label and hint show in French', (tester) async {
    final draft = InsideDraft()..toggle('tablet');
    await tester.binding.setSurfaceSize(const Size(420, 2400));
    await tester.pumpWidget(_app(const Locale('fr'), draft));
    expect(find.text('Lequel ?'), findsOneWidget);
    await tester.tap(find.byKey(const Key('inside:model:tablet')));
    await tester.pump();
    expect(find.text('ex. iPad 9'), findsOneWidget);
  });

  String shown(WidgetTester tester, String key) =>
      tester.widget<TextField>(find.byKey(Key(key))).controller!.text;

  testWidgets('New or second hand: two big buttons, one answer, sent', (
    tester,
  ) async {
    final draft = InsideDraft()..toggle('phone');
    await tester.binding.setSurfaceSize(const Size(375, 2400));
    await tester.pumpWidget(_app(const Locale('en'), draft));
    expect(find.text('New or second hand?'), findsOneWidget);
    Map sent() => (draft.toPayload()['electronics'] as List).single as Map;
    expect(sent().containsKey('condition'), isFalse);
    for (final (value, words) in const [
      ('new', 'Brand new'),
      ('used', 'Second hand'),
    ]) {
      final button = find.byKey(Key('inside:condition:phone:$value'));
      expect(tester.getSize(button).height, greaterThanOrEqualTo(52));
      expect(
        find.descendant(of: button, matching: find.byType(Icon)),
        findsOneWidget,
      );
      await tester.tap(find.text(words));
      await tester.pump();
      expect(sent()['condition'], value);
    }
    // Under the price, above "Which phone?".
    final state = tester.getTopLeft(find.text('New or second hand?')).dy;
    expect(
      state,
      greaterThan(
        tester.getBottomLeft(find.byKey(const Key('inside:paid:phone'))).dy,
      ),
    );
    expect(
      state,
      lessThan(
        tester.getTopLeft(find.byKey(const Key('inside:model:phone'))).dy,
      ),
    );
    // Clothes are not asked.
    draft
      ..toggle('phone')
      ..toggle('clothes');
    await tester.pumpWidget(_app(const Locale('en'), draft));
    await tester.pump();
    expect(find.text('New or second hand?'), findsNothing);
  });

  for (final (lang, question, isNew, used, error) in const [
    (
      'en',
      'New or second hand?',
      'Brand new',
      'Second hand',
      'Tap new or second hand.',
    ),
    (
      'fr',
      'Neuf ou d’occasion ?',
      'Neuf',
      'D’occasion',
      'Choisissez neuf ou d’occasion.',
    ),
  ]) {
    testWidgets('the words in $lang fit 375 and 320 px', (tester) async {
      for (final width in const [375.0, 320.0]) {
        final draft = InsideDraft();
        for (final id in insideElectronics) {
          draft.toggle(id);
        }
        tester.view
          ..physicalSize = Size(width, 4000)
          ..devicePixelRatio = 1;
        addTearDown(tester.view.reset);
        await tester.binding.setSurfaceSize(null);
        await tester.pumpWidget(const SizedBox());
        await tester.pumpWidget(_app(Locale(lang), draft, showErrors: true));
        for (final words in [question, isNew, used, error]) {
          expect(find.text(words), findsNWidgets(4), reason: words);
        }
        expect(tester.takeException(), isNull);
        // The price question is cut inside the box of a narrow phone.
        expect(
          tester
              .widget<TextField>(find.byKey(const Key('inside:paid:phone')))
              .decoration!
              .floatingLabelBehavior,
          width < 360 ? FloatingLabelBehavior.always : null,
        );
        // Said for the phone: its line goes, the others stay.
        await tester.tap(find.text(used).first);
        await tester.pump();
        expect(find.text(error), findsNWidgets(3));
      }
    });
  }

  testWidgets('letters never appear in the price and weight boxes', (
    tester,
  ) async {
    final draft = InsideDraft()
      ..toggle('phone')
      ..toggle('clothes');
    await tester.binding.setSurfaceSize(const Size(375, 2400));
    await tester.pumpWidget(_app(const Locale('en'), draft));
    for (final key in const ['inside:paid:phone', 'inside:weight']) {
      // As from a computer keyboard or a paste.
      await tester.enterText(find.byKey(Key(key)), 'abc');
      expect(shown(tester, key), '');
      await tester.enterText(find.byKey(Key(key)), 'a12.3.4b');
      expect(shown(tester, key), '12.34');
    }
    expect(draft.paid['phone'], '12.34');
    expect(draft.weight, '12.34');
    await tester.enterText(
      find.byKey(const Key('inside:paid:phone')),
      r'$1,200.50 each',
    );
    expect(shown(tester, 'inside:paid:phone'), '1,200.50');
    expect(readPaidCents(draft.paid['phone']!), 120050);
  });

  test('a letter typed in the middle leaves the cursor where it was', () {
    const formatter = NumbersOnlyFormatter();
    final after = formatter.formatEditUpdate(
      const TextEditingValue(
        text: '900',
        selection: TextSelection.collapsed(offset: 1),
      ),
      const TextEditingValue(
        text: '9x00',
        selection: TextSelection.collapsed(offset: 2),
      ),
    );
    expect(after.text, '900');
    expect(after.selection, const TextSelection.collapsed(offset: 1));
  });

  testWidgets('a weight that cannot be one says so', (tester) async {
    final draft = InsideDraft()
      ..toggle('clothes')
      ..weight = '5000';
    await tester.binding.setSurfaceSize(const Size(375, 2400));
    await tester.pumpWidget(_app(const Locale('en'), draft, showErrors: true));
    final l10n = await AppLocalizations.delegate.load(const Locale('en'));
    expect(find.text(l10n.spkErrWeight), findsOneWidget);
  });
}
