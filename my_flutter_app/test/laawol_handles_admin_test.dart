import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/laawol_handles_admin_screen.dart';
import 'package:my_flutter_app/screens/laawol_handles_detail_screen.dart';
import 'package:my_flutter_app/screens/laawol_handles_settings_screen.dart';
import 'package:my_flutter_app/services/laawol_handles_admin.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

/// "Laawol handles it" for super admins (docs/LAAWOL_HANDLES.md §4.8, §7).

const _row = {
  'askId': 'a1',
  'code': 'R-7KQ2',
  'tab': 'needs_call',
  'priority': 'both',
  'ready': true,
  'shipMode': 'sea',
  'destination': {'id': 'guinea', 'name': 'Guinea'},
  'customerName': 'Mariama Diallo',
  'customerPhoneE164': '+19175551234',
  'deadlineMs': 1799247600000,
  'result': {'businessName': 'Keren', 'totalCents': 20000, 'tag': 'both'},
  'companyCalls': [
    {
      'requestId': 'r-b',
      'businessName': 'Nensona',
      'businessPhoneE164': '+19146774969',
      'reason': 'no_price',
    },
  ],
};

const _detail = {
  'ask': {
    ..._row,
    'receiver': {'name': 'Fatou', 'phoneE164': '+224621234567'},
    'pieces': [
      {'id': 'p1', 'kind': 'other', 'description': 'TV'},
    ],
  },
  'companies': [
    {
      'requestId': 'r-a',
      'businessName': 'Keren',
      'businessPhoneE164': '+19145989154',
      'state': 'priced',
      'totalCents': 20000,
      'final': true,
      'bestPrice': {'answer': 'best', 'priceCents': 20000},
      'isResult': true,
    },
    {'requestId': 'r-b', 'businessName': 'Nensona', 'state': 'waiting'},
  ],
  'result': {
    'requestId': 'r-a',
    'tag': 'both',
    'why': {'code': 'cheapest', 'of': 2},
  },
};

class _Fake implements LaawolHandlesAdminApi {
  final calls = <String>[];
  HandledSettings stored = const HandledSettings();

  @override
  Future<List<HandledRow>> list() async => [HandledRow.fromMap(_row)];

  @override
  Future<HandledDetail> detail(String askId) async =>
      HandledDetail.fromResponse(_detail);

  @override
  Future<HandledReach?> send(String askId) async {
    calls.add('send:$askId');
    return const HandledReach(push: true);
  }

  @override
  Future<void> hold(String askId, bool hold) async => calls.add('hold:$hold');

  @override
  Future<void> agreed(String askId, String requestId) async =>
      calls.add('agreed:$requestId');

  @override
  Future<HandledSettings> settings() async => stored;

  @override
  Future<HandledSettings> saveSettings(HandledSettings settings) async {
    calls.add('settings');
    return stored = settings;
  }
}

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  double width = 360,
}) async {
  tester.view.physicalSize = Size(width, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: child,
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  test('rows, tabs and the settings limits', () {
    final row = HandledRow.fromMap(_row);
    expect(row.tab, HandledTab.needsCall);
    expect(row.resultCents, 20000);
    expect(row.companyCalls.single.businessName, 'Nensona');
    expect(rowsOfTab([row], HandledTab.sent), isEmpty);
    expect(HandledReach.fromMap(null), isNull);
    expect(const HandledReach().reached, isFalse);
    expect(const HandledSettings().valid, isTrue);
    expect(const HandledSettings(fastWindowHours: 25).valid, isFalse);
    expect(const HandledSettings(callPhoneE164: '917').valid, isFalse);
  });

  test('the actions and their payloads', () async {
    final sent = <Map<String, Object?>>[];
    final api = FirebaseLaawolHandlesAdminApi(
      caller: (name, payload) async {
        expect(name, 'requestMessages');
        sent.add(payload);
        return {'asks': <Object>[], 'told': {'sms': true}};
      },
      readConfig: () async => null,
    );
    await api.list();
    expect((await api.send('a1'))!.sms, isTrue);
    await api.hold('a1', true);
    await api.agreed('a1', 'r-a');
    expect(sent.map((p) => p['action']), [
      'adminHandledList',
      'adminHandledSend',
      'adminHandledHold',
      'adminHandledAgreed',
    ]);
    expect((await api.settings()).enabled, isFalse);
  });

  for (final locale in const [Locale('en'), Locale('fr')]) {
    testWidgets('list and calls, $locale', (tester) async {
      await _pump(
        tester,
        LaawolHandlesAdminScreen(api: _Fake()),
        locale: locale,
        width: 320,
      );
      // The first tab is Needs a call.
      expect(find.byKey(const Key('handled-row:a1')), findsOneWidget);
      expect(find.byKey(const Key('handled-call:r-b')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('detail: send, hold, agreed, $locale', (tester) async {
      final fake = _Fake();
      await _pump(
        tester,
        LaawolHandlesDetailScreen(askId: 'a1', api: fake),
        locale: locale,
        width: 320,
      );
      expect(find.byKey(const Key('handled-why')), findsOneWidget);
      expect(tester.takeException(), isNull);
      for (final key in ['handled-send', 'handled-hold']) {
        await tester.ensureVisible(find.byKey(Key(key)));
        await tester.tap(find.byKey(Key(key)));
        await tester.pumpAndSettle();
      }
      final agreed = find.byKey(const Key('handled-agreed:r-a'));
      await tester.ensureVisible(agreed);
      await tester.tap(agreed);
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('handled-agreed-confirm')));
      await tester.pumpAndSettle();
      expect(fake.calls, ['send:a1', 'hold:true', 'agreed:r-a']);
    });

    testWidgets('settings, $locale', (tester) async {
      final fake = _Fake();
      await _pump(
        tester,
        LaawolHandlesSettingsScreen(api: fake),
        locale: locale,
        width: 320,
      );
      await tester.tap(find.byKey(const Key('handled-set-enabled')));
      final save = find.byKey(const Key('handled-set-save'));
      await tester.ensureVisible(save);
      await tester.tap(save);
      await tester.pumpAndSettle();
      expect(fake.stored.enabled, isTrue);
      expect(fake.stored.autoSend, isFalse);
      expect(tester.takeException(), isNull);
    });
  }
}
