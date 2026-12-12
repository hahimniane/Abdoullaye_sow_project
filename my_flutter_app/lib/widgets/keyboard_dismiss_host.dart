import 'package:flutter/gestures.dart';
import 'package:flutter/widgets.dart';

/// Closes the on-screen keyboard the way people expect on a phone, on every
/// screen (owner report 2026-12-12: the iPhone number pad has no Done key, so
/// a phone field left the keyboard stuck over the form):
/// - a tap on empty space (not on a field or a button) closes it;
/// - dragging a page up or down closes it.
///
/// A tap on a field or a button still goes to that field or button: their own
/// tap wins the gesture arena, so this one only fires on blank space.
class KeyboardDismissHost extends StatelessWidget {
  const KeyboardDismissHost({super.key, required this.child});

  final Widget child;

  /// Whether a scroll start should close the keyboard: a finger dragging a
  /// vertical page. Programmatic scrolls (ensureVisible) have no drag and
  /// never close it; a one-line field's own sideways scroll neither.
  static bool closesKeyboard(ScrollStartNotification n) =>
      n.dragDetails != null && n.metrics.axis == Axis.vertical;

  static void close() => FocusManager.instance.primaryFocus?.unfocus();

  @override
  Widget build(BuildContext context) {
    return NotificationListener<ScrollStartNotification>(
      onNotification: (n) {
        if (closesKeyboard(n)) close();
        return false;
      },
      child: GestureDetector(
        behavior: HitTestBehavior.translucent,
        onTap: close,
        // Only touch: a mouse click on the web/desktop keeps its own rules.
        supportedDevices: const {
          PointerDeviceKind.touch,
          PointerDeviceKind.stylus,
        },
        child: child,
      ),
    );
  }
}
