import 'dart:async';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/providers/auth_provider.dart';
import 'package:my_flutter_app/providers/language_provider.dart';
import 'package:my_flutter_app/screens/my_packages_screen.dart';
import 'package:my_flutter_app/screens/points_screen.dart';
import 'package:my_flutter_app/services/business_review_service.dart';
import 'package:my_flutter_app/services/phone_account_service.dart';
import 'package:my_flutter_app/services/phone_accounts.dart';
import 'package:my_flutter_app/services/points_celebration.dart';
import 'package:my_flutter_app/services/points_service.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/points_celebration_dialogs.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fixtures/fake_phone_sign_in.dart';

Map<String, Object?> _entry(
  String id,
  int points,
  int ms, {
  String kind = 'package',
  String reason = 'delivered',
  String business = 'Company B',
}) => {
  'id': id,
  'kind': kind,
  'reason': reason,
  'points': points,
  'code': 'RQ-7K2P',
  'businessName': business,
  'friendName': '',
  'createdAtMs': ms,
};

PointsSummary _summary({
  required List<Map<String, Object?>> entries,
  List<String> unlocked = const [],
  int lifetime = 1340,
  String level = 'silver',
}) => parsePointsSummary({
  'enabled': true,
  'lifetime': lifetime,
  'available': lifetime,
  'level': level,
  'min': 1000,
  'next': 'gold',
  'nextMin': 5000,
  'toNext': 5000 - lifetime,
  'progress': 0.09,
  'packages': 3,
  'inviteCode': '',
  'inviteUrl': '',
  'invitedBy': false,
  'canUseInviteCode': false,
  'badges': [
    for (final id in unlocked) {'id': id, 'unlockedAtMs': 1767500000000},
  ],
  'entries': entries,
})!;

class _Service implements PointsService {
  _Service(this.summary);
  PointsSummary? summary;
  @override
  Future<PointsSummary?> fetch() async => summary;
  @override
  Future<String> useInviteCode(String code) async => '';
}

/// A signed-in person who works for a business (or for Laawol), or not.
class _WorkAuth extends ChangeNotifier implements AuthProvider {
  _WorkAuth({required this.works});
  final bool works;
  @override
  bool get hasBusinessDashboardAccess => works;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Widget _app(Widget child, {String locale = 'en', bool reduceMotion = false}) {
  return MaterialApp(
    locale: Locale(locale),
    supportedLocales: const [Locale('en'), Locale('fr')],
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    builder: (context, c) => MediaQuery(
      data: MediaQuery.of(context).copyWith(disableAnimations: reduceMotion),
      child: c!,
    ),
    home: Scaffold(body: child),
  );
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('fr');
  });

  group('planCelebration (pure)', () {
    test('first time ever: old history is only stored, never celebrated', () {
      final s = _summary(
        entries: [
          _entry('a', 240, 200),
          _entry('w', 100, 100, kind: 'welcome'),
        ],
        unlocked: ['first_package'],
      );
      expect(planCelebration(s, null), isNull);
    });

    test('first time with only the welcome gift celebrates it once', () {
      final s = _summary(
        entries: [_entry('w', 100, 100, kind: 'welcome', reason: '')],
        lifetime: 100,
        level: 'bronze',
      );
      final plan = planCelebration(s, null, nowMs: 100)!;
      expect(plan.earned, 100);
      expect(plan.earnedEntries.single.kind, 'welcome');
      expect(plan.newBadgeIds, isEmpty);
    });

    test('an old welcome gift is never cheered on a phone that forgot it', () {
      // Owner 2026-12-23: "+100 Welcome to Laawol" after every update.
      final s = _summary(
        entries: [_entry('w', 100, 100, kind: 'welcome', reason: '')],
        lifetime: 100,
        level: 'bronze',
      );
      final later = 100 + welcomeFreshFor.inMilliseconds + 1;
      expect(planCelebration(s, null, nowMs: later), isNull);
      expect(
        planCelebration(s, null, nowMs: 100 + welcomeFreshFor.inMilliseconds),
        isNotNull,
      );
    });

    test('a welcome gift with no date is never cheered', () {
      final s = _summary(
        entries: [_entry('w', 100, 0, kind: 'welcome', reason: '')],
        lifetime: 100,
        level: 'bronze',
      );
      expect(planCelebration(s, null, nowMs: 1000), isNull);
    });

    test('new positive entries are summed; older ones are ignored', () {
      final s = _summary(
        entries: [
          _entry('c', 200, 300),
          _entry('b', 40, 250),
          _entry('a', 999, 100),
        ],
        lifetime: 2300,
      );
      final plan = planCelebration(
        s,
        const PointsCelebrationMemory(lastEntryMs: 100, badgeIds: {}),
      )!;
      expect(plan.earned, 240);
      expect(plan.earnedEntries.map((e) => e.id), ['b', 'c']);
    });

    test('negative entries never celebrate', () {
      final s = _summary(entries: [_entry('x', -240, 500)]);
      expect(
        planCelebration(
          s,
          const PointsCelebrationMemory(lastEntryMs: 100, badgeIds: {}),
        ),
        isNull,
      );
    });

    test('a level change is reported; none when the level held', () {
      // Silver now at 1,100; the new +240 came from 860 (bronze).
      final up = planCelebration(
        _summary(entries: [_entry('n', 240, 500)], lifetime: 1100),
        const PointsCelebrationMemory(lastEntryMs: 100, badgeIds: {}),
      )!;
      expect(up.reachedLevel, PointsLevel.silver);
      final held = planCelebration(
        _summary(entries: [_entry('n', 240, 500)], lifetime: 1340),
        const PointsCelebrationMemory(lastEntryMs: 100, badgeIds: {}),
      )!;
      expect(held.reachedLevel, isNull);
    });

    test('new badges come after, only the ones not yet celebrated', () {
      final s = _summary(
        entries: [_entry('a', 10, 100)],
        unlocked: ['first_package', 'first_air'],
      );
      final plan = planCelebration(
        s,
        const PointsCelebrationMemory(
          lastEntryMs: 100,
          badgeIds: {'first_package'},
        ),
      )!;
      expect(plan.earned, 0);
      expect(plan.newBadgeIds, ['first_air']);
    });

    test('nothing new = nothing to show', () {
      final s = _summary(entries: [_entry('a', 10, 100)]);
      expect(
        planCelebration(
          s,
          const PointsCelebrationMemory(lastEntryMs: 100, badgeIds: {}),
        ),
        isNull,
      );
    });
  });

  group('PointsCelebrator (remembers per person)', () {
    setUp(() => SharedPreferences.setMockInitialValues({}));

    test('stores on first sight, then celebrates only what is new', () async {
      final celebrator = PointsCelebrator(uid: () => 'u1');
      final first = _summary(
        entries: [_entry('a', 240, 200)],
        unlocked: ['first_package'],
      );
      expect(await celebrator.check(first), isNull);
      expect(await celebrator.check(first), isNull);
      final later = _summary(
        entries: [
          _entry('b', 25, 400, kind: 'review'),
          _entry('a', 240, 200),
        ],
        unlocked: ['first_package', 'first_barrel'],
      );
      final plan = (await celebrator.check(later))!;
      expect(plan.earned, 25);
      expect(plan.newBadgeIds, ['first_barrel']);
      // Asked again: already celebrated.
      expect(await celebrator.check(later), isNull);
    });

    test('is per person and silent when nobody is signed in', () async {
      final s = _summary(entries: [_entry('a', 240, 200)]);
      expect(await PointsCelebrator(uid: () => null).check(s), isNull);
      final a = PointsCelebrator(uid: () => 'a');
      final b = PointsCelebrator(uid: () => 'b');
      await a.check(s);
      final later = _summary(
        entries: [_entry('n', 5, 900), _entry('a', 240, 200)],
      );
      expect(await a.check(later), isNotNull);
      // b never saw anything: first time, only stored.
      expect(await b.check(later), isNull);
    });
  });

  test('a points push bumps the refresh signal; others do not', () {
    final before = pointsRefreshSignal.value;
    notePointsPush({'type': 'fleet'});
    expect(pointsRefreshSignal.value, before);
    notePointsPush({'type': 'points'});
    expect(pointsRefreshSignal.value, before + 1);
  });

  group('pop-ups', () {
    testWidgets('Earned in English: amount, reason, level, progress', (
      tester,
    ) async {
      final s = _summary(entries: [_entry('n', 240, 500)]);
      await tester.pumpWidget(
        _app(
          PointsEarnedPopup(
            summary: s,
            earned: 240,
            entries: s.entries,
            reachedLevel: PointsLevel.silver,
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('+240 points'), findsOneWidget);
      expect(find.text('Package RQ-7K2P delivered'), findsOneWidget);
      expect(find.text('You reached Silver'), findsOneWidget);
      expect(find.text('1,340 points'), findsOneWidget);
      expect(find.text('3,660 points to Gold'), findsOneWidget);
      expect(find.byKey(const Key('points-earned-progress')), findsOneWidget);
      expect(find.byKey(const Key('points-confetti')), findsOneWidget);
      await tester.pumpAndSettle();
    });

    testWidgets('Earned in French', (tester) async {
      final s = _summary(entries: [_entry('n', 240, 500)]);
      await tester.pumpWidget(
        _app(
          PointsEarnedPopup(
            summary: s,
            earned: 240,
            entries: s.entries,
            reachedLevel: PointsLevel.silver,
          ),
          locale: 'fr',
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('+240 points'), findsOneWidget);
      expect(find.text('Colis RQ-7K2P livré'), findsOneWidget);
      expect(find.text('Vous avez atteint le niveau Argent'), findsOneWidget);
      expect(find.text('Continuer'), findsOneWidget);
    });

    testWidgets('Earned: several entries say how many; no confetti when '
        'animations are reduced', (tester) async {
      final s = _summary(
        entries: [
          _entry('b', 25, 600, kind: 'review'),
          _entry('a', 40, 500),
        ],
      );
      await tester.pumpWidget(
        _app(
          PointsEarnedPopup(
            summary: s,
            earned: 65,
            entries: s.entries,
            reachedLevel: null,
          ),
          reduceMotion: true,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('From 2 new entries in your history'), findsOneWidget);
      expect(find.byKey(const Key('points-earned-level')), findsNothing);
      expect(find.byKey(const Key('points-confetti')), findsNothing);
    });

    testWidgets('Badge in English and French', (tester) async {
      final s = _summary(
        entries: const [],
        unlocked: ['first_package', 'first_barrel', 'first_car'],
      );
      await tester.pumpWidget(
        _app(
          PointsBadgePopup(
            badgeId: 'first_barrel',
            summary: s,
            showSeeBadges: true,
          ),
        ),
      );
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.text('NEW BADGE'), findsOneWidget);
      expect(find.text('First barrel'), findsOneWidget);
      expect(find.text('3 of 8 badges unlocked'), findsOneWidget);
      expect(find.text('See my badges'), findsOneWidget);
      expect(find.text('Close'), findsOneWidget);
      await tester.pumpAndSettle();

      await tester.pumpWidget(
        _app(
          PointsBadgePopup(badgeId: 'first_barrel', summary: s),
          locale: 'fr',
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('NOUVEAU BADGE'), findsOneWidget);
      expect(find.text('Premier baril'), findsOneWidget);
      expect(find.text('3 badges sur 8 débloqués'), findsOneWidget);
      expect(find.text('Fermer'), findsOneWidget);
      expect(find.text('Voir mes badges'), findsNothing);
    });

    testWidgets('the home card shows Earned, then Badge, once', (tester) async {
      SharedPreferences.setMockInitialValues({
        'points_celebrated_entry_ms_u1': 100,
        'points_celebrated_badges_u1': <String>[],
      });
      final s = _summary(
        entries: [_entry('n', 240, 500)],
        unlocked: ['first_package'],
      );
      await tester.pumpWidget(
        _app(
          PointsHomeCard(
            service: _Service(s),
            celebrator: PointsCelebrator(uid: () => 'u1'),
          ),
          reduceMotion: true,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-earned-popup')), findsOneWidget);
      await tester.tap(find.byKey(const Key('points-earned-continue')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-badge-popup')), findsOneWidget);
      expect(find.text('First package'), findsWidgets);
      await tester.tap(find.byKey(const Key('points-badge-close')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-badge-popup')), findsNothing);
      expect(find.byKey(const Key('points-home-card')), findsOneWidget);
    });

    testWidgets('staff never get the points pop-ups; customers do', (
      tester,
    ) async {
      // Owner 2026-12-23: the welcome pop-up showed on staff phones.
      for (final works in [true, false]) {
        SharedPreferences.setMockInitialValues({
          'points_celebrated_entry_ms_u1': 100,
          'points_celebrated_badges_u1': <String>[],
        });
        final s = _summary(entries: [_entry('n', 240, 500)]);
        await tester.pumpWidget(
          ChangeNotifierProvider<AuthProvider>.value(
            value: _WorkAuth(works: works),
            child: _app(
              PointsHomeCard(
                key: ValueKey('card-$works'),
                service: _Service(s),
                celebrator: PointsCelebrator(uid: () => 'u1'),
              ),
              reduceMotion: true,
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(
          find.byKey(const Key('points-earned-popup')),
          works ? findsNothing : findsOneWidget,
        );
        await tester.pumpWidget(const SizedBox());
        await tester.pumpAndSettle();
      }
    });

    testWidgets('a points push makes the page read again and celebrate', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({
        'points_celebrated_entry_ms_u1': 500,
        'points_celebrated_badges_u1': <String>[],
      });
      final service = _Service(_summary(entries: [_entry('a', 240, 500)]));
      await tester.pumpWidget(
        _app(
          PointsScreen(
            service: service,
            celebrator: PointsCelebrator(uid: () => 'u1'),
          ),
          reduceMotion: true,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-earned-popup')), findsNothing);
      service.summary = _summary(
        entries: [
          _entry('r', 25, 900, kind: 'review'),
          _entry('a', 240, 500),
        ],
        lifetime: 1365,
      );
      notePointsPush({'type': 'points'});
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-earned-popup')), findsOneWidget);
      expect(find.text('+25 points'), findsOneWidget);
      expect(find.text('Rated Company B'), findsOneWidget);
    });
  });

  // Owner 2026-12-20: a saved profile's +50 must show at once, with a cheer.
  group('right after an action (profile saved)', () {
    late Future<void> Function() realCheer;
    var cheers = 0;
    setUp(() {
      realCheer = playPointsCheer;
      cheers = 0;
      playPointsCheer = () async => cheers++;
    });
    tearDown(() => playPointsCheer = realCheer);

    testWidgets('reads the points, cheers and shows +50 over the screen', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({
        'points_celebrated_entry_ms_u1': 100,
        'points_celebrated_badges_u1': <String>[],
      });
      final before = pointsRefreshSignal.value;
      await tester.pumpWidget(
        _app(const SizedBox.shrink(), reduceMotion: true),
      );
      final context = tester.element(find.byType(SizedBox).first);
      final service = _Service(
        _summary(
          entries: [_entry('p', 50, 900, kind: 'profile', reason: '')],
        ),
      );
      unawaited(
        refreshAndCelebratePoints(
          service: service,
          celebrator: PointsCelebrator(uid: () => 'u1'),
          context: context,
        ),
      );
      await tester.pumpAndSettle();
      expect(pointsRefreshSignal.value, before + 1);
      expect(find.byKey(const Key('points-earned-popup')), findsOneWidget);
      expect(find.text('+50 points'), findsOneWidget);
      expect(cheers, 1);
    });

    testWidgets('nothing new: no pop-up and no sound', (tester) async {
      SharedPreferences.setMockInitialValues({
        'points_celebrated_entry_ms_u1': 900,
        'points_celebrated_badges_u1': <String>[],
      });
      await tester.pumpWidget(
        _app(const SizedBox.shrink(), reduceMotion: true),
      );
      final context = tester.element(find.byType(SizedBox).first);
      unawaited(
        refreshAndCelebratePoints(
          service: _Service(
            _summary(entries: [_entry('p', 50, 900, kind: 'profile')]),
          ),
          celebrator: PointsCelebrator(uid: () => 'u1'),
          context: context,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('points-earned-popup')), findsNothing);
      expect(cheers, 0);
    });
  });

  group('history line for a review', () {
    testWidgets('English and French, with the +25', (tester) async {
      tester.view.physicalSize = const Size(900, 3200);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final s = _summary(
        entries: [_entry('r', 25, 900, kind: 'review', reason: '')],
      );
      await tester.pumpWidget(
        _app(PointsScreen(service: _Service(s)), reduceMotion: true),
      );
      await tester.pumpAndSettle();
      expect(find.text('Rated Company B'), findsOneWidget);
      expect(find.text('+25'), findsWidgets);
      expect(find.text('Rate the company after each delivery'), findsWidgets);

      await tester.pumpWidget(
        _app(
          PointsScreen(service: _Service(s)),
          locale: 'fr',
          reduceMotion: true,
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Avis sur Company B'), findsOneWidget);
      expect(
        find.text('Donnez votre avis après chaque livraison'),
        findsWidgets,
      );
    });
  });

  group('Rate this company on My packages', () {
    Map<String, Object?> row(
      String id, {
      String source = 'request',
      int deliveredAtMs = 1767600000000,
      bool reviewed = false,
      String role = 'sender',
      String collection = 'containerLines',
    }) => {
      'key': '$collection/$id',
      'collection': collection,
      'role': role,
      'roles': [role],
      'businessId': 'biz-a',
      'businessName': 'Conakry Express',
      'service': 'container',
      'trackingCode': 'CL-AAAAAA',
      'stage': deliveredAtMs > 0 ? 'delivered' : 'in_transit',
      'pieceCount': 1,
      'createdAtMs': 1767225600000,
      'updatedAtMs': 1767225600000,
      'deliveredAtMs': deliveredAtMs,
      'source': source,
      'reviewed': reviewed,
    };

    Future<void> pump(
      WidgetTester tester,
      List<Map<String, Object?>> rows, {
      PointsSummary? points,
      Locale locale = const Locale('en'),
      BusinessReviewService? reviews,
    }) async {
      Future<Object?> caller(String name, Map<String, Object?> payload) async {
        return {'phoneLastTwo': '35', 'items': rows, 'nextCursor': null};
      }

      await tester.pumpWidget(
        ChangeNotifierProvider.value(
          value: LanguageProvider()..setLanguage(locale.languageCode),
          child: MaterialApp(
            theme: AppTheme.light,
            locale: locale,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            supportedLocales: AppLocalizations.supportedLocales,
            home: MyPackagesScreen(
              service: PhoneAccountService(caller: caller),
              phoneSignInClient: FakePhoneSignIn(),
              pointsService: _Service(points),
              reviewService: reviews,
            ),
          ),
        ),
      );
      await tester.pump();
      await tester.pump();
      await tester.pump();
    }

    final rateKey = find.byKey(
      const ValueKey('my-package-rate:containerLines/l1'),
    );

    test('canRateCompany: delivered + booked through Laawol only', () {
      MyShipmentItem item(Map<String, Object?> r) =>
          MyShipmentItem.fromCallable(r)!;
      expect(item(row('l1')).canRateCompany, isTrue);
      expect(item(row('l1', source: 'card_order')).canRateCompany, isTrue);
      expect(item(row('l1', source: 'counter')).canRateCompany, isFalse);
      expect(item(row('l1', source: '')).canRateCompany, isFalse);
      expect(item(row('l1', deliveredAtMs: 0)).canRateCompany, isFalse);
      expect(item(row('l1', reviewed: true)).canRateCompany, isFalse);
      expect(item(row('l1', reviewed: true)).ratedCompany, isTrue);
      expect(item(row('l1', role: 'receiver')).canRateCompany, isFalse);
      expect(
        item(row('l1', collection: 'barrelShipments')).canRateCompany,
        isFalse,
      );
      expect(
        item({...row('l1'), 'rootLineId': 'root9'}).reviewRelatedId,
        'root9',
      );
      expect(item(row('l1')).reviewRelatedId, 'l1');
    });

    testWidgets('delivered Laawol package: button + points line', (
      tester,
    ) async {
      await pump(tester, [row('l1')], points: _summary(entries: const []));
      expect(rateKey, findsOneWidget);
      expect(find.text('Rate this company'), findsOneWidget);
      expect(find.text('+25 Laawol points'), findsOneWidget);
    });

    testWidgets('points off: the button shows without any points line', (
      tester,
    ) async {
      await pump(tester, [row('l1')]);
      expect(rateKey, findsOneWidget);
      expect(find.text('+25 Laawol points'), findsNothing);
    });

    testWidgets('French wording', (tester) async {
      await pump(
        tester,
        [row('l1')],
        points: _summary(entries: const []),
        locale: const Locale('fr'),
      );
      expect(find.text('Noter cette entreprise'), findsOneWidget);
      expect(find.text('+25 points Laawol'), findsOneWidget);
    });

    testWidgets('counter package and undelivered package: no button', (
      tester,
    ) async {
      await pump(tester, [
        row('l1', source: 'counter'),
        row('l2', deliveredAtMs: 0),
      ]);
      expect(find.text('Rate this company'), findsNothing);
    });

    testWidgets('already rated shows the done state, not the button', (
      tester,
    ) async {
      await pump(tester, [row('l1', reviewed: true)]);
      expect(find.text('Rate this company'), findsNothing);
      expect(find.text('You rated this company'), findsOneWidget);
    });

    testWidgets('rating sends containerLines + root id; success hides button', (
      tester,
    ) async {
      final reviews = _Reviews(awarded: 25);
      await pump(
        tester,
        [row('l1')],
        points: _summary(entries: const []),
        reviews: reviews,
      );
      await tester.tap(rateKey);
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.star_border_rounded).first);
      await tester.enterText(find.byType(TextField), 'Fast and kind');
      await tester.pump();
      await tester.tap(find.byIcon(Icons.send_outlined));
      await tester.pumpAndSettle();
      expect(reviews.sent.single['relatedCollection'], 'containerLines');
      expect(reviews.sent.single['relatedId'], 'l1');
      expect(reviews.sent.single['businessId'], 'biz-a');
      expect(find.text('You rated this company'), findsOneWidget);
      expect(find.text('Rate this company'), findsNothing);
    });

    testWidgets('already-exists turns into the rated state', (tester) async {
      final reviews = _Reviews(error: 'already-exists');
      await pump(tester, [row('l1')], reviews: reviews);
      await tester.tap(rateKey);
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.star_border_rounded).first);
      await tester.enterText(find.byType(TextField), 'ok');
      await tester.pump();
      await tester.tap(find.byIcon(Icons.send_outlined));
      await tester.pumpAndSettle();
      expect(find.text('You rated this company'), findsOneWidget);
    });
  });

  test('parseReviewPointsAwarded reads pointsAwarded, else 0', () {
    expect(
      parseReviewPointsAwarded({'success': true, 'pointsAwarded': 25}),
      25,
    );
    expect(parseReviewPointsAwarded({'success': true}), 0);
    expect(parseReviewPointsAwarded(null), 0);
  });

  test('every new string is in both ARBs', () {
    // Covered for points* by points_screen_test; the review ones here.
    final l10nEn = lookupAppLocalizations(const Locale('en'));
    final l10nFr = lookupAppLocalizations(const Locale('fr'));
    expect(l10nEn.reviewThanksPoints(25), 'Thanks for your rating. +25 points');
    expect(l10nFr.reviewThanksPoints(25), 'Merci pour votre avis. +25 points');
    expect(l10nEn.reviewThanksRating, isNot(l10nFr.reviewThanksRating));
    expect(l10nEn.rateCompanyDone, isNot(l10nFr.rateCompanyDone));
  });
}

class _Reviews extends BusinessReviewService {
  _Reviews({this.awarded = 0, this.error});
  final int awarded;
  final String? error;
  final sent = <Map<String, Object?>>[];

  @override
  Future<int> submitReview({
    required String relatedCollection,
    required String relatedId,
    required String businessId,
    required int rating,
    required String comment,
  }) async {
    sent.add({
      'relatedCollection': relatedCollection,
      'relatedId': relatedId,
      'businessId': businessId,
      'rating': rating,
      'comment': comment,
    });
    if (error != null) {
      throw FirebaseFunctionsException(code: error!, message: 'x');
    }
    return awarded;
  }
}
