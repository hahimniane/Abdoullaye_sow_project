// The business estimate screen (docs/BUSINESS_REQUEST_SIMPLE.md) keeps the
// rarely used choices under a collapsed "More options", and once a price
// was sent the form opens with "Change my price". Tests reach a part the
// way a person does: tap "Change my price" when the form is closed, then
// open "More options" when the part is still not there. Nothing is tapped
// when the part already shows.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// Reaches [finder] on the estimate screen.
///
/// A row's Free tick and normal-price box show once their More options
/// switch is on ("An item is free", "Show my normal price"): pass [key]
/// and the switch is turned on for them.
Future<void> revealEstimatePart(
  WidgetTester tester,
  Finder finder, {
  String key = '',
}) async {
  if (finder.evaluate().isNotEmpty) return;
  final change = find.byKey(const Key('estimate-change-price'));
  if (change.evaluate().isNotEmpty) {
    await tester.tap(change);
    await tester.pumpAndSettle();
    if (finder.evaluate().isNotEmpty) return;
  }
  await openMoreOptions(tester);
  if (finder.evaluate().isNotEmpty) return;
  if (key.startsWith('estimate-free:')) {
    await turnOnOption(tester, 'estimate-free-on');
  } else if (key.startsWith('estimate-normal:')) {
    await turnOnOption(tester, 'estimate-normal-on');
  }
}

/// Turns a More options switch on (no-op when it is on or missing).
Future<void> turnOnOption(WidgetTester tester, String key) async {
  await openMoreOptions(tester);
  final finder = find.byKey(Key(key));
  if (finder.evaluate().isEmpty) return;
  final tile = tester.widget<SwitchListTile>(finder);
  if (tile.value) return;
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

/// Opens "More options" when it is closed (no-op when it is open or not
/// on the screen).
Future<void> openMoreOptions(WidgetTester tester) async {
  final more = find.byKey(const Key('estimate-more'));
  if (more.evaluate().isEmpty) return;
  if (find.byKey(const Key('estimate-note')).evaluate().isNotEmpty) return;
  await tester.ensureVisible(more);
  await tester.pumpAndSettle();
  await tester.tap(more);
  await tester.pumpAndSettle();
}

/// The form of a request whose price was sent: "Change my price".
Future<void> openChangePrice(WidgetTester tester) async {
  final change = find.byKey(const Key('estimate-change-price'));
  if (change.evaluate().isEmpty) return;
  await tester.tap(change);
  await tester.pumpAndSettle();
}
