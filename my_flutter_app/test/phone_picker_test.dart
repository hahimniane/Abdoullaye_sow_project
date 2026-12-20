// "Which phone?" then "Which model?" under a picked Phone (air, "What is
// inside?", docs/PACKAGE_INSIDE.md).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/services/phone_catalog.dart';
import 'package:my_flutter_app/services/request_check.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/lot_sheets.dart';
import 'package:my_flutter_app/widgets/package_inside_picker.dart';

const _brand = Key('inside:model:phone');
const _model = Key('inside:phone-model');
const _typed = Key('inside:phone-typed');

Future<void> _pump(
  WidgetTester tester,
  InsideDraft draft, {
  String lang = 'en',
  Size size = const Size(375, 812),
  String focusField = '',
}) async {
  tester.view
    ..physicalSize = size
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: Locale(lang),
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: Scaffold(
        body: StatefulBuilder(
          builder: (context, setState) => SingleChildScrollView(
            padding: const EdgeInsets.all(16),
            child: PackageInsidePicker(
              draft: draft,
              onChanged: () => setState(() {}),
              keyPrefix: 'inside',
              focusField: focusField,
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _open(WidgetTester tester, Key field) async {
  await tester.ensureVisible(find.byKey(field));
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(field));
  await tester.pumpAndSettle();
}

Finder _option(String words) =>
    find.descendant(of: find.byType(LotSheetShell), matching: find.text(words));

Future<void> _pick(WidgetTester tester, Key field, String words) async {
  await _open(tester, field);
  await tester.ensureVisible(_option(words));
  await tester.pumpAndSettle();
  await tester.tap(_option(words));
  await tester.pumpAndSettle();
}

String _value(WidgetTester tester, Key field) {
  final f = tester.widget<LotPickerField>(find.byKey(field));
  final value = f.value ?? '';
  return value.isEmpty ? f.placeholder : value;
}

String _box(WidgetTester tester) =>
    tester.widget<TextField>(find.byKey(_typed)).controller!.text;

Object? _sent(InsideDraft draft) =>
    ((draft.toPayload()['electronics'] as List).single as Map)['model'];

InsideDraft _phone([String words = '']) {
  final draft = InsideDraft()..toggle('phone');
  if (words.isNotEmpty) draft.models['phone'] = words;
  return draft;
}

/// As a saved form comes back.
InsideDraft _reopened(InsideDraft draft) =>
    InsideDraft.fromJson(draft.toJson());

void main() {
  testWidgets('a brand then a model is sent as words', (tester) async {
    final draft = _phone();
    await _pump(tester, draft);
    expect(_value(tester, _brand), 'Choose the brand');
    expect(find.byKey(_model), findsNothing);
    expect(find.text('Which one?'), findsNothing);
    expect(_sent(draft), isNull);

    await _pick(tester, _brand, 'Samsung');
    expect(_value(tester, _model), 'Choose the model');
    expect(_sent(draft), 'Samsung');

    await _pick(tester, _model, 'Galaxy S24');
    expect(_value(tester, _model), 'Galaxy S24');
    expect(_sent(draft), 'Samsung Galaxy S24');
    expect(find.byKey(_typed), findsNothing);

    // Another brand starts the model again.
    await _pick(tester, _brand, 'iPhone');
    expect(_sent(draft), 'iPhone');
    expect(_value(tester, _model), 'Choose the model');
    await _pick(tester, _model, 'iPhone 13');
    expect(_sent(draft), 'iPhone 13');
    // The same brand again changes nothing.
    await _pick(tester, _brand, 'iPhone');
    expect(_sent(draft), 'iPhone 13');
  });

  testWidgets('a model nobody knows, or one not listed', (tester) async {
    final draft = _phone();
    await _pump(tester, draft);
    await _pick(tester, _brand, 'Tecno');
    await _pick(tester, _model, 'I don’t know the model');
    expect(_value(tester, _model), 'I don’t know the model');
    expect(_sent(draft), 'Tecno');

    await _pick(tester, _model, 'Not in the list');
    expect(_value(tester, _model), 'Not in the list');
    expect(_box(tester), '');
    expect(_sent(draft), 'Tecno');
    await tester.enterText(find.byKey(_typed), 'Tecno Phantom 99');
    await tester.pump();
    expect(_sent(draft), 'Tecno Phantom 99');
    await tester.enterText(find.byKey(_typed), '');
    await tester.pump();
    expect(_sent(draft), 'Tecno');
    expect(find.byKey(_typed), findsOneWidget);
  });

  testWidgets('a model typed under a brand keeps the brand', (tester) async {
    final draft = _phone();
    await _pump(tester, draft);
    await _pick(tester, _brand, 'iPhone');
    await _pick(tester, _model, 'Not in the list');
    await tester.enterText(find.byKey(_typed), '13 Pro Max 256');
    await tester.pump();
    // The business reads which phone it is; the box shows what was typed.
    expect(_sent(draft), 'iPhone 13 Pro Max 256');
    expect(_box(tester), '13 Pro Max 256');
    // Back later: the brand is in its list, not twice in the box.
    await tester.pumpWidget(const SizedBox());
    final again = _reopened(draft);
    await _pump(tester, again);
    expect(_value(tester, _brand), 'iPhone');
    expect(_box(tester), '13 Pro Max 256');
    expect(_sent(again), 'iPhone 13 Pro Max 256');
  });

  test('the brand is added once, and read back out', () {
    final samsung = phoneBrandById('samsung')!;
    expect(typedPhoneWords(samsung, 'SM-G99'), 'Samsung SM-G99');
    expect(typedPhoneWords(samsung, 'samsung s99'), 'samsung s99');
    expect(typedPhoneWords(samsung, '  '), 'Samsung');
    expect(typedPhonePart(samsung, 'Samsung SM-G99'), 'SM-G99');
    expect(typedPhonePart(samsung, 'Samsung'), '');
    // Two names for one brand: either one already says it.
    final xiaomi = phoneBrandById('xiaomi')!;
    expect(typedPhoneWords(xiaomi, 'Redmi Note 99'), 'Redmi Note 99');
    expect(typedPhoneWords(xiaomi, 'Xiaomi 99'), 'Xiaomi 99');
    // Another brand: the customer's words, as typed.
    expect(typedPhoneWords(null, 'Fairphone 5'), 'Fairphone 5');
    expect(typedPhonePart(null, 'Fairphone 5'), 'Fairphone 5');
  });

  testWidgets('another brand is typed, and stays optional', (tester) async {
    final draft = _phone();
    await _pump(tester, draft);
    await _pick(tester, _brand, 'Another brand');
    expect(_value(tester, _brand), 'Another brand');
    expect(find.byKey(_model), findsNothing);
    expect(_sent(draft), isNull);
    await tester.enterText(find.byKey(_typed), 'Fairphone 5');
    await tester.pump();
    expect(_sent(draft), 'Fairphone 5');
    // Words that name a listed phone do not close the box being typed in.
    await tester.enterText(find.byKey(_typed), 'iPhone 13');
    await tester.pump();
    expect(_box(tester), 'iPhone 13');
  });

  testWidgets('a saved form reopens with the same choice', (tester) async {
    final cases = <(String, List<(Key, String)>, String?, String?)>[
      (
        'listed',
        [(_brand, 'Samsung'), (_model, 'Galaxy S24')],
        null,
        'Galaxy S24',
      ),
      ('no model yet', [(_brand, 'Samsung')], null, 'Choose the model'),
      (
        'unknown',
        [(_brand, 'Samsung'), (_model, 'I don’t know the model')],
        null,
        'I don’t know the model',
      ),
      (
        'not listed, empty',
        [(_brand, 'Samsung'), (_model, 'Not in the list')],
        '',
        'Not in the list',
      ),
      (
        'not listed, typed',
        [(_brand, 'Samsung'), (_model, 'Not in the list')],
        'SM-G99',
        'Not in the list',
      ),
      ('other, empty', [(_brand, 'Another brand')], '', null),
      ('other, typed', [(_brand, 'Another brand')], 'Fairphone 5', null),
    ];
    for (final (name, picks, typed, model) in cases) {
      final draft = _phone();
      await tester.pumpWidget(const SizedBox());
      await _pump(tester, draft);
      for (final (field, words) in picks) {
        await _pick(tester, field, words);
      }
      if (typed != null && typed.isNotEmpty) {
        await tester.enterText(find.byKey(_typed), typed);
        await tester.pump();
      }
      final brand = _value(tester, _brand);
      final again = _reopened(draft);
      await tester.pumpWidget(const SizedBox());
      await _pump(tester, again);
      expect(_value(tester, _brand), brand, reason: name);
      if (model == null) {
        expect(find.byKey(_model), findsNothing, reason: name);
      } else {
        expect(_value(tester, _model), model, reason: name);
      }
      if (typed == null) {
        expect(find.byKey(_typed), findsNothing, reason: name);
      } else {
        expect(_box(tester), typed, reason: name);
      }
      expect(_sent(again), _sent(draft), reason: name);
    }
  });

  testWidgets('words typed before the lists existed are read', (tester) async {
    await _pump(tester, _phone('iphone 13'));
    expect(_value(tester, _brand), 'iPhone');
    expect(_value(tester, _model), 'iPhone 13');
    await tester.pumpWidget(const SizedBox());
    await _pump(tester, _phone('samsung s24'));
    expect(_value(tester, _brand), 'Samsung');
    expect(_value(tester, _model), 'Not in the list');
    expect(_box(tester), 'samsung s24');
  });

  testWidgets('a phone moved out of Other brings its words', (tester) async {
    final draft = InsideDraft()..toggle('phone');
    await _pump(tester, draft);
    await _pick(tester, _brand, 'Another brand');
    draft
      ..toggle('other')
      ..otherText = 'aifone 13';
    moveInsidePicture(draft, 'phone');
    await _pump(tester, draft);
    expect(_value(tester, _brand), 'Another brand');
    expect(_box(tester), 'aifone 13');
  });

  testWidgets('the search narrows the models and keeps the ways out', (
    tester,
  ) async {
    await _pump(tester, _phone('Samsung'));
    await _open(tester, _model);
    final search = find.byKey(const Key('lot-option-search'));
    await tester.enterText(search, 's24ultra');
    await tester.pumpAndSettle();
    expect(_option('Galaxy S24 Ultra'), findsOneWidget);
    expect(_option('Galaxy S23'), findsNothing);
    await tester.enterText(search, 'zzz');
    await tester.pumpAndSettle();
    expect(_option('Galaxy S24 Ultra'), findsNothing);
    expect(_option('I don’t know the model'), findsOneWidget);
    await tester.tap(_option('Not in the list'));
    await tester.pumpAndSettle();
    expect(find.byKey(_typed), findsOneWidget);
  });

  testWidgets('the check before Send jumps to the brand', (tester) async {
    final draft = _phone('Samsung');
    await _pump(tester, draft, size: const Size(375, 400));
    expect(tester.getTopLeft(find.byKey(_brand)).dy, greaterThan(400));
    await _pump(
      tester,
      draft,
      size: const Size(375, 400),
      focusField: 'model:phone',
    );
    final shown = tester.getRect(find.byKey(_brand));
    expect(shown.top, greaterThanOrEqualTo(0));
    expect(shown.bottom, lessThanOrEqualTo(400));
  });

  testWidgets('a laptop and a tablet keep the box to type in', (tester) async {
    final draft = InsideDraft()
      ..toggle('laptop')
      ..toggle('tablet')
      ..toggle('electronics');
    await _pump(tester, draft, size: const Size(375, 3000));
    expect(find.text('Which one?'), findsNWidgets(3));
    expect(find.byType(LotPickerField), findsNothing);
  });

  for (final (lang, w) in const [
    (
      'en',
      [
        'Which phone?',
        'Choose the brand',
        'Another brand',
        'Which model?',
        'Choose the model',
        'I don’t know the model',
        'Not in the list',
        'Write which phone it is',
      ],
    ),
    (
      'fr',
      [
        'Quel téléphone ?',
        'Choisissez la marque',
        'Une autre marque',
        'Quel modèle ?',
        'Choisissez le modèle',
        'Je ne connais pas le modèle',
        'Pas dans la liste',
        'Écrivez quel téléphone c’est',
      ],
    ),
  ]) {
    testWidgets('the words in $lang, whole and easy to tap at 375 and 320 px', (
      tester,
    ) async {
      void whole(Finder f) {
        for (final e in f.evaluate()) {
          final text = find.descendant(
            of: find.byWidget(e.widget),
            matching: find.byType(RichText),
          );
          for (final r in text.evaluate()) {
            expect(
              (r.renderObject! as dynamic).didExceedMaxLines,
              isFalse,
              reason: '${r.widget}',
            );
          }
        }
      }

      for (final width in const [375.0, 320.0]) {
        await tester.pumpWidget(const SizedBox());
        await _pump(tester, _phone(), lang: lang, size: Size(width, 812));
        expect(find.text(w[0]), findsOneWidget);
        expect(_value(tester, _brand), w[1]);
        expect(
          tester.getSize(find.byKey(_brand)).height,
          greaterThanOrEqualTo(44),
        );
        await _open(tester, _brand);
        for (final b in ['iPhone', 'Xiaomi / Redmi', w[2]]) {
          final row = find.ancestor(
            of: _option(b),
            matching: find.byWidgetPredicate(
              (x) => x is Container && x.constraints?.minHeight == 44,
            ),
          );
          // The row without the 8 px gap under it.
          expect(tester.getSize(row).height, greaterThanOrEqualTo(52));
        }
        await tester.ensureVisible(_option('Samsung'));
        await tester.pumpAndSettle();
        await tester.tap(_option('Samsung'));
        await tester.pumpAndSettle();
        expect(find.text(w[3]), findsOneWidget);
        expect(_value(tester, _model), w[4]);
        expect(
          tester.getSize(find.byKey(_model)).height,
          greaterThanOrEqualTo(44),
        );
        await _pick(tester, _model, w[5]);
        expect(_value(tester, _model), w[5]);
        whole(find.byKey(_model));
        await _pick(tester, _model, w[6]);
        expect(_value(tester, _model), w[6]);
        expect(find.text(w[7]), findsOneWidget);
        expect(tester.takeException(), isNull);
      }
    });
  }
}
