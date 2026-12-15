import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

// Regression (2026-12-14): the admin home "Action queue" drew as a gray box
// on the owner's iPhone. Its Review button sat in a ListTile's end slot
// while the app theme makes filled buttons full width.
Widget _row(ButtonStyle? style) => MaterialApp(
  theme: AppTheme.light,
  home: Scaffold(
    body: ListTile(
      title: const Text('Keetah Wayz'),
      trailing: FilledButton(
        style: style,
        onPressed: () {},
        child: const Text('Review'),
      ),
    ),
  ),
);

void main() {
  testWidgets('a full-width filled button cannot sit in a row end', (
    tester,
  ) async {
    await tester.pumpWidget(_row(null));
    expect(tester.takeException(), isNotNull);
  });

  testWidgets('the compact style draws the Review button', (tester) async {
    await tester.pumpWidget(_row(AppTheme.compactFilledButton));
    expect(tester.takeException(), isNull);
    expect(find.text('Review'), findsOneWidget);
  });
}
