import 'package:flutter/material.dart';
import 'package:flutter/physics.dart';
import '../theme/app_colors.dart';
import '../theme/app_motion.dart';
import '../theme/app_spacing.dart';

class AppBottomNavItem {
  const AppBottomNavItem({
    required this.icon,
    required this.label,
    IconData? selectedIcon,
    this.badge,
  }) : selectedIcon = selectedIcon ?? icon;

  final IconData icon;
  final IconData selectedIcon;
  final String label;

  /// A small count shown over the icon's top corner (a red number of things
  /// waiting); it hides itself at zero.
  final Widget? badge;
}

/// The one thing the app is for, lifted out of the bar.
///
/// A tab bar of equals says every destination matters the same amount. Sending
/// something home is why people open this app, so it is not a tab: it is an
/// action, raised off the surface, carrying the brand gradient and its own
/// light. Everything else stays quiet around it.
class AppBottomNavAction {
  const AppBottomNavAction({
    required this.icon,
    required this.label,
    required this.onTap,
    this.active = false,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  /// True while the user is inside the flow this action starts, so the button
  /// reads as the current place as well as the way in.
  final bool active;
}

/// Flat paper tab bar used on customer and staff home screens.
///
/// With [action] set the bar splits around a raised centre button; without it
/// the bar is the plain row of equals it has always been.
class AppBottomNav extends StatelessWidget {
  const AppBottomNav({
    super.key,
    required this.items,
    required this.currentIndex,
    required this.onTap,
    this.action,
  });

  final List<AppBottomNavItem> items;
  final int currentIndex;
  final ValueChanged<int> onTap;
  final AppBottomNavAction? action;

  /// How far the centre button rises above the bar's top edge.
  static const double _lift = 24;
  static const double _buttonSize = 58;
  static const double _itemHeight = 64;

  @override
  Widget build(BuildContext context) {
    final bar = _bar(context);
    final raised = action;
    if (raised == null) return bar;
    // The lift lives inside this widget's own bounds, so nothing is ever
    // clipped by the scaffold: the strip above the bar is simply transparent
    // and the button floats in it.
    if (items.length.isEven) {
      return Stack(
        clipBehavior: Clip.none,
        alignment: Alignment.topCenter,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: _lift),
            child: bar,
          ),
          Positioned(top: 0, child: _RaisedAction(action: raised)),
        ],
      );
    }
    // With an odd number of tabs the action's slot is not the middle of the
    // bar, so the button sits over its own slot - over its label - rather
    // than over the middle, where it used to float between two tabs.
    final insets = MediaQuery.paddingOf(context);
    return LayoutBuilder(
      builder: (context, constraints) {
        final left = raisedActionLeft(
          width: constraints.maxWidth,
          itemCount: items.length,
          insetLeft: insets.left,
          insetRight: insets.right,
        );
        return Stack(
          clipBehavior: Clip.none,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: _lift),
              child: bar,
            ),
            Positioned(
              top: 0,
              left: left,
              child: _RaisedAction(action: raised),
            ),
          ],
        );
      },
    );
  }

  /// Where the raised button's left edge goes so it is centred over the
  /// action's slot: the slots share the bar's inner width equally, and the
  /// action takes the slot after the first `itemCount ~/ 2` tabs.
  @visibleForTesting
  static double raisedActionLeft({
    required double width,
    required int itemCount,
    double insetLeft = 0,
    double insetRight = 0,
  }) {
    final inner = width - insetLeft - insetRight - 2 * AppSpacing.sm;
    final slot = inner / (itemCount + 1);
    final centre = insetLeft + AppSpacing.sm + slot * (itemCount ~/ 2 + 0.5);
    return centre - _buttonSize / 2;
  }

  Widget _bar(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    final slots = <Widget>[];
    // With a centre action the items split evenly around it; the middle slot
    // holds only the label, because the button itself floats above.
    final split = action == null ? -1 : (items.length / 2).floor();
    for (var index = 0; index < items.length; index++) {
      if (index == split) slots.add(_centreSlot(context));
      slots.add(_item(index));
    }
    if (split == items.length) slots.add(_centreSlot(context));

    return Container(
      decoration: BoxDecoration(
        color: colorScheme.surface,
        // A plain white bar on a hairline, like the website's header.
        border: const Border(top: BorderSide(color: AppColors.hairline)),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.sm,
            vertical: 7,
          ),
          child: Row(children: slots),
        ),
      ),
    );
  }

  /// The gap the raised button sits over. It carries the action's label at the
  /// same baseline as every other tab label, so the row still reads as a row.
  Widget _centreSlot(BuildContext context) {
    final raised = action!;
    return Expanded(
      child: SizedBox(
        height: _itemHeight,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const SizedBox(height: 22), // where a tab's icon would sit
            const SizedBox(height: 5),
            Text(
              raised.label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: TextStyle(
                color: AppColors.cobalt,
                fontWeight: raised.active ? FontWeight.w700 : FontWeight.w600,
                fontSize: 10.5,
                height: 1.1,
                letterSpacing: 0,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _item(int index) {
    final item = items[index];
    final isSelected = currentIndex == index;
    return Expanded(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 2),
        child: Semantics(
          selected: isSelected,
          button: true,
          child: InkWell(
            onTap: () => onTap(index),
            borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              curve: Curves.easeOut,
              height: _itemHeight,
              // The selected tab is marked by the logo navy alone: no
              // filled tile behind it.
              decoration: BoxDecoration(
                color: Colors.transparent,
                borderRadius: BorderRadius.circular(AppSpacing.radiusMd),
              ),
              padding: const EdgeInsets.symmetric(horizontal: 4),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Icon(
                        isSelected ? item.selectedIcon : item.icon,
                        color: isSelected ? AppColors.cobalt : AppColors.muted,
                        size: 23,
                      ),
                      if (item.badge != null)
                        PositionedDirectional(
                          top: -6,
                          start: 13,
                          child: item.badge!,
                        ),
                    ],
                  ),
                  const SizedBox(height: 5),
                  // One line, shrunk a little when it must: with six tabs a
                  // long label ("Paramètres") used to break mid-word.
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      item.label,
                      maxLines: 1,
                      softWrap: false,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: isSelected ? AppColors.cobalt : AppColors.muted,
                        fontWeight: isSelected
                            ? FontWeight.w700
                            : FontWeight.w600,
                        fontSize: 10.5,
                        height: 1.1,
                        letterSpacing: 0,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The button itself: brand gradient, a bright top edge where the light
/// catches it, and a coloured shadow so it reads as sitting above the bar
/// rather than painted on it.
class _RaisedAction extends StatefulWidget {
  const _RaisedAction({required this.action});

  final AppBottomNavAction action;

  @override
  State<_RaisedAction> createState() => _RaisedActionState();
}

class _RaisedActionState extends State<_RaisedAction>
    with SingleTickerProviderStateMixin {
  /// Unbounded because a spring settles on its own terms; clamping it to
  /// [0, 1] would cut the overshoot that makes the button read as landing.
  late final AnimationController _enter = AnimationController.unbounded(
    vsync: this,
    value: 0,
  );

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (AppMotion.reduced(context)) {
        _enter.value = 1;
        return;
      }
      // A little bounce is earned here: the button is arriving into place, not
      // merely fading up.
      _enter.animateWith(
        SpringSimulation(
          AppMotion.spring(response: 0.42, dampingRatio: 0.68),
          0,
          1,
          0,
        ),
      );
    });
  }

  @override
  void dispose() {
    _enter.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final action = widget.action;
    return AnimatedBuilder(
      animation: _enter,
      builder: (context, child) {
        final t = _enter.value;
        return Transform.translate(
          offset: Offset(0, (1 - t) * 18),
          child: Transform.scale(
            scale: 0.6 + 0.4 * t,
            child: Opacity(opacity: t.clamp(0.0, 1.0), child: child),
          ),
        );
      },
      child: _button(context, action),
    );
  }

  Widget _button(BuildContext context, AppBottomNavAction action) {
    return Semantics(
      button: true,
      label: action.label,
      child: PressableScale(
        scale: 0.93,
        onTap: () {
          AppHaptics.commit();
          action.onTap();
        },
        child: AnimatedContainer(
          duration: AppMotion.swapFor(context),
          curve: AppMotion.standard,
          width: AppBottomNav._buttonSize,
          height: AppBottomNav._buttonSize,
          decoration: BoxDecoration(
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [
                AppColors.cobaltMid,
                AppColors.cobalt,
                AppColors.cobaltDeep,
              ],
              stops: [0, 0.55, 1],
            ),
            borderRadius: BorderRadius.circular(20),
            // A ring of the page colour separates the button from the bar it
            // overlaps, which is what makes it read as lifted.
            border: Border.all(
              color: Theme.of(context).colorScheme.surface,
              width: 3,
            ),
            boxShadow: [
              BoxShadow(
                color: AppColors.cobalt.withValues(
                  alpha: action.active ? 0.52 : 0.38,
                ),
                blurRadius: 22,
                spreadRadius: -2,
                offset: const Offset(0, 10),
              ),
              BoxShadow(
                color: AppColors.ink.withValues(alpha: 0.16),
                blurRadius: 8,
                offset: const Offset(0, 3),
              ),
            ],
          ),
          child: Icon(action.icon, color: Colors.white, size: 26),
        ),
      ),
    );
  }
}
