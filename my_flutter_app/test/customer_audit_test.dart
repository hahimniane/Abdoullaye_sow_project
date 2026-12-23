import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart' show User;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:my_flutter_app/data/country_catalog.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/providers/auth_provider.dart';
import 'package:my_flutter_app/screens/account_profile_screen.dart';
import 'package:my_flutter_app/screens/customer_home_screen.dart';
import 'package:my_flutter_app/screens/orders_screen.dart';
import 'package:my_flutter_app/screens/park_car_screen.dart'
    show parkDailyRateText;
import 'package:my_flutter_app/screens/points_screen.dart';
import 'package:my_flutter_app/services/package_link_service.dart';
import 'package:my_flutter_app/services/points_celebration.dart';
import 'package:my_flutter_app/services/points_service.dart';
import 'package:my_flutter_app/utils/friendly_error.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

Map<String, Object?> _json({
  bool canUseInviteCode = false,
  bool invitedBy = false,
  String? invitedByName,
  Map<String, Object?>? bonuses,
  int lifetime = 1340,
  List<Map<String, Object?>>? entries,
}) => {
  'enabled': true,
  'lifetime': lifetime,
  'available': lifetime,
  'level': 'silver',
  'min': 1000,
  'next': 'gold',
  'nextMin': 5000,
  'toNext': 3660,
  'progress': 0.09,
  'packages': 3,
  'inviteCode': 'AMINATA7',
  'inviteUrl': 'https://laawoldigital.com/i/AMINATA7',
  'invitedBy': invitedBy,
  'invitedByName': ?invitedByName,
  'canUseInviteCode': canUseInviteCode,
  'bonuses': ?bonuses,
  'badges': <Object>[],
  'entries': entries ?? <Object>[],
};

Map<String, Object?> _entry(String id, String kind, int points, int at) => {
  'id': id,
  'kind': kind,
  'reason': '',
  'points': points,
  'code': '',
  'businessName': '',
  'friendName': '',
  'createdAtMs': at,
};

class _Service implements PointsService {
  _Service(this.data);
  Object? data;
  int fetches = 0;
  final codes = <String>[];

  @override
  Future<PointsSummary?> fetch() async {
    fetches++;
    return parsePointsSummary(data);
  }

  @override
  Future<String> useInviteCode(String code) async {
    codes.add(code);
    return 'Fatou';
  }
}

Widget _app(Widget child, {String locale = 'en'}) => MaterialApp(
  locale: Locale(locale),
  supportedLocales: const [Locale('en'), Locale('fr')],
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  home: Scaffold(body: child),
);

PointsCelebrator _celebrator() => PointsCelebrator(uid: () => 'u1');

class _FakeUser implements User {
  _FakeUser(this.uid);
  @override
  final String uid;
  @override
  bool get isAnonymous => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeAuth extends ChangeNotifier implements AuthProvider {
  _FakeAuth([this._user]);
  User? _user;
  void signIn(User? user) {
    _user = user;
    notifyListeners();
  }

  @override
  User? get user => _user;
  @override
  bool get phoneVerified => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('fr');
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('points parsing (items 8, 10, 17, 18)', () {
    test('bonuses and invitedByName come from the server', () {
      final s = parsePointsSummary(
        _json(
          invitedBy: true,
          invitedByName: 'Fatou',
          bonuses: {'welcome': true, 'firstPackage': false, 'profile': true},
        ),
      )!;
      expect(s.invitedByName, 'Fatou');
      expect(s.welcomeDone, isTrue);
      expect(s.firstPackageDone, isFalse);
      expect(s.profileDone, isTrue);
    });

    test('an older server without bonuses falls back to the history', () {
      final s = parsePointsSummary(
        _json(entries: [_entry('w', 'welcome', 100, 5)]),
      )!;
      expect(s.welcomeDone, isTrue);
      expect(s.profileDone, isFalse);
    });

    test('a pasted link gives its code', () {
      expect(extractInviteCode('AMINATA7'), 'AMINATA7');
      expect(extractInviteCode(' aminata 7 '), 'aminata7');
      expect(
        extractInviteCode('https://laawoldigital.com/i/AMINATA7'),
        'AMINATA7',
      );
      expect(extractInviteCode('laawoldigital.com/i/AMINATA7/'), 'AMINATA7');
      expect(
        extractInviteCode('https://laawoldigital.com/i/AMINATA7?utm=x#a'),
        'AMINATA7',
      );
    });

    test('the callable gets the code, not the pasted link', () async {
      Object? sent;
      final service = CallablePointsService(
        caller: (name, data) async {
          sent = data;
          return {'inviterName': 'Fatou'};
        },
      );
      await service.useInviteCode('https://laawoldigital.com/i/AMINATA7');
      expect(sent, {'code': 'AMINATA7'});
    });

    test('phone-required refusal is understood', () {
      expect(
        parsePointsInviteFailure('invite_phone_required'),
        PointsInviteFailureReason.phoneRequired,
      );
    });

    test('inviteCodeFromLink takes invite codes, never item tags', () {
      expect(
        inviteCodeFromLink(Uri.parse('https://laawoldigital.com/i/aminata7')),
        'AMINATA7',
      );
      expect(
        inviteCodeFromLink(
          Uri.parse('https://customer.laawoldigital.com/i/IT-ABC123'),
        ),
        isNull,
      );
      expect(
        inviteCodeFromLink(Uri.parse('https://evil.com/i/AMINATA7')),
        isNull,
      );
      expect(
        inviteCodeFromLink(Uri.parse('https://laawoldigital.com/t/AMINATA7')),
        isNull,
      );
    });
  });

  group('link opens the app with an invite code (extra)', () {
    test('the link is stored, then used once and cleared', () async {
      PackageLinkService.instance.resetForTesting();
      PackageLinkService.instance.handleLink(
        Uri.parse('https://laawoldigital.com/i/AMINATA7'),
      );
      await Future<void>.delayed(Duration.zero);
      expect(await PendingInviteCode.read(), 'AMINATA7');

      final service = _Service(_json(canUseInviteCode: true));
      final summary = parsePointsSummary(service.data)!;
      expect(await PendingInviteCode.redeem(service, summary), isTrue);
      expect(service.codes, ['AMINATA7']);
      expect(await PendingInviteCode.read(), isNull);
      PackageLinkService.instance.resetForTesting();
    });

    test('not used when the server says the code cannot be used', () async {
      await PendingInviteCode.save('AMINATA7');
      final service = _Service(_json(canUseInviteCode: false));
      final summary = parsePointsSummary(service.data)!;
      expect(await PendingInviteCode.redeem(service, summary), isFalse);
      expect(service.codes, isEmpty);
      expect(await PendingInviteCode.read(), isNull);
    });
  });

  group('first sync celebration (item 15)', () {
    test('welcome + profile on the first read are celebrated, summed', () {
      final s = parsePointsSummary(
        _json(
          lifetime: 150,
          entries: [
            _entry('w', 'welcome', 100, 10),
            _entry('p', 'profile', 50, 11),
          ],
        ),
      )!;
      final plan = planCelebration(s, null, nowMs: 11)!;
      expect(plan.earned, 150);
    });

    test('a first read with other history is still only stored', () {
      final s = parsePointsSummary(
        _json(
          entries: [
            _entry('w', 'welcome', 100, 10),
            _entry('x', 'package', 240, 12),
          ],
        ),
      )!;
      expect(planCelebration(s, null), isNull);
    });
  });

  group('points texts (items 3, 17)', () {
    testWidgets('singular and plural, English and French', (tester) async {
      late AppLocalizations en;
      late AppLocalizations fr;
      await tester.pumpWidget(
        _app(
          Builder(
            builder: (c) {
              en = AppLocalizations.of(c)!;
              return const SizedBox();
            },
          ),
        ),
      );
      await tester.pumpWidget(
        _app(
          Builder(
            builder: (c) {
              fr = AppLocalizations.of(c)!;
              return const SizedBox();
            },
          ),
          locale: 'fr',
        ),
      );
      expect(en.pointsCount(1), '1 point');
      expect(en.pointsCount(2), '2 points');
      expect(en.pointsEarnedAmount(1), '+1 point');
      expect(en.pointsToNext(1, 'Gold'), '1 point to Gold');
      expect(en.reviewThanksPoints(1), 'Thanks for your rating. +1 point');
      expect(fr.pointsCount(1), '1 point');
      expect(fr.pointsCount(0), '0 point');
      expect(fr.pointsCount(1500), contains('points'));
      expect(en.starRatingLabel(1), '1 star');
      expect(en.starRatingLabel(3), '3 stars');
      expect(fr.starRatingLabel(1), '1 étoile');
      expect(fr.starRatingLabel(4), '4 étoiles');
      expect(
        en.pointsWayProfile,
        'Complete your profile (name and home country)',
      );
      expect(
        fr.pointsWayProfile,
        "Complétez votre profil (nom et pays d'origine)",
      );
      expect(fr.pointsInviteErrPhoneRequired, contains('numéro de téléphone'));
    });
  });

  group('Points page (items 8, 9, 10)', () {
    testWidgets('program off says so, never a blank page', (tester) async {
      await tester.pumpWidget(
        _app(
          PointsScreen(
            service: _Service({'enabled': false}),
            celebrator: _celebrator(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Laawol points are not available yet'), findsOneWidget);
      await tester.pumpWidget(
        _app(
          PointsScreen(
            service: _Service({'enabled': false}),
            celebrator: _celebrator(),
          ),
          locale: 'fr',
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.text('Les points Laawol ne sont pas encore disponibles'),
        findsOneWidget,
      );
    });

    testWidgets('done marks come from the bonuses, not the history', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(900, 3200);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        _app(
          PointsScreen(
            service: _Service(
              _json(
                bonuses: {
                  'welcome': true,
                  'firstPackage': true,
                  'profile': false,
                },
              ),
            ),
            celebrator: _celebrator(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      // Joining and First package are done even with no history rows.
      expect(find.text('Done'), findsNWidgets(2));
      expect(
        find.text('Complete your profile (name and home country)'),
        findsWidgets,
      );
    });

    testWidgets('"Invited by" stays after the code was accepted', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(900, 3200);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        _app(
          PointsScreen(
            service: _Service(_json(invitedBy: true, invitedByName: 'Fatou')),
            celebrator: _celebrator(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-who-invited')), findsNothing);
      expect(find.text('Invited by Fatou'), findsOneWidget);
    });

    testWidgets('a pasted link is accepted in the code field', (tester) async {
      tester.view.physicalSize = const Size(900, 3200);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final service = _Service(_json(canUseInviteCode: true));
      await tester.pumpWidget(
        _app(PointsScreen(service: service, celebrator: _celebrator())),
      );
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const Key('points-code-field')),
        'https://laawoldigital.com/i/AMINATA7',
      );
      await tester.tap(find.byKey(const Key('points-code-apply')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-code-error')), findsNothing);
      expect(service.codes.single, anyOf('AMINATA7', contains('AMINATA7')));
    });
  });

  group('Home points card (items 5, 7)', () {
    testWidgets('a guest sees no card and no points call', (tester) async {
      final service = _Service(_json());
      await tester.pumpWidget(
        _app(
          PointsHomeCardGate(
            uid: 'anon',
            isAnonymous: true,
            service: service,
            celebrator: _celebrator(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-home-card')), findsNothing);
      expect(service.fetches, 0);
    });

    testWidgets('signing in as someone else reloads the card', (tester) async {
      final service = _Service(_json());
      Widget gate(String uid, bool anon) => _app(
        PointsHomeCardGate(
          uid: uid,
          isAnonymous: anon,
          service: service,
          celebrator: _celebrator(),
        ),
      );
      await tester.pumpWidget(gate('u1', false));
      await tester.pumpAndSettle();
      expect(service.fetches, 1);
      expect(find.byKey(const Key('points-home-card')), findsOneWidget);
      // Guest -> signed in: a new person, a new read.
      await tester.pumpWidget(gate('u2', false));
      await tester.pumpAndSettle();
      expect(service.fetches, 2);
    });

    testWidgets('coming back to the app reads the points again', (
      tester,
    ) async {
      final service = _Service(_json());
      await tester.pumpWidget(
        _app(PointsHomeCard(service: service, celebrator: _celebrator())),
      );
      await tester.pumpAndSettle();
      expect(service.fetches, 1);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pumpAndSettle();
      expect(service.fetches, 2);
    });

    testWidgets('a rating that earned points makes the card read again', (
      tester,
    ) async {
      final service = _Service(_json());
      await tester.pumpWidget(
        _app(PointsHomeCard(service: service, celebrator: _celebrator())),
      );
      await tester.pumpAndSettle();
      pointsRefreshSignal.value++;
      await tester.pumpAndSettle();
      expect(service.fetches, 2);
    });
  });

  group('bell route (item 6)', () {
    test('/points and /business-register resolve inside the tab', () {
      final points = customerTabRouteForTest(
        const RouteSettings(name: '/points'),
      );
      expect(points, isNotNull);
      expect(points!.settings.name, '/points');
      expect(
        customerTabRouteForTest(
          const RouteSettings(name: '/business-register'),
        ),
        isNotNull,
      );
    });
  });

  group('Orders (items 4, 11)', () {
    Future<void> pump(
      WidgetTester tester,
      _FakeAuth auth, {
      OrdersQuerySource source = _noOrders,
    }) async {
      await tester.pumpWidget(
        ChangeNotifierProvider<AuthProvider>.value(
          value: auth,
          child: _appRaw(
            OrdersScreen(
              querySource: source,
              reviewedKeysSource: () => Stream.value(const <String>{}),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('signed out: a sign-in prompt, not a spinner', (tester) async {
      await pump(tester, _FakeAuth());
      expect(find.byKey(const Key('orders-signed-out')), findsOneWidget);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.text('Sign in to your account'), findsOneWidget);
    });

    testWidgets('a later sign-in loads the orders', (tester) async {
      final auth = _FakeAuth();
      await pump(tester, auth);
      auth.signIn(_FakeUser('u1'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('orders-signed-out')), findsNothing);
      expect(find.text('Your paid orders appear here'), findsOneWidget);
    });

    testWidgets('a failed query shows an error with Retry, not "no orders"', (
      tester,
    ) async {
      var fail = true;
      Stream<List<DocumentSnapshot<Map<String, dynamic>>>> source(
        String c,
        String f,
        String u,
      ) {
        if (fail && c == 'parkedCars') {
          return Stream.error(StateError('permission-denied'));
        }
        return Stream.value(const []);
      }

      await pump(tester, _FakeAuth(_FakeUser('u1')), source: source);
      expect(find.byKey(const Key('orders-error')), findsOneWidget);
      expect(find.text('Your paid orders appear here'), findsNothing);
      fail = false;
      await tester.tap(find.byKey(const Key('orders-action')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('orders-error')), findsNothing);
      expect(find.text('Your paid orders appear here'), findsOneWidget);
    });
  });

  group('money, errors, profile (items 3, 12, 13)', () {
    testWidgets('daily rate is exact and localized', (tester) async {
      late AppLocalizations en;
      late AppLocalizations fr;
      await tester.pumpWidget(
        _app(
          Builder(
            builder: (c) {
              en = AppLocalizations.of(c)!;
              return const SizedBox();
            },
          ),
        ),
      );
      await tester.pumpWidget(
        _app(
          Builder(
            builder: (c) {
              fr = AppLocalizations.of(c)!;
              return const SizedBox();
            },
          ),
          locale: 'fr',
        ),
      );
      expect(parkDailyRateText(12.5, en), r'$12.50/day');
      expect(parkDailyRateText(12.5, fr), r'$12.50/jour');
    });

    testWidgets('raw exceptions never reach the customer', (tester) async {
      late AppLocalizations en;
      await tester.pumpWidget(
        _app(
          Builder(
            builder: (c) {
              en = AppLocalizations.of(c)!;
              return const SizedBox();
            },
          ),
        ),
      );
      final raw = FirebaseException(
        plugin: 'cloud_firestore',
        code: 'permission-denied',
        message: '[cloud_firestore/permission-denied] Missing permissions',
      );
      final text = friendlyErrorText(en, raw);
      expect(text, en.friendlyErrorPermission);
      expect(text, isNot(contains('cloud_firestore')));
      expect(
        friendlyErrorText(
          en,
          FirebaseFunctionsException(code: 'unavailable', message: 'x'),
        ),
        en.friendlyErrorNetwork,
      );
      expect(friendlyErrorText(en, Exception('boom')), en.genericError);
      expect(
        friendlyErrorText(en, Exception('boom'), fallback: 'Specific'),
        'Specific',
      );
    });

    testWidgets('home country: every country, saved as ISO code, clearable', (
      tester,
    ) async {
      var code = 'GN';
      await tester.pumpWidget(
        _app(
          StatefulBuilder(
            builder: (c, setState) => HomeCountryField(
              code: code,
              onChanged: (v) => setState(() => code = v),
            ),
          ),
        ),
      );
      expect(find.textContaining('Guinea'), findsOneWidget);
      expect(countryByCode('gn')?.name, 'Guinea');
      expect(countryByCode('ZZ'), isNull);
      await tester.tap(find.byKey(const Key('home-country-clear')));
      await tester.pumpAndSettle();
      expect(code, '');
      expect(find.byKey(const Key('home-country-clear')), findsNothing);
      // Pick one from the full list.
      await tester.tap(find.byKey(const Key('home-country-field')));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'Senegal');
      await tester.pumpAndSettle();
      await tester.tap(find.textContaining('Senegal').last);
      await tester.pumpAndSettle();
      expect(code, 'SN');
    });
  });
}

Stream<List<DocumentSnapshot<Map<String, dynamic>>>> _noOrders(
  String c,
  String f,
  String u,
) => Stream.value(const []);

Widget _appRaw(Widget child) => MaterialApp(
  locale: const Locale('en'),
  supportedLocales: const [Locale('en'), Locale('fr')],
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  home: child,
);
