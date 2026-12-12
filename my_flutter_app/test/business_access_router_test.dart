import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/widgets/business_access_router.dart';

// Owner report 2026-12-12: a business could stay on the customer screens
// until it signed out and back in. The router opens the business screens
// when the signed-in account gains access.
class _Count extends ChangeNotifier {
  int value = 0;
  void bump() {
    value++;
    notifyListeners();
  }
}

Widget _app(
  _Count count,
  GlobalKey<NavigatorState> nav,
  GlobalKey<ScaffoldMessengerState> messenger, {
  Locale locale = const Locale('en'),
}) => ListenableBuilder(
  listenable: count,
  builder: (context, _) => MaterialApp(
    navigatorKey: nav,
    scaffoldMessengerKey: messenger,
    locale: locale,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    supportedLocales: AppLocalizations.supportedLocales,
    builder: (context, child) => BusinessAccessRouterCore(
      count: count.value,
      navigatorKey: nav,
      messengerKey: messenger,
      child: child!,
    ),
    routes: {
      '/': (_) => const Scaffold(
        body: Column(
          children: [
            Text('customer home'),
            TextField(key: Key('form')),
          ],
        ),
      ),
      '/staff-home': (_) => const Scaffold(body: Text('business home')),
    },
  ),
);

void main() {
  testWidgets('first build never navigates (a sign-in routes itself)', (
    tester,
  ) async {
    final count = _Count()..value = 3;
    await tester.pumpWidget(_app(count, GlobalKey(), GlobalKey()));
    await tester.pumpAndSettle();
    expect(find.text('customer home'), findsOneWidget);
  });

  testWidgets('gaining access opens the business screens with a message', (
    tester,
  ) async {
    final count = _Count();
    await tester.pumpWidget(_app(count, GlobalKey(), GlobalKey()));
    await tester.pumpAndSettle();
    count.bump();
    await tester.pump();
    await tester.pump(BusinessAccessRouterCore.settleDelay);
    await tester.pumpAndSettle();
    expect(find.text('business home'), findsOneWidget);
    expect(find.text('customer home'), findsNothing);
    expect(find.text('Your business account is ready'), findsOneWidget);
  });

  testWidgets('the message reads in French', (tester) async {
    final count = _Count();
    await tester.pumpWidget(
      _app(count, GlobalKey(), GlobalKey(), locale: const Locale('fr')),
    );
    await tester.pumpAndSettle();
    count.bump();
    await tester.pump();
    await tester.pump(BusinessAccessRouterCore.settleDelay);
    await tester.pumpAndSettle();
    expect(find.text('Votre compte entreprise est prêt'), findsOneWidget);
  });

  testWidgets('a screen that already opened the business side: no second '
      'jump, no extra message', (tester) async {
    final count = _Count();
    final nav = GlobalKey<NavigatorState>();
    await tester.pumpWidget(_app(count, nav, GlobalKey()));
    await tester.pumpAndSettle();
    count.bump();
    await tester.pump();
    // The sign-up screen routes itself during the wait.
    nav.currentState!.pushNamedAndRemoveUntil('/staff-home', (_) => false);
    await tester.pump(BusinessAccessRouterCore.settleDelay);
    await tester.pumpAndSettle();
    expect(find.text('business home'), findsOneWidget);
    expect(find.text('Your business account is ready'), findsNothing);
  });

  testWidgets('typing in a form: the work stays, Open is offered', (
    tester,
  ) async {
    final count = _Count();
    await tester.pumpWidget(_app(count, GlobalKey(), GlobalKey()));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('form')));
    await tester.enterText(find.byKey(const Key('form')), 'half typed');
    count.bump();
    await tester.pump();
    await tester.pump(BusinessAccessRouterCore.settleDelay);
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('customer home'), findsOneWidget);
    expect(find.text('half typed'), findsOneWidget);
    expect(find.byKey(const Key('business-access-offer')), findsOneWidget);
    await tester.tap(find.text('Open'));
    await tester.pumpAndSettle();
    expect(find.text('business home'), findsOneWidget);
  });

  test('every signed-in account is watched for gained access', () {
    final source = File('lib/providers/auth_provider.dart').readAsStringSync();
    final watch = source.substring(
      source.indexOf('void _ensureProfileWatch('),
      source.indexOf('/// The profile lost its business or platform access.'),
    );
    expect(watch, isNot(contains('if (!hasBusinessDashboardAccess) return;')));
    expect(watch, contains('profileAccessGained(before, after)'));
    expect(watch, contains('_reloadAfterAccessChange('));
    expect(source, contains('_businessAccessGainedCount++'));
    final main = File('lib/main.dart').readAsStringSync();
    expect(main, contains('BusinessAccessRouter('));
  });
}
