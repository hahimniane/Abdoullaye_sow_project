import 'package:audioplayers/audioplayers.dart';
import 'package:flutter/material.dart';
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

    test('the channel matches the server', () {
      expect(requestRingChannel.id, 'new_request_ring');
    });

    test('the in-app ring plays once, never on a loop', () {
      expect(requestRingReleaseMode, ReleaseMode.stop);
      expect(requestRingInAppLimit, const Duration(seconds: 60));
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
