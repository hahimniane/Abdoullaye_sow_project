import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/business_requests_screen.dart';
import 'package:my_flutter_app/screens/laawol_call_screen.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/screens/request_messages_screen.dart';
import 'package:my_flutter_app/services/laawol_call_engine.dart';
import 'package:my_flutter_app/services/laawol_calls.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_laawol_calls.dart';
import 'fixtures/fake_package_requests.dart';

/// docs/CALL_CUSTOMER.md: staff call the customer through Laawol while the
/// number stays hidden. The button's rule, the refusals in our words, and
/// the call itself on the Laawol calling screen (fake engine), in English
/// and French. Test numbers are 555 numbers only.

final AppLocalizations _en = lookupAppLocalizations(const Locale('en'));
final AppLocalizations _fr = lookupAppLocalizations(const Locale('fr'));

final _nowMs = DateTime.utc(2027, 1, 1, 16).millisecondsSinceEpoch;

PackageRequest _req(
  String id, {
  String status = 'estimate_sent',
  bool sealed = true,
  String askId = '',
  bool messagesOpen = true,
}) => PackageRequest.fromMap(id, {
  'businessId': 'b1',
  'businessName': 'Nensona',
  'code': 'R-${id.toUpperCase()}AAAA',
  'handoff': 'bring_in',
  'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
  'plannedDate': '2027-01-04',
  'foundVia': 'laawol',
  if (sealed) 'contactSealed': true,
  if (askId.isNotEmpty) 'askId': askId,
  'messagesOpen': messagesOpen,
  'sender': {
    'name': 'Fatou Diallo',
    'phoneE164': sealed || askId.isNotEmpty ? '' : '+19175550123',
    'uid': 'u1',
  },
  'receiver': {'name': 'Mariama Bah', 'phoneE164': ''},
  'destinationCountryId': 'guinea',
  'destinationCountryName': 'Guinea',
  'pieces': [
    {'id': 'p1', 'kind': 'barrel', 'estimateCents': 12000},
  ],
  'status': status,
  if (status == 'estimate_sent')
    'estimate': {
      'version': 1,
      'totalCents': 12000,
      'pieces': [
        {'id': 'p1', 'cents': 12000},
      ],
    },
  'createdAt': DateTime.fromMillisecondsSinceEpoch(_nowMs - 3600000),
});

FirebaseFunctionsException _refusal(String code, String reason) =>
    // ignore: invalid_use_of_protected_member
    FirebaseFunctionsException(code: code, message: reason);

Future<void> _pump(
  WidgetTester tester,
  Widget home, {
  String lang = 'en',
  FakeLaawolCallsApi? api,
  FakeLaawolCallEngine? engine,
  FakeCallRecorder? recorder,
}) async {
  tester.view.physicalSize = const Size(375, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    LaawolCallsScope(
      api: api ?? FakeLaawolCallsApi(),
      engineFactory: () => engine ?? FakeLaawolCallEngine(),
      recorderFactory: () => recorder ?? FakeCallRecorder(),
      readRecording: (_) async => throw UnimplementedError(),
      openLink: (_) async => true,
      child: MaterialApp(
        theme: AppTheme.light,
        locale: Locale(lang),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: home,
      ),
    ),
  );
  await tester.pump();
  await tester.pump();
}

Widget _list(PackageRequest r, {FakePackageRequests? service}) => Scaffold(
  body: BusinessRequestsList(
    requests: [r],
    stage: BusinessRequestStage.waitingForCustomer,
    service: service ?? FakePackageRequests(),
    onOpen: (_) {},
    onAgreedByPhone: (_) {},
    nowMs: _nowMs,
  ),
);

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pump();
  await tester.tap(finder);
  await tester.pump();
  await tester.pump();
}

/// Removes the screens so no timer is left running.
Future<void> _unmount(WidgetTester tester) async {
  await tester.pumpWidget(const SizedBox());
  await tester.pump(const Duration(seconds: 5));
}

const _button = ValueKey('call-customer:a');

void main() {
  tearDown(() => LaawolCallSupport.deviceCanCall = true);

  group('when the button shows', () {
    test('hidden number + open request + calls possible', () {
      expect(customerCallShows(_req('a'), canCall: true), isTrue);
      expect(
        customerCallShows(_req('a', status: 'new'), canCall: true),
        isTrue,
      );
      expect(
        customerCallShows(_req('a', status: 'confirmed'), canCall: true),
        isTrue,
      );
      // An ask child with no number is hidden too.
      expect(
        customerCallShows(
          _req('a', sealed: false, askId: 'ask1'),
          canCall: true,
        ),
        isTrue,
      );
    });

    test('a visible number, a closed request or no calls: none', () {
      expect(
        customerCallShows(_req('a', sealed: false), canCall: true),
        isFalse,
      );
      for (final closed in [
        'declined',
        'customer_declined',
        'cancelled',
        'expired',
        'received',
      ]) {
        expect(
          customerCallShows(_req('a', status: closed), canCall: true),
          isFalse,
          reason: closed,
        );
      }
      expect(customerCallShows(_req('a'), canCall: false), isFalse);
    });
  });

  group('refusals in our words', () {
    test('the reason key is read from the callable error', () {
      for (final (code, reason, expected) in [
        ('failed-precondition', 'calls_off', LaawolCallError.callsOff),
        (
          'failed-precondition',
          'international_number',
          LaawolCallError.internationalNumber,
        ),
        (
          'failed-precondition',
          'no_customer_phone',
          LaawolCallError.noCustomerPhone,
        ),
        (
          'failed-precondition',
          'request_closed',
          LaawolCallError.requestClosed,
        ),
        ('resource-exhausted', 'minutes_used', LaawolCallError.minutesUsed),
        ('permission-denied', '', LaawolCallError.unauthenticated),
        ('not-found', '', LaawolCallError.notFound),
        ('unavailable', '', LaawolCallError.unavailable),
      ]) {
        expect(
          laawolCallFailureFrom(_refusal(code, reason)).code,
          expected,
          reason: '$code $reason',
        );
      }
    });

    test('English and French, from the contract', () {
      const en = {
        'calls_off':
            'Calls are not available right now. Send a message instead.',
        'international_number':
            'Their number is outside the US. Send a message instead.',
        'no_customer_phone':
            "We don't have a number for this customer. Send a message instead.",
        'request_closed': 'This request is closed.',
        'minutes_used':
            "You used today's call minutes. Send a message or call tomorrow.",
        'unknown': 'The call could not connect',
      };
      const fr = {
        'calls_off':
            'Les appels ne sont pas disponibles pour le moment. Envoyez plutôt un message.',
        'international_number':
            'Son numéro est hors des États-Unis. Envoyez plutôt un message.',
        'no_customer_phone':
            "Nous n'avons pas de numéro pour ce client. Envoyez plutôt un message.",
        'request_closed': 'Cette demande est fermée.',
        'minutes_used':
            "Vous avez utilisé les minutes d'appel du jour. Envoyez un message ou appelez demain.",
        'unknown': "L'appel n'a pas pu se connecter",
      };
      for (final e in en.entries) {
        expect(customerCallErrorText(_en, e.key), e.value);
        expect(customerCallErrorText(_fr, e.key), fr[e.key]);
      }
      expect(_en.cclCallCustomer, 'Call customer');
      expect(_fr.cclCallCustomer, 'Appeler le client');
      expect(_fr.cclThroughLaawol, 'Par Laawol. Le numéro reste caché.');
      expect(_fr.cclSayHello('Nensona'), 'Dites : Bonjour, c\'est Nensona.');
    });
  });

  group('the request card', () {
    for (final lang in ['en', 'fr']) {
      testWidgets('[$lang] hidden + open: Call customer and its line', (
        tester,
      ) async {
        final l10n = lang == 'fr' ? _fr : _en;
        await _pump(tester, _list(_req('a')), lang: lang);
        expect(find.byKey(const Key('request-contact-lock')), findsOneWidget);
        expect(find.byKey(_button), findsOneWidget);
        expect(find.text(l10n.cclCallCustomer), findsOneWidget);
        expect(find.text(l10n.cclThroughLaawol), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('a visible number keeps today\'s card: no button', (
      tester,
    ) async {
      await _pump(tester, _list(_req('a', sealed: false)));
      expect(find.byKey(_button), findsNothing);
    });

    testWidgets('a closed request: no button', (tester) async {
      await _pump(tester, _list(_req('a', status: 'declined')));
      expect(find.byKey(_button), findsNothing);
    });

    testWidgets('a phone that cannot call: no button', (tester) async {
      LaawolCallSupport.deviceCanCall = false;
      await _pump(tester, _list(_req('a')));
      expect(find.byKey(_button), findsNothing);
    });

    testWidgets('tap: startCustomerCall with the business and the request', (
      tester,
    ) async {
      final api = FakeLaawolCallsApi();
      final engine = FakeLaawolCallEngine();
      await _pump(tester, _list(_req('a')), api: api, engine: engine);
      await _tap(tester, find.byKey(_button));
      expect(api.customerStarts, [
        {'businessId': 'b1', 'requestId': 'a'},
      ]);
      expect(api.starts, isEmpty, reason: 'not the customer\'s Call free');
      expect(engine.connects.single, {
        'token': 'ctoken-1',
        'callId': 'ccall-1',
      });
      // The Laawol calling screen, about the customer.
      expect(find.byKey(const Key('laawol-call-screen')), findsOneWidget);
      expect(find.text('Fatou Diallo'), findsWidgets);
      expect(find.text('Call through Laawol'), findsOneWidget);
      expect(find.text('Say: Hello, this is Nensona.'), findsOneWidget);
      expect(find.text(_en.lwcFreeCallBadge), findsNothing);
      await _unmount(tester);
    });
  });

  testWidgets('the Send your price screen shows it under the lock line', (
    tester,
  ) async {
    final request = _req('a');
    final fake = FakePackageRequests()..initialDocs[request.id] = request;
    await _pump(
      tester,
      PackageEstimateScreen(
        businessId: 'b1',
        requestId: request.id,
        service: fake,
        myUid: 'me',
        nowMs: () => _nowMs,
        onCall: (_) async {},
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('request-contact-lock')), findsOneWidget);
    expect(find.byKey(_button), findsOneWidget);
    // The old tel: row stays away while the number is hidden.
    expect(find.byKey(const Key('estimate-call-customer')), findsNothing);
  });

  group('the calling screen, to the customer', () {
    late DateTime now;

    Widget screen(
      FakeLaawolCallsApi api,
      FakeLaawolCallEngine engine, {
      bool canMessage = true,
    }) => LaawolCallScreen(
      target: LaawolCallTarget.toCustomer(
        businessId: 'b1',
        businessName: 'Nensona',
        requestId: 'a',
        customerName: 'Fatou Diallo',
        canMessage: canMessage,
      ),
      api: api,
      engineFactory: () => engine,
      recorderFactory: FakeCallRecorder.new,
      readRecording: (_) async => throw UnimplementedError(),
      openLink: (_) async => true,
      clock: () => now,
    );

    setUp(() => now = DateTime.utc(2027, 1, 1, 15));

    for (final lang in ['en', 'fr']) {
      testWidgets('[$lang] answered: Call ended with the time', (tester) async {
        final l10n = lang == 'fr' ? _fr : _en;
        final api = FakeLaawolCallsApi(
          states: [const LaawolCallState(status: 'answered', seconds: 75)],
        );
        final engine = FakeLaawolCallEngine();
        await _pump(tester, screen(api, engine), lang: lang);
        expect(find.text(l10n.lwcConnecting), findsOneWidget);
        expect(find.text(l10n.cclBadge), findsOneWidget);
        expect(find.text(l10n.cclSayHello('Nensona')), findsOneWidget);
        expect(find.text(l10n.lwcMute), findsOneWidget);
        expect(find.text(l10n.lwcSpeaker), findsOneWidget);
        expect(find.text(l10n.lwcEndCall), findsOneWidget);
        engine.emit(LaawolCallEngineEvent.ringing);
        await tester.pump();
        await tester.pump();
        expect(find.text(l10n.lwcRinging), findsOneWidget);
        engine.emit(LaawolCallEngineEvent.connected);
        await tester.pump();
        await tester.pump();
        await _tap(tester, find.byKey(const Key('laawol-call-end')));
        now = now.add(const Duration(seconds: 1));
        await tester.pump(const Duration(seconds: 1));
        await tester.pump();
        expect(find.text(l10n.lwcCallEndedTime('1:15')), findsOneWidget);
        expect(api.gets, ['ccall-1']);
        expect(find.byKey(const Key('laawol-call-close')), findsOneWidget);
        expect(tester.takeException(), isNull);
        await _unmount(tester);
      });

      testWidgets('[$lang] missed: did not answer, Send a message, Try again', (
        tester,
      ) async {
        final l10n = lang == 'fr' ? _fr : _en;
        final api = FakeLaawolCallsApi(
          states: [const LaawolCallState(status: 'missed')],
        );
        final engine = FakeLaawolCallEngine();
        await _pump(tester, screen(api, engine), lang: lang);
        engine.emit(LaawolCallEngineEvent.ringing);
        await tester.pump();
        engine.emit(LaawolCallEngineEvent.ended);
        await tester.pump(const Duration(seconds: 1));
        await tester.pump();
        expect(find.text(l10n.cclDidNotAnswer('Fatou Diallo')), findsOneWidget);
        expect(find.text(l10n.cclSendMessage), findsOneWidget);
        expect(find.text(l10n.tryAgain), findsOneWidget);
        expect(find.text(l10n.close), findsOneWidget);
        // Nothing of the customer's own no-answer screen.
        expect(find.byKey(const Key('laawol-call-voice')), findsNothing);
        expect(find.byKey(const Key('laawol-call-back-line')), findsNothing);
        expect(find.byKey(const Key('laawol-call-whatsapp')), findsNothing);

        await _tap(tester, find.byKey(const Key('laawol-call-retry')));
        expect(api.customerStarts.length, 2);
        expect(tester.takeException(), isNull);
        await _unmount(tester);
      });
    }

    for (final (reason, words) in [
      ('international_number', _en.cclErrInternational),
      ('no_customer_phone', _en.cclErrNoPhone),
      ('calls_off', _en.cclErrCallsOff),
      ('request_closed', _en.cclErrClosed),
    ]) {
      testWidgets('refused ($reason): its words and Send a message', (
        tester,
      ) async {
        final api = FakeLaawolCallsApi(
          startError: _refusal('failed-precondition', reason),
        );
        final engine = FakeLaawolCallEngine();
        await _pump(tester, screen(api, engine));
        expect(find.text(words), findsOneWidget);
        expect(find.text(_en.cclSendMessage), findsOneWidget);
        expect(find.byKey(const Key('laawol-call-retry')), findsNothing);
        expect(engine.connects, isEmpty);
        await _unmount(tester);
      });
    }

    testWidgets('minutes used, without a Messages thread: no Send a message', (
      tester,
    ) async {
      final api = FakeLaawolCallsApi(
        startError: _refusal('resource-exhausted', 'minutes_used'),
      );
      await _pump(
        tester,
        screen(api, FakeLaawolCallEngine(), canMessage: false),
        lang: 'fr',
      );
      expect(find.text(_fr.cclErrMinutesUsed), findsOneWidget);
      expect(find.text(_fr.cclSendMessage), findsNothing);
      expect(find.text(_fr.close), findsOneWidget);
      await _unmount(tester);
    });

    testWidgets('no connection: could not connect, then Try again', (
      tester,
    ) async {
      final api = FakeLaawolCallsApi(
        startError: _refusal('unavailable', 'internal'),
      );
      await _pump(tester, screen(api, FakeLaawolCallEngine()));
      expect(find.text(_en.lwcCouldNotConnect), findsOneWidget);
      expect(find.text(_en.cclSendMessage), findsOneWidget);
      api.startError = null;
      await _tap(tester, find.byKey(const Key('laawol-call-retry')));
      expect(api.customerStarts.length, 2);
      expect(find.text(_en.lwcConnecting), findsOneWidget);
      await _unmount(tester);
    });
  });

  testWidgets('Send a message opens Messages with the customer', (
    tester,
  ) async {
    final api = FakeLaawolCallsApi(
      startError: _refusal('failed-precondition', 'international_number'),
    );
    await _pump(tester, _list(_req('a')), api: api);
    await _tap(tester, find.byKey(_button));
    expect(find.text(_en.cclErrInternational), findsOneWidget);
    await _tap(tester, find.byKey(const Key('laawol-call-message')));
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.byKey(const Key('laawol-call-screen')), findsNothing);
    expect(find.byType(RequestMessagesScreen), findsOneWidget);
    expect(find.text(_en.rvmBusinessTitle), findsWidgets);
    await _unmount(tester);
  });
}
