import 'package:flutter/material.dart';

/// Lets code outside the widget tree (the push notification service, which
/// receives taps before any screen is necessarily mounted) navigate without
/// needing a BuildContext.
final rootNavigatorKey = GlobalKey<NavigatorState>();

/// Follows the names of the root navigator's routes, bottom to top, so code
/// can ask what is open without touching the stack.
class RouteNamesObserver extends NavigatorObserver {
  final List<Route<dynamic>> _routes = [];

  /// The names of the open routes, bottom first (null for unnamed ones such
  /// as dialogs and sheets).
  List<String?> get names =>
      List.unmodifiable(_routes.map((route) => route.settings.name));

  bool contains(String name) =>
      _routes.any((route) => route.settings.name == name);

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      _routes.add(route);

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      _routes.remove(route);

  @override
  void didRemove(Route<dynamic> route, Route<dynamic>? previousRoute) =>
      _routes.remove(route);

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) {
    final index = oldRoute == null ? -1 : _routes.indexOf(oldRoute);
    if (index >= 0 && newRoute != null) {
      _routes[index] = newRoute;
    } else {
      if (oldRoute != null) _routes.remove(oldRoute);
      if (newRoute != null) _routes.add(newRoute);
    }
  }
}

/// The root navigator's route names (registered in main.dart).
final rootRouteNames = RouteNamesObserver();
