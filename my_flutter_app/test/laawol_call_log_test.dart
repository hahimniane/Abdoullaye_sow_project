import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/laawol_call_log_screen.dart';
import 'package:my_flutter_app/services/laawol_call_log.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

/// The super admin's "Calls" (docs/LAAWOL_HANDLES.md Part B, §13).

const _rows = [
  {
    'rowId': 'c1',
    'kind': 'call',
    'atMs': 1798999200000,
    'direction': 'to_business',
    'from': {'kind': 'customer', 'name': 'Mariama D.'},
    'to': {'kind': 'business', 'name': 'Keren'},
    'customer': {'name': 'Mariama D.', 'phoneE164': '+19175551234'},
    'businessId': 'k',
    'businessName': 'Keren',
    'outcome': 'missed',
    'ringSeconds': 21,
    'requestCode': 'R-7KQ2',
    'needsFollowUp': true,
  },
  {
    'rowId': 'c2',
    'kind': 'call',
    'atMs': 1798995600000,
    'direction': 'to_customer',
    'from': {'kind': 'business', 'name': 'Keren', 'staffName': 'Yao'},
    'to': {'kind': 'customer', 'name': 'Mariama D.'},
    'businessId': 'k',
    'businessName': 'Keren',
    'outcome': 'answered',
    'talkSeconds': 187,
  },
];

class _Fake implements LaawolCallLogApi {
  final calls = <Object>[];
  bool broken = false;

  @override
  Future<CallLogPage> list({
    required int fromMs,
    required int toMs,
    bool needsFollowUp = false,
    bool showTests = false,
  }) async {
    if (broken) throw StateError('down');
    calls.add('list');
    return CallLogPage(
      rows: [for (final r in _rows) CallLogRow.fromMap(r)],
      totals: const CallTotals(today: 2, week: 5, answeredPercent: 50),
    );
  }

  @override
  Future<CallFollowUp> followUp(String rowId, String note) async {
    calls.add('follow:$rowId:$note');
    return const CallFollowUp(byName: 'Hashim');
  }
}

Future<void> _pump(
  WidgetTester tester,
  _Fake fake, {
  Locale locale = const Locale('en'),
  double width = 320,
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
      home: LaawolCallLogScreen(
        api: fake,
        clock: () => DateTime.utc(2027, 1, 4, 15),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(() => initializeDateFormatting());

  final rows = [for (final r in _rows) CallLogRow.fromMap(r)];

  test('who, talk time and the filters', () {
    expect(rows[0].who, 'Mariama D. → Keren');
    expect(rows[1].who, 'Keren (Yao) → Mariama D.');
    expect(callTalkText(187), '3:07');
    expect(callTalkText(null), isNull);
    List<String> ids(CallFilters f) => [
      for (final r in filterCallRows(rows, f)) r.rowId,
    ];
    expect(ids(const CallFilters(direction: CallDirection.companyCalled)), [
      'c2',
    ]);
    expect(ids(const CallFilters(outcome: CallOutcomeFilter.missed)), ['c1']);
    expect(ids(const CallFilters(needsFollowUp: true)), ['c1']);
    expect(ids(const CallFilters(businessId: 'x')), isEmpty);
    expect(companiesInRows(rows), [(id: 'k', name: 'Keren')]);
    expect(
      callTimeText(rows[0].at!, 'en'),
      matches(RegExp(r'^\d\d/\d\d/\d{4} \d{1,2}:\d\d')),
    );
  });

  test('a range over 31 days is said, not cut silently', () {
    expect(
      callRangeTooLong(DateTime(2027, 1, 1), DateTime(2027, 1, 31)),
      isFalse,
    );
    expect(
      callRangeTooLong(DateTime(2027, 1, 1), DateTime(2027, 2, 1)),
      isTrue,
    );
    expect(
      callRangeTooLong(DateTime(2027, 1, 4), DateTime(2027, 1, 4)),
      isFalse,
    );
  });

  test('a date range is New York days, at most 31', () {
    final one = callRangeMs(DateTime(2027, 1, 4), DateTime(2027, 1, 4));
    expect(one.fromMs, DateTime.utc(2027, 1, 4, 5).millisecondsSinceEpoch);
    expect(one.toMs, DateTime.utc(2027, 1, 5, 5).millisecondsSinceEpoch - 1);
    final wide = callRangeMs(DateTime(2026, 1, 1), DateTime(2027, 1, 31));
    expect(wide.fromMs, DateTime.utc(2027, 1, 1, 5).millisecondsSinceEpoch);
  });

  test('pages are followed and the follow up note is sent', () async {
    final sent = <Map<String, Object?>>[];
    final api = FirebaseLaawolCallLogApi(
      caller: (name, payload) async {
        expect(name, 'listLaawolCalls');
        sent.add(payload);
        if (payload['action'] == 'follow_up') {
          return {
            'followUp': {'byName': 'Hashim', 'note': 'called', 'atMs': 1},
          };
        }
        return {
          'rows': [_rows[0]],
          'nextCursor': payload['cursor'] == null ? 10 : null,
        };
      },
    );
    final page = await api.list(fromMs: 1, toMs: 2);
    expect(page.rows, hasLength(2));
    expect(sent[0]['scope'], 'all');
    expect(sent[1]['cursor'], 10);
    expect((await api.followUp('c1', ' called ')).note, 'called');
    expect(sent.last['note'], 'called');
  });

  for (final locale in const [Locale('en'), Locale('fr')]) {
    testWidgets('rows and Mark followed up, $locale', (tester) async {
      final fake = _Fake();
      await _pump(tester, fake, locale: locale);
      expect(find.byKey(const Key('call-row:c1')), findsOneWidget);
      expect(find.text('3:07'), findsOneWidget);
      expect(tester.takeException(), isNull);
      final follow = find.byKey(const Key('call-follow:c1'));
      await tester.ensureVisible(follow);
      await tester.tap(follow);
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const Key('call-note')), 'called');
      await tester.tap(find.byKey(const Key('call-note-save')));
      await tester.pumpAndSettle();
      expect(fake.calls, contains('follow:c1:called'));
    });
  }

  testWidgets('a failed load says so and can be tried again', (tester) async {
    final fake = _Fake()..broken = true;
    await _pump(tester, fake);
    expect(find.byType(CircularProgressIndicator), findsNothing);
    expect(find.text('Could not load. Try again.'), findsOneWidget);
  });
}
