import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/laawol_call_screen.dart';
import 'package:my_flutter_app/services/laawol_calls.dart';
import 'package:my_flutter_app/services/laawol_handles.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/handled_countdown.dart';

import 'fixtures/fake_laawol_calls.dart';

/// "Call Laawol" on a request Laawol handles is the same free call in the
/// app as calling a company (docs/LAAWOL_HANDLES.md §16); `tel:` is only the
/// fallback.

const _token = 'ask_tok_0123456789abcdef';
final _deadline = DateTime.utc(2027, 1, 6, 15);
final _now = DateTime.utc(2027, 1, 4, 15);
final _view = HandledAskView(
  code: 'L-ABC234',
  deadline: _deadline,
  callPhoneE164: '+13475550100',
);

Future<List<Uri>> _pump(
  WidgetTester tester, {
  required FakeLaawolCallsApi api,
  bool callsEnabled = true,
  bool canCall = true,
  String lang = 'en',
}) async {
  final opened = <Uri>[];
  tester.view.physicalSize = const Size(360, 1600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    LaawolCallsScope(
      api: api,
      engineFactory: FakeLaawolCallEngine.new,
      recorderFactory: FakeCallRecorder.new,
      readRecording: (_) async => throw UnimplementedError(),
      openLink: (_) async => true,
      customerPhone: '+224620000111',
      child: MaterialApp(
        theme: AppTheme.light,
        locale: Locale(lang),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: Scaffold(
          body: SingleChildScrollView(
            child: HandledWaitingView(
              view: _view,
              clock: () => _now,
              askToken: _token,
              callsEnabled: callsEnabled,
              canCall: canCall,
              openLink: (uri) async {
                opened.add(uri);
                return true;
              },
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pump();
  return opened;
}

void main() {
  test('laawolLinePayload / laawolLineCallShows', () {
    expect(laawolLinePayload(' tok '), {'target': 'laawol', 'askToken': 'tok'});
    bool shows({
      bool calls = true,
      bool device = true,
      String token = 'tok',
      String phone = '+13475550100',
    }) => laawolLineCallShows(
      callsEnabled: calls,
      deviceCanCall: device,
      askToken: token,
      callPhoneE164: phone,
    );
    expect(shows(), isTrue);
    expect(shows(calls: false), isFalse);
    expect(shows(device: false), isFalse);
    expect(shows(token: ' '), isFalse);
    expect(shows(phone: ''), isFalse);
    expect(shows(phone: '12345'), isFalse);
  });

  test('the Laawol target', () {
    const target = LaawolCallTarget.toLaawol(askToken: _token);
    expect(target.toLaawol, isTrue);
    expect(target.toCustomer, isFalse);
    expect(target.businessName, 'Laawol');
    expect(target.businessId, '');
    const company = LaawolCallTarget(
      businessId: 'b1',
      businessName: 'Keren',
      source: LaawolCallSource.offer,
    );
    expect(company.toLaawol, isFalse);
  });

  for (final lang in const ['en', 'fr']) {
    testWidgets('$lang: Call Laawol opens the free call about this request', (
      tester,
    ) async {
      final api = FakeLaawolCallsApi();
      final opened = await _pump(tester, api: api, lang: lang);
      expect(find.byKey(const Key('handled-call-laawol')), findsNothing);
      final button = find.byKey(const Key('handled-call-laawol-free'));
      expect(button, findsOneWidget);
      expect(
        find.descendant(
          of: button,
          matching: find.text(lang == 'fr' ? 'Appeler Laawol' : 'Call Laawol'),
        ),
        findsOneWidget,
      );
      await tester.tap(button);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 400));
      expect(find.byType(LaawolCallScreen), findsOneWidget);
      expect(find.text('Laawol'), findsWidgets);
      expect(api.laawolStarts, [_token]);
      expect(api.starts, isEmpty);
      expect(opened, isEmpty, reason: 'no tel: call abroad');
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox());
    });
  }

  testWidgets('calls_off from the server: back to the tel: link', (
    tester,
  ) async {
    final api = FakeLaawolCallsApi(
      startError: const LaawolCallFailure(LaawolCallError.callsOff),
    );
    final opened = await _pump(tester, api: api);
    await tester.tap(find.byKey(const Key('handled-call-laawol-free')));
    await tester.pumpAndSettle();
    expect(find.byType(LaawolCallScreen), findsNothing);
    expect(find.byKey(const Key('handled-call-laawol-free')), findsNothing);
    await tester.tap(find.byKey(const Key('handled-call-laawol')));
    await tester.pump();
    expect(opened.single.scheme, 'tel');
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('signed out, or a phone that cannot call: the tel: link', (
    tester,
  ) async {
    for (final (calls, device) in const [(false, true), (true, false)]) {
      final api = FakeLaawolCallsApi();
      await _pump(tester, api: api, callsEnabled: calls, canCall: device);
      expect(find.byKey(const Key('handled-call-laawol-free')), findsNothing);
      expect(find.byKey(const Key('handled-call-laawol')), findsOneWidget);
      expect(find.byKey(const Key('handled-whatsapp-laawol')), findsOneWidget);
      await tester.pumpWidget(const SizedBox());
    }
  });
}
