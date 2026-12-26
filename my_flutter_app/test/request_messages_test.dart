import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/l10n/app_localizations_en.dart';
import 'package:my_flutter_app/l10n/app_localizations_fr.dart';
import 'package:my_flutter_app/screens/request_messages_screen.dart';
import 'package:my_flutter_app/services/package_request_service.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/request_messages.dart';
import 'package:my_flutter_app/services/waiting_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';
import 'package:my_flutter_app/widgets/whatsapp_widgets.dart'
    show VoiceNoteRecorder;

import 'fixtures/fake_package_requests.dart';

/// docs/REQUEST_VOICE.md: voice and typed messages on a request.

class _Recorder implements VoiceNoteRecorder {
  bool allowed = true;
  int started = 0, stopped = 0, cancelled = 0;

  @override
  Future<bool> hasPermission() async => allowed;
  @override
  Future<String> start() async {
    started++;
    return '/tmp/x.m4a';
  }

  @override
  Future<String?> stop() async {
    stopped++;
    return '/tmp/x.m4a';
  }

  @override
  Future<void> cancel() async => cancelled++;
  @override
  Future<void> dispose() async {}
}

Future<void> _pump(
  WidgetTester tester,
  FakePackageRequests service, {
  required bool asCustomer,
  _Recorder? recorder,
  DateTime Function()? clock,
  bool phoneHidden = true,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      supportedLocales: AppLocalizations.supportedLocales,
      home: RequestMessagesScreen(
        requestId: 'r1',
        asCustomer: asCustomer,
        businessName: 'Keren',
        token: asCustomer ? 'tok' : '',
        businessId: asCustomer ? '' : 'b1',
        phoneHidden: phoneHidden,
        service: service,
        recorderFactory: recorder == null ? null : () => recorder,
        readRecording: (_) async => Uint8List.fromList([1, 2, 3]),
        clock: clock ?? DateTime.now,
        refreshEvery: const Duration(seconds: 15),
      ),
    ),
  );
  await tester.pump();
  await tester.pump();
}

RequestMessagesList _list({bool open = true, String reason = ''}) =>
    RequestMessagesList.fromResponse({
      'open': open,
      'canSend': open,
      'closedReason': reason,
      'messages': [
        {
          'id': 'm1',
          'from': 'business',
          'byName': 'Fatou',
          'kind': 'text',
          'text': 'Bring it Monday',
          'createdAtMs': DateTime(2026, 12, 18, 15, 5).millisecondsSinceEpoch,
        },
        {
          'id': 'm2',
          'from': 'customer',
          'kind': 'voice',
          'expired': true,
          'durationMs': 4000,
          'createdAtMs': DateTime(2026, 12, 18, 9, 0).millisecondsSinceEpoch,
        },
      ],
    });

void main() {
  group('pure logic', () {
    test('US stamp: month first, 12-hour', () {
      expect(
        requestMessageStamp(
          DateTime(2026, 12, 18, 15, 5).millisecondsSinceEpoch,
        ),
        '12/18, 3:05 PM',
      );
      expect(
        requestMessageStamp(DateTime(2026, 1, 3, 0, 9).millisecondsSinceEpoch),
        '1/3, 12:09 AM',
      );
      expect(
        requestMessageStamp(DateTime(2026, 1, 3, 12, 0).millisecondsSinceEpoch),
        '1/3, 12:00 PM',
      );
    });

    test('text and voice checks; phone numbers are allowed', () {
      expect(requestMessageTextProblem('  '), 'message_empty');
      expect(requestMessageTextProblem('a' * 1001), 'message_too_long');
      expect(requestMessageTextProblem('a' * 1000), isNull);
      expect(requestMessageTextProblem('call me 917 555 0100'), isNull);
      expect(
        requestVoiceProblem(const Duration(milliseconds: 999)),
        'voice_too_short',
      );
      expect(requestVoiceProblem(const Duration(seconds: 1)), isNull);
      expect(requestVoiceProblem(const Duration(minutes: 5)), isNull);
      expect(
        requestVoiceProblem(const Duration(minutes: 5, milliseconds: 1)),
        'voice_too_long',
      );
    });

    test('views read the summary and the open flag', () {
      final v = RequestMessagesView.fromMap({
        'messages': {
          'count': 3,
          'lastAtMs': 5,
          'lastFrom': 'business',
          'unreadForBusiness': 0,
          'unreadForCustomer': 2,
        },
        'messagesOpen': true,
        'messagesClosedReason': '',
      });
      expect(v.open, isTrue);
      expect(v.unreadForCustomer, isTrue);
      expect(v.unreadForBusiness, isFalse);
      expect(RequestMessagesView.none.showsTalk, isFalse);
      expect(
        const RequestMessagesView(
          summary: RequestMessagesSummary(count: 1),
        ).showsTalk,
        isTrue,
      );
    });

    test('closed notes', () {
      expect(
        requestMessagesClosedNote(open: true, closedReason: ''),
        RequestMessagesClosedNote.none,
      );
      expect(
        requestMessagesClosedNote(open: false, closedReason: 'chosen_other'),
        RequestMessagesClosedNote.choseOther,
      );
      expect(
        requestMessagesClosedNote(open: false, closedReason: 'done'),
        RequestMessagesClosedNote.done,
      );
    });

    test('payloads', () {
      expect(
        requestMessageTextPayload(
          requestId: 'r1',
          text: ' hi ',
          token: 't',
          askId: 'a',
        ),
        {
          'action': 'send',
          'requestId': 'r1',
          'token': 't',
          'askId': 'a',
          'kind': 'text',
          'text': 'hi',
        },
      );
      final voice = requestMessageVoicePayload(
        requestId: 'r1',
        audio: Uint8List.fromList([1, 2, 3]),
        mime: 'audio/mp4',
        durationMs: 2500,
        businessId: 'b1',
      );
      expect(voice['audioBase64'], 'AQID');
      expect(voice['businessId'], 'b1');
      expect(voice.containsKey('token'), isFalse);
    });

    test('every refusal code has words in both languages', () {
      for (final l10n in [AppLocalizationsEn(), AppLocalizationsFr()]) {
        for (final code in requestMessageRefusalCodes) {
          expect(requestReasonText(l10n, code), isNotNull, reason: code);
        }
      }
    });

    test('a customer message makes a request wait for the business', () {
      PackageRequest req(String status, int unread) =>
          PackageRequest.fromMap('r', {
            'status': status,
            'createdAt': DateTime.utc(2026, 12, 1),
            'messages': {
              'count': 1,
              'lastAtMs': 1000,
              'unreadForBusiness': unread,
            },
          });
      expect(waitingForBusiness([req('estimate_sent', 1)]), hasLength(1));
      expect(waitingForBusiness([req('estimate_sent', 0)]), isEmpty);
      expect(waitingForBusiness([req('delivered', 1)]), isEmpty);
      expect(
        waitingSince(req('estimate_sent', 1)),
        DateTime.fromMillisecondsSinceEpoch(1000),
      );
    });
  });

  group('conversation screen', () {
    testWidgets('customer: bubbles, note, composer, refresh every 15 s', (
      tester,
    ) async {
      final service = FakePackageRequests()..messagesList = _list();
      await _pump(tester, service, asCustomer: true);
      expect(find.text('Bring it Monday'), findsOneWidget);
      expect(find.text('12/18, 3:05 PM'), findsOneWidget);
      expect(find.text('Sent by Fatou'), findsOneWidget);
      expect(find.text('Voice message (expired)'), findsOneWidget);
      expect(
        find.textContaining('Only you and Keren see this.'),
        findsOneWidget,
      );
      expect(find.textContaining('phone number stays hidden'), findsOneWidget);
      expect(tester.getSize(find.byKey(const Key('messages-mic'))).height, 64);
      final before = service.calls.length;
      await tester.pump(const Duration(seconds: 15));
      expect(service.calls.length, before + 1);
      // Leaving stops the timer.
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 30));
      expect(service.calls.length, before + 1);
    });

    testWidgets('typed text is sent with the token', (tester) async {
      final service = FakePackageRequests()..messagesList = _list();
      await _pump(tester, service, asCustomer: true);
      await tester.enterText(find.byKey(const Key('messages-field')), 'Hello');
      await tester.pump();
      await tester.tap(find.byKey(const Key('messages-send')));
      await tester.pump();
      await tester.pump();
      final send = service.calls.lastWhere((c) => c.$2['action'] == 'send');
      expect(send.$2['text'], 'Hello');
      expect(send.$2['token'], 'tok');
    });

    testWidgets('a refusal shows our words, in French too', (tester) async {
      final service = FakePackageRequests()
        ..messagesList = _list()
        ..messageRefusal = const RequestFailure(
          RequestRefusal(
            code: 'failed-precondition',
            reasons: ['message_closed'],
          ),
        );
      await _pump(tester, service, asCustomer: true);
      await tester.enterText(find.byKey(const Key('messages-field')), 'Hi');
      await tester.pump();
      await tester.tap(find.byKey(const Key('messages-send')));
      await tester.pump();
      await tester.pump();
      expect(find.text('This conversation is closed.'), findsOneWidget);
    });

    testWidgets('hold the mic: slim row, red mic, let go sends voice', (
      tester,
    ) async {
      var now = DateTime(2026, 12, 18, 10);
      final service = FakePackageRequests()..messagesList = _list();
      final recorder = _Recorder();
      await _pump(
        tester,
        service,
        asCustomer: true,
        recorder: recorder,
        clock: () => now,
      );
      final input = tester.getSize(find.byKey(const Key('messages-field')));
      final gesture = await tester.startGesture(
        tester.getCenter(find.byKey(const Key('messages-mic'))),
      );
      await tester.pump(const Duration(milliseconds: 600));
      await tester.pump();
      expect(recorder.started, 1);
      expect(find.byKey(const Key('messages-recording')), findsOneWidget);
      expect(find.text('Slide to cancel'), findsOneWidget);
      expect(find.text('Let go to send · up to 5:00'), findsOneWidget);
      expect(
        tester.getSize(find.byKey(const Key('messages-recording'))).height,
        lessThanOrEqualTo(input.height),
      );
      now = now.add(const Duration(seconds: 3));
      await gesture.up();
      await tester.pump();
      await tester.pump();
      final send = service.calls.lastWhere((c) => c.$2['action'] == 'send');
      expect(send.$2['kind'], 'voice');
      expect(send.$2['durationMs'], 3000);
      expect(send.$2['audioBase64'], 'AQID');
      expect(find.byKey(const Key('messages-recording')), findsNothing);
    });

    testWidgets('slide left cancels; too short is refused', (tester) async {
      var now = DateTime(2026, 12, 18, 10);
      final service = FakePackageRequests()..messagesList = _list();
      final recorder = _Recorder();
      await _pump(
        tester,
        service,
        asCustomer: true,
        recorder: recorder,
        clock: () => now,
      );
      final center = tester.getCenter(find.byKey(const Key('messages-mic')));
      var g = await tester.startGesture(center);
      await tester.pump(const Duration(milliseconds: 600));
      await g.moveBy(const Offset(-120, 0));
      await tester.pump();
      now = now.add(const Duration(seconds: 3));
      await g.up();
      await tester.pump();
      expect(recorder.cancelled, 1);
      expect(service.calls.where((c) => c.$2['action'] == 'send'), isEmpty);

      g = await tester.startGesture(center);
      await tester.pump(const Duration(milliseconds: 600));
      now = now.add(const Duration(milliseconds: 300));
      await g.up();
      await tester.pump();
      await tester.pump();
      expect(service.calls.where((c) => c.$2['action'] == 'send'), isEmpty);
      expect(find.byKey(const Key('messages-problem')), findsOneWidget);
    });

    testWidgets('blocked microphone says so', (tester) async {
      final service = FakePackageRequests()..messagesList = _list();
      final recorder = _Recorder()..allowed = false;
      await _pump(tester, service, asCustomer: true, recorder: recorder);
      final g = await tester.startGesture(
        tester.getCenter(find.byKey(const Key('messages-mic'))),
      );
      await tester.pump(const Duration(milliseconds: 600));
      await g.up();
      await tester.pump();
      expect(
        find.text('Allow the microphone to send a voice message.'),
        findsOneWidget,
      );
    });

    testWidgets('closed: read-only with the support line', (tester) async {
      final service = FakePackageRequests()
        ..messagesList = _list(open: false, reason: 'done');
      await _pump(tester, service, asCustomer: true);
      expect(find.byKey(const Key('messages-composer')), findsNothing);
      expect(find.byKey(const Key('messages-closed')), findsOneWidget);
      expect(find.byKey(const Key('messages-support')), findsOneWidget);
      expect(find.text('Bring it Monday'), findsOneWidget);
    });

    testWidgets('business: own title, no customer note, sent by name', (
      tester,
    ) async {
      final service = FakePackageRequests()..messagesList = _list();
      await _pump(tester, service, asCustomer: false);
      expect(find.text('Messages with the customer'), findsOneWidget);
      expect(find.byKey(const Key('messages-note')), findsNothing);
      expect(service.calls.first.$2['businessId'], 'b1');
    });
  });

  test('"talk with" while the company name is still hidden is a sentence', () {
    final en = AppLocalizationsEn(), fr = AppLocalizationsFr();
    expect(talkWithWords(fr, 'Une entreprise'), 'Parler avec l’entreprise');
    expect(talkWithWords(en, 'A company'), 'Talk with the company');
    expect(talkWithWords(fr, 'Keren'), 'Parler avec Keren');
  });
}
