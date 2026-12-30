import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/l10n/app_localizations_en.dart';
import 'package:my_flutter_app/l10n/app_localizations_fr.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/waiting_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/waiting_requests_reminder.dart';

import 'fixtures/fake_package_requests.dart';

/// docs/WAITING_REQUESTS.md (owner 2026-12-06): the business home shows a
/// red bar while a request waits for the business's price, and a pop-up when
/// the app opens; "Later" hides it until a new request arrives. Requests
/// waiting on their customer never count.

final _now = DateTime.utc(2026, 12, 7, 17);
const _hour = Duration(hours: 1);

PackageRequest _req(
  String id,
  String status, {
  required Duration ago,
  String sender = 'Awa Diallo',
  List<Map<String, dynamic>> pieces = const [
    {'id': 'p1', 'kind': 'barrel'},
  ],
  Map<String, dynamic>? ask,
  Map<String, dynamic>? photoAsk,
}) => PackageRequest.fromMap(id, {
  'businessId': 'b1',
  'code': 'R-${id.toUpperCase()}',
  'sender': {'name': sender},
  'pieces': pieces,
  'status': status,
  'createdAt': _now.subtract(ago),
  'ask': ?ask,
  'photoAsk': ?photoAsk,
});

final _old = _req(
  'a',
  'new',
  ago: const Duration(hours: 5),
  pieces: const [
    {'id': 'p1', 'kind': 'barrel'},
    {'id': 'p2', 'kind': 'barrel'},
  ],
);
final _ask = _req(
  'b',
  'new',
  ago: const Duration(hours: 2),
  sender: 'Moussa Ba',
  ask: {
    'state': 'open',
    'answerByMs': _now.add(const Duration(hours: 18)).millisecondsSinceEpoch,
  },
);
final _customerDeciding = _req('c', 'estimate_sent', ago: _hour * 9);

/// Owner, 2026-12-16: Nensona asked a customer for a photo at 1:45 PM and was
/// still told "1 customer is waiting for your price" at 2:57 PM.
final _photoAsked = _req(
  'p',
  'new',
  ago: _hour * 18,
  sender: 'Ousman',
  photoAsk: {
    'askedAtMs': _now.subtract(_hour).millisecondsSinceEpoch,
    'source': 'business',
    'pieceIds': ['p1'],
    'doneAtMs': null,
  },
);
final _photoCame = _req(
  'q',
  'new',
  ago: _hour * 18,
  photoAsk: {
    'askedAtMs': _now.subtract(_hour * 3).millisecondsSinceEpoch,
    'source': 'business',
    'pieceIds': ['p1'],
    'doneAtMs': _now.subtract(_hour * 2).millisecondsSinceEpoch,
  },
);
final _photoLater = _req(
  'l',
  'new',
  ago: _hour * 3,
  photoAsk: {
    'askedAtMs': _now.subtract(_hour * 3).millisecondsSinceEpoch,
    'source': 'customer',
    'pieceIds': ['p1'],
    'doneAtMs': null,
  },
);

Future<FakePackageRequests> _pump(
  WidgetTester tester, {
  required List<PackageRequest> open,
  Locale locale = const Locale('en'),
  List<String>? opened,
}) async {
  WaitingRequestsReminder.resetForTest();
  tester.view.physicalSize = const Size(430, 1600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  final service = FakePackageRequests()..initialOpen = open;
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: Scaffold(
        body: WaitingRequestsReminder(
          businessId: 'b1',
          service: service,
          clock: () => _now,
          onOpen: (_, id) => opened?.add(id),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  return service;
}

void main() {
  group('the rules', () {
    test('only requests waiting for the business, oldest first', () {
      expect(
        waitingForBusiness([_ask, _customerDeciding, _old]).map((r) => r.id),
        ['a', 'b'],
      );
    });

    test('waiting for a photo the business asked for is not waiting for '
        'its price', () {
      expect(businessWaitsForPhoto(_photoAsked), isTrue);
      expect(waitingForBusiness([_photoAsked]), isEmpty);
      expect(waitingForBusiness([_photoAsked, _ask]).map((r) => r.id), ['b']);
      // An ask stored before `source` existed is the business's.
      final old = _req(
        'o',
        'new',
        ago: _hour * 5,
        photoAsk: {
          'askedAtMs': _now.subtract(_hour).millisecondsSinceEpoch,
          'pieceIds': ['p1'],
        },
      );
      expect(waitingForBusiness([old]), isEmpty);
    });

    test('the customer\'s own "photo later" still waits for the business', () {
      expect(businessWaitsForPhoto(_photoLater), isFalse);
      expect(waitingForBusiness([_photoLater]).map((r) => r.id), ['l']);
      expect(waitedFor(_photoLater, _now), _hour * 3);
    });

    test('once the photo comes, the wait counts from its arrival', () {
      expect(businessWaitsForPhoto(_photoCame), isFalse);
      expect(waitedFor(_photoCame, _now), _hour * 2);
      // It sorts by that wait: one that arrived 3 h ago has waited longer.
      expect(waitingForBusiness([_photoCame, _photoLater]).map((r) => r.id), [
        'l',
        'q',
      ]);
    });

    test('Later hides the pop-up until a new request arrives', () {
      expect(waitingPopupShouldShow([], null), isFalse);
      expect(waitingPopupShouldShow(['a'], null), isTrue);
      expect(waitingPopupShouldShow(['a', 'b'], {'a', 'b'}), isFalse);
      expect(waitingPopupShouldShow(['a'], {'a', 'b'}), isFalse);
      expect(waitingPopupShouldShow(['a', 'e'], {'a', 'b'}), isTrue);
    });

    test('times in both languages', () {
      final en = AppLocalizationsEn();
      final fr = AppLocalizationsFr();
      expect(waitSpanText(en, const Duration(seconds: 30)), '1 min');
      expect(waitSpanText(en, const Duration(minutes: 59)), '59 min');
      expect(waitSpanText(en, _hour * 47), '47 h');
      expect(waitSpanText(en, _hour * 72), '3 days');
      expect(waitSpanText(fr, _hour * 72), '3 jours');
      expect(comparisonTimeLeft(_ask, _now), _hour * 18);
      expect(comparisonTimeLeft(_old, _now), isNull);
      expect(waitedFor(_old, _now), _hour * 5);
    });
  });

  testWidgets('nothing waiting: no bar, no pop-up', (tester) async {
    await _pump(tester, open: [_customerDeciding]);
    expect(find.byKey(const Key('waiting-requests-bar')), findsNothing);
    expect(find.byKey(const Key('waiting-requests-popup')), findsNothing);
  });

  testWidgets('pop-up on open; Later keeps the bar; a new one brings it back', (
    tester,
  ) async {
    final opened = <String>[];
    final service = await _pump(
      tester,
      open: [_ask, _old, _customerDeciding],
      opened: opened,
    );
    expect(find.byKey(const Key('waiting-requests-popup')), findsOneWidget);
    expect(find.text('2 customers are waiting for your price'), findsWidgets);
    expect(find.text('Oldest: 5 h ago'), findsWidgets);
    expect(find.text('Awa Diallo · 2 barrels · R-A'), findsOneWidget);
    expect(find.text('Comparing prices'), findsOneWidget);
    expect(find.text('18 h left'), findsOneWidget);
    expect(
      find.text(
        'Customers see “Often slow to answer” when requests go '
        'unanswered.',
      ),
      findsOneWidget,
    );

    await tester.tap(find.byKey(const Key('waiting-requests-later')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('waiting-requests-popup')), findsNothing);
    expect(find.byKey(const Key('waiting-requests-bar')), findsOneWidget);

    // One answered: still hidden.
    service.open.add([_ask]);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('waiting-requests-popup')), findsNothing);
    expect(find.text('1 customer is waiting for your price'), findsOneWidget);

    // A new one: back.
    final fresh = _req('d', 'new', ago: const Duration(minutes: 1));
    service.open.add([_ask, fresh]);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('waiting-requests-popup')), findsOneWidget);
    expect(opened, isEmpty);
  });

  testWidgets('Answer now opens the oldest; the bar does too', (tester) async {
    final opened = <String>[];
    await _pump(tester, open: [_ask, _old], opened: opened);
    await tester.tap(find.byKey(const Key('waiting-requests-answer')));
    await tester.pumpAndSettle();
    expect(opened, ['a']);
    expect(find.byKey(const Key('waiting-requests-popup')), findsNothing);
    await tester.tap(find.byKey(const Key('waiting-requests-bar-answer')));
    await tester.pumpAndSettle();
    expect(opened, ['a', 'a']);
  });

  testWidgets('a row opens that request', (tester) async {
    final opened = <String>[];
    await _pump(tester, open: [_ask, _old], opened: opened);
    await tester.tap(find.byKey(const Key('waiting-requests-row-b')));
    await tester.pumpAndSettle();
    expect(opened, ['b']);
  });

  testWidgets('French, on a narrow phone', (tester) async {
    await _pump(tester, open: [_ask, _old], locale: const Locale('fr'));
    expect(find.text('2 clients attendent votre prix'), findsWidgets);
    expect(find.text('Le plus ancien : il y a 5 h'), findsWidgets);
    expect(find.text('Compare les prix'), findsOneWidget);
    expect(find.text('Plus que 18 h'), findsOneWidget);
    expect(find.text('Plus tard'), findsOneWidget);
    expect(find.text('Répondre maintenant'), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('no bar and no pop-up while the business waits for a photo', (
    tester,
  ) async {
    await _pump(tester, open: [_photoAsked, _customerDeciding]);
    expect(find.byKey(const Key('waiting-requests-bar')), findsNothing);
    expect(find.byKey(const Key('waiting-requests-popup')), findsNothing);
  });

  testWidgets('the photo came: the bar is back, counted from the photo', (
    tester,
  ) async {
    await _pump(tester, open: [_photoCame]);
    expect(find.byKey(const Key('waiting-requests-popup')), findsOneWidget);
    expect(find.textContaining('18 h'), findsNothing);
    expect(find.textContaining('2 h'), findsWidgets);
  });

  // Seen on the simulator, 2026-12-16: the pop-up stayed open saying
  // "0 customers are waiting for your price".
  testWidgets('the pop-up closes when nothing waits any more', (tester) async {
    final service = await _pump(tester, open: [_photoCame]);
    expect(find.byKey(const Key('waiting-requests-popup')), findsOneWidget);
    // The business asks for another photo: it is the customer's turn again.
    service.open.add([_photoAsked]);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('waiting-requests-popup')), findsNothing);
    expect(find.byKey(const Key('waiting-requests-bar')), findsNothing);
    expect(find.textContaining('0 customers'), findsNothing);
  });

  // docs/REQUEST_REMINDERS.md §3: the pop-up's rows say how each travels.
  for (final (locale, sea, air) in const [
    (Locale('en'), 'SEA', 'AIR'),
    (Locale('fr'), 'MER', 'AVION'),
  ]) {
    testWidgets('pop-up rows say SEA or AIR ($locale)', (tester) async {
      final byAir = PackageRequest.fromMap('z', {
        'businessId': 'b1',
        'code': 'R-Z',
        'sender': {'name': 'Binta'},
        'pieces': const [
          {'id': 'p1', 'kind': 'box'},
        ],
        'status': 'new',
        'shipMode': 'air',
        'createdAt': _now.subtract(_hour),
      });
      await _pump(tester, open: [_old, byAir], locale: locale);
      expect(find.byKey(const Key('waiting-requests-popup')), findsOneWidget);
      expect(find.text(sea), findsOneWidget);
      expect(find.text(air), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
