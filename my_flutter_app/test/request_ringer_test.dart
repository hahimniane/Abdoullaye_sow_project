import 'dart:io';

import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/request_ringer.dart';
import 'package:my_flutter_app/widgets/request_ring_banner.dart';

void main() {
  group('ring pushes', () {
    test('a ring push needs ring=1 and a request', () {
      expect(isRingPush({'ring': '1', 'requestId': 'r1'}), isTrue);
      expect(isRingPush({'ring': '1'}), isFalse);
      expect(isRingPush({'requestId': 'r1'}), isFalse);
      expect(isRingStopPush({'type': 'ring_stop'}), isTrue);
      expect(isRingStopPush({'type': 'package_request'}), isFalse);
    });

    test('the tag matches the server', () {
      expect(ringTagFor('abc123'), 'req_abc123');
      expect(ringTagFor('a/b c'), 'req_abc');
      expect(ringTagFor('x' * 200).length, lessThanOrEqualTo(60));
    });

    test('the new tag is shared by the request push and its reminders', () {
      expect(requestNotificationTag('abc123'), 'request-abc123');
    });

    test('new requests use the package_requests channel and the ding', () {
      // docs/REQUEST_REMINDERS.md §1: a normal notification, not a ring.
      expect(packageRequestsChannel.id, 'package_requests');
      final sound =
          packageRequestsChannel.sound! as RawResourceAndroidNotificationSound;
      expect(sound.sound, 'request_ding');
      expect(packageRequestsChannel.playSound, isTrue);
      expect(packageRequestsChannel.importance, Importance.high);
      expect(requestDingAsset, 'sounds/request_ding.mp3');
      // The old ringing channel stays for phones that already have it.
      expect(requestRingChannel.id, 'new_request_ring');
    });

    test('the in-app ding plays once, never on a loop', () {
      expect(requestRingReleaseMode, ReleaseMode.stop);
      expect(requestRingInAppLimit, const Duration(seconds: 60));
    });

    test('Android keeps the ding when resources are shrunk', () {
      final keep = File(
        'android/app/src/main/res/raw/keep.xml',
      ).readAsStringSync();
      expect(keep, contains('@raw/request_ding'));
      expect(keep, contains('@raw/new_request'));
      expect(
        File('android/app/src/main/res/raw/request_ding.ogg').existsSync(),
        isTrue,
      );
      expect(File('assets/sounds/request_ding.mp3').existsSync(), isTrue);
    });

    test('iPhone: request_ding.caf ships in the Runner app', () {
      final pbx = File(
        'ios/Runner.xcodeproj/project.pbxproj',
      ).readAsStringSync();
      expect(File('ios/Runner/request_ding.caf').existsSync(), isTrue);
      // The Runner target's own Copy Bundle Resources phase lists it (not the
      // RunnerTests target's).
      final runner = RegExp(
        r'97C146EC1CF9000F007C117D /\* Resources \*/ = \{[^}]*\}',
      ).firstMatch(pbx)!.group(0)!;
      expect(runner, contains('request_ding.caf in Resources'));
    });
  });

  group('the in-app ding', () {
    tearDown(() => debugDefaultTargetPlatformOverride = null);

    test('plays request_ding once per new request, never looping', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      final player = _FakePlayer();
      final ringer = RequestRinger(playerFactory: () => player);
      const ring = RingingRequest(
        requestId: 'r1',
        businessId: 'b1',
        title: 'New package request',
        body: '',
        data: {},
      );
      await ringer.start(ring);
      expect(player.played, [requestDingAsset]);
      expect(player.modes, [ReleaseMode.stop]);
      // The same request again (the push came twice): no second sound.
      await ringer.start(ring);
      expect(player.played, hasLength(1));
      await ringer.silence();
    });

    test(
      'ring_stop clears the new request-<id> and the old req_<id>',
      () async {
        debugDefaultTargetPlatformOverride = TargetPlatform.android;
        final plugin = _FakeNotifications();
        final ringer = RequestRinger(notifications: plugin);
        await ringer.onStopPush({
          'type': 'ring_stop',
          'requestId': 'abc123',
          'tag': 'request-abc123',
        });
        expect(plugin.cancelled, ['0:request-abc123', '0:req_abc123']);
      },
    );

    test('iPhone plays no second sound over the push', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      final player = _FakePlayer();
      final ringer = RequestRinger(playerFactory: () => player);
      await ringer.start(
        const RingingRequest(
          requestId: 'r1',
          businessId: 'b1',
          title: '',
          body: '',
          data: {},
        ),
      );
      expect(player.played, isEmpty);
      await ringer.silence();
    });
  });

  for (final locale in const [Locale('en'), Locale('fr')]) {
    testWidgets('banner shows, opens and silences ($locale)', (tester) async {
      final ringer = RequestRinger();
      RingingRequest? opened;
      const ring = RingingRequest(
        requestId: 'r1',
        businessId: 'b1',
        title: '',
        body: 'Fatou · 2 pieces · RQ-1234',
        data: {'type': 'package_request', 'requestId': 'r1'},
      );
      ringer.ringing.value = [ring];
      await tester.pumpWidget(
        MaterialApp(
          locale: locale,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          supportedLocales: AppLocalizations.supportedLocales,
          home: Scaffold(
            body: ValueListenableBuilder<List<RingingRequest>>(
              valueListenable: ringer.ringing,
              builder: (context, value, _) => value.isEmpty
                  ? const SizedBox()
                  : RequestRingBanner(
                      ring: value.last,
                      ringer: ringer,
                      onOpen: (r) => opened = r,
                    ),
            ),
          ),
        ),
      );
      final fr = locale.languageCode == 'fr';
      expect(
        find.text(fr ? "Nouvelle demande d'envoi" : 'New package request'),
        findsOneWidget,
      );
      expect(find.text('Fatou · 2 pieces · RQ-1234'), findsOneWidget);
      await tester.tap(find.byKey(const Key('request-ring-open')));
      await tester.pump();
      expect(opened?.requestId, 'r1');
      expect(ringer.current, isNull);
      expect(find.byKey(const Key('request-ring-banner')), findsNothing);
    });
  }

  testWidgets('host shows the bar only while ringing', (tester) async {
    final ringer = RequestRinger();
    await tester.pumpWidget(
      MaterialApp(
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: RequestRingHost(ringer: ringer, child: const Scaffold()),
      ),
    );
    expect(find.byKey(const Key('request-ring-banner')), findsNothing);
    ringer.ringing.value = const [
      RingingRequest(
        requestId: 'r1',
        businessId: 'b1',
        title: 'New package request',
        body: '',
        data: {},
      ),
    ];
    await tester.pump();
    expect(find.byKey(const Key('request-ring-banner')), findsOneWidget);
    await tester.tap(find.byKey(const Key('request-ring-silence')));
    await tester.pump();
    expect(find.byKey(const Key('request-ring-banner')), findsNothing);
  });

  testWidgets('two at once: count, open one, the other keeps ringing', (
    tester,
  ) async {
    final ringer = RequestRinger();
    RingingRequest ring(String id, String who) => RingingRequest(
      requestId: id,
      businessId: 'b1',
      title: 'New package request',
      body: who,
      data: {'type': 'package_request', 'requestId': id},
    );
    ringer.ringing.value = [ring('r1', 'Fatou'), ring('r2', 'Mamadou')];
    RingingRequest? opened;
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('fr'),
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: ValueListenableBuilder<List<RingingRequest>>(
            valueListenable: ringer.ringing,
            builder: (context, rings, _) => rings.isEmpty
                ? const SizedBox()
                : RequestRingBanner(
                    ring: rings.last,
                    count: rings.length,
                    ringer: ringer,
                    onOpen: (r) => opened = r,
                  ),
          ),
        ),
      ),
    );
    expect(find.text("2 nouvelles demandes d'envoi"), findsOneWidget);
    expect(find.text('Mamadou'), findsOneWidget);
    await tester.tap(find.byKey(const Key('request-ring-open')));
    await tester.pump();
    expect(opened?.requestId, 'r2');
    expect(ringer.ringing.value.map((r) => r.requestId), ['r1']);
    expect(find.text('Fatou'), findsOneWidget);
    await ringer.onStopPush({'type': 'ring_stop', 'requestId': 'r1'});
    await tester.pump();
    expect(ringer.ringing.value, isEmpty);
  });
}

/// Records what the ringer asks of the audio player.
class _FakePlayer implements AudioPlayer {
  final played = <String>[];
  final modes = <ReleaseMode>[];

  @override
  Future<void> setReleaseMode(ReleaseMode releaseMode) async =>
      modes.add(releaseMode);

  @override
  Future<void> play(
    Source source, {
    double? volume,
    double? balance,
    AudioContext? ctx,
    Duration? position,
    PlayerMode? mode,
  }) async {
    played.add((source as AssetSource).path);
  }

  @override
  Future<void> stop() async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Records which notifications the ringer removes.
class _FakeNotifications implements FlutterLocalNotificationsPlugin {
  final cancelled = <String>[];

  @override
  Future<void> cancel({required int id, String? tag}) async =>
      cancelled.add('$id:$tag');

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
