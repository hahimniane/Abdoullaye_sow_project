import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/widgets/keyboard_dismiss_host.dart';

// Owner report 2026-12-12: the iPhone number pad has no Done key and the
// keyboard could not be closed on the Send a package form.
Widget _app({VoidCallback? onButton}) => MaterialApp(
  builder: (context, child) => KeyboardDismissHost(child: child!),
  home: Scaffold(
    body: ListView(
      children: [
        const TextField(key: Key('phone'), keyboardType: TextInputType.phone),
        const TextField(key: Key('name')),
        ElevatedButton(
          key: const Key('button'),
          onPressed: onButton ?? () {},
          child: const Text('Go'),
        ),
        const SizedBox(key: Key('blank'), height: 1500),
      ],
    ),
  ),
);

bool _hasFocus(WidgetTester tester, String key) {
  final field = tester.widget<EditableText>(
    find.descendant(
      of: find.byKey(Key(key)),
      matching: find.byType(EditableText),
    ),
  );
  return field.focusNode.hasFocus;
}

void main() {
  testWidgets('a tap on blank space closes the keyboard', (tester) async {
    await tester.pumpWidget(_app());
    await tester.tap(find.byKey(const Key('phone')));
    await tester.pump();
    expect(_hasFocus(tester, 'phone'), isTrue);
    await tester.tapAt(const Offset(200, 400));
    await tester.pump();
    expect(_hasFocus(tester, 'phone'), isFalse);
  });

  testWidgets('on iPhone a tap on a field opens the keyboard', (tester) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    try {
      await tester.pumpWidget(_app());
      await tester.tap(find.byKey(const Key('phone')));
      await tester.pumpAndSettle();
      expect(_hasFocus(tester, 'phone'), isTrue);
      await tester.tap(find.byKey(const Key('name')));
      await tester.pumpAndSettle();
      expect(_hasFocus(tester, 'name'), isTrue);
      await tester.tapAt(const Offset(200, 400));
      await tester.pumpAndSettle();
      expect(_hasFocus(tester, 'name'), isFalse);
    } finally {
      debugDefaultTargetPlatformOverride = null;
    }
  });

  testWidgets('a tap on another field moves the keyboard there', (
    tester,
  ) async {
    await tester.pumpWidget(_app());
    await tester.tap(find.byKey(const Key('phone')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('name')));
    await tester.pump();
    expect(_hasFocus(tester, 'name'), isTrue);
  });

  testWidgets('a button still works while the keyboard is open', (
    tester,
  ) async {
    var pressed = 0;
    await tester.pumpWidget(_app(onButton: () => pressed++));
    await tester.tap(find.byKey(const Key('phone')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('button')));
    await tester.pump();
    expect(pressed, 1);
  });

  testWidgets('dragging the page closes the keyboard', (tester) async {
    await tester.pumpWidget(_app());
    await tester.tap(find.byKey(const Key('phone')));
    await tester.pump();
    await tester.drag(find.byType(ListView), const Offset(0, -60));
    await tester.pumpAndSettle();
    expect(_hasFocus(tester, 'phone'), isFalse);
  });
}
