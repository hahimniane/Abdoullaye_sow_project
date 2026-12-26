import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/points_screen.dart';
import 'package:my_flutter_app/services/notification_routing.dart';
import 'package:my_flutter_app/services/points_service.dart';

Map<String, Object?> _json({
  bool enabled = true,
  bool canUseInviteCode = false,
  List<Map<String, Object?>>? badges,
  List<Map<String, Object?>>? entries,
}) => {
  'enabled': enabled,
  'lifetime': 1340,
  'available': 1340,
  'level': 'silver',
  'min': 1000,
  'next': 'gold',
  'nextMin': 5000,
  'toNext': 3660,
  'progress': 0.09,
  'packages': 3,
  'inviteCode': 'AMINATA7',
  'inviteUrl': 'https://laawoldigital.com/i/AMINATA7',
  'invitedBy': false,
  'canUseInviteCode': canUseInviteCode,
  'badges':
      badges ??
      [
        {'id': 'first_package', 'unlockedAtMs': 1767500000000},
      ],
  'entries':
      entries ??
      [
        {
          'id': 'a',
          'kind': 'package',
          'reason': 'payment_cancelled',
          'points': -240,
          'code': 'RQ-7K2P',
          'businessName': 'Company B',
          'friendName': '',
          'createdAtMs': 1767600000000,
        },
        {
          'id': 'b',
          'kind': 'package',
          'reason': 'delivered',
          'points': 240,
          'code': 'RQ-7K2P',
          'businessName': 'Company B',
          'friendName': '',
          'createdAtMs': 1767500000000,
        },
        {
          'id': 'c',
          'kind': 'invite',
          'reason': '',
          'points': 200,
          'code': '',
          'businessName': '',
          'friendName': 'Aminata',
          'createdAtMs': 1767400000000,
        },
        {
          'id': 'd',
          'kind': 'welcome',
          'reason': '',
          'points': 100,
          'code': '',
          'businessName': '',
          'friendName': '',
          'createdAtMs': 1767300000000,
        },
      ],
};

class _FakeService implements PointsService {
  _FakeService(this.data, {this.inviteError});
  final Object? data;
  final String inviteResult = 'Fatou';
  final PointsInviteFailureReason? inviteError;
  final codes = <String>[];

  @override
  Future<PointsSummary?> fetch() async => parsePointsSummary(data);

  @override
  Future<String> useInviteCode(String code) async {
    codes.add(code);
    if (inviteError != null) throw PointsInviteFailure(inviteError!);
    return inviteResult;
  }
}

class _FailingService implements PointsService {
  @override
  Future<PointsSummary?> fetch() async => throw Exception('boom');
  @override
  Future<String> useInviteCode(String code) async => '';
}

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  String locale = 'en',
  Size size = const Size(900, 3200),
}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      locale: Locale(locale),
      supportedLocales: const [Locale('en'), Locale('fr')],
      localizationsDelegates: const [
        AppLocalizations.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: Scaffold(body: child),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('fr');
  });

  group('parsePointsSummary', () {
    test('disabled, missing or malformed answers are null', () {
      expect(parsePointsSummary({'enabled': false}), isNull);
      expect(parsePointsSummary(null), isNull);
      expect(parsePointsSummary('x'), isNull);
      expect(parsePointsSummary({'lifetime': 5}), isNull);
    });

    test('reads the numbers, the eight badges and the entries', () {
      final s = parsePointsSummary(_json())!;
      expect(s.lifetime, 1340);
      expect(s.level, PointsLevel.silver);
      expect(s.next, PointsLevel.gold);
      expect(s.toNext, 3660);
      expect(s.badges, hasLength(8));
      expect(s.unlockedBadges, 1);
      expect(s.entries.first.points, -240);
      expect(s.hasInviteCode, isTrue);
    });

    test('a badge the server left out is locked; progress is clamped', () {
      final s = parsePointsSummary({
        ..._json(badges: []),
        'progress': 7,
        'next': '',
      })!;
      expect(s.badges.every((b) => !b.unlocked), isTrue);
      expect(s.progress, 1.0);
      expect(s.next, isNull);
    });

    test('invite refusals map to a reason', () {
      expect(
        parsePointsInviteFailure('invite_own_code'),
        PointsInviteFailureReason.ownCode,
      );
      expect(
        parsePointsInviteFailure('INVITE_CODE_INVALID'),
        PointsInviteFailureReason.invalid,
      );
      expect(
        parsePointsInviteFailure('something else'),
        PointsInviteFailureReason.other,
      );
      expect(parsePointsInviteFailure(null), PointsInviteFailureReason.other);
    });

    test('signed points use a real minus sign', () {
      expect(pointsSigned(240, 'en'), '+240');
      expect(pointsSigned(-240, 'en'), '−240');
    });
  });

  test('a points push opens the Points page', () {
    final route = routeForNotificationData({'type': 'points'});
    expect(route?.name, '/points');
  });

  test('every points key is in both ARBs with matching metadata', () {
    Map<String, dynamic> read(String f) =>
        jsonDecode(File('lib/l10n/$f').readAsStringSync())
            as Map<String, dynamic>;
    final en = read('app_en.arb');
    final fr = read('app_fr.arb');
    for (final k in en.keys.where(
      (k) => k.startsWith('points') || k.startsWith('@points'),
    )) {
      expect(fr.containsKey(k), isTrue, reason: k);
    }
    for (final k in fr.keys.where(
      (k) => k.startsWith('points') || k.startsWith('@points'),
    )) {
      expect(en.containsKey(k), isTrue, reason: k);
    }
  });

  group('home card', () {
    testWidgets('shows nothing when points are off', (tester) async {
      await _pump(
        tester,
        PointsHomeCard(service: _FakeService({'enabled': false})),
      );
      expect(find.byKey(const Key('points-home-card')), findsNothing);
      expect(find.textContaining('points'), findsNothing);
    });

    testWidgets('shows nothing on an error', (tester) async {
      await _pump(tester, PointsHomeCard(service: _FailingService()));
      expect(find.byKey(const Key('points-home-card')), findsNothing);
    });

    testWidgets('shows level, points and the way to the next level', (
      tester,
    ) async {
      await _pump(tester, PointsHomeCard(service: _FakeService(_json())));
      expect(find.text('Laawol points · Silver'), findsOneWidget);
      expect(find.text('1,340 points'), findsOneWidget);
      expect(find.text('3,660 points to Gold'), findsOneWidget);
    });

    testWidgets('tapping opens the Points page', (tester) async {
      await _pump(tester, PointsHomeCard(service: _FakeService(_json())));
      await tester.tap(find.byKey(const Key('points-home-card')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-level-card')), findsOneWidget);
    });
  });

  group('points page', () {
    testWidgets('level, points and progress in English', (tester) async {
      await _pump(tester, PointsScreen(service: _FakeService(_json())));
      expect(find.text('Silver'), findsWidgets);
      expect(find.byKey(const Key('points-count')), findsOneWidget);
      expect(find.text('1,340 points'), findsOneWidget);
      expect(find.text('3,660 points to Gold'), findsOneWidget);
      expect(find.text('Gold at 5,000'), findsOneWidget);
      expect(
        find.text(
          'Coming soon: use your Laawol points for discounts and free shipping.',
        ),
        findsWidgets,
      );
      expect(
        find.text(
          "Points have no cash value and can't be exchanged for money. Laawol may update this program.",
        ),
        findsOneWidget,
      );
      expect(find.text('How Laawol points work'), findsOneWidget);
    });

    testWidgets('level, points and progress in French', (tester) async {
      await _pump(
        tester,
        PointsScreen(service: _FakeService(_json())),
        locale: 'fr',
      );
      expect(find.text('Points Laawol'), findsOneWidget);
      expect(find.text('Argent'), findsWidgets);
      expect(find.textContaining('points avant Or'), findsOneWidget);
      expect(
        find.text('Comment fonctionnent les points Laawol'),
        findsOneWidget,
      );
      expect(find.text('Colis RQ-7K2P livré'), findsOneWidget);
    });

    testWidgets('history lines, including a negative entry', (tester) async {
      await _pump(tester, PointsScreen(service: _FakeService(_json())));
      expect(find.text('Payment cancelled on package RQ-7K2P'), findsOneWidget);
      expect(find.text('−240'), findsOneWidget);
      expect(find.text('Package RQ-7K2P delivered'), findsOneWidget);
      expect(find.text('+240'), findsOneWidget);
      expect(find.text('Aminata received their first package'), findsOneWidget);
      expect(find.text('Welcome to Laawol'), findsWidgets);
    });

    testWidgets('badges: unlocked and locked look different', (tester) async {
      await _pump(tester, PointsScreen(service: _FakeService(_json())));
      expect(
        find.byKey(const ValueKey('points-badge-first_package-unlocked')),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('points-badge-first_barrel-locked')),
        findsOneWidget,
      );
      expect(find.byIcon(Icons.lock_outline), findsNWidgets(7));
      expect(find.text('1 of 8'), findsOneWidget);
      expect(find.text('3 of 5'), findsOneWidget);
    });

    // Regression (12/20 simulator): a fixed-ratio badge grid cut off the
    // "Not yet" line under two-line names ("Invited a friend") on a phone.
    for (final locale in ['en', 'fr']) {
      testWidgets('badges fit on a narrow phone ($locale)', (tester) async {
        await _pump(
          tester,
          PointsScreen(service: _FakeService(_json())),
          locale: locale,
          size: const Size(360, 3200),
        );
        expect(tester.takeException(), isNull);
        expect(
          find.byKey(const ValueKey('points-badge-invited_friend-locked')),
          findsOneWidget,
        );
      });
    }

    // Owner 2026-12-20: "How it works" is pictures first; the long text
    // waits behind More. Must fit a small phone in both languages.
    for (final locale in ['en', 'fr']) {
      testWidgets('How it works: pictures, More shows the details ($locale)', (
        tester,
      ) async {
        await _pump(
          tester,
          PointsScreen(service: _FakeService(_json())),
          locale: locale,
          size: const Size(360, 4200),
        );
        expect(tester.takeException(), isNull);
        final en = locale == 'en';
        expect(
          find.text(en ? 'Send with Laawol' : 'Envoyez avec Laawol'),
          findsOneWidget,
        );
        expect(
          find.text(en ? '1 point for every \$1' : '1 point pour chaque 1 \$'),
          findsOneWidget,
        );
        expect(find.text(en ? 'Diamond' : 'Diamant'), findsWidgets);
        expect(find.text('+200'), findsWidgets);
        expect(find.byKey(const Key('points-disclaimer')), findsOneWidget);
        expect(find.byKey(const Key('points-how-fine-print')), findsNothing);
        await tester.ensureVisible(find.byKey(const Key('points-how-more')));
        await tester.tap(find.byKey(const Key('points-how-more')));
        await tester.pumpAndSettle();
        expect(find.byKey(const Key('points-how-fine-print')), findsOneWidget);
        expect(find.text(en ? 'Less' : 'Moins'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('invite field is hidden unless the server allows it', (
      tester,
    ) async {
      await _pump(tester, PointsScreen(service: _FakeService(_json())));
      expect(find.byKey(const Key('points-who-invited')), findsNothing);
      expect(find.text('AMINATA7'), findsOneWidget);
    });

    testWidgets('invite field shows and applies a code', (tester) async {
      final service = _FakeService(_json(canUseInviteCode: true));
      await _pump(tester, PointsScreen(service: service));
      expect(find.byKey(const Key('points-who-invited')), findsOneWidget);
      await tester.enterText(
        find.byKey(const Key('points-code-field')),
        'FATOU1',
      );
      await tester.tap(find.byKey(const Key('points-code-apply')));
      await tester.pumpAndSettle();
      expect(service.codes, ['FATOU1']);
      expect(find.text('Fatou invited you. Thank you!'), findsOneWidget);
    });

    testWidgets('a refused code says why', (tester) async {
      final service = _FakeService(
        _json(canUseInviteCode: true),
        inviteError: PointsInviteFailureReason.ownCode,
      );
      await _pump(tester, PointsScreen(service: service));
      await tester.enterText(
        find.byKey(const Key('points-code-field')),
        'AMINATA7',
      );
      await tester.tap(find.byKey(const Key('points-code-apply')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-code-error')), findsOneWidget);
      expect(find.text("That's your own code."), findsOneWidget);
    });

    // Owner 2026-12-20: an email account must not be told to sign out; it
    // confirms its phone right here, then the code is tried again.
    testWidgets('no confirmed phone: Confirm my phone number, then retry', (
      tester,
    ) async {
      final service = _FakeService(
        _json(canUseInviteCode: true),
        inviteError: PointsInviteFailureReason.phoneRequired,
      );
      var opened = 0;
      await _pump(
        tester,
        PointsScreen(service: service, verifyPhone: (_) async => opened++),
      );
      await tester.enterText(
        find.byKey(const Key('points-code-field')),
        'AMINATA7',
      );
      await tester.tap(find.byKey(const Key('points-code-apply')));
      await tester.pumpAndSettle();
      expect(
        find.text(
          'First confirm your phone number. It is added to this same '
          'account, no need to sign out.',
        ),
        findsOneWidget,
      );
      await tester.tap(find.byKey(const Key('points-code-verify-phone')));
      await tester.pumpAndSettle();
      expect(opened, 1);
      expect(service.codes, ['AMINATA7', 'AMINATA7']);
    });

    // Points opens inside a tab. The tab does not know /verify-phone, so
    // asking it threw the person back to Home (seen 2026-12-21).
    testWidgets('inside a tab, Confirm my phone number opens the phone step', (
      tester,
    ) async {
      final service = _FakeService(
        _json(canUseInviteCode: true),
        inviteError: PointsInviteFailureReason.phoneRequired,
      );
      tester.view.physicalSize = const Size(430, 6000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          routes: {
            '/verify-phone': (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).pop(true),
                child: const Text('the phone step'),
              ),
            ),
          },
          home: Navigator(
            onGenerateRoute: (settings) => MaterialPageRoute<void>(
              settings: settings,
              builder: (_) => settings.name == '/'
                  ? PointsScreen(service: service)
                  : const Text('the tab home'),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const Key('points-code-field')),
        'AMINATA7',
      );
      await tester.tap(find.byKey(const Key('points-code-apply')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('points-code-verify-phone')));
      await tester.pumpAndSettle();
      expect(find.text('the tab home'), findsNothing);
      await tester.tap(find.text('the phone step'));
      await tester.pumpAndSettle();
      expect(service.codes, ['AMINATA7', 'AMINATA7']);
    });

    // Owner 2026-12-22: the Ways to earn rows did nothing when tapped.
    testWidgets('Ways to earn: a row opens where that is done', (tester) async {
      final opened = <String>[];
      await _pump(
        tester,
        PointsScreen(
          service: _FakeService(_json()),
          openRoute: (_, route) async => opened.add(route),
        ),
      );
      await tester.tap(find.byKey(const Key('points-way-profile')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('points-way-send')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('points-way-first')));
      await tester.pumpAndSettle();
      expect(opened, [
        '/account-profile',
        '/package-request',
        '/package-request',
      ]);
      // Join (already done) and Rate (after a delivery) go nowhere.
      InkWell row(String id) =>
          tester.widget<InkWell>(find.byKey(Key('points-way-$id')));
      expect(row('join').onTap, isNull);
      expect(row('review').onTap, isNull);
      expect(row('invite').onTap, isNotNull);
    });

    testWidgets('Ways to earn: a done profile is not a link', (tester) async {
      final opened = <String>[];
      await _pump(
        tester,
        PointsScreen(
          service: _FakeService({
            ..._json(),
            'bonuses': {'welcome': true, 'firstPackage': true, 'profile': true},
          }),
          openRoute: (_, route) async => opened.add(route),
        ),
      );
      await tester.tap(find.byKey(const Key('points-way-profile')));
      await tester.tap(find.byKey(const Key('points-way-first')));
      await tester.pumpAndSettle();
      expect(opened, isEmpty);
    });

    testWidgets('Ways to earn: Invite a friend brings the invite card up', (
      tester,
    ) async {
      await _pump(
        tester,
        PointsScreen(service: _FakeService(_json())),
        size: const Size(430, 800),
      );
      final row = find.byKey(const Key('points-way-invite'));
      await tester.scrollUntilVisible(row, 200);
      await tester.pumpAndSettle();
      final card = find.byKey(const Key('points-invite-card'));
      final before = tester.getTopLeft(card).dy;
      await tester.tap(row);
      await tester.pumpAndSettle();
      final top = tester.getTopLeft(card).dy;
      expect(top, lessThan(before));
      expect(top, inInclusiveRange(0, 800));
    });

    // Points opens inside a tab: the profile is a root route.
    testWidgets('inside a tab, Complete your profile opens the profile', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(430, 6000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          routes: {
            '/account-profile': (context) =>
                const Scaffold(body: Text('the profile')),
          },
          home: Navigator(
            onGenerateRoute: (settings) => MaterialPageRoute<void>(
              settings: settings,
              builder: (_) => settings.name == '/'
                  ? PointsScreen(service: _FakeService(_json()))
                  : const Text('the tab home'),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('points-way-profile')));
      await tester.pumpAndSettle();
      expect(find.text('the profile'), findsOneWidget);
      expect(find.text('the tab home'), findsNothing);
    });

    testWidgets('Share on WhatsApp opens wa.me with the invite link', (
      tester,
    ) async {
      Uri? opened;
      await _pump(
        tester,
        PointsScreen(
          service: _FakeService(_json()),
          launcher: (uri) async {
            opened = uri;
            return true;
          },
        ),
      );
      await tester.tap(find.byKey(const Key('points-share-whatsapp')));
      await tester.pumpAndSettle();
      expect(opened?.host, 'wa.me');
      expect(
        opened?.queryParameters['text'],
        contains('https://laawoldigital.com/i/AMINATA7'),
      );
    });

    testWidgets('an error offers a retry; points off shows nothing', (
      tester,
    ) async {
      await _pump(tester, PointsScreen(service: _FailingService()));
      expect(find.byKey(const Key('points-retry')), findsOneWidget);
      await _pump(
        tester,
        PointsScreen(service: _FakeService({'enabled': false})),
      );
      expect(find.byKey(const Key('points-level-card')), findsNothing);
    });
  });
}
