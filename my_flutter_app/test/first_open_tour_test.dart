import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/providers/auth_provider.dart';
import 'package:my_flutter_app/providers/language_provider.dart';
import 'package:my_flutter_app/screens/settings_screen.dart';
import 'package:my_flutter_app/services/first_open_tour.dart';
import 'package:my_flutter_app/services/request_speech.dart';
import 'package:my_flutter_app/widgets/first_open_tour.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// First-open tour (app 1.0.52, docs/designs/first-open-tour/BUILD.md):
/// shown the very first time someone opens the app - never after an update,
/// a reinstall or on a new phone for a known account, never for staff.

final _cutoff = DateTime.utc(2026, 12, 23);
final _freshInstall = DateTime.utc(2026, 12, 28, 10);

class _FakeProfiles implements TourProfileStore {
  _FakeProfiles({this.done = const {}, this.refuseWrites = false});

  /// uid -> what `users/{uid}.app_tour.done` says; missing = false.
  final Map<String, bool?> done;
  final bool refuseWrites;
  final reads = <String>[];
  final writes = <String>[];

  @override
  Future<bool?> isDone(String uid) async {
    reads.add(uid);
    return done.containsKey(uid) ? done[uid] : false;
  }

  @override
  Future<bool> markDone(String uid) async {
    writes.add(uid);
    return !refuseWrites;
  }
}

class _Auth extends ChangeNotifier implements AuthProvider {
  _Auth({this.staff = false});

  final bool staff;

  @override
  bool get isAuthenticated => true;
  @override
  bool get isBusinessOwner => false;
  @override
  bool get isRealBusinessOwner => false;
  @override
  bool get hasFullAccess => false;
  @override
  bool get isStaff => staff;
  @override
  bool get isAdmin => false;
  @override
  bool get hasBusinessDashboardAccess => staff;
  @override
  String? get customerName => 'Awa Camara';
  @override
  String? get userEmail => 'awa@example.test';
  @override
  bool hasBusinessPermission(String permission) => false;
  @override
  dynamic noSuchMethod(Invocation invocation) {
    if (invocation.isGetter) return null;
    return super.noSuchMethod(invocation);
  }
}

class _QuietSpeaker implements RequestSpeaker {
  @override
  Future<void> speak(
    String text, {
    required String languageTag,
    VoidCallback? onDone,
  }) async {}

  @override
  Future<void> stop() async {}
}

FirstOpenTourService _service(
  _FakeProfiles profiles, {
  DateTime? installed,
  DateTime? updated,
}) => FirstOpenTourService(
  profiles: profiles,
  cutoff: _cutoff,
  installTimes: () async => (
    installed: installed ?? _freshInstall,
    updated: updated ?? _freshInstall,
  ),
);

Future<bool?> _phoneFlag() async =>
    (await SharedPreferences.getInstance()).getBool(firstOpenTourPrefKey);

void main() {
  group('phoneUsedBefore', () {
    test('a fresh install has left nothing behind', () {
      expect(
        phoneUsedBefore(
          otherPrefKeys: false,
          installTime: _freshInstall,
          updateTime: _freshInstall.add(const Duration(minutes: 2)),
          cutoff: _cutoff,
        ),
        isFalse,
      );
      // No install dates at all (web, a test): still fresh.
      expect(phoneUsedBefore(otherPrefKeys: false, cutoff: _cutoff), isFalse);
      // iOS can date the bundle before the Documents folder: still fresh.
      expect(
        phoneUsedBefore(
          otherPrefKeys: false,
          installTime: _freshInstall,
          updateTime: _freshInstall.subtract(const Duration(days: 1)),
          cutoff: _cutoff,
        ),
        isFalse,
      );
    });

    test('a key saved by an older version means it ran here', () {
      expect(
        phoneUsedBefore(
          otherPrefKeys: true,
          installTime: _freshInstall,
          cutoff: _cutoff,
        ),
        isTrue,
      );
    });

    test('installed before the tour existed', () {
      expect(
        phoneUsedBefore(
          otherPrefKeys: false,
          installTime: DateTime.utc(2026, 11, 2),
          updateTime: DateTime.utc(2026, 11, 2),
          cutoff: _cutoff,
        ),
        isTrue,
      );
    });

    test('updated well after it was installed', () {
      expect(
        phoneUsedBefore(
          otherPrefKeys: false,
          installTime: _freshInstall,
          updateTime: _freshInstall.add(const Duration(days: 3)),
          cutoff: _cutoff,
        ),
        isTrue,
      );
    });

    test('a guest session made by an older version', () {
      expect(
        phoneUsedBefore(
          otherPrefKeys: false,
          guestSessionCreatedAt: DateTime.utc(2026, 12, 1),
          cutoff: _cutoff,
        ),
        isTrue,
      );
    });
  });

  group('decideFirstOpenTour', () {
    TourDecision decide({
      bool staff = false,
      bool phoneDone = false,
      bool usedBefore = false,
      bool signedIn = false,
      bool? profileDone = false,
      bool synced = false,
      DateTime? created,
    }) => decideFirstOpenTour(
      hasBusinessDashboardAccess: staff,
      phoneDone: phoneDone,
      usedBefore: usedBefore,
      signedIn: signedIn,
      profileDone: profileDone,
      profileSynced: synced,
      accountCreatedAt: created,
      cutoff: _cutoff,
    );

    test('the very first open shows it', () {
      expect(decide(), const TourDecision(show: true));
      expect(
        decide(signedIn: true, created: _freshInstall),
        const TourDecision(show: true),
      );
    });

    test('staff, business owners and admins never', () {
      expect(decide(staff: true), const TourDecision(markPhone: true));
      expect(decide(staff: true, phoneDone: true), const TourDecision());
    });

    test('a profile that says done never, and the phone remembers', () {
      expect(
        decide(signedIn: true, profileDone: true, created: _freshInstall),
        const TourDecision(markPhone: true),
      );
    });

    test('an account from before the tour never, on any phone', () {
      expect(
        decide(signedIn: true, created: DateTime.utc(2026, 6, 1)),
        const TourDecision(markPhone: true, markProfile: true),
      );
    });

    test('an older-version phone never, marked silently', () {
      expect(decide(usedBefore: true), const TourDecision(markPhone: true));
    });

    test('a guest who saw it then signs in carries it to the account', () {
      expect(
        decide(phoneDone: true, signedIn: true, created: _freshInstall),
        const TourDecision(markProfile: true),
      );
      expect(
        decide(phoneDone: true, signedIn: true, synced: true),
        const TourDecision(),
      );
      expect(decide(phoneDone: true), const TourDecision());
    });

    test('an unreadable profile waits rather than show it twice', () {
      expect(
        decide(signedIn: true, profileDone: null, created: _freshInstall),
        const TourDecision(),
      );
    });
  });

  group('FirstOpenTourService', () {
    test(
      'fresh install shows it; closing it marks phone and account',
      () async {
        SharedPreferences.setMockInitialValues({});
        final profiles = _FakeProfiles();
        final service = _service(profiles);
        expect(await service.shouldShow(const TourAccount()), isTrue);
        expect(await _phoneFlag(), isNull);

        await service.markDone();
        expect(await _phoneFlag(), isTrue);
        expect(await service.shouldShow(const TourAccount()), isFalse);
        expect(profiles.writes, isEmpty);
      },
    );

    test('a phone that ran an older version does not see it', () async {
      // Older versions save the language, drafts, points ... never this.
      SharedPreferences.setMockInitialValues({'app_language': 'fr'});
      final service = _service(_FakeProfiles());
      expect(await service.shouldShow(const TourAccount()), isFalse);
      expect(await _phoneFlag(), isTrue);
    });

    test('an updated phone with nothing saved does not see it', () async {
      SharedPreferences.setMockInitialValues({});
      final service = _service(
        _FakeProfiles(),
        installed: DateTime.utc(2026, 10, 5),
        updated: DateTime.utc(2026, 12, 29),
      );
      expect(await service.shouldShow(const TourAccount()), isFalse);
      expect(await _phoneFlag(), isTrue);
    });

    test('staff never, even on a fresh install', () async {
      SharedPreferences.setMockInitialValues({});
      final profiles = _FakeProfiles();
      final service = _service(profiles);
      expect(
        await service.shouldShow(
          TourAccount(
            hasBusinessDashboardAccess: true,
            uid: 'staff1',
            accountCreatedAt: _freshInstall,
          ),
        ),
        isFalse,
      );
      expect(profiles.reads, isEmpty);
      expect(await _phoneFlag(), isTrue);
    });

    test('profile done: never (a reinstall or a new phone)', () async {
      SharedPreferences.setMockInitialValues({});
      final profiles = _FakeProfiles(done: {'u1': true});
      final service = _service(profiles);
      final account = TourAccount(uid: 'u1', accountCreatedAt: _freshInstall);
      expect(await service.shouldShow(account), isFalse);
      expect(profiles.reads, ['u1']);
      expect(profiles.writes, isEmpty);
      expect(await _phoneFlag(), isTrue);
    });

    test('an account made before the tour: never, no read needed', () async {
      SharedPreferences.setMockInitialValues({});
      final profiles = _FakeProfiles();
      final service = _service(profiles);
      final account = TourAccount(
        uid: 'old',
        accountCreatedAt: DateTime.utc(2026, 3, 9),
      );
      expect(await service.shouldShow(account), isFalse);
      expect(profiles.reads, isEmpty);
      expect(profiles.writes, ['old']);
      expect(await _phoneFlag(), isTrue);
    });

    test('a new account on a fresh phone sees it', () async {
      SharedPreferences.setMockInitialValues({});
      final profiles = _FakeProfiles();
      final service = _service(profiles);
      final account = TourAccount(uid: 'new', accountCreatedAt: _freshInstall);
      expect(await service.shouldShow(account), isTrue);
      await service.markDone(uid: 'new');
      expect(profiles.writes, ['new']);
      expect(await _phoneFlag(), isTrue);
    });

    test('guest done, then sign in: the profile gets the flag', () async {
      SharedPreferences.setMockInitialValues({});
      final profiles = _FakeProfiles();
      final service = _service(profiles);
      expect(await service.shouldShow(const TourAccount()), isTrue);
      await service.markDone();
      expect(profiles.writes, isEmpty);

      final account = TourAccount(uid: 'u9', accountCreatedAt: _freshInstall);
      expect(await service.shouldShow(account), isFalse);
      expect(profiles.writes, ['u9']);
      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getBool(firstOpenTourProfileSyncedKey('u9')), isTrue);

      // Written once: the next open neither reads nor writes.
      expect(await service.shouldShow(account), isFalse);
      expect(profiles.writes, ['u9']);
      expect(profiles.reads, isEmpty);
    });

    test(
      'rules refusing the profile write: the phone flag still holds',
      () async {
        SharedPreferences.setMockInitialValues({});
        final profiles = _FakeProfiles(refuseWrites: true);
        final service = _service(profiles);
        await service.markDone(uid: 'u2');
        expect(await _phoneFlag(), isTrue);
        final prefs = await SharedPreferences.getInstance();
        expect(prefs.getBool(firstOpenTourProfileSyncedKey('u2')), isNull);
        final account = TourAccount(uid: 'u2', accountCreatedAt: _freshInstall);
        expect(await service.shouldShow(account), isFalse);
      },
    );

    test('an unreadable profile does not show it', () async {
      SharedPreferences.setMockInitialValues({});
      final profiles = _FakeProfiles(done: {'u3': null});
      final service = _service(profiles);
      final account = TourAccount(uid: 'u3', accountCreatedAt: _freshInstall);
      expect(await service.shouldShow(account), isFalse);
      expect(await _phoneFlag(), isNull);
    });

    test(
      'no phone storage: never shown (it could not be remembered)',
      () async {
        final service = FirstOpenTourService(
          profiles: _FakeProfiles(),
          preferences: () async => throw StateError('no storage'),
          installTimes: () async => (installed: null, updated: null),
        );
        expect(await service.shouldShow(const TourAccount()), isFalse);
      },
    );
  });

  group('placeSpotlightCard', () {
    const screen = Size(390, 844);
    const card = Size(350, 200);

    test('under the hole when it fits', () {
      final at = placeSpotlightCard(
        hole: const Rect.fromLTWH(12, 171, 366, 166),
        screen: screen,
        card: card,
      );
      expect(at, const Offset(20, 171 + 166 + 16));
    });

    test('above a hole at the bottom (the tab bar)', () {
      const hole = Rect.fromLTWH(229, 754, 84, 80);
      final at = placeSpotlightCard(hole: hole, screen: screen, card: card);
      expect(at.dy + card.height, lessThanOrEqualTo(hole.top));
    });

    test('never off screen, even when nothing fits', () {
      final at = placeSpotlightCard(
        hole: const Rect.fromLTWH(0, 200, 390, 500),
        screen: screen,
        card: card,
        safe: const EdgeInsets.only(top: 40, bottom: 30),
      );
      expect(at.dy, greaterThanOrEqualTo(40));
      expect(at.dy + card.height, lessThanOrEqualTo(844 - 30));
    });
  });

  group('tour widgets', () {
    Future<void> pumpApp(WidgetTester tester, Widget home) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: home,
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('cards advance Next, Next, Next, then Start', (tester) async {
      bool? result;
      await pumpApp(
        tester,
        Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: ElevatedButton(
                onPressed: () async {
                  result = await Navigator.of(
                    context,
                  ).push(firstOpenTourCardsRoute(speaker: _QuietSpeaker()));
                },
                child: const Text('open'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();

      expect(find.text('One request. Several companies answer.'), findsOne);
      expect(find.text('Listen'), findsOne);
      expect(find.text('Skip'), findsOne);
      for (final title in [
        'You pick the best price.',
        'All your packages in one place.',
        'Points and help, every time.',
      ]) {
        expect(find.text('Next'), findsOne);
        await tester.tap(find.byKey(const Key('tour-next')));
        await tester.pumpAndSettle();
        expect(find.text(title), findsOne);
      }
      expect(find.text('Start'), findsOne);
      await tester.tap(find.byKey(const Key('tour-next')));
      await tester.pumpAndSettle();
      expect(result, isTrue);
      expect(find.byType(FirstOpenTourCards), findsNothing);
    });

    testWidgets('cards read in French', (tester) async {
      tester.view.physicalSize = const Size(390, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('fr'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: FirstOpenTourCards(speaker: _QuietSpeaker()),
        ),
      );
      await tester.pumpAndSettle();
      expect(
        find.text('Une demande. Plusieurs compagnies répondent.'),
        findsOne,
      );
      expect(find.text('Passer'), findsOne);
      expect(find.text('Suivant'), findsOne);
      expect(tester.takeException(), isNull);
    });

    testWidgets('Skip marks the tour done and shows no spotlight', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      final profiles = _FakeProfiles();
      final service = _service(profiles);
      final target = GlobalKey();
      late BuildContext home;
      await pumpApp(
        tester,
        Builder(
          builder: (context) {
            home = context;
            return Scaffold(
              body: Center(
                child: SizedBox(key: target, width: 200, height: 100),
              ),
            );
          },
        ),
      );
      var finished = false;
      runFirstOpenTour(
        home,
        speaker: _QuietSpeaker(),
        onCardsClosed: () => service.markDone(uid: 'u5'),
        spots: () => [TourSpot.onKey(target, title: 'T', line: 'L')],
      ).then((_) => finished = true);
      await tester.pumpAndSettle();
      expect(find.byType(FirstOpenTourCards), findsOne);

      await tester.tap(find.byKey(const Key('tour-skip')));
      await tester.pumpAndSettle();
      expect(finished, isTrue);
      expect(find.byType(FirstOpenTourCards), findsNothing);
      expect(find.byKey(const Key('tour-spotlight')), findsNothing);
      expect(await _phoneFlag(), isTrue);
      expect(profiles.writes, ['u5']);
    });

    testWidgets('Start leads to the spotlights over the real screen', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      final service = _service(_FakeProfiles());
      final target = GlobalKey();
      late BuildContext home;
      await pumpApp(
        tester,
        Builder(
          builder: (context) {
            home = context;
            return Scaffold(
              body: Align(
                alignment: Alignment.topCenter,
                child: Padding(
                  padding: const EdgeInsets.only(top: 120),
                  child: SizedBox(key: target, width: 300, height: 150),
                ),
              ),
            );
          },
        ),
      );
      runFirstOpenTour(
        home,
        speaker: _QuietSpeaker(),
        onCardsClosed: service.markDone,
        spots: () => [
          TourSpot.onKey(target, title: 'Tap here to send', line: 'Line'),
        ],
      );
      await tester.pumpAndSettle();
      for (var i = 0; i < 4; i++) {
        await tester.tap(find.byKey(const Key('tour-next')));
        await tester.pumpAndSettle();
      }
      expect(find.byKey(const Key('tour-spotlight')), findsOne);
      expect(find.text('Tap here to send'), findsOne);
      expect(find.text('1 of 1'), findsOne);
      expect(find.text('Done'), findsOne);
      expect(await _phoneFlag(), isTrue);
      await tester.tap(find.byKey(const Key('tour-spotlight')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('tour-spotlight')), findsNothing);
    });

    testWidgets('a spotlight finds its key and shows the counter', (
      tester,
    ) async {
      final hero = GlobalKey();
      late BuildContext home;
      await pumpApp(
        tester,
        Builder(
          builder: (context) {
            home = context;
            return Scaffold(
              body: Column(
                children: [
                  const SizedBox(height: 160),
                  SizedBox(key: hero, width: 360, height: 150),
                ],
              ),
              bottomNavigationBar: SizedBox(
                height: 80,
                child: Row(
                  children: [
                    Expanded(
                      child: InkWell(onTap: () {}, child: const Text('Home')),
                    ),
                    Expanded(
                      child: InkWell(
                        onTap: () {},
                        child: const Text('Activity'),
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        ),
      );
      final shown = showTourSpotlights(home, [
        TourSpot.onKey(hero, title: 'Send title', line: 'Send line'),
        TourSpot(
          target: () => labelledTapTargetRect(home, 'Activity'),
          title: 'Activity title',
          line: 'Activity line',
        ),
      ], speaker: _QuietSpeaker());
      var done = false;
      shown.done.then((_) => done = true);
      await tester.pumpAndSettle();

      expect(find.text('1 of 2'), findsOne);
      expect(find.text('Send title'), findsOne);
      expect(find.text('Next'), findsOne);
      // The words card sits under the hole, not over it.
      final heroRect = tester.getRect(find.byKey(hero));
      final cardTop = tester
          .getRect(find.byKey(const ValueKey('tour-spot-card-0')))
          .top;
      expect(cardTop, greaterThan(heroRect.bottom));

      // A tap anywhere moves on.
      await tester.tapAt(const Offset(30, 40));
      await tester.pumpAndSettle();
      expect(find.text('2 of 2'), findsOne);
      expect(find.text('Activity title'), findsOne);
      expect(find.text('Done'), findsOne);
      final activity = tester.getRect(find.text('Activity'));
      final card = tester.getRect(
        find.byKey(const ValueKey('tour-spot-card-1')),
      );
      expect(card.bottom, lessThan(activity.top));

      await tester.tap(find.byKey(const Key('tour-spot-next')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('tour-spotlight')), findsNothing);
      expect(done, isTrue);
    });

    testWidgets('a target that is not on screen is skipped', (tester) async {
      final shownKey = GlobalKey();
      final missing = GlobalKey();
      late BuildContext home;
      await pumpApp(
        tester,
        Builder(
          builder: (context) {
            home = context;
            return Scaffold(
              body: Center(
                child: SizedBox(key: shownKey, width: 100, height: 60),
              ),
            );
          },
        ),
      );
      showTourSpotlights(home, [
        TourSpot.onKey(missing, title: 'Missing', line: 'x'),
        TourSpot.onKey(shownKey, title: 'Present', line: 'y'),
      ], speaker: _QuietSpeaker());
      await tester.pumpAndSettle();
      expect(find.text('Missing'), findsNothing);
      expect(find.text('Present'), findsOne);
      expect(find.text('1 of 1'), findsOne);
      expect(find.text('Done'), findsOne);
    });

    testWidgets('nothing on screen: no spotlight at all', (tester) async {
      late BuildContext home;
      await pumpApp(
        tester,
        Builder(
          builder: (context) {
            home = context;
            return const Scaffold();
          },
        ),
      );
      final shown = showTourSpotlights(home, [
        TourSpot.onKey(GlobalKey(), title: 'Missing', line: 'x'),
      ]);
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('tour-spotlight')), findsNothing);
      expect(shown.isShowing, isFalse);
      await shown.done;
    });

    testWidgets('dismiss takes the spotlight away at once', (tester) async {
      final key = GlobalKey();
      late BuildContext home;
      await pumpApp(
        tester,
        Builder(
          builder: (context) {
            home = context;
            return Scaffold(
              body: Center(child: SizedBox(key: key, width: 80, height: 80)),
            );
          },
        ),
      );
      final shown = showTourSpotlights(home, [
        TourSpot.onKey(key, title: 'A', line: 'B'),
      ], speaker: _QuietSpeaker());
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('tour-spotlight')), findsOne);
      shown.dismiss();
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('tour-spotlight')), findsNothing);
    });

    testWidgets('every picture draws', (tester) async {
      for (var i = 0; i < tourCardCount; i++) {
        await tester.pumpWidget(
          MaterialApp(
            home: Scaffold(body: TourPicture(index: i)),
          ),
        );
        expect(find.byType(TourPicture), findsOne);
        expect(tester.takeException(), isNull);
      }
    });
  });

  group('Settings: Show me how the app works', () {
    Future<void> pumpSettings(
      WidgetTester tester, {
      bool staff = false,
      String lang = 'en',
      VoidCallback? onShowTour,
    }) async {
      tester.view.physicalSize = const Size(400, 1800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthProvider>.value(
              value: _Auth(staff: staff),
            ),
            ChangeNotifierProvider<LanguageProvider>.value(
              value: LanguageProvider()..setLanguage(lang),
            ),
          ],
          child: MaterialApp(
            locale: Locale(lang),
            supportedLocales: AppLocalizations.supportedLocales,
            localizationsDelegates: AppLocalizations.localizationsDelegates,
            home: SettingsScreen(onShowTour: onShowTour),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    testWidgets('a customer can replay the tour, in English and French', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      var replays = 0;
      await pumpSettings(tester, onShowTour: () => replays++);
      expect(find.text('Show me how the app works'), findsOne);
      await tester.tap(find.byKey(const Key('settings-show-tour')));
      expect(replays, 1);

      await pumpSettings(tester, lang: 'fr', onShowTour: () {});
      expect(find.text("Me montrer comment marche l'appli"), findsOne);
    });

    testWidgets('staff and screens without the tour have no row', (
      tester,
    ) async {
      SharedPreferences.setMockInitialValues({});
      await pumpSettings(tester, staff: true, onShowTour: () {});
      expect(find.byKey(const Key('settings-show-tour')), findsNothing);
      await pumpSettings(tester);
      expect(find.byKey(const Key('settings-show-tour')), findsNothing);
    });
  });
}
