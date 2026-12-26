import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// Ask several businesses, the customer form: the customer's package-request screens as a signed-in customer meets
/// them: the form step by step, its checks and refusals, the sent page,
/// My requests, and every state of the estimate page - in English and on a
/// narrow French phone. Firebase is the fake service.

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

const _atlanticId = 'b1';
const _baobabId = 'b2';

/// One business as `listPackageRequestOptions` describes it for Guinea.
Map<String, Object?> _optionMap({
  String id = _atlanticId,
  String name = 'Conakry Express',
  bool bring = true,
  bool collect = true,
  int? barrel = 12000,
  Map<String, Object?>? sea,
  Map<String, Object?>? air,
  double? rating,
  int reviews = 0,
  bool covers = false,
  Map<String, Object?>? seaDeparture,
}) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': barrel,
  'bringIn': {
    'available': bring,
    'locations': [
      {
        'id': 'loc1',
        'label': 'Bronx shop',
        'address': '1 Main St, Bronx',
        'hours': RequestWeekHours.standard().toMap(),
      },
    ],
  },
  'collect': {'available': collect, 'areas': 'Bronx, Harlem'},
  'routes': {'sea': sea, 'air': air},
  'departures': {
    'sea': seaDeparture ?? {'dateKey': '', 'source': 'none'},
    'air': {'dateKey': '', 'source': 'none'},
  },
  'shipsByAir': air != null,
  'rating': rating,
  'reviewCount': reviews,
  'coversLoss': covers,
};

Map<String, Object?> _priceItem(
  String label,
  int cents, {
  int includedLb = 0,
}) => {
  'id': 'i_${label.toLowerCase()}',
  'categoryId': 'electronics',
  'label': label,
  'priceCents': cents,
  'includedLb': includedLb,
};

/// Conakry Express: phones $40 (up to 2 lb each) by sea, $60 by air; clothes
/// $6/lb by sea; barrels $120; picks up; rated 4.5; pays back if lost.
Map<String, Object?> _conakry({bool bring = true, bool collect = true}) =>
    _optionMap(
      bring: bring,
      collect: collect,
      sea: {
        'items': [_priceItem('Phone', 4000, includedLb: 2)],
        'perLbCents': {'clothing': 600},
      },
      air: {
        'items': [_priceItem('Phone', 6000)],
        'perLbCents': {'clothing': 900},
      },
      rating: 4.5,
      reviews: 10,
      covers: true,
      seaDeparture: {'dateKey': '2026-11-14', 'source': 'schedule'},
    );

/// Baobab Cargo: phones $35 and TVs $120 by sea, no barrels, no air, drop-off
/// only, no rating yet.
Map<String, Object?> _baobab() => _optionMap(
  id: _baobabId,
  name: 'Baobab Cargo',
  collect: false,
  barrel: null,
  sea: {
    'items': [
      _priceItem('Phone', 3500),
      {
        'id': 'i_tv',
        'categoryId': 'fragile',
        'label': 'TV',
        'priceCents': 12000,
        'includedLb': 0,
      },
    ],
    'perLbCents': {'clothing': 650},
  },
  seaDeparture: {'dateKey': '2026-11-06', 'source': 'planned'},
);

RequestOptions _response(
  List<Map<String, Object?>> options, {
  Map<String, Object?>? business,
}) => RequestOptions.fromResponse({
  'business': business,
  'options': options,
  'askEnabled': true,
});

/// Two businesses ship to Guinea: the customer compares them.
RequestOptions _bothBusinesses() => _response([_conakry(), _baobab()]);

PackageRequestFormScreen _form(
  FakePackageRequests fake, {
  RequestCustomer? customer = _customer,
  RequestPhotoPicker? picker,
  String slug = '',
}) => PackageRequestFormScreen(
  service: fake,
  slug: slug,
  customer: customer,
  // Thursday, Oct 22, 2026, noon in New York.
  clock: () => DateTime.utc(2026, 10, 22, 16),
  photoPicker: picker ?? (_) async => null,
  addressSuggestions: (_) async => const [],
);

Future<void> _addPhones(WidgetTester tester, int count) async {
  for (var i = 0; i < count; i++) {
    await _tap(tester, 'request-item-phone|electronics:plus');
  }
}

Future<void> _fillPeople(WidgetTester tester) async {
  await _type(tester, 'request-receiver-name', 'Mariama Bah');
  await _type(tester, 'request-receiver-phone', '621234567');
}

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  double width = 430,
}) async {
  // Tall, so the whole form is built: a ListView builds only what is near
  // the screen, and these tests tap down to Send.
  tester.view.physicalSize = Size(width, 6000);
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

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await reachRequestPart(tester, finder);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _type(WidgetTester tester, String key, String text) async {
  await reachRequestPart(tester, find.byKey(Key(key)));
  final field = find.descendant(
    of: find.byKey(Key(key)),
    matching: find.byType(TextField),
  );
  final target = field.evaluate().isEmpty ? find.byKey(Key(key)) : field.first;
  await tester.ensureVisible(target);
  await tester.enterText(target, text);
  await tester.pumpAndSettle();
}

void main() {
  Future<FakePackageRequests> toCompare(
    WidgetTester tester, {
    Locale locale = const Locale('en'),
    double width = 360,
  }) async {
    final fake = FakePackageRequests()..options = _bothBusinesses();
    await _pump(tester, _form(fake), locale: locale, width: width);
    await _tap(tester, 'request-mode:sea');
    await _addPhones(tester, 2);
    await _tap(tester, 'request-bring-in');
    return fake;
  }

  group('Ask several: the comparison', () {
    testWidgets('both start ticked, Select all, and the button says Ask all', (
      tester,
    ) async {
      await toCompare(tester);
      expect(
        find.byKey(const Key('request-tick:$_atlanticId')),
        findsOneWidget,
      );
      expect(find.byKey(const Key('request-tick:$_baobabId')), findsOneWidget);
      expect(find.byKey(const Key('ask-select-all')), findsOneWidget);
      // No count anywhere a customer sees.
      expect(find.byKey(const Key('ask-selected-count')), findsNothing);
      expect(find.byKey(const Key('ask-helper')), findsOneWidget);
      expect(
        tester
            .widget<Text>(find.byKey(const Key('request-compare-summary')))
            .textSpan!
            .toPlainText(),
        'Sending to: Baobab Cargo, Conakry Express',
      );
      // Two ticked: the ask flow, no day screen (1.0.52).
      await tapRequestNext(tester);
      expect(find.text('Who sends? Who receives?'), findsOneWidget);
      expect(find.byKey(const Key('request-planned-day')), findsNothing);
      expect(find.byKey(const Key('ask-send')), findsOneWidget);
      // Who sees what is said once: the trust line above Send.
      expect(find.byKey(const Key('ask-hidden-note')), findsNothing);
      expect(find.byKey(const Key('request-trust-line')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets(
      'unticking all disables the ask; one ticked is the single flow',
      (tester) async {
        await toCompare(tester);
        await _tap(tester, 'ask-select-all');
        // Nobody ticked: Next waits (the one button of the screen).
        expect(requestButtonEnabled('request-compare-next'), isFalse);
        expect(find.byKey(const Key('ask-button-none')), findsNothing);
        expect(find.byKey(const Key('ask-send')), findsNothing);
        await _tap(tester, 'request-business:$_atlanticId');
        // One business: today's flow with its day.
        await tapRequestNext(tester);
        expect(find.byKey(const Key('ask-send')), findsNothing);
        expect(find.byKey(const Key('request-planned-day')), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets('French on a narrow phone', (tester) async {
      await toCompare(tester, locale: const Locale('fr'), width: 320);
      expect(find.byKey(const Key('ask-select-all')), findsOneWidget);
      expect(find.text('Qui reçoit votre demande ?'), findsOneWidget);
      expect(tester.takeException(), isNull);
      await tapRequestNext(tester);
      expect(find.byKey(const Key('ask-send')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('Ask several: sending', () {
    testWidgets('one ask goes out, and a retried send reuses the key', (
      tester,
    ) async {
      final fake = await toCompare(tester);
      await _fillPeople(tester);
      await _type(tester, 'request-sender-name', 'Fatou Diallo');
      fake.refuse['submitPackageRequest'] = FakePackageRequests.failure(
        'unavailable',
      );
      await _tap(tester, 'ask-send');
      fake.refuse.remove('submitPackageRequest');
      await _tap(tester, 'ask-send');
      final sends = fake.calls.where((c) => c.$1 == 'submitPackageRequest');
      expect(sends, hasLength(2));
      expect(
        sends.first.$2['idempotencyKey'],
        sends.last.$2['idempotencyKey'],
        reason: 'a retried send must be the same request',
      );
      expect(sends.last.$2['ask'], isTrue);
      expect(sends.last.$2['businessIds'], hasLength(2));
      expect(find.byKey(const Key('ask-sent')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
