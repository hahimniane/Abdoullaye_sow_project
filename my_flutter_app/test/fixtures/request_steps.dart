import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/theme/app_motion.dart';

/// Send a package has one question per screen (app 1.0.51,
/// docs/designs/send-one-question/BUILD.md; 1.0.52,
/// docs/designs/send-last-screens/BUILD.md): what is sent, how it gets to
/// the company, the pickup address, who gets the request, the day, and the
/// people with Send each have a screen. A test that taps a part on another
/// screen gets there the way a customer does: Next forward (on the handoff,
/// the way already chosen tapped again; on the pickup address, Continue),
/// else Back, answers kept. It never makes a choice the test did not make:
/// a Next that waits for an answer (no company, no day) stops the walk.
///
/// Nothing happens when [finder] is already on the screen.
Future<void> reachRequestPart(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isNotEmpty) return;
  // On this screen but not built yet (a long list builds what is near).
  if (await _scrollPageTo(tester, finder)) return;
  // Forward: Next on the country screen, the items, the companies, the day.
  for (var i = 0; i < 6 && finder.evaluate().isEmpty; i++) {
    final next = _enabledNext();
    if (next == null) break;
    await tester.tap(next);
    await tester.pumpAndSettle();
    if (await _scrollPageTo(tester, finder)) return;
  }
  // Back, while Back stays inside the form.
  for (var i = 0; i < 7 && finder.evaluate().isEmpty; i++) {
    // The form's own PopScope (the innermost one): canPop means Back
    // would leave the form.
    final scopes = find.byWidgetPredicate((w) => w is PopScope);
    if (scopes.evaluate().isEmpty) break;
    final scope = tester.widget<PopScope>(scopes.last);
    if (scope.canPop) break;
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    if (await _scrollPageTo(tester, finder)) return;
  }
}

/// Walks the screen's list from its top to its end until [finder] is
/// built; puts the list back where it was when it is not there.
Future<bool> _scrollPageTo(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isNotEmpty) return true;
  final list = find.byKey(const Key('request-form'));
  if (list.evaluate().isEmpty) return false;
  final scrollable = find.descendant(
    of: list.first,
    matching: find.byType(Scrollable),
  );
  if (scrollable.evaluate().isEmpty) return false;
  final position = tester.state<ScrollableState>(scrollable.first).position;
  final start = position.pixels;
  var at = 0.0;
  for (var i = 0; i < 200; i++) {
    position.jumpTo(at.clamp(0.0, position.maxScrollExtent));
    await tester.pump();
    if (finder.evaluate().isNotEmpty) {
      await tester.pumpAndSettle();
      return true;
    }
    if (at >= position.maxScrollExtent) break;
    at += position.viewportDimension * 0.8;
  }
  position.jumpTo(start.clamp(0.0, position.maxScrollExtent));
  await tester.pumpAndSettle();
  return false;
}

/// Moves on with Next from the screen on show (items to handoff, country to
/// items). False when there is no Next to tap.
Future<bool> tapRequestNext(WidgetTester tester) async {
  final next = _enabledNext();
  if (next == null) return false;
  await tester.tap(next);
  await tester.pumpAndSettle();
  return true;
}

Finder? _enabledNext() {
  // The handoff screen: the way already chosen, tapped again, moves on.
  for (final way in const ['bring_in', 'collect']) {
    if (find.byKey(Key('request-handoff-tick:$way')).evaluate().isEmpty) {
      continue;
    }
    return find.byKey(
      Key(way == 'collect' ? 'request-collect' : 'request-bring-in'),
    );
  }
  for (final key in const [
    'request-where-next',
    'request-items-next',
    'request-see-prices',
    'request-compare-next',
    'request-when-next',
  ]) {
    final button = find.byKey(Key(key));
    if (button.evaluate().isEmpty) continue;
    // A disabled Next (nothing picked) does not count.
    final live = find.descendant(
      of: button,
      matching: find.byWidgetPredicate(
        (w) => w is PressableScale && w.onTap != null,
      ),
    );
    if (live.evaluate().isEmpty) continue;
    return button;
  }
  return null;
}

/// Whether the button [key] (a Next, Continue or Send) can be tapped.
bool requestButtonEnabled(String key) => find
    .descendant(
      of: find.byKey(Key(key)),
      matching: find.byWidgetPredicate(
        (w) => w is PressableScale && w.onTap != null,
      ),
    )
    .evaluate()
    .isNotEmpty;
