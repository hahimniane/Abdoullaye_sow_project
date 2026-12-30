// docs/BUSINESS_REQUEST_SIMPLE.md on the app's estimate screen: identical
// items as one row (and what is sent is what typing each item sends), the
// sticky bar, More options closed until it holds something, the 3-step
// progress once a price was sent, and a closed request as a read-only
// summary - in English and on a narrow French phone.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'fixtures/fake_package_requests.dart';
import 'fixtures/estimate_steps.dart';

final _nowMs = DateTime.utc(2026, 10, 22, 16).millisecondsSinceEpoch;

const _suitcases = [
  {'id': 'p1', 'kind': 'other', 'description': 'Suitcase'},
  {'id': 'p2', 'kind': 'other', 'description': 'Suitcase'},
  {'id': 'p3', 'kind': 'other', 'description': 'Suitcase'},
  {'id': 'p4', 'kind': 'other', 'description': 'Flat-screen TV'},
];

PackageRequest _req(
  String status, [
  Map<String, dynamic> extra = const {},
]) => PackageRequest.fromMap('a', {
  'businessId': 'b1',
  'code': 'R-AAAA',
  'handoff': 'bring_in',
  'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
  'plannedDate': '2026-10-24',
  'sender': {'name': 'Fatou Diallo', 'phoneE164': '+19175551234', 'uid': 'u1'},
  'receiver': {'name': 'Mariama Bah', 'phoneE164': '+224621234567'},
  'destinationCountryId': 'guinea',
  'destinationCountryName': 'Guinea',
  'pieces': _suitcases,
  'status': status,
  'history': [
    {'atMs': _nowMs - 3600000, 'action': 'submitted', 'byName': 'Fatou Diallo'},
  ],
  'createdAt': DateTime.fromMillisecondsSinceEpoch(_nowMs - 3600000),
  ...extra,
});

Map<String, dynamic> _estimate({String note = ''}) => {
  'version': 1,
  'totalCents': 28000,
  if (note.isNotEmpty) 'note': note,
  'pieces': [
    {'id': 'p1', 'cents': 6000},
    {'id': 'p2', 'cents': 6000},
    {'id': 'p3', 'cents': 6000},
    {'id': 'p4', 'cents': 10000},
  ],
};

Future<FakePackageRequests> _open(
  WidgetTester tester,
  PackageRequest request, {
  Locale locale = const Locale('en'),
  double width = 430,
}) async {
  tester.view.physicalSize = Size(width, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final fake = FakePackageRequests()..initialDocs[request.id] = request;
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: PackageEstimateScreen(
        businessId: 'b1',
        requestId: request.id,
        service: fake,
        myUid: 'me',
        nowMs: () => _nowMs,
        onCall: (_) async {},
      ),
    ),
  );
  await tester.pumpAndSettle();
  return fake;
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await revealEstimatePart(tester, finder, key: key);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _type(WidgetTester tester, String key, String text) async {
  final finder = find.byKey(Key(key));
  await revealEstimatePart(tester, finder, key: key);
  await tester.ensureVisible(finder);
  await tester.enterText(finder, text);
  await tester.pumpAndSettle();
}

String _text(WidgetTester tester, String key) =>
    tester.widget<Text>(find.byKey(Key(key))).data!;

void main() {
  group('identical items are one row', () {
    testWidgets('one box for the group sends the same as typing each', (
      tester,
    ) async {
      final fake = await _open(tester, _req('new'));
      expect(_text(tester, 'estimate-row-title:p1'), 'Suitcase × 3');
      expect(find.byKey(const Key('estimate-price:p2')), findsNothing);
      expect(find.byKey(const Key('estimate-price:p3')), findsNothing);
      expect(find.byKey(const Key('estimate-needs-price:p1')), findsOneWidget);
      await _type(tester, 'estimate-price:p1', '60');
      // Typed: no more "Needs your price"; the sum line and the bar add up.
      expect(find.byKey(const Key('estimate-needs-price:p1')), findsNothing);
      expect(_text(tester, 'estimate-row-sum:p1'), '3 × \$60.00 = \$180.00');
      await _type(tester, 'estimate-price:p4', '100');
      expect(_text(tester, 'estimate-bar-total'), '\$280.00');
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate').single['pieces'], [
        {'id': 'p1', 'cents': 6000},
        {'id': 'p2', 'cents': 6000},
        {'id': 'p3', 'cents': 6000},
        {'id': 'p4', 'cents': 10000},
      ]);
    });

    testWidgets('All 3 together shares the amount; the cents add up', (
      tester,
    ) async {
      final fake = await _open(tester, _req('new'));
      await tester.tap(find.text('All 3 together'));
      await tester.pumpAndSettle();
      expect(find.text('Price for all 3 (\$)'), findsOneWidget);
      await _type(tester, 'estimate-price:p1', '100');
      expect(_text(tester, 'estimate-row-sum:p1'), 'All 3 = \$100.00');
      await _type(tester, 'estimate-price:p4', '50');
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate').single['pieces'], [
        {'id': 'p1', 'cents': 3334},
        {'id': 'p2', 'cents': 3333},
        {'id': 'p3', 'cents': 3333},
        {'id': 'p4', 'cents': 5000},
      ]);
    });

    testWidgets('Price separately gives each item its own row, prices kept', (
      tester,
    ) async {
      final fake = await _open(tester, _req('new'));
      await _type(tester, 'estimate-price:p1', '60');
      await _tap(tester, 'estimate-split:p1');
      for (final id in ['p1', 'p2', 'p3']) {
        expect(
          tester
              .widget<TextField>(find.byKey(Key('estimate-price:$id')))
              .controller!
              .text,
          '60',
        );
      }
      expect(find.byKey(const Key('estimate-split:p1')), findsNothing);
      await _type(tester, 'estimate-price:p2', '40');
      await _type(tester, 'estimate-price:p4', '100');
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate').single['pieces'], [
        {'id': 'p1', 'cents': 6000},
        {'id': 'p2', 'cents': 4000},
        {'id': 'p3', 'cents': 6000},
        {'id': 'p4', 'cents': 10000},
      ]);
    });

    testWidgets("We can't take it refuses the whole group; Undo brings it "
        'back', (tester) async {
      final fake = await _open(tester, _req('new'));
      await _tap(tester, 'estimate-decline-item:p1');
      expect(find.byKey(const Key('estimate-declined:p1')), findsOneWidget);
      expect(_text(tester, 'estimate-taken'), startsWith('For 1 of 4 items.'));
      await _tap(tester, 'estimate-undo-decline:p1');
      expect(find.byKey(const Key('estimate-declined:p1')), findsNothing);
      await _tap(tester, 'estimate-decline-item:p1');
      await _type(tester, 'estimate-price:p4', '100');
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate').single['pieces'], [
        {'id': 'p1', 'declined': true},
        {'id': 'p2', 'declined': true},
        {'id': 'p3', 'declined': true},
        {'id': 'p4', 'cents': 10000},
      ]);
    });
    testWidgets('an item added under the screen gets its row at once', (
      tester,
    ) async {
      final fake = await _open(tester, _req('new'));
      await _type(tester, 'estimate-price:p1', '60');
      fake
          .doc('a')
          .add(
            _req('new', {
              'pieces': [
                ..._suitcases,
                {'id': 'p5', 'kind': 'other', 'description': 'Rice bag'},
              ],
            }),
          );
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('estimate-price:p5')), findsOneWidget);
      expect(_text(tester, 'estimate-row-title:p1'), 'Suitcase × 3');
    });
  });

  group('Needs your price', () {
    bool amber(WidgetTester tester, String id) =>
        tester
            .widget<TextField>(find.byKey(Key('estimate-price:$id')))
            .decoration!
            .enabledBorder !=
        null;

    testWidgets('shows while empty or \$0, goes away at a price above 0', (
      tester,
    ) async {
      await _open(tester, _req('new'));
      final tag = find.byKey(const Key('estimate-needs-price:p1'));
      expect(tag, findsOneWidget);
      expect(amber(tester, 'p1'), isTrue);
      await _type(tester, 'estimate-price:p1', '0');
      expect(tag, findsOneWidget);
      expect(amber(tester, 'p1'), isTrue);
      await _type(tester, 'estimate-price:p1', '0.50');
      expect(tag, findsNothing);
      expect(amber(tester, 'p1'), isFalse);
      // The other row is still empty: still amber.
      expect(find.byKey(const Key('estimate-needs-price:p4')), findsOneWidget);
      expect(amber(tester, 'p4'), isTrue);
      await _type(tester, 'estimate-price:p1', '');
      expect(tag, findsOneWidget);
      expect(amber(tester, 'p1'), isTrue);
    });
  });

  group('More options', () {
    testWidgets('closed at first; the note and the history are inside', (
      tester,
    ) async {
      await _open(tester, _req('new'));
      expect(find.byKey(const Key('estimate-more')), findsOneWidget);
      expect(find.byKey(const Key('estimate-note')), findsNothing);
      expect(find.byKey(const Key('estimate-history')), findsNothing);
      await _tap(tester, 'estimate-more');
      expect(find.byKey(const Key('estimate-note')), findsOneWidget);
      expect(find.byKey(const Key('estimate-history')), findsOneWidget);
      expect(find.byKey(const Key('estimate-free-on')), findsOneWidget);
      expect(find.byKey(const Key('estimate-normal-on')), findsOneWidget);
    });

    testWidgets('a blank request starts closed; Arrives in about is on the '
        'main screen', (tester) async {
      await _open(tester, _req('new'));
      expect(find.byKey(const Key('estimate-note')), findsNothing);
      expect(find.byKey(const Key('estimate-arrive')), findsOneWidget);
    });

    testWidgets('once open it stays open: a typed then cleared note', (
      tester,
    ) async {
      await _open(tester, _req('new'));
      await _tap(tester, 'estimate-more');
      await _type(tester, 'estimate-note', 'See you Saturday');
      await _type(tester, 'estimate-price:p1', '60');
      expect(find.byKey(const Key('estimate-note')), findsOneWidget);
      await _type(tester, 'estimate-note', '');
      await _type(tester, 'estimate-price:p4', '100');
      expect(find.byKey(const Key('estimate-note')), findsOneWidget);
    });

    testWidgets('opens by itself when a note was sent before', (tester) async {
      await _open(
        tester,
        _req('estimate_sent', {'estimate': _estimate(note: 'See you')}),
      );
      await openChangePrice(tester);
      expect(
        tester
            .widget<TextField>(find.byKey(const Key('estimate-note')))
            .controller!
            .text,
        'See you',
      );
    });

    testWidgets('An item is free shows a Free tick on each row', (
      tester,
    ) async {
      final fake = await _open(tester, _req('new'));
      expect(find.byKey(const Key('estimate-free:p1')), findsNothing);
      await turnOnOption(tester, 'estimate-free-on');
      await _tap(tester, 'estimate-free:p4');
      await _type(tester, 'estimate-price:p1', '60');
      await _tap(tester, 'estimate-send');
      expect((fake.of('sendPackageEstimate').single['pieces'] as List).last, {
        'id': 'p4',
        'cents': 0,
        'free': true,
      });
    });
  });

  group('a price was sent', () {
    testWidgets('three steps, the price big, Change my price opens the form', (
      tester,
    ) async {
      await _open(tester, _req('estimate_sent', {'estimate': _estimate()}));
      expect(find.byKey(const Key('estimate-progress')), findsOneWidget);
      expect(find.byKey(const Key('estimate-step:0:done')), findsOneWidget);
      expect(find.byKey(const Key('estimate-step:1:current')), findsOneWidget);
      expect(find.byKey(const Key('estimate-step:2:todo')), findsOneWidget);
      expect(_text(tester, 'estimate-sent-price'), '\$280.00');
      expect(find.byKey(const Key('estimate-agreed-by-phone')), findsOneWidget);
      // What they send, read only, a line per group.
      expect(find.byKey(const Key('estimate-closed-item:p1')), findsOneWidget);
      expect(find.text('3 × \$60.00 = \$180.00'), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(find.byKey(const Key('estimate-send')), findsNothing);
      await _tap(tester, 'estimate-change-price');
      expect(find.byKey(const Key('estimate-price:p1')), findsOneWidget);
      expect(find.byKey(const Key('estimate-send')), findsOneWidget);
    });

    testWidgets('chosen: they pay is the current step', (tester) async {
      await _open(tester, _req('confirmed', {'estimate': _estimate()}));
      expect(find.byKey(const Key('estimate-step:1:done')), findsOneWidget);
      expect(find.byKey(const Key('estimate-step:2:current')), findsOneWidget);
    });
  });

  group('closed', () {
    testWidgets('a read-only summary: no inputs, lowest of 2, the items', (
      tester,
    ) async {
      final fake = await _open(
        tester,
        _req('customer_declined', {
          'estimate': _estimate(),
          'ask': {
            'state': 'lost',
            'count': 2,
            'rank': {'position': 1, 'of': 2},
          },
        }),
      );
      expect(fake.of('startPackageEstimate'), isEmpty);
      expect(find.byKey(const Key('estimate-closed')), findsOneWidget);
      expect(find.text('Closed'), findsOneWidget);
      expect(
        _text(tester, 'estimate-closed-line'),
        'The customer chose another company',
      );
      expect(_text(tester, 'estimate-closed-price'), '\$280.00');
      expect(_text(tester, 'estimate-closed-result'), 'Lowest of 2');
      expect(find.text('Suitcase × 3'), findsOneWidget);
      expect(find.text('3 × \$60.00 = \$180.00'), findsOneWidget);
      expect(find.byKey(const Key('estimate-closed-date')), findsOneWidget);
      expect(find.byKey(const Key('estimate-history')), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      expect(find.byKey(const Key('estimate-bar')), findsNothing);
      expect(find.byKey(const Key('estimate-more')), findsNothing);
    });

    testWidgets('declined by the business: "You said not for us"', (
      tester,
    ) async {
      await _open(tester, _req('declined'));
      expect(_text(tester, 'estimate-closed-line'), 'You said not for us');
      expect(_text(tester, 'estimate-closed-price'), '—');
    });
  });

  testWidgets('French on a 320 px phone: rows, More options, sent, closed', (
    tester,
  ) async {
    await _open(tester, _req('new'), locale: const Locale('fr'), width: 320);
    expect(find.text('Envoyez votre prix'), findsOneWidget);
    expect(find.text('Ce qu’ils envoient'), findsOneWidget);
    expect(find.text('Plus d’options'), findsOneWidget);
    expect(find.text('Poser une question'), findsNothing);
    expect(find.text('On ne peut pas le prendre'), findsWidgets);
    expect(find.text('Prix séparés'), findsOneWidget);
    await _tap(tester, 'estimate-more');
    expect(find.text('Un article est offert'), findsOneWidget);
    expect(find.text('Montrer mon prix normal'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
    await _open(
      tester,
      _req('estimate_sent', {'estimate': _estimate()}),
      locale: const Locale('fr'),
      width: 320,
    );
    expect(find.text('Prix envoyé'), findsOneWidget);
    expect(find.text('Ils choisissent'), findsOneWidget);
    expect(find.text('Ils paient'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
    await _open(
      tester,
      _req('expired', {'estimate': _estimate()}),
      locale: const Locale('fr'),
      width: 320,
    );
    expect(find.text('Fermée'), findsOneWidget);
    expect(find.text('Le client n’a choisi personne'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
