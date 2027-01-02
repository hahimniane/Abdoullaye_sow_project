import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/screens/customer_home_screen.dart';
import 'package:my_flutter_app/services/notification_routing.dart';

/// The customer bell (CustomerNotificationBell) pushes on the Home tab's
/// nested navigator, whose unknown-route fallback is the tab root. A route
/// the tab table lacks therefore "opens" a second Home: nothing visible.
/// That is how "Your price is ready" (docs/LAAWOL_HANDLES.md §4.10) did
/// nothing when tapped in the app.
void main() {
  test('the "price is ready" bell opens the ask page from inside a tab', () {
    final route = routeForNotificationData(const {
      'type': 'package_ask',
      'event': 'handled_result',
      'askToken': 'tok-123',
    });
    expect(route, isNotNull);
    expect(route!.name, '/package-ask');
    final tabRoute = customerTabRouteForTest(
      RouteSettings(name: route.name, arguments: route.arguments),
    );
    expect(tabRoute, isNotNull,
        reason: "'/package-ask' must be in _customerTabRoute, or the bell "
            'tap falls back to the tab root');
  });
}
