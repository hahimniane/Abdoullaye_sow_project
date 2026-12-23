import 'package:firebase_auth/firebase_auth.dart' show User;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/providers/auth_provider.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// A guest signs in from the last step of the form, through the account
/// provider the app really uses (no `customer:` handed to the form). The
/// companies must come, to choose (docs/HIDE_BUSINESS_NAMES.md). Found on
/// the simulator 12/20: the form kept the guest view after the sign-in.

class _User implements User {
  _User(this.uid, {this.isAnonymous = false});
  @override
  final String uid;
  @override
  final bool isAnonymous;
  @override
  dynamic noSuchMethod(Invocation invocation) =>
      invocation.isGetter ? null : super.noSuchMethod(invocation);
}

/// Signs in like AuthProvider.authenticate: "loading" first (still the
/// guest), then the account.
class _Auth extends ChangeNotifier implements AuthProvider {
  User? current = _User('anon', isAnonymous: true);

  @override
  User? get user => current;
  @override
  String? get customerName =>
      current == null || current!.isAnonymous ? null : 'Fatou Demo';
  @override
  String? get customerPhone => null;
  @override
  String? get normalizedPhone => null;

  Future<void> signIn(FakePackageRequests fake) async {
    notifyListeners(); // _isLoading = true, still the guest
    await Future<void>.delayed(const Duration(milliseconds: 10));
    current = _User('u1');
    fake.options = _named();
    notifyListeners();
  }

  @override
  dynamic noSuchMethod(Invocation invocation) =>
      invocation.isGetter ? null : super.noSuchMethod(invocation);
}

/// Answers with what the server would have said when the read went out.
class _Snapshot extends FakePackageRequests {
  @override
  Future<RequestOptions> listOptions({String slug = ''}) {
    final answer = options;
    return super.listOptions(slug: slug).then((_) => answer);
  }
}

Map<String, Object?> _guestRow() => {
  'businessId': '',
  'businessName': '',
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': null,
  'takesBarrels': true,
  'takesCars': false,
  'carsOnly': false,
  'shipsBySea': true,
  'shipsByAir': false,
  'bringIn': {'available': true, 'locations': const []},
  'collect': {'available': false},
  'departures': const <String, Object?>{},
  'routes': {
    'sea': {
      'items': const [],
      'perLbCents': const <String, Object?>{},
      'boxPricesCents': const <String, Object?>{},
      'weightCategories': const <String>[],
    },
  },
};

RequestOptions _hidden() => RequestOptions.fromResponse({
  'business': null,
  'namesHidden': true,
  'askEnabled': true,
  'options': [_guestRow()],
});

Map<String, Object?> _company(String id, String name) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': 15000,
  'takesBarrels': true,
  'bringIn': {
    'available': true,
    'locations': [
      {
        'id': 'loc1',
        'label': 'Bronx shop',
        'address': '1 Main St, Bronx',
        'hours': RequestWeekHours.standard().toMap(),
      },
    ],
  },
  'collect': {'available': false},
  'routes': {
    'sea': {'items': const [], 'perLbCents': const <String, Object?>{}},
    'air': null,
  },
  'departures': {
    'sea': {'dateKey': '', 'source': 'none'},
  },
  'shipsByAir': false,
};

RequestOptions _named() => RequestOptions.fromResponse({
  'business': null,
  'askEnabled': true,
  'options': [
    _company('b1', 'Conakry Express'),
    _company('b2', 'Baobab Cargo'),
  ],
});

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await reachRequestPart(tester, finder);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  for (final early in [false, true]) {
    testWidgets('a guest signs in from the form: the companies come'
        '${early ? ' (read made before the sign-in ended)' : ''}', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      tester.view.physicalSize = const Size(430, 6000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final auth = _Auth();
      final fake = _Snapshot()..options = _hidden();
      await tester.pumpWidget(
        ChangeNotifierProvider<AuthProvider>.value(
          value: auth,
          child: MaterialApp(
            theme: AppTheme.light,
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: PackageRequestFormScreen(
              service: fake,
              clock: () => DateTime.utc(2026, 10, 22, 16),
              photoPicker: (_) async => null,
              addressSuggestions: (_) async => const [],
            ),
            onGenerateRoute: (settings) {
              if (settings.name != '/login') return null;
              return MaterialPageRoute<Object?>(
                settings: settings,
                builder: (context) => Scaffold(
                  body: TextButton(
                    key: const Key('fake-login'),
                    onPressed: () async {
                      if (!early) await auth.signIn(fake);
                      if (context.mounted) Navigator.of(context).pop(true);
                    },
                    child: const Text('login'),
                  ),
                ),
              );
            },
          ),
        ),
      );
      await tester.pumpAndSettle();
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, 'request-barrels:plus');
      await _tap(tester, 'request-bring-in');
      expect(find.byKey(const Key('request-sign-in-button')), findsOneWidget);
      await _tap(tester, 'request-sign-in-button');
      if (early) {
        // As in the app: the account is announced and the form, still built
        // under the sign-in, reads at once; the server still sees the guest.
        auth.current = _User('u1');
        auth.notifyListeners();
        await tester.pump();
        fake.options = _named();
      }
      await tester.tap(find.byKey(const Key('fake-login')));
      await tester.pumpAndSettle();

      final l10n = AppLocalizations.of(
        tester.element(find.byType(PackageRequestFormScreen)),
      )!;
      expect(fake.of('listPackageRequestOptions'), hasLength(early ? 3 : 2));
      expect(find.text(l10n.hbnChooseCompanies), findsOneWidget);
      expect(find.text('Conakry Express'), findsOneWidget);
    });
  }
}
