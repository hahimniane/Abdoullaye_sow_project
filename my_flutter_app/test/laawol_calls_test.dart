import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/business_calls_screen.dart';
import 'package:my_flutter_app/screens/laawol_call_screen.dart';
import 'package:my_flutter_app/screens/package_ask_screen.dart';
import 'package:my_flutter_app/services/laawol_call_engine.dart';
import 'package:my_flutter_app/services/laawol_calls.dart';
import 'package:my_flutter_app/services/notification_routing.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_price_list.dart'
    show BasketResult;
import 'package:my_flutter_app/services/package_request_compare.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/to_us_route.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_compare_widgets.dart';

import 'fixtures/fake_laawol_calls.dart';
import 'fixtures/fake_package_requests.dart';

/// Calls through Laawol (docs/LAAWOL_CALLS.md): the pure rules, the price
/// card and compare row with calls on and off, Their number, the calling
/// screen with a fake engine (answered, missed, microphone refused, minutes
/// used, could not connect, switch off) and the business's Calls list. In
/// English and French. Test numbers are 555 numbers only.

const _phone = '(212) 555-0142';
const _e164 = '+12125550142';
const _customerPhone = '+1 212 555 0199';

final AppLocalizations _en = lookupAppLocalizations(const Locale('en'));
final AppLocalizations _fr = lookupAppLocalizations(const Locale('fr'));

Future<void> _pumpApp(
  WidgetTester tester,
  Widget home, {
  String lang = 'en',
  double width = 360,
  double height = 2400,
  FakeLaawolCallsApi? api,
  FakeLaawolCallEngine? engine,
  FakeCallRecorder? recorder,
  List<Uri>? opened,
}) async {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    LaawolCallsScope(
      api: api ?? FakeLaawolCallsApi(),
      engineFactory: () => engine ?? FakeLaawolCallEngine(),
      recorderFactory: () => recorder ?? FakeCallRecorder(),
      readRecording: (_) async => throw UnimplementedError(),
      customerPhone: _customerPhone,
      openLink: (uri) async {
        opened?.add(uri);
        return true;
      },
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

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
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

void main() {
  // -------------------------------------------------------------------------
  group('pure rules', () {
    test('WhatsApp words in both languages, with and without a country', () {
      expect(
        laawolWhatsAppText(_en, 'Guinea'),
        'Hi, I found you on Laawol. I want to send a package to Guinea.',
      );
      expect(laawolWhatsAppText(_en, ' '), 'Hi, I found you on Laawol.');
      expect(
        laawolWhatsAppText(_fr, 'Guinée'),
        'Bonjour, je vous ai trouvé sur Laawol. Je veux envoyer un colis en '
        'Guinée.',
      );
      expect(
        laawolWhatsAppText(_fr, ''),
        'Bonjour, je vous ai trouvé sur Laawol.',
      );
      expect(
        laawolWhatsAppText(_fr, 'Sénégal'),
        'Bonjour, je vous ai trouvé sur Laawol. Je veux envoyer un colis au '
        'Sénégal.',
      );
      expect(frenchToCountry('États-Unis'), 'aux États-Unis');
    });

    test('Call free needs Android 8 (API 26); iPhone always can', () async {
      expect(LaawolCallSupport.sdkCanCall(24), isFalse);
      expect(LaawolCallSupport.sdkCanCall(25), isFalse);
      expect(LaawolCallSupport.sdkCanCall(26), isTrue);
      await LaawolCallSupport.load(platform: TargetPlatform.iOS);
      expect(LaawolCallSupport.deviceCanCall, isTrue);
      LaawolCallSupport.deviceCanCall = true;
    });

    // 1.0.53 build 92 review: Wi-Fi tablets may have no Android call system
    // (ConnectionService). The manifest no longer requires a SIM phone, so
    // those tablets install the app; Call free must stay hidden there.
    test('Android: Call free needs 8+ and the call system', () async {
      TestWidgetsFlutterBinding.ensureInitialized();
      const channel = MethodChannel('com.laawoldigital.app/device');
      final messenger =
          TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
      Future<bool> canCall(int? sdk, bool? callService) async {
        messenger.setMockMethodCallHandler(channel, (call) async {
          if (call.method == 'sdkInt') return sdk;
          if (call.method == 'hasCallService') return callService;
          return null;
        });
        await LaawolCallSupport.load(
          platform: TargetPlatform.android,
          channel: channel,
        );
        return LaawolCallSupport.deviceCanCall;
      }

      expect(await canCall(30, true), isTrue);
      expect(await canCall(30, false), isFalse, reason: 'Wi-Fi tablet');
      expect(await canCall(30, null), isFalse, reason: 'bridge said nothing');
      expect(await canCall(25, true), isFalse, reason: 'Android 7');
      expect(await canCall(null, true), isFalse);
      messenger.setMockMethodCallHandler(channel, null);
      LaawolCallSupport.deviceCanCall = true;
    });

    test('the WhatsApp link carries the words; never without +E.164', () {
      final uri = laawolWhatsAppUri(_e164, 'Hi, I found you on Laawol.')!;
      expect(uri.host, 'wa.me');
      expect(uri.path, '/12125550142');
      expect(uri.queryParameters['text'], 'Hi, I found you on Laawol.');
      expect(laawolWhatsAppUri('2125550142', 'Hi'), isNull);
      expect(laawolWhatsAppUri('', 'Hi'), isNull);
    });

    test('mm:ss, masked number, minutes and the one-minute warning', () {
      expect(laawolCallClock(0), '0:00');
      expect(laawolCallClock(7), '0:07');
      expect(laawolCallClock(205), '3:25');
      expect(laawolCallClock(-3), '0:00');
      expect(laawolMaskedPhone(_customerPhone), '••99');
      expect(laawolMaskedPhone('5'), '');
      expect(laawolCallMinutes(0), 0);
      expect(laawolCallMinutes(1), 1);
      expect(laawolCallMinutes(190), 4);
      expect(laawolCallMinutes(240), 4);
      expect(laawolOneMinuteLeft(59, 120), isFalse);
      expect(laawolOneMinuteLeft(60, 120), isTrue);
      expect(laawolOneMinuteLeft(10, 60), isFalse);
    });

    test('refusal codes from the callables', () {
      expect(
        laawolCallErrorCode('resource-exhausted', {
          'reason': 'minutes_used',
        }, ''),
        LaawolCallError.minutesUsed,
      );
      expect(
        laawolCallErrorCode('failed-precondition', null, 'calls_off'),
        LaawolCallError.callsOff,
      );
      expect(
        laawolCallErrorCode('unauthenticated', null, ''),
        LaawolCallError.unauthenticated,
      );
      expect(
        laawolCallErrorCode('not-found', null, ''),
        LaawolCallError.notFound,
      );
      expect(
        laawolCallErrorCode('internal', null, ''),
        LaawolCallError.unknown,
      );
      expect(
        laawolCallErrorText(_en, LaawolCallError.minutesUsed),
        "You used today's free minutes. Send a WhatsApp or call tomorrow.",
      );
      expect(
        laawolCallErrorText(_fr, LaawolCallError.unknown),
        "L'appel n'a pas pu se connecter",
      );
    });

    test('what the end of a call means', () {
      LaawolCallEnd end(String s, {bool c = false, bool r = false}) =>
          laawolCallEnd(serverStatus: s, sawConnected: c, sawRinging: r);
      expect(end('answered'), LaawolCallEnd.answered);
      expect(end('missed', c: true), LaawolCallEnd.missed);
      expect(end('ringing', r: true), LaawolCallEnd.missed);
      expect(end('ringing', c: true), LaawolCallEnd.answered);
      expect(end('starting'), LaawolCallEnd.failed);
      expect(end('', r: true), LaawolCallEnd.missed);
      expect(end('', c: true), LaawolCallEnd.answered);
    });

    test('initials and the voice path', () {
      expect(laawolInitials('Keren Shipping'), 'KS');
      expect(laawolInitials('Nensona'), 'NE');
      expect(laawolInitials(''), '');
      expect(laawolVoicePath('c1', 'm4a'), 'laawolCalls/c1/voice.m4a');
    });

    test('callsEnabled on the three payloads; absent = off', () {
      expect(
        RequestOptions.fromResponse({'callsEnabled': true}).callsEnabled,
        isTrue,
      );
      expect(RequestOptions.fromResponse({}).callsEnabled, isFalse);
      expect(
        ToUsAnswer.fromResponse({
          'direction': toUsDirection,
          'callsEnabled': true,
        }).callsEnabled,
        isTrue,
      );
      expect(
        ToUsAnswer.fromResponse({'direction': toUsDirection}).callsEnabled,
        isFalse,
      );
      final on = PackageAsk.fromMap({'id': 'a', 'callsEnabled': true});
      expect(on.callsEnabled, isTrue);
      expect(on.callsOn, isTrue);
      final guest = PackageAsk.fromMap({'id': 'a', 'callsOn': true});
      expect(guest.callsEnabled, isFalse);
      expect(guest.callsOn, isTrue);
      expect(PackageAsk.fromMap({'id': 'a'}).callsOn, isFalse);
    });

    test('answers of the callables', () {
      final start = LaawolCallStart.fromResponse({
        'callId': 'c1',
        'token': 'jwt',
        'identity': 'c_u1',
        'maxSeconds': 600,
      });
      expect(start.valid, isTrue);
      expect(start.maxSeconds, 600);
      expect(LaawolCallStart.fromResponse({}).valid, isFalse);
      expect(
        LaawolCallState.fromResponse({'status': 'missed'}).settled,
        isTrue,
      );
      expect(
        LaawolCallState.fromResponse({'status': 'ringing'}).settled,
        isFalse,
      );
      final page = LaawolCallsPage.fromResponse({
        'calls': [
          {'callId': 'c1', 'status': 'answered', 'seconds': 70},
          {'status': 'missed'},
        ],
        'nextCursor': 'cur',
      });
      expect(page.calls.single.callId, 'c1');
      expect(page.nextCursor, 'cur');
    });

    test('a call push opens Calls on that call', () {
      final route = routeForNotificationData({
        'type': 'laawol_call',
        'businessId': 'b1',
        'callId': 'c9',
      }, audience: NotificationAudience.business);
      expect(route?.name, '/business-calls');
      expect((route?.arguments as BusinessCallsArguments).callId, 'c9');
    });
  });

  // -------------------------------------------------------------------------
  group('price card and chosen card', () {
    final server = DateTime.utc(2026, 11, 2, 16);
    final nowMs = server.millisecondsSinceEpoch;

    PackageAsk ask({
      bool calls = false,
      bool? phones = true,
      bool chosen = false,
    }) => PackageAsk.fromMap({
      'id': 'ask1',
      'token': 'ask_tok',
      'status': chosen ? 'chosen' : 'open',
      'callsEnabled': calls,
      'phonesForAccount': ?phones,
      'destination': {'id': 'guinea', 'name': 'Guinea'},
      'handoff': 'bring_in',
      'pieces': [
        {'id': 'p1', 'kind': 'other', 'description': 'TV'},
      ],
      'count': 2,
      'now': nowMs,
      'endsAt': nowMs + 6 * 3600 * 1000,
      'answerBy': nowMs + 3600 * 1000,
      'canChoose': !chosen,
      'canCancel': !chosen,
      if (chosen)
        'chosen': {
          'requestId': 'r-a',
          'businessId': 'a',
          'businessName': 'Business a',
          'businessPhone': _phone,
          'businessPhoneE164': _e164,
          'token': 'child_tok',
          'code': 'R-A1',
          'totalCents': 20000,
        },
      'offers': [
        {
          'requestId': 'r-a',
          'businessId': 'a',
          'businessName': 'Business a',
          'state': chosen ? 'chosen' : 'priced',
          'totalCents': 20000,
          'version': 1,
          'choosable': !chosen,
          if (phones == true) 'businessPhone': _phone,
          if (phones == true) 'businessPhoneE164': _e164,
          'when': {
            'locations': [
              {'id': 'l1', 'label': 'Shop', 'address': '1 Main St'},
            ],
          },
        },
      ],
    }, deviceNow: server);

    Widget screen(FakePackageRequests fake) =>
        PackageAskScreen(token: 'ask_tok', service: fake, clock: () => server);

    testWidgets('calls on: one Call free in the app, Other ways closed', (
      tester,
    ) async {
      final api = FakeLaawolCallsApi();
      final opened = <Uri>[];
      final fake = FakePackageRequests()..askByToken = ask(calls: true);
      await _pumpApp(tester, screen(fake), api: api, opened: opened);
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('laawol-call:r-a')), findsOneWidget);
      expect(find.text('Call free in the app'), findsOneWidget);
      expect(find.text('You pay nothing.'), findsOneWidget);
      expect(find.text('Other ways'), findsOneWidget);
      // Other ways starts closed: no WhatsApp, no number, no cost line.
      expect(find.byKey(const Key('laawol-other-ways:r-a')), findsOneWidget);
      expect(find.byKey(const Key('laawol-reveal:r-a')), findsNothing);
      expect(find.byKey(const Key('laawol-whatsapp:r-a')), findsNothing);
      expect(find.text('Calls from outside the US cost money.'), findsNothing);
      // Today's line is replaced, and the number stays hidden until asked.
      expect(find.byKey(const Key('business-call:r-a')), findsNothing);
      expect(find.text(_phone), findsNothing);
      // The old long lines are gone.
      expect(find.textContaining('I found you on Laawol'), findsNothing);
      expect(find.textContaining('Through Laawol'), findsNothing);
      expect(find.text('Their number'), findsNothing);

      await _tap(tester, 'laawol-other-ways:r-a');
      expect(find.text(_phone), findsOneWidget);
      await _tap(tester, 'laawol-whatsapp:r-a');
      expect(
        opened.single.queryParameters['text'],
        'Hi, I found you on Laawol. I want to send a package to Guinea.',
      );
      expect(api.taps.map((t) => t['kind']), ['number', 'whatsapp']);
      expect(api.taps.last, {
        'businessId': 'a',
        'kind': 'whatsapp',
        'source': 'offer',
        'askToken': 'ask_tok',
        'countryId': '',
      });

      // Call free opens the calling screen for this company.
      await _tap(tester, 'laawol-call:r-a');
      await tester.pump();
      expect(find.byKey(const Key('laawol-call-screen')), findsOneWidget);
      expect(api.starts.single, {
        'businessId': 'a',
        'source': 'offer',
        'askToken': 'ask_tok',
        'countryId': '',
      });
      // Calling is not choosing.
      expect(fake.of('confirmPackageEstimate'), isEmpty);
      expect(tester.takeException(), isNull);
      await _unmount(tester);
    });

    testWidgets('calls off: today\'s number, Call and WhatsApp, unchanged', (
      tester,
    ) async {
      final fake = FakePackageRequests()..askByToken = ask();
      await _pumpApp(tester, screen(fake));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('laawol-call:r-a')), findsNothing);
      expect(find.byKey(const Key('business-call:r-a')), findsOneWidget);
      expect(find.text(_phone), findsOneWidget);
    });

    testWidgets('a guest reads "Sign in to call" while the switch is on', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..askByToken = PackageAsk.fromMap({
          ...{
            'id': 'ask1',
            'status': 'open',
            'callsOn': true,
            'phonesForAccount': false,
            'destination': {'id': 'guinea', 'name': 'Guinea'},
            'now': nowMs,
            'endsAt': nowMs + 3600 * 1000,
            'canChoose': true,
            'offers': [
              {
                'requestId': 'r-a',
                'businessId': 'a',
                'businessName': 'Business a',
                'state': 'priced',
                'totalCents': 20000,
                'version': 1,
                'choosable': true,
              },
            ],
          },
        }, deviceNow: server);
      await _pumpApp(tester, screen(fake), lang: 'fr', width: 320);
      await tester.pumpAndSettle();
      expect(find.text('Connectez-vous pour appeler'), findsOneWidget);
      expect(find.byKey(const Key('laawol-call:r-a')), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('the chosen company in French, narrow phone', (tester) async {
      final fake = FakePackageRequests()
        ..askByToken = ask(calls: true, chosen: true);
      await _pumpApp(tester, screen(fake), lang: 'fr', width: 320);
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('laawol-call:chosen')), findsOneWidget);
      expect(find.text("Appel gratuit dans l'app"), findsWidgets);
      expect(find.text('Vous ne payez rien.'), findsWidgets);
      expect(find.text('Autres moyens'), findsWidgets);
      await _tap(tester, 'laawol-other-ways:chosen');
      expect(find.byKey(const Key('laawol-whatsapp:chosen')), findsOneWidget);
      expect(find.text("Hors des États-Unis, l'appel est payant."), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  // -------------------------------------------------------------------------
  group('compare row and Other ways', () {
    RequestOption option() => RequestOption.fromMap({
      'businessId': 'nensona',
      'businessName': 'Nensona',
      'businessPhone': _phone,
      'businessPhoneE164': _e164,
      'country': {'id': 'guinea', 'name': 'Guinea'},
      'bringIn': {
        'available': true,
        'locations': [
          {'id': 'l1', 'label': 'Shop', 'address': '1 Main St'},
        ],
      },
    });

    Widget card(
      ValueNotifier<bool> ticked, {
      bool calls = true,
      String lang = 'en',
    }) => Scaffold(
      body: ValueListenableBuilder<bool>(
        valueListenable: ticked,
        builder: (_, value, _) => RequestComparisonCard(
          row: ComparisonRow(
            option: option(),
            basket: const BasketResult(
              pieces: [],
              pricedCents: 4000,
              unpricedCount: 0,
              allPriced: true,
              totalCents: 4000,
              weighsAtCounter: false,
              errors: [],
            ),
            mode: 'sea',
          ),
          selected: value,
          tickBox: true,
          locale: lang,
          showPhone: true,
          calls: LaawolCallSetup(
            enabled: calls,
            source: LaawolCallSource.compare,
            countryName: lang == 'fr' ? 'Guinée' : 'Guinea',
            countryId: 'guinea',
          ),
          onTap: () => ticked.value = !ticked.value,
        ),
      ),
    );

    for (final lang in ['en', 'fr']) {
      testWidgets('[$lang] Call free + Other ways - no tap ticks the row', (
        tester,
      ) async {
        final l10n = lang == 'fr' ? _fr : _en;
        final api = FakeLaawolCallsApi();
        final opened = <Uri>[];
        final ticked = ValueNotifier(false);
        await _pumpApp(
          tester,
          card(ticked, lang: lang),
          lang: lang,
          width: 320,
          api: api,
          opened: opened,
        );
        expect(find.text(l10n.lwcCallFree), findsOneWidget);
        expect(find.text(l10n.lwcOtherWays), findsOneWidget);
        // A row has no sub-line under the button.
        expect(find.text(l10n.lwcYouPayNothing), findsNothing);
        // Closed by default: no WhatsApp, number or cost line.
        expect(find.byKey(const Key('laawol-reveal:nensona')), findsNothing);
        expect(find.byKey(const Key('laawol-whatsapp:nensona')), findsNothing);
        expect(find.text(_phone), findsNothing);
        expect(find.text(l10n.lwcOutsideUsCost), findsNothing);

        // Other ways: WhatsApp, the number with Dial, one short line.
        await _tap(tester, 'laawol-other-ways:nensona');
        expect(find.byKey(const Key('laawol-reveal:nensona')), findsOneWidget);
        expect(find.byKey(const Key('laawol-whatsapp:nensona')), findsOneWidget);
        expect(find.text(_phone), findsOneWidget);
        expect(find.text(l10n.lwcOutsideUsCost), findsOneWidget);
        // Not "Say: I found you on Laawol" any more.
        expect(find.textContaining('Laawol'), findsNothing);
        await _tap(tester, 'laawol-dial:nensona');
        await _tap(tester, 'laawol-whatsapp:nensona');
        expect(opened.first.toString(), 'tel:$_e164');
        expect(
          opened.last.queryParameters['text'],
          laawolWhatsAppText(l10n, lang == 'fr' ? 'Guinée' : 'Guinea'),
        );
        expect(api.taps.map((t) => t['kind']), ['number', 'tel', 'whatsapp']);
        expect(api.taps.every((t) => t['source'] == 'compare'), isTrue);
        // Before any request: the row's country picks the company's number
        // (docs/LAAWOL_CALLS.md "One number per country").
        expect(api.taps.every((t) => t['countryId'] == 'guinea'), isTrue);

        // None of them ticked the row.
        expect(ticked.value, isFalse);
        // Tapping Other ways again closes it.
        await _tap(tester, 'laawol-other-ways:nensona');
        expect(find.byKey(const Key('laawol-reveal:nensona')), findsNothing);
        expect(ticked.value, isFalse);
        expect(tester.takeException(), isNull);
      });
    }

    // 12/30 tester: "Appel gratuit dans l'app" did not fit a compare row at
    // 375 px. The row's label shrinks to stay whole on one line, never "…".
    for (final lang in ['en', 'fr']) {
      testWidgets('[$lang] the row\'s call label is whole on one line at 375', (
        tester,
      ) async {
        final l10n = lang == 'fr' ? _fr : _en;
        await _pumpApp(
          tester,
          card(ValueNotifier(false), lang: lang),
          lang: lang,
          width: 375,
        );
        final label = find.text(l10n.lwcCallFree);
        expect(label, findsOneWidget);
        final paragraph = tester.renderObject<RenderParagraph>(label);
        expect(paragraph.didExceedMaxLines, isFalse);
        final fitted = find.ancestor(of: label, matching: find.byType(FittedBox));
        expect(fitted, findsOneWidget);
        final button = tester.getRect(
          find.byKey(const Key('laawol-call:nensona')),
        );
        final shown = tester.getRect(fitted);
        expect(shown.right, lessThanOrEqualTo(button.right));
        expect(shown.left, greaterThanOrEqualTo(button.left));
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('calls off: today\'s compact line', (tester) async {
      final ticked = ValueNotifier(false);
      await _pumpApp(tester, card(ticked, calls: false));
      expect(find.byKey(const Key('laawol-row:nensona')), findsNothing);
      expect(find.byKey(const Key('business-call:nensona')), findsOneWidget);
    });

    testWidgets('the server says calls_off at the tap: back to today\'s line', (
      tester,
    ) async {
      final api = FakeLaawolCallsApi(
        startError: const LaawolCallFailure(LaawolCallError.callsOff),
      );
      final ticked = ValueNotifier(false);
      await _pumpApp(tester, card(ticked), api: api);
      await _tap(tester, 'laawol-call:nensona');
      await tester.pumpAndSettle();
      // The compare row's Call free asks for the row's country's number.
      expect(api.starts.single['countryId'], 'guinea');
      expect(find.byKey(const Key('laawol-call-screen')), findsNothing);
      expect(find.byKey(const Key('laawol-row:nensona')), findsNothing);
      expect(find.byKey(const Key('business-call:nensona')), findsOneWidget);
      expect(ticked.value, isFalse);
    });
  });

  // -------------------------------------------------------------------------
  group('calling screen', () {
    late DateTime now;

    Future<void> advance(WidgetTester tester, Duration d) async {
      now = now.add(d);
      await tester.pump(d);
    }

    Widget callScreen(
      FakeLaawolCallsApi api,
      FakeLaawolCallEngine engine, {
      FakeCallRecorder? recorder,
    }) => LaawolCallScreen(
      target: LaawolCallTarget(
        businessId: 'nensona',
        businessName: 'Nensona',
        source: LaawolCallSource.offer,
        askToken: 'ask_tok',
        whatsApp: laawolWhatsAppUri(_e164, 'Hi'),
        customerPhone: _customerPhone,
      ),
      api: api,
      engineFactory: () => engine,
      recorderFactory: () => recorder ?? FakeCallRecorder(),
      readRecording: (_) async => throw UnimplementedError(),
      openLink: (_) async => true,
      clock: () => now,
    );

    setUp(() => now = DateTime.utc(2026, 12, 29, 15));

    for (final lang in ['en', 'fr']) {
      testWidgets('[$lang] connecting, ringing, timer, then Call ended', (
        tester,
      ) async {
        final l10n = lang == 'fr' ? _fr : _en;
        final api = FakeLaawolCallsApi(
          states: [const LaawolCallState(status: 'answered', seconds: 205)],
        );
        final engine = FakeLaawolCallEngine();
        await _pumpApp(tester, callScreen(api, engine), lang: lang, width: 320);
        expect(find.text(l10n.lwcConnecting), findsOneWidget);
        expect(find.text(l10n.lwcFreeCallBadge), findsOneWidget);
        expect(find.text(l10n.lwcFooter), findsOneWidget);
        expect(find.text(l10n.lwcMute), findsOneWidget);
        expect(find.text(l10n.lwcSpeaker), findsOneWidget);
        expect(find.text(l10n.lwcEndCall), findsOneWidget);
        expect(engine.connects.single, {
          'token': 'token-1',
          'callId': 'call-1',
        });

        engine.emit(LaawolCallEngineEvent.ringing);
        await tester.pump();
        await tester.pump();
        expect(find.text(l10n.lwcRinging), findsOneWidget);

        engine.emit(LaawolCallEngineEvent.connected);
        await tester.pump();
        await tester.pump();
        expect(find.text('0:00'), findsOneWidget);
        await advance(tester, const Duration(seconds: 1));
        await advance(tester, const Duration(seconds: 1));
        expect(find.text('0:02'), findsOneWidget);

        await _tap(tester, 'laawol-call-mute');
        await _tap(tester, 'laawol-call-speaker');
        expect(engine.muted, [true]);
        expect(engine.speaker, [true]);

        await _tap(tester, 'laawol-call-end');
        expect(engine.hangUps, 1);
        await advance(tester, const Duration(seconds: 1));
        await tester.pump();
        expect(find.text(l10n.lwcCallEndedTime('3:25')), findsOneWidget);
        expect(api.gets, ['call-1']);
        expect(tester.takeException(), isNull);
        await _unmount(tester);
      });
    }

    testWidgets('"1 minute left" a minute before the limit', (tester) async {
      final api = FakeLaawolCallsApi(maxSeconds: 120);
      final engine = FakeLaawolCallEngine();
      await _pumpApp(tester, callScreen(api, engine));
      engine.emit(LaawolCallEngineEvent.connected);
      await tester.pump();
      await tester.pump();
      expect(find.byKey(const Key('laawol-call-one-minute')), findsNothing);
      for (var i = 0; i < 60; i++) {
        await advance(tester, const Duration(seconds: 1));
      }
      expect(find.text('1 minute left'), findsOneWidget);
      await _unmount(tester);
    });

    testWidgets('no answer: call you back, voice message, WhatsApp, again', (
      tester,
    ) async {
      final api = FakeLaawolCallsApi(
        states: [const LaawolCallState(status: 'missed')],
      );
      final engine = FakeLaawolCallEngine();
      final recorder = FakeCallRecorder();
      await _pumpApp(
        tester,
        LaawolCallScreen(
          target: LaawolCallTarget(
            businessId: 'nensona',
            businessName: 'Nensona',
            source: LaawolCallSource.compare,
            whatsApp: laawolWhatsAppUri(_e164, 'Hi'),
            customerPhone: _customerPhone,
          ),
          api: api,
          engineFactory: () => engine,
          recorderFactory: () => recorder,
          readRecording: (_) async => throw StateError('no file'),
          openLink: (_) async => true,
          clock: () => now,
        ),
      );
      engine.emit(LaawolCallEngineEvent.ringing);
      await tester.pump();
      await tester.pump();
      engine.emit(LaawolCallEngineEvent.ended);
      await advance(tester, const Duration(seconds: 1));
      await tester.pump();
      expect(find.text('Nensona did not answer'), findsOneWidget);
      expect(find.text('They will call you back'), findsOneWidget);
      expect(
        find.text('We sent them your name and number: ••99'),
        findsOneWidget,
      );
      expect(find.text('Leave a voice message'), findsOneWidget);
      expect(find.text('Send a WhatsApp'), findsOneWidget);
      expect(find.text('Call again'), findsOneWidget);

      await _tap(tester, 'laawol-call-whatsapp');
      expect(api.taps.single['kind'], 'whatsapp');

      await _tap(tester, 'laawol-call-voice');
      expect(recorder.starts, 1);
      expect(find.byKey(const Key('laawol-call-recording')), findsOneWidget);
      await advance(tester, const Duration(seconds: 2));
      // Reading the file fails: nothing is attached, the error is said.
      await _tap(tester, 'laawol-voice-send');
      await tester.pump();
      expect(api.attached, isEmpty);
      expect(find.text(_en.prqErrGeneric), findsOneWidget);
      ScaffoldMessenger.of(
        tester.element(find.byKey(const Key('laawol-call-screen'))),
      ).clearSnackBars();
      await tester.pump(const Duration(seconds: 1));

      await _tap(tester, 'laawol-call-again');
      await tester.pump();
      expect(api.starts.length, 2);
      expect(find.text('Connecting…'), findsOneWidget);
      await _unmount(tester);
    });

    testWidgets('a voice message is uploaded and attached to the call', (
      tester,
    ) async {
      final api = FakeLaawolCallsApi(
        states: [const LaawolCallState(status: 'missed')],
      );
      final engine = FakeLaawolCallEngine();
      await _pumpApp(
        tester,
        LaawolCallScreen(
          target: const LaawolCallTarget(
            businessId: 'nensona',
            businessName: 'Nensona',
            source: LaawolCallSource.offer,
          ),
          api: api,
          engineFactory: () => engine,
          recorderFactory: FakeCallRecorder.new,
          readRecording: (_) async => Uint8ListFake.bytes,
          openLink: (_) async => true,
          clock: () => now,
        ),
        lang: 'fr',
      );
      engine.emit(LaawolCallEngineEvent.ringing);
      await tester.pump();
      await tester.pump();
      engine.emit(LaawolCallEngineEvent.ended);
      await advance(tester, const Duration(seconds: 1));
      await tester.pump();
      expect(find.text("Nensona n'a pas répondu"), findsOneWidget);
      // No WhatsApp number: no WhatsApp button.
      expect(find.byKey(const Key('laawol-call-whatsapp')), findsNothing);
      await _tap(tester, 'laawol-call-voice');
      await advance(tester, const Duration(seconds: 3));
      await _tap(tester, 'laawol-voice-send');
      await tester.pump();
      expect(api.uploads, ['laawolCalls/call-1/voice.m4a']);
      expect(api.attached.single, {
        'callId': 'call-1',
        'storagePath': 'laawolCalls/call-1/voice.m4a',
      });
      expect(find.text('Message vocal envoyé'), findsOneWidget);
      await _unmount(tester);
    });

    testWidgets('microphone refused: no call, a WhatsApp button', (
      tester,
    ) async {
      final api = FakeLaawolCallsApi();
      final engine = FakeLaawolCallEngine();
      await _pumpApp(
        tester,
        callScreen(api, engine, recorder: FakeCallRecorder(allowed: false)),
        lang: 'fr',
        width: 320,
      );
      expect(find.text('Autorisez le micro pour appeler'), findsOneWidget);
      expect(find.text('Envoyer un WhatsApp'), findsOneWidget);
      expect(api.starts, isEmpty);
      expect(engine.connects, isEmpty);
      expect(tester.takeException(), isNull);
      await _unmount(tester);
    });

    testWidgets("today's free minutes are used", (tester) async {
      final api = FakeLaawolCallsApi(
        startError: const LaawolCallFailure(LaawolCallError.minutesUsed),
      );
      final engine = FakeLaawolCallEngine();
      await _pumpApp(tester, callScreen(api, engine));
      expect(
        find.text(
          "You used today's free minutes. Send a WhatsApp or call tomorrow.",
        ),
        findsOneWidget,
      );
      expect(engine.connects, isEmpty);
      await _unmount(tester);
    });

    testWidgets('could not connect, then Try again', (tester) async {
      final api = FakeLaawolCallsApi();
      final engine = FakeLaawolCallEngine(connectError: StateError('sdk'));
      await _pumpApp(tester, callScreen(api, engine));
      expect(find.text('The call could not connect'), findsOneWidget);
      expect(find.text('Try again'), findsOneWidget);
      engine.connectError = null;
      await _tap(tester, 'laawol-call-retry');
      await tester.pump();
      expect(api.starts.length, 2);
      expect(find.text('Connecting…'), findsOneWidget);
      await _unmount(tester);
    });

    testWidgets('Connecting… never spins forever', (tester) async {
      final api = FakeLaawolCallsApi();
      final engine = FakeLaawolCallEngine();
      await _pumpApp(tester, callScreen(api, engine));
      expect(find.text('Connecting…'), findsOneWidget);
      await advance(tester, const Duration(seconds: 46));
      for (var i = 0; i < 4; i++) {
        await advance(tester, const Duration(seconds: 1));
      }
      // The server never saw it ring: it did not connect.
      expect(find.text('The call could not connect'), findsOneWidget);
      expect(engine.hangUps, 1);
      await _unmount(tester);
    });
  });

  // -------------------------------------------------------------------------
  group('business Calls', () {
    final rows = LaawolCallsPage.fromResponse({
      'calls': [
        {
          'callId': 'c1',
          'customerName': 'Fatou Diallo',
          'customerPhone': _customerPhone,
          'customerPhoneE164': '+12125550199',
          'customerCountry': 'Guinea',
          'status': 'answered',
          'seconds': 190,
          'createdAt': DateTime.utc(
            2026,
            12,
            30,
            20,
            22,
          ).millisecondsSinceEpoch,
        },
        {
          'callId': 'c2',
          'customerName': 'Mamadou Bah',
          'customerPhone': '+1 212 555 0188',
          'customerPhoneE164': '+12125550188',
          'customerCountry': 'Senegal',
          'status': 'missed',
          'seconds': 0,
          'createdAt': DateTime.utc(2026, 12, 30, 21).millisecondsSinceEpoch,
          'voiceMessageUrl': 'https://example.test/voice.m4a',
        },
        {'callId': 'c3', 'customerName': 'Never rang', 'status': 'starting'},
      ],
    });

    for (final lang in ['en', 'fr']) {
      testWidgets('[$lang] answered and missed rows', (tester) async {
        final l10n = lang == 'fr' ? _fr : _en;
        final api = FakeLaawolCallsApi(pages: [rows]);
        final opened = <Uri>[];
        await _pumpApp(
          tester,
          BusinessCallsScreen(businessId: 'b1', api: api),
          lang: lang,
          width: 320,
          opened: opened,
        );
        await tester.pump();
        expect(find.text(l10n.lwcCallsTitle), findsOneWidget);
        expect(find.text('Fatou Diallo'), findsOneWidget);
        expect(find.text('Mamadou Bah'), findsOneWidget);
        expect(find.text('Never rang'), findsNothing);
        expect(find.text(l10n.lwcMinutes(4)), findsOneWidget);
        expect(find.text(l10n.lwcMissed), findsOneWidget);
        expect(find.text(l10n.lwcFoundYou), findsNWidgets(2));
        expect(find.text('(212) 555-0199 · Guinea'), findsOneWidget);
        final when = lang == 'fr'
            ? '30 déc. 2026 · 15:22'
            : 'Dec 30, 2026 · 3:22 PM';
        expect(
          find.byWidgetPredicate(
            (w) =>
                w is Text &&
                (w.data ?? '').replaceAll(RegExp('[\u202f\u00a0]'), ' ') ==
                    when,
          ),
          findsOneWidget,
        );
        expect(find.text(l10n.lwcVoiceMessage), findsOneWidget);
        expect(find.byKey(const Key('call-voice:c2')), findsOneWidget);
        await _tap(tester, 'call-back:c2');
        await _tap(tester, 'call-whatsapp:c1');
        expect(opened.map((u) => '$u'), [
          'tel:+12125550188',
          'https://wa.me/12125550199',
        ]);
        expect(tester.takeException(), isNull);
      });
    }

    testWidgets('no calls yet', (tester) async {
      await _pumpApp(
        tester,
        BusinessCallsScreen(businessId: 'b1', api: FakeLaawolCallsApi()),
        lang: 'fr',
      );
      await tester.pump();
      expect(
        find.text(
          "Pas encore d'appels. Les clients peuvent vous appeler gratuitement "
          'par Laawol.',
        ),
        findsOneWidget,
      );
    });
  });

  // Owner's phone 12/30: the call showed the tab bar under it.
  testWidgets('the call opens over the whole app, not inside a tab', (
    tester,
  ) async {
    final engine = FakeLaawolCallEngine();
    await _pumpApp(
      tester,
      Scaffold(
        bottomNavigationBar: const Text('TAB BAR'),
        body: Navigator(
          key: const Key('tab-nav'),
          onGenerateRoute: (_) => MaterialPageRoute<void>(
            builder: (context) => TextButton(
              onPressed: () => openLaawolCall(
                context,
                LaawolCallTarget(
                  businessId: 'nensona',
                  businessName: 'Nensona',
                  source: LaawolCallSource.offer,
                  askToken: 'ask_tok',
                  whatsApp: laawolWhatsAppUri(_e164, 'Hi'),
                  customerPhone: _customerPhone,
                ),
              ),
              child: const Text('open'),
            ),
          ),
        ),
      ),
      engine: engine,
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle(const Duration(milliseconds: 100));
    expect(find.byType(LaawolCallScreen), findsOneWidget);
    expect(
      find.ancestor(
        of: find.byType(LaawolCallScreen),
        matching: find.byKey(const Key('tab-nav')),
      ),
      findsNothing,
    );
    await _unmount(tester);
  });
}

/// A few bytes standing for a recording.
abstract final class Uint8ListFake {
  static final bytes = Uint8List.fromList([1, 2, 3]);
}
