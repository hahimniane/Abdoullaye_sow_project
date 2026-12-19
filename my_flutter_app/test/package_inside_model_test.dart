// "Which one?" under a picked electronic in the air "What is inside?" picker
// (docs/PACKAGE_INSIDE.md).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/widgets/package_inside_picker.dart';

Widget _app(Locale locale, InsideDraft draft) => MaterialApp(
  locale: locale,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  supportedLocales: AppLocalizations.supportedLocales,
  home: Scaffold(
    body: SingleChildScrollView(
      child: PackageInsidePicker(
        draft: draft,
        onChanged: () {},
        keyPrefix: 'inside',
      ),
    ),
  ),
);

void main() {
  testWidgets('pick Phone, type a model: the payload carries it', (
    tester,
  ) async {
    final draft = InsideDraft();
    await tester.binding.setSurfaceSize(const Size(420, 2400));
    await tester.pumpWidget(_app(const Locale('en'), draft));
    await tester.tap(find.byKey(const Key('inside:tile:phone')));
    await tester.pump();
    expect(find.text('Which one?'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('inside:paid:phone')), '600');
    await tester.enterText(
      find.byKey(const Key('inside:model:phone')),
      ' iPhone 13 ',
    );
    await tester.pump();
    final e = (draft.toPayload()['electronics'] as List).single as Map;
    expect(e['model'], 'iPhone 13');
    expect(draft.problems(), isEmpty);
    // Left blank, no model is sent.
    await tester.enterText(find.byKey(const Key('inside:model:phone')), '');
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
}
