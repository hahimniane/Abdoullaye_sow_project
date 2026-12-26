import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../l10n/app_localizations.dart';
import '../navigation/app_navigator.dart';
import '../providers/auth_provider.dart';
import '../utils/auth_navigation.dart' show staffHomeRoute;
import 'app_snackbars.dart' show rootScaffoldMessengerKey;

/// Opens the business screens the moment a signed-in account becomes a
/// business (or platform) account - an invitation accepted elsewhere, an
/// approved business, a role changed by an admin, a stale profile read at
/// start-up (owner report 2026-12-12: businesses saw the customer side until
/// they signed out and back in), or a sign-in from a customer screen that
/// returns where it started (owner report 2026-12-26: My activity, a tracking
/// page). When the screen already went to the business screens it does
/// nothing. Coming back to the app retries a profile that never loaded.
class BusinessAccessRouter extends StatelessWidget {
  const BusinessAccessRouter({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final count = context.select<AuthProvider, int>(
      (auth) => auth.businessAccessGainedCount,
    );
    return BusinessAccessRouterCore(
      count: count,
      onResume: () => context.read<AuthProvider>().retryProfileIfMissing(),
      child: child,
    );
  }
}

/// The router without the provider: [count] going up opens the business
/// screens. The first value seen never navigates.
class BusinessAccessRouterCore extends StatefulWidget {
  const BusinessAccessRouterCore({
    super.key,
    required this.count,
    required this.child,
    this.navigatorKey,
    this.messengerKey,
    this.onResume,
    this.routeNames,
  });

  final int count;
  final Widget child;

  /// Called when the app comes back to the front.
  final Future<void> Function()? onResume;

  /// The open routes; the app uses [rootRouteNames].
  final RouteNamesObserver? routeNames;

  /// How long to wait before switching: a screen that made the change
  /// itself (business sign-up, an invitation accepted in the app) opens the
  /// business screens on its own within this time.
  static const settleDelay = Duration(milliseconds: 1500);

  /// Tests hand in their own; the app uses its root keys.
  final GlobalKey<NavigatorState>? navigatorKey;
  final GlobalKey<ScaffoldMessengerState>? messengerKey;

  @override
  State<BusinessAccessRouterCore> createState() =>
      _BusinessAccessRouterCoreState();
}

class _BusinessAccessRouterCoreState extends State<BusinessAccessRouterCore>
    with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    final resume = widget.onResume;
    if (resume != null) unawaited(resume());
  }

  @override
  void didUpdateWidget(BusinessAccessRouterCore oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.count > oldWidget.count) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _open());
    }
  }

  @override
  Widget build(BuildContext context) => widget.child;

  Future<void> _open() async {
    await Future<void>.delayed(BusinessAccessRouterCore.settleDelay);
    if (!mounted) return;
    final navigator = (widget.navigatorKey ?? rootNavigatorKey).currentState;
    if (navigator == null) return;
    // Already on the business screens (the screen routed itself, maybe with
    // a page or a dialog opened on top): nothing to do.
    if ((widget.routeNames ?? rootRouteNames).contains(staffHomeRoute)) return;
    final messenger =
        (widget.messengerKey ?? rootScaffoldMessengerKey).currentState;
    final l10n = AppLocalizations.of(navigator.context);
    void go() =>
        navigator.pushNamedAndRemoveUntil(staffHomeRoute, (route) => false);
    // Typing in a form: never throw the work away - offer the switch.
    if (isTyping()) {
      if (messenger != null && l10n != null) {
        messenger.showSnackBar(
          SnackBar(
            key: const Key('business-access-offer'),
            content: Text(l10n.businessAccessReady),
            duration: const Duration(seconds: 30),
            action: SnackBarAction(
              label: l10n.businessAccessOpen,
              onPressed: go,
            ),
          ),
        );
      }
      return;
    }
    go();
    if (messenger != null && l10n != null) {
      messenger.showSnackBar(SnackBar(content: Text(l10n.businessAccessReady)));
    }
  }
}

/// A text field has the keyboard.
bool isTyping() {
  final focus = FocusManager.instance.primaryFocus;
  final context = focus?.context;
  if (context == null) return false;
  return context.widget is EditableText ||
      context.findAncestorWidgetOfExactType<EditableText>() != null;
}
