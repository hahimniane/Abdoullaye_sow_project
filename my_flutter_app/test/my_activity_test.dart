import 'dart:io';
import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart' show User;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/providers/auth_provider.dart';
import 'package:my_flutter_app/screens/orders_screen.dart';
import 'package:my_flutter_app/services/business_review_service.dart';
import 'package:my_flutter_app/services/phone_account_service.dart';
import 'package:my_flutter_app/services/support_service.dart'
    show SupportRepository;
import 'package:provider/provider.dart';

/// A signed-in (or out) account; [phoneVerified] is what My activity reads.
class _FakeAuth extends ChangeNotifier implements AuthProvider {
  _FakeAuth({this.verified = true});
  final bool verified;

  @override
  User? get user => _FakeUser();
  @override
  bool get phoneVerified => verified;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeSupport implements SupportRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeUser implements User {
  @override
  String get uid => 'u1';
  @override
  bool get isAnonymous => false;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

// ignore: subtype_of_sealed_class
class _Doc implements DocumentSnapshot<Map<String, dynamic>> {
  _Doc(this.id, this._data);
  @override
  final String id;
  final Map<String, dynamic> _data;
  @override
  Map<String, dynamic>? data() => _data;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// One account car purchase, made [day] of January 2026.
_Doc _car(String id, String title, int day, {String status = 'completed'}) =>
    _Doc(id, {
      'carTitle': title,
      'purchaseStatus': status,
      'createdAt': Timestamp.fromDate(DateTime(2026, 1, day)),
    });

OrdersQuerySource _source(List<_Doc> cars) =>
    (collection, field, uid) =>
        Stream.value(collection == 'carPurchases' ? cars : const []);

int _ms(int day) => DateTime(2026, 1, day).millisecondsSinceEpoch;

Map<String, Object?> _row(
  String key, {
  String role = 'sender',
  String service = 'container',
  String stage = 'in_transit',
  String trackingCode = 'CL-AAAAAA',
  int day = 15,
  Map<String, Object?> extra = const {},
}) => {
  'key': key,
  'collection': key.split('/').first,
  'role': role,
  'roles': [role],
  'businessId': 'biz-a',
  'businessName': 'Conakry Express',
  'service': service,
  'trackingCode': trackingCode,
  'stage': stage,
  'pieceCount': 2,
  'createdAtMs': _ms(day),
  'updatedAtMs': _ms(day),
  ...extra,
};

class _FakeCallable {
  final calls = <Map<String, Object?>>[];
  final pages = <Object?>[];

  Future<Object?> call(String name, Map<String, Object?> payload) async {
    calls.add(payload);
    switch (payload['action']) {
      case 'getMyShipments':
        final next = pages.removeAt(0);
        if (next is Exception) throw next;
        return next;
      case 'reportShipmentNotMine':
        return {'hidden': true, 'notified': true};
    }
    throw StateError('unexpected ${payload['action']}');
  }
}

Map<String, Object?> _page(List<Map<String, Object?>> items, {Object? next}) =>
    {'items': items, 'nextCursor': next};

Future<void> _pump(
  WidgetTester tester, {
  required _FakeCallable callable,
  List<_Doc> cars = const [],
  _FakeAuth? auth,
  String locale = 'en',
  bool packagesFilter = false,
  OrdersQuerySource? source,
  BusinessReviewService? reviews,
}) async {
  await tester.pumpWidget(
    ChangeNotifierProvider<AuthProvider>.value(
      value: auth ?? _FakeAuth(),
      child: MaterialApp(
        locale: Locale(locale),
        supportedLocales: const [Locale('en'), Locale('fr')],
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: OrdersScreen(
          querySource: source ?? _source(cars),
          reviewedKeysSource: () => Stream.value(const <String>{}),
          reviewService: reviews,
          phoneService: PhoneAccountService(caller: callable.call),
          initialPackagesFilter: packagesFilter,
          supportRepository: _FakeSupport(),
        ),
      ),
    ),
  );
  await tester.pump();
  await tester.pump();
  await tester.pump();
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('fr');
  });

  testWidgets('both sources merge into one list, newest first', (tester) async {
    final callable = _FakeCallable()
      ..pages.add(
        _page([
          _row('containerLines/n', trackingCode: 'CL-NEWEST', day: 20),
          _row('containerLines/o', trackingCode: 'CL-OLDEST', day: 5),
        ]),
      );
    await _pump(
      tester,
      callable: callable,
      cars: [_car('c1', 'Honda Civic', 10)],
    );
    expect(find.text('My activity'), findsOneWidget);
    final newest = tester.getTopLeft(find.text('CL-NEWEST')).dy;
    final order = tester.getTopLeft(find.text('Honda Civic')).dy;
    final oldest = tester.getTopLeft(find.text('CL-OLDEST')).dy;
    expect(newest, lessThan(order));
    expect(order, lessThan(oldest));
  });

  testWidgets('a record both sources know shows once: the order card wins', (
    tester,
  ) async {
    final callable = _FakeCallable()
      ..pages.add(
        _page([
          _row(
            'carPurchases/c1',
            service: 'barrel',
            trackingCode: 'DUP-CODE',
            day: 10,
          ),
          _row('containerLines/x', trackingCode: 'CL-OTHER', day: 9),
        ]),
      );
    await _pump(
      tester,
      callable: callable,
      cars: [_car('c1', 'Honda Civic', 10)],
    );
    expect(find.text('Honda Civic'), findsOneWidget);
    expect(find.text('DUP-CODE'), findsNothing);
    expect(
      find.byKey(const ValueKey('my-package:carPurchases/c1')),
      findsNothing,
    );
    expect(find.text('CL-OTHER'), findsOneWidget);
  });

  testWidgets('the Packages filter keeps only packages and requests', (
    tester,
  ) async {
    final callable = _FakeCallable()
      ..pages.add(
        _page([
          _row('containerLines/n', trackingCode: 'CL-PKG'),
          _row(
            'parkedCars/p1',
            service: 'parking',
            stage: 'booked',
            trackingCode: 'PK-CAR123',
          ),
        ]),
      );
    await _pump(
      tester,
      callable: callable,
      cars: [_car('c1', 'Honda Civic', 10)],
    );
    expect(find.text('Honda Civic'), findsOneWidget);
    expect(find.text('PK-CAR123'), findsOneWidget);
    await tester.tap(find.byKey(const Key('activity-filter-packages')));
    await tester.pump();
    expect(find.text('CL-PKG'), findsOneWidget);
    expect(find.text('Honda Civic'), findsNothing);
    expect(find.text('PK-CAR123'), findsNothing);
  });

  testWidgets('the old My packages link opens with Packages preselected', (
    tester,
  ) async {
    final callable = _FakeCallable()
      ..pages.add(_page([_row('containerLines/n', trackingCode: 'CL-PKG')]));
    await _pump(
      tester,
      callable: callable,
      packagesFilter: true,
      cars: [_car('c1', 'Honda Civic', 10)],
    );
    expect(find.text('CL-PKG'), findsOneWidget);
    expect(find.text('Honda Civic'), findsNothing);
  });

  testWidgets('"This isn\'t mine" works on a phone record, never on own '
      'requests; a receiver row says Coming to you', (tester) async {
    final callable = _FakeCallable()
      ..pages.add(
        _page([
          _row(
            'containerLines/a1',
            role: 'receiver',
            trackingCode: 'CL-RECV',
            day: 20,
          ),
          _row(
            'packageRequests/r1',
            service: 'package_request',
            stage: 'requested',
            trackingCode: 'R-OWN',
            day: 19,
            extra: {'requestStatus': 'submitted', 'ownRequest': true},
          ),
        ]),
      );
    await _pump(tester, callable: callable);
    expect(find.byKey(const Key('my-package-coming')), findsOneWidget);
    expect(find.text('Conakry Express'), findsWidgets);
    expect(
      find.byKey(const ValueKey('my-package-not-mine:packageRequests/r1')),
      findsNothing,
    );
    await tester.tap(
      find.byKey(const ValueKey('my-package-not-mine:containerLines/a1')),
    );
    await tester.pumpAndSettle();
    expect(find.text('Not your package?'), findsOneWidget);
    await tester.tap(find.byKey(const Key('my-packages-not-mine-confirm')));
    await tester.pump();
    await tester.pump();
    final report = callable.calls.last;
    expect(report['action'], 'reportShipmentNotMine');
    expect(report['key'], 'containerLines/a1');
    expect(find.text('CL-RECV'), findsNothing);
    expect(find.text('R-OWN'), findsOneWidget);
    expect(
      find.text('Removed. The business will check the number.'),
      findsOneWidget,
    );
    await tester.pumpAndSettle(const Duration(seconds: 5));
  });

  testWidgets('no verified phone: the orders show, with a quiet hint', (
    tester,
  ) async {
    final callable = _FakeCallable();
    await _pump(
      tester,
      callable: callable,
      auth: _FakeAuth(verified: false),
      cars: [_car('c1', 'Honda Civic', 10)],
    );
    expect(find.text('Honda Civic'), findsOneWidget);
    expect(find.byKey(const Key('activity-phone-hint')), findsOneWidget);
    expect(
      find.text(
        'Add your phone number to also see packages businesses recorded '
        'with it',
      ),
      findsOneWidget,
    );
    expect(find.byKey(const Key('activity-verify-phone')), findsOneWidget);
    expect(callable.calls, isEmpty, reason: 'no phone, no phone call');
  });

  testWidgets('a phone load error keeps the orders and offers Retry', (
    tester,
  ) async {
    final callable = _FakeCallable()
      ..pages.add(
        FirebaseFunctionsException(
          code: 'unavailable',
          message: 'down',
          details: {'reason': ''},
        ),
      )
      ..pages.add(_page([_row('containerLines/n', trackingCode: 'CL-BACK')]));
    await _pump(
      tester,
      callable: callable,
      cars: [_car('c1', 'Honda Civic', 10)],
    );
    expect(find.text('Honda Civic'), findsOneWidget);
    expect(find.byKey(const Key('activity-phone-failed')), findsOneWidget);
    await tester.tap(find.byKey(const Key('activity-phone-retry')));
    await tester.pump();
    await tester.pump();
    expect(find.byKey(const Key('activity-phone-failed')), findsNothing);
    expect(find.text('CL-BACK'), findsOneWidget);
    expect(find.text('Honda Civic'), findsOneWidget);
  });

  testWidgets('a phone load that never answers ends in Retry', (tester) async {
    final never = Completer<Object?>();
    await tester.pumpWidget(
      ChangeNotifierProvider<AuthProvider>.value(
        value: _FakeAuth(),
        child: MaterialApp(
          supportedLocales: const [Locale('en')],
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: OrdersScreen(
            querySource: _source([_car('c1', 'Honda Civic', 10)]),
            reviewedKeysSource: () => Stream.value(const <String>{}),
            phoneService: PhoneAccountService(caller: (_, _) => never.future),
            loadTimeout: const Duration(milliseconds: 50),
            supportRepository: _FakeSupport(),
          ),
        ),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump();
    expect(find.byKey(const Key('activity-phone-failed')), findsOneWidget);
    expect(find.text('Honda Civic'), findsOneWidget);
  });

  testWidgets('Show more loads page 2 at the end of the list', (tester) async {
    final cursor = {
      'beforeMs': _ms(15),
      'skipKeys': ['containerLines/a1'],
    };
    final callable = _FakeCallable()
      ..pages.add(_page([_row('containerLines/a1', day: 15)], next: cursor))
      ..pages.add(
        _page([_row('containerLines/a0', trackingCode: 'CL-PAGE2', day: 3)]),
      );
    await _pump(tester, callable: callable);
    expect(find.text('CL-PAGE2'), findsNothing);
    await tester.tap(find.byKey(const Key('my-packages-show-more')));
    await tester.pump();
    await tester.pump();
    expect(callable.calls.last['cursor'], cursor);
    expect(find.text('CL-PAGE2'), findsOneWidget);
    expect(find.byKey(const Key('my-packages-show-more')), findsNothing);
  });

  testWidgets('pulling the list down reads the packages again', (tester) async {
    final callable = _FakeCallable()
      ..pages.add(_page([_row('containerLines/a1', day: 15)]))
      ..pages.add(
        _page([
          _row('containerLines/a1', day: 15),
          _row('containerLines/a2', trackingCode: 'CL-FRESH1', day: 16),
        ]),
      );
    await _pump(tester, callable: callable);
    expect(find.text('CL-FRESH1'), findsNothing);
    await tester.fling(
      find.byKey(const Key('activity-refresh')),
      const Offset(0, 400),
      1000,
    );
    await tester.pumpAndSettle();
    expect(find.text('CL-FRESH1'), findsOneWidget);
  });

  testWidgets('French title is Mon activité', (tester) async {
    await _pump(
      tester,
      callable: _FakeCallable()..pages.add(_page(const [])),
      locale: 'fr',
    );
    expect(find.text('Mon activité'), findsOneWidget);
  });

  group('edge cases', () {
    final cursor = {
      'beforeMs': _ms(15),
      'skipKeys': ['containerLines/a1'],
    };
    final noMatch = lookupAppLocalizations(const Locale('en')).ordersNoMatch;

    testWidgets('an empty filtered list still offers Show more', (
      tester,
    ) async {
      final callable = _FakeCallable()
        ..pages.add(_page([_row('containerLines/a1', day: 15)], next: cursor))
        ..pages.add(
          _page([_row('containerLines/a0', trackingCode: 'CL-PAGE2', day: 3)]),
        );
      await _pump(tester, callable: callable);
      await tester.enterText(find.byType(TextField), 'PAGE2');
      await tester.pump();
      expect(find.text(noMatch), findsOneWidget);
      expect(find.byKey(const Key('my-packages-show-more')), findsOneWidget);
      await tester.tap(find.byKey(const Key('my-packages-show-more')));
      await tester.pump();
      await tester.pump();
      expect(find.text('CL-PAGE2'), findsOneWidget);
      expect(find.text(noMatch), findsNothing);
    });

    testWidgets('Packages with no packages shows the orders instead', (
      tester,
    ) async {
      final callable = _FakeCallable()..pages.add(_page(const []));
      await _pump(
        tester,
        callable: callable,
        packagesFilter: true,
        cars: [_car('c1', 'Honda Civic', 10)],
      );
      expect(find.text('Honda Civic'), findsOneWidget);
      expect(find.text(noMatch), findsNothing);
    });

    testWidgets('removing the last package clears the Packages filter', (
      tester,
    ) async {
      final callable = _FakeCallable()
        ..pages.add(
          _page([
            _row('containerLines/a1', role: 'receiver', trackingCode: 'CL-ONE'),
          ]),
        );
      await _pump(
        tester,
        callable: callable,
        cars: [_car('c1', 'Honda Civic', 10)],
      );
      await tester.tap(find.byKey(const Key('activity-filter-packages')));
      await tester.pump();
      expect(find.text('Honda Civic'), findsNothing);
      await tester.tap(
        find.byKey(const ValueKey('my-package-not-mine:containerLines/a1')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('my-packages-not-mine-confirm')));
      await tester.pump();
      await tester.pump();
      expect(find.text('CL-ONE'), findsNothing);
      expect(find.text('Honda Civic'), findsOneWidget);
      await tester.pumpAndSettle(const Duration(seconds: 5));
    });

    testWidgets('rating one line of a split package rates its siblings', (
      tester,
    ) async {
      Map<String, Object?> line(String id, String code) => _row(
        'containerLines/$id',
        trackingCode: code,
        stage: 'delivered',
        extra: {
          'source': 'request',
          'rootLineId': 'root1',
          'deliveredAtMs': _ms(16),
        },
      );
      final callable = _FakeCallable()
        ..pages.add(_page([line('l1', 'CL-ONE'), line('l2', 'CL-TWO')]));
      await _pump(tester, callable: callable, reviews: _Reviews());
      expect(
        find.byKey(const ValueKey('my-package-rate:containerLines/l1')),
        findsOneWidget,
      );
      expect(
        find.byKey(const ValueKey('my-package-rate:containerLines/l2')),
        findsOneWidget,
      );
      await tester.tap(
        find.byKey(const ValueKey('my-package-rate:containerLines/l1')),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byIcon(Icons.star_border_rounded).first);
      await tester.enterText(find.byType(TextField), 'Great');
      await tester.pump();
      await tester.tap(find.byIcon(Icons.send_outlined));
      await tester.pumpAndSettle(const Duration(seconds: 5));
      expect(find.text('You rated this company'), findsNWidgets(2));
      expect(find.text('Rate this company'), findsNothing);
    });

    testWidgets('a status filter never outlives its status', (tester) async {
      final cars = StreamController<List<_Doc>>.broadcast();
      addTearDown(cars.close);
      Stream<List<_Doc>> src(String c, String f, String u) =>
          c == 'carPurchases' ? cars.stream : Stream.value(const <_Doc>[]);
      final callable = _FakeCallable()..pages.add(_page(const []));
      await _pump(tester, callable: callable, source: src);
      cars.add([
        _car('c1', 'Honda Civic', 10),
        _car('c2', 'Ford Focus', 11, status: 'cancelled'),
      ]);
      await tester.pump();
      await tester.tap(find.text('Cancelled').first);
      await tester.pump();
      expect(find.text('Honda Civic'), findsNothing);
      expect(find.text('Ford Focus'), findsOneWidget);
      cars.add([_car('c1', 'Honda Civic', 10)]);
      await tester.pump();
      expect(find.text('Honda Civic'), findsOneWidget);
    });

    testWidgets('the Packages chip clears a chosen status', (tester) async {
      final callable = _FakeCallable()
        ..pages.add(_page([_row('containerLines/a1', trackingCode: 'CL-PKG')]));
      await _pump(
        tester,
        callable: callable,
        cars: [
          _car('c1', 'Honda Civic', 10),
          _car('c2', 'Ford Focus', 11, status: 'cancelled'),
        ],
      );
      await tester.tap(find.text('Cancelled').first);
      await tester.pump();
      expect(find.text('CL-PKG'), findsNothing);
      await tester.tap(find.byKey(const Key('activity-filter-packages')));
      await tester.pump();
      expect(find.text('CL-PKG'), findsOneWidget);
    });

    testWidgets('pull to refresh keeps the pages Show more loaded', (
      tester,
    ) async {
      final callable = _FakeCallable()
        ..pages.add(_page([_row('containerLines/a1', day: 15)], next: cursor))
        ..pages.add(
          _page([_row('containerLines/a0', trackingCode: 'CL-PAGE2', day: 3)]),
        )
        ..pages.add(
          _page([
            _row('containerLines/a1', trackingCode: 'CL-A1NEW', day: 15),
          ], next: cursor),
        );
      await _pump(tester, callable: callable);
      await tester.tap(find.byKey(const Key('my-packages-show-more')));
      await tester.pump();
      await tester.pump();
      expect(find.text('CL-PAGE2'), findsOneWidget);
      await tester.fling(
        find.byKey(const Key('activity-refresh')),
        const Offset(0, 400),
        1000,
      );
      await tester.pumpAndSettle();
      expect(find.text('CL-A1NEW'), findsOneWidget);
      expect(find.text('CL-PAGE2'), findsOneWidget);
      expect(find.byKey(const Key('my-packages-show-more')), findsNothing);
    });

    testWidgets('an account error beside loaded packages shows both; Retry '
        'reloads the packages too', (tester) async {
      final callable = _FakeCallable()
        ..pages.add(_page([_row('containerLines/a1', trackingCode: 'CL-ONE')]))
        ..pages.add(
          _page([
            _row('containerLines/a1', trackingCode: 'CL-ONE'),
            _row('containerLines/a2', trackingCode: 'CL-AFTER', day: 16),
          ]),
        );
      Stream<List<_Doc>> src(String c, String f, String u) =>
          c == 'barrelShipments'
          ? Stream<List<_Doc>>.error(Exception('down'))
          : Stream.value(const <_Doc>[]);
      await _pump(tester, callable: callable, source: src);
      expect(find.byKey(const Key('orders-error')), findsOneWidget);
      expect(find.text('CL-ONE'), findsOneWidget);
      await tester.tap(find.byKey(const Key('orders-action')));
      await tester.pump();
      await tester.pump();
      await tester.pump();
      expect(find.text('CL-AFTER'), findsOneWidget);
      expect(
        callable.calls.where((c) => c['action'] == 'getMyShipments').length,
        2,
      );
    });

    testWidgets('search matches part codes and the service label', (
      tester,
    ) async {
      final en = lookupAppLocalizations(const Locale('en'));
      final callable = _FakeCallable()
        ..pages.add(
          _page([
            _row(
              'containerLines/a1',
              trackingCode: 'CL-ONE',
              extra: {
                'parts': [
                  {
                    'trackingCode': 'PART-777',
                    'stage': 'in_transit',
                    'pieceCount': 1,
                  },
                ],
              },
            ),
            _row(
              'barrelShipments/b1',
              service: 'barrel',
              trackingCode: 'CL-TWO',
              day: 14,
            ),
          ]),
        );
      await _pump(tester, callable: callable);
      await tester.enterText(find.byType(TextField), 'part-777');
      await tester.pump();
      expect(find.text('CL-ONE'), findsOneWidget);
      expect(find.text('CL-TWO'), findsNothing);
      await tester.enterText(
        find.byType(TextField),
        en.guestTrackingServiceContainer,
      );
      await tester.pump();
      expect(find.text('CL-ONE'), findsOneWidget);
      expect(find.text('CL-TWO'), findsNothing);
    });

    testWidgets('equal timestamps keep a fixed order (by key)', (tester) async {
      final callable = _FakeCallable()
        ..pages.add(
          _page([
            _row(
              'containerLines/b',
              trackingCode: 'CL-BBB',
              extra: {'createdAtMs': 0},
            ),
            _row(
              'containerLines/a',
              trackingCode: 'CL-AAA',
              extra: {'createdAtMs': 0},
            ),
          ]),
        );
      await _pump(tester, callable: callable);
      expect(
        tester.getTopLeft(find.text('CL-AAA')).dy,
        lessThan(tester.getTopLeft(find.text('CL-BBB')).dy),
      );
    });
  });

  group('navigation (hub rows)', () {
    // Both tabs carry the notification bell (Firebase), so the rows are
    // checked from the source of each tab.
    final text = File(
      'lib/screens/services_hub_screen.dart',
    ).readAsStringSync();
    String cls(String name, String next) => text.substring(
      text.indexOf('class $name'),
      text.indexOf('class $next'),
    );

    test(
      'Home quick actions: one My activity row, no packages/orders rows',
      () {
        final home = cls('HomeTab', '_ShipHero');
        expect('l10n.myActivityTitle'.allMatches(home).length, 1);
        expect('l10n.myActivitySubtitle'.allMatches(home).length, 1);
        expect(home.contains('/my-packages'), isFalse);
        expect(home.contains('l10n.myOrders'), isFalse);
        expect(home.contains('l10n.phaMyPackagesTitle'), isFalse);
      },
    );

    test('Activity tab: My orders became My activity; other rows stay', () {
      final tab = cls('ActivityTab', '_CategoryTab');
      expect('l10n.myActivityTitle'.allMatches(tab).length, 1);
      expect(tab.contains('l10n.myOrders'), isFalse);
      expect(tab.contains('l10n.trackShipment'), isTrue);
      expect(tab.contains('l10n.myCarViewings'), isTrue);
    });

    test('the copy exists in English and French', () {
      final en = lookupAppLocalizations(const Locale('en'));
      final fr = lookupAppLocalizations(const Locale('fr'));
      expect(en.myActivityTitle, 'My activity');
      expect(fr.myActivityTitle, 'Mon activité');
      expect(
        fr.myActivitySubtitle,
        'Colis, commandes, voitures et parking au même endroit',
      );
    });
  });
}

class _Reviews extends BusinessReviewService {
  @override
  Future<int> submitReview({
    required String relatedCollection,
    required String relatedId,
    required String businessId,
    required int rating,
    required String comment,
  }) async => 0;
}
