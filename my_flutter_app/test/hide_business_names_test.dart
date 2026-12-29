import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_ask_screen.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_cars.dart';
import 'package:my_flutter_app/services/package_form_clarity.dart';
import 'package:my_flutter_app/services/package_request_compare.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// Company names hidden from a guest until a company answers with a price
/// (docs/HIDE_BUSINESS_NAMES.md), shown to a customer with an account, and
/// barrel prices hidden until Send (docs/HIDE_BARREL_PRICES.md). The server
/// decides; the app only follows its answer. Firebase is the fake service.

// ---------------------------------------------------------------------------
// What the server answers.
// ---------------------------------------------------------------------------

/// One nameless row: a country, a way and a hand-over somebody takes.
Map<String, Object?> _row({
  String mode = 'sea',
  bool bring = false,
  bool collect = false,
  bool barrels = false,
  bool cars = false,
  bool carsOnly = false,
  List<Map<String, Object?>> items = const [],
  List<String> weights = const [],
}) => {
  'businessId': '',
  'businessName': '',
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': null,
  'takesBarrels': barrels,
  'takesCars': cars,
  'carsOnly': carsOnly,
  'shipsBySea': mode == 'sea',
  'shipsByAir': mode == 'air',
  'bringIn': {'available': bring, 'locations': const []},
  'collect': {'available': collect},
  'departures': const <String, Object?>{},
  'routes': {
    mode: carsOnly
        ? null
        : {
            'items': items,
            'perLbCents': const <String, Object?>{},
            'boxPricesCents': const <String, Object?>{},
            'weightCategories': weights,
          },
  },
};

const _tv = {
  'id': 'electronics|tv',
  'categoryId': 'electronics',
  'label': 'TV',
  'priceCents': null,
  'includedLb': 0,
};

/// Guinea by sea (bring or collect: TV, barrels, clothes by weight, cars) and
/// by air (bring only: nothing on a list).
RequestOptions _hidden({bool collect = true}) => RequestOptions.fromResponse({
  'business': null,
  'namesHidden': true,
  'askEnabled': true,
  'options': [
    _row(
      bring: true,
      barrels: true,
      cars: true,
      items: [_tv],
      weights: ['clothing'],
    ),
    if (collect) _row(collect: true, barrels: true, items: [_tv]),
    _row(mode: 'air', bring: true),
  ],
});

/// One company by name, as a customer with an account gets it.
Map<String, Object?> _company(
  String id,
  String name, {
  int? tv = 12000,
  int? barrel = 15000,
  bool? takesBarrels,
}) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': barrel,
  'takesBarrels': ?takesBarrels,
  'bringIn': {
    'available': true,
    'locations': [
      {
        'id': 'loc1',
        'label': 'Bronx shop',
        'address': '1 Main St, Bronx',
        'hours': RequestWeekHours.standard().toMap(),
      },
    ],
  },
  'collect': {'available': true, 'areas': 'Bronx'},
  'routes': {
    'sea': {
      'items': [
        if (tv != null) {..._tv, 'id': 'i_tv_$id', 'priceCents': tv},
      ],
      'perLbCents': {'clothing': 600},
    },
    'air': null,
  },
  'departures': {
    'sea': {'dateKey': '', 'source': 'none'},
  },
  'shipsByAir': false,
};

RequestOptions _named([List<Map<String, Object?>>? options]) =>
    RequestOptions.fromResponse({
      'business': null,
      'askEnabled': true,
      'options':
          options ??
          [
            _company('b1', 'Conakry Express'),
            _company('b2', 'Baobab Cargo', tv: 11000),
          ],
    });

// ---------------------------------------------------------------------------
// The harness.
// ---------------------------------------------------------------------------

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Test Sender',
  phone: '+19175177935',
);

/// Answers each read of the options when the test says so.
class _Gated extends FakePackageRequests {
  final reads = <Completer<RequestOptions>>[];

  @override
  Future<RequestOptions> listOptions({String slug = ''}) {
    final read = Completer<RequestOptions>();
    reads.add(read);
    return read.future;
  }
}

/// The form with somebody signed in or not; [who] changes it while open.
class _Host extends StatefulWidget {
  const _Host({
    required this.fake,
    this.customer,
    this.picker,
    this.openLink,
  });

  final FakePackageRequests fake;
  final RequestCustomer? customer;
  final RequestPhotoPicker? picker;
  final Future<bool> Function(Uri uri)? openLink;

  @override
  State<_Host> createState() => _HostState();
}

class _HostState extends State<_Host> {
  late RequestCustomer? who = widget.customer;

  void become(RequestCustomer? next) => setState(() => who = next);

  @override
  Widget build(BuildContext context) => PackageRequestFormScreen(
    service: widget.fake,
    customer: who,
    clock: () => DateTime.utc(2026, 10, 22, 16),
    photoPicker: widget.picker ?? (_) async => null,
    addressSuggestions: (_) async => const [],
    openLink: widget.openLink,
  );
}

final _logins = <Object?>[];

/// What the sign-in does when it opens, then it closes itself.
void Function()? _onLogin;

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  double width = 430,
  bool settle = true,
}) async {
  SharedPreferences.setMockInitialValues({});
  _logins.clear();
  _onLogin = null;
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
      onGenerateRoute: (settings) {
        if (settings.name != '/login') return null;
        _logins.add(settings.arguments);
        return MaterialPageRoute<Object?>(
          settings: settings,
          builder: (context) => Scaffold(
            body: TextButton(
              key: const Key('fake-login'),
              onPressed: () {
                _onLogin?.call();
                Navigator.of(context).pop(true);
              },
              child: const Text('login'),
            ),
          ),
        );
      },
    ),
  );
  if (settle) await tester.pumpAndSettle();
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

Future<void> _fillPeople(WidgetTester tester, {bool sender = true}) async {
  if (sender) {
    await _type(tester, 'request-sender-name', 'Test Sender');
    await _type(tester, 'request-sender-phone', '9175177935');
  }
  await _type(tester, 'request-receiver-name', 'Test Receiver');
  await _type(tester, 'request-receiver-phone', '9175177935');
}

const _tvPlus = 'request-item-tv|electronics:plus';

/// The calls that ask companies for their pickup fee.
Iterable<Object?> _feesAsked(FakePackageRequests fake) => fake
    .of('listPackageRequestOptions')
    .where((c) => c['action'] == 'pickup_quote');

bool _has(String key) => find.byKey(Key(key)).evaluate().isNotEmpty;

/// Every word on the page.
String _words(WidgetTester tester) => [
  for (final t in tester.widgetList<Text>(find.byType(Text)))
    t.data ?? t.textSpan?.toPlainText() ?? '',
].join('\n');

AppLocalizations _l10n(WidgetTester tester, Type of) =>
    AppLocalizations.of(tester.element(find.byType(of)))!;

RequestDraft _draft(RequestOption any, {String handoff = 'bring_in'}) =>
    RequestDraft(
      businessId: any.businessId,
      destinationCountryId: any.countryId,
      handoff: handoff,
      pickupAddress: '1 Main St, Bronx, NY 10456',
      senderName: ' Test Sender ',
      senderPhone: '+19175177935',
      receiverName: 'Test Receiver',
      receiverPhone: '+19175177935',
      pieces: const [
        RequestPieceDraft.item(
          itemId: 'electronics|tv',
          itemLabel: 'TV',
          quantity: 2,
        ),
        RequestPieceDraft(kind: requestPieceBarrel),
      ],
      language: 'en',
      idempotencyKey: 'k' * 24,
      shipMode: 'sea',
      channel: 'app',
    );

// ---------------------------------------------------------------------------
// The ask page.
// ---------------------------------------------------------------------------

final _server = DateTime.utc(2026, 11, 2, 16);

Map<String, dynamic> _offer(
  String id, {
  String state = 'priced',
  int? total,
  String leftOut = '',
  bool anonymous = false,
  List<Map<String, dynamic>> questions = const [],
}) => {
  'requestId': 'r-$id',
  'businessId': anonymous ? '' : id,
  'businessName': anonymous ? '' : 'Business $id',
  'state': state,
  'totalCents': total,
  'version': 1,
  'choosable': total != null,
  'questions': questions,
  if (anonymous) 'anonymous': true,
  if (leftOut.isNotEmpty) 'leftOut': leftOut,
  'when': {'locations': const []},
};

PackageAsk _ask({
  bool hidden = true,
  String status = 'open',
  String endReason = '',
  bool canAskAgain = false,
  List<Map<String, dynamic>> offers = const [],
}) => PackageAsk.fromMap(
  _askMap(
    hidden: hidden,
    status: status,
    endReason: endReason,
    canAskAgain: canAskAgain,
    offers: offers,
  ),
  deviceNow: _server,
);

Map<String, dynamic> _askMap({
  bool hidden = true,
  String status = 'open',
  String endReason = '',
  bool canAskAgain = false,
  List<Map<String, dynamic>> offers = const [],
}) => {
  'id': 'ask1',
  'token': 'ask_tok',
  'status': status,
  'endReason': endReason,
  'destination': {'id': 'guinea', 'name': 'Guinea'},
  'handoff': 'bring_in',
  'pieces': [
    {'id': 'p1', 'kind': 'other', 'description': 'TV'},
  ],
  if (hidden) 'namesHidden': true else 'answeredCount': 1,
  'pricedCount': offers.where((o) => o['totalCents'] != null).length,
  'now': _server.millisecondsSinceEpoch,
  'endsAt': _server.millisecondsSinceEpoch + 48 * 3600 * 1000,
  'answerBy': _server.millisecondsSinceEpoch + 24 * 3600 * 1000,
  'canChoose': status == 'open',
  'canAskAgain': canAskAgain,
  'canCancel': status == 'open',
  'offers': offers,
};

Future<AppLocalizations> _openAsk(
  WidgetTester tester,
  PackageAsk ask, {
  Locale locale = const Locale('en'),
}) async {
  final fake = FakePackageRequests()..askByToken = ask;
  await _pump(
    tester,
    PackageAskScreen(token: 'ask_tok', service: fake, clock: () => _server),
    locale: locale,
    width: locale.languageCode == 'fr' ? 360 : 430,
  );
  return _l10n(tester, PackageAskScreen);
}

void main() {
  group('what the app says and reads', () {
    test('it says what it can do, for any customer', () {
      expect(requestOptionsAbilities, {
        'hidesBarrelPrice': true,
        'hidesBusinessNames': true,
      });
      // Said on the call that lists what can be sent.
      final service = File(
        'lib/services/package_request_service.dart',
      ).readAsStringSync();
      expect(
        service,
        matches(
          RegExp(
            r"_call\('listPackageRequestOptions', \{\s*"
            r'\.\.\.requestOptionsAbilities,',
          ),
        ),
      );
    });

    test('namesHidden keeps the rows that have no company', () {
      final o = _hidden();
      expect(o.namesHidden, isTrue);
      expect(o.options, hasLength(3));
      expect(o.options.every((r) => r.businessName.isEmpty), isTrue);
      expect(o.options.first.bringInAvailable, isTrue);
      expect(o.countries.single.id, 'guinea');
    });

    test('only the server hides names, and never on a company’s own link', () {
      expect(_named().namesHidden, isFalse);
      final link = RequestOptions.fromResponse({
        'namesHidden': true,
        'business': {
          'id': 'b1',
          'name': 'Conakry Express',
          'slug': 'conakry',
          'acceptRequests': true,
        },
        'options': [_company('b1', 'Conakry Express')],
      });
      expect(link.business, isNotNull);
      expect(link.namesHidden, isFalse);
      // A row with no company is no business to choose.
      final odd = RequestOptions.fromResponse({
        'options': [_row(bring: true)],
      });
      expect(odd.options, isEmpty);
    });

    test('barrels: sold with no price shown, or as it was', () {
      RequestOption of(Map<String, Object?> m) => RequestOption.fromMap(m);
      final hidden = of(_company('b1', 'A', barrel: null, takesBarrels: true));
      expect(hidden.takesBarrels, isTrue);
      expect(hidden.barrelPriceHidden, isTrue);
      // An older server says nothing: the price says it.
      final priced = of(_company('b1', 'A'));
      expect(priced.takesBarrels, isTrue);
      expect(priced.barrelPriceHidden, isFalse);
      final none = of(_company('b1', 'A', barrel: null));
      expect(none.takesBarrels, isFalse);
      expect(none.barrelPriceHidden, isFalse);
    });

    test('the list of things to send comes without a price', () {
      final o = _hidden();
      final sea = buildRequestCatalog(offeredForMode(o.options, 'sea'), 'sea');
      expect(sea.items.single.label, 'TV');
      expect(sea.perLbCategoryIds, ['clothing']);
      expect(sea.barrel, isTrue);
      final air = buildRequestCatalog(offeredForMode(o.options, 'air'), 'air');
      expect(air.items, isEmpty);
      expect(air.barrel, isFalse);
    });

    test('a car is never offered by air', () {
      final o = _hidden().options;
      bool takes(RequestOption r) => r.takesCars;
      expect(carsOffered(o, takes, mode: 'sea'), isTrue);
      expect(carsOffered(o, takes, mode: 'air'), isFalse);
    });

    test('every row as one company nobody names', () {
      final o = offeredForMode(_hidden().options, 'sea');
      final any = anyCompany(o, 'sea')!;
      expect(any.businessId, '');
      expect(any.bringInAvailable, isTrue);
      expect(any.collectAvailable, isTrue);
      expect(any.takesBarrels, isTrue);
      expect(any.takesCars, isTrue);
      expect(any.carsOnly, isFalse);
      // The TV both rows list is one item.
      expect(any.routeFor('sea')!['items'], hasLength(1));
      expect(anyCompany(const [], 'sea'), isNull);
    });

    test('the request to everyone names nobody', () {
      final any = anyCompany(_hidden().options, 'sea')!;
      final payload = submitAskAllPayload(_draft(any), photoLater: true);
      expect(payload, {
        'ask': true,
        'askAll': true,
        'destinationCountryId': 'guinea',
        'handoff': 'bring_in',
        'shipMode': 'sea',
        'channel': 'app',
        'sender': {'name': 'Test Sender', 'phoneE164': '+19175177935'},
        'receiver': {'name': 'Test Receiver', 'phoneE164': '+19175177935'},
        'pieces': [
          {'priceItemId': 'electronics|tv', 'label': 'TV', 'quantity': 2},
          {'kind': 'barrel'},
        ],
        'photoBusinessId': 'all',
        'language': 'en',
        'idempotencyKey': 'k' * 24,
        'photoLater': true,
      });
      final collect = submitAskAllPayload(_draft(any, handoff: 'collect'));
      expect(collect['pickup'], {'address': '1 Main St, Bronx, NY 10456'});
      expect(collect.containsKey('photoLater'), isFalse);
    });

    test('one company: the app can show a hidden barrel price after Send', () {
      final any = anyCompany(_hidden().options, 'sea')!;
      final plain = submitRequestPayload(_draft(any));
      expect(plain['hidesBarrelPrice'], isTrue);
      expect(plain.containsKey('barrelPriceUnseen'), isFalse);
      final unseen = submitRequestPayload(_draft(any), barrelPriceUnseen: true);
      expect(unseen['barrelPriceUnseen'], isTrue);
    });

    test('four steps, with nothing to compare and no day', () {
      expect(requestStepPath(viaBusiness: false, namesHidden: true), [
        RequestStep.where,
        RequestStep.items,
        RequestStep.handoff,
        RequestStep.people,
      ]);
      // A company's own link keeps its five, the open form its six.
      expect(
        requestStepPath(viaBusiness: true, namesHidden: true),
        hasLength(5),
      );
      expect(requestStepPath(viaBusiness: false), hasLength(6));
    });
  });

  group('a guest', () {
    testWidgets('sends to everyone: no name, no price, no count', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..options = _hidden()
        ..askSubmitted = AskSubmitted.fromResponse({
          'askId': 'ask1',
          'token': 'ask_tok',
          'namesHidden': true,
          'pricedCount': 1,
          'lowestCents': 17500,
          'endsAtMs': _server.millisecondsSinceEpoch,
          'answerByMs': _server.millisecondsSinceEpoch,
        });
      await _pump(tester, _Host(fake: fake));
      await _tap(tester, 'request-mode:sea');
      final l10n = _l10n(tester, PackageRequestFormScreen);
      expect(find.text(l10n.hbnItemsIntro), findsOneWidget);
      expect(find.text(l10n.hbnPriceAfterSend), findsOneWidget);
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-bring-in');

      expect(find.text(l10n.hbnAskTitle), findsOneWidget);
      expect(find.text(l10n.hbnAskText), findsOneWidget);
      expect(_has('request-planned-day'), isFalse);
      expect(_has('ask-select-all'), isFalse);
      expect(_has('ask-sending-to'), isFalse);
      final words = _words(tester);
      expect(words, isNot(contains(r'$')));
      expect(words, isNot(contains(l10n.prqNoDay)));
      expect(words, isNot(contains(l10n.boxFormQuoteNote)));

      await _fillPeople(tester);
      await _tap(tester, 'ask-send');
      final sent = fake.of('submitPackageRequest').single;
      expect(sent['askAll'], isTrue);
      expect(sent.containsKey('businessIds'), isFalse);
      expect(sent.containsKey('piecesByBusiness'), isFalse);
      expect(sent['pieces'], [
        {'priceItemId': 'electronics|tv', 'label': 'TV', 'quantity': 1},
      ]);
      expect(_feesAsked(fake), isEmpty);

      // The sent page: the price that is in, never who or how many.
      expect(find.text(l10n.hbnFirstPrice(r'$175.00')), findsOneWidget);
      expect(_has('ask-sent-until'), isFalse);
      expect(_has('ask-sent-choose-until'), isTrue);
    });

    testWidgets('a pickup asks for the address only, then the last step', (
      tester,
    ) async {
      final fake = FakePackageRequests()..options = _hidden();
      await _pump(tester, _Host(fake: fake));
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-collect');
      final l10n = _l10n(tester, PackageRequestFormScreen);
      expect(find.text(l10n.hbnPickupFee), findsOneWidget);
      expect(_has('ask-send'), isFalse);
      // No address yet: Continue waits for one (1.0.51).
      expect(requestButtonEnabled('request-see-prices'), isFalse);

      await _type(tester, 'request-pickup-address', '1 Main St');
      await _tap(tester, 'request-see-prices');
      expect(_feesAsked(fake), isEmpty);
      await _fillPeople(tester);

      // Nobody comes to that address: said where the address is.
      fake.refuse['submitPackageRequest'] = FakePackageRequests.failure(
        'failed-precondition',
        {'reason': 'pickup_out_of_area'},
      );
      await _tap(tester, 'ask-send');
      expect(find.text(l10n.hbnNobodyPicksUp), findsWidgets);
      expect(_has('request-nobody-picks-up'), isTrue);
    });

    testWidgets('a way nobody takes says so, and nothing can be sent', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..options = RequestOptions.fromResponse({
          'namesHidden': true,
          'options': [
            _row(bring: true, items: [_tv]),
            _row(carsOnly: true, cars: true, collect: true),
          ],
        });
      await _pump(tester, _Host(fake: fake));
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-collect');
      await _type(tester, 'request-pickup-address', '1 Main St');
      await _tap(tester, 'request-see-prices');
      expect(_has('request-nobody-that-way'), isTrue);
      expect(_has('ask-send'), isFalse);
    });

    testWidgets('nobody can take it any more: told at the top, read again', (
      tester,
    ) async {
      final fake = FakePackageRequests()..options = _hidden();
      await _pump(tester, _Host(fake: fake));
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-bring-in');
      await _fillPeople(tester);
      fake.refuse['submitPackageRequest'] = FakePackageRequests.failure(
        'failed-precondition',
        {'reason': 'ask_nobody'},
      );
      await _tap(tester, 'ask-send');
      final l10n = _l10n(tester, PackageRequestFormScreen);
      expect(_has('request-top-note'), isTrue);
      expect(find.text(l10n.hbnErrNobody), findsOneWidget);
      expect(fake.of('listPackageRequestOptions'), hasLength(2));
      // Nothing to retype.
      expect(find.text('Test Receiver'), findsOneWidget);
    });

    testWidgets('a photo goes to the folder of nobody in particular', (
      tester,
    ) async {
      final png = base64Decode(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwAD'
        'hgGAWjR9awAAAABJRU5ErkJggg==',
      );
      final fake = FakePackageRequests()..options = _hidden();
      await _pump(
        tester,
        _Host(fake: fake, picker: (_) async => PickedRequestPhoto(png)),
      );
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, 'request-add-box');
      await _tap(tester, 'request-box-size:0:medium');
      await _tap(tester, 'request-box-photo:0');
      await tester.tap(
        find.text(_l10n(tester, PackageRequestFormScreen).prqChoosePhoto),
      );
      await tester.pumpAndSettle();
      await _tap(tester, 'request-bring-in');
      await _fillPeople(tester);
      await _tap(tester, 'ask-send');
      expect(fake.of('uploadPhoto').single['businessId'], 'all');
      expect(fake.of('submitPackageRequest').single['photoBusinessId'], 'all');
    });

    testWidgets('in French on a narrow phone', (tester) async {
      final fake = FakePackageRequests()..options = _hidden();
      await _pump(
        tester,
        _Host(fake: fake),
        locale: const Locale('fr'),
        width: 360,
      );
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-bring-in');
      expect(find.text('Recevez vos prix'), findsOneWidget);
      expect(
        find.text(
          'Vous avez un compte ? Connectez-vous pour choisir les entreprises.',
        ),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });
  });

  testWidgets('signed in: the address button says Continue, not "See prices"', (
    tester,
  ) async {
    // Owner, 12/20 on 1.0.47: a signed-in pickup said "Voir les prix" over
    // the companies to choose. Prices come after Send; the website says
    // Continue.
    final fake = FakePackageRequests()..options = _named();
    await _pump(tester, _Host(fake: fake, customer: _customer));
    await _tap(tester, 'request-mode:sea');
    await _tap(tester, _tvPlus);
    await _tap(tester, 'request-collect');
    final l10n = _l10n(tester, PackageRequestFormScreen);
    final button = find.byKey(const Key('request-see-prices'));
    expect(button, findsOneWidget);
    expect(
      find.descendant(of: button, matching: find.text(l10n.continueLabel)),
      findsOneWidget,
    );
    expect(find.text(l10n.spkSeePrices), findsNothing);
  });

  group('signing in while the form is open', () {
    testWidgets('the companies come, ticked, and nothing is retyped', (
      tester,
    ) async {
      final fake = FakePackageRequests()..options = _hidden();
      await _pump(tester, _Host(fake: fake));
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-bring-in');
      await _type(tester, 'request-receiver-name', 'Test Receiver');
      await _tap(tester, 'request-sign-in-button');
      expect(_logins.single, const {'returnToPrevious': true});
      _onLogin = () {
        fake.options = _named();
        tester
            .state<_HostState>(find.byType(_Host, skipOffstage: false))
            .become(_customer);
      };
      await tester.tap(find.byKey(const Key('fake-login')));
      await tester.pumpAndSettle();

      final l10n = _l10n(tester, PackageRequestFormScreen);
      expect(fake.of('listPackageRequestOptions'), hasLength(2));
      // On the companies screen (1.0.52), then on to the people.
      expect(find.text(l10n.sqsCompareTitle), findsOneWidget);
      expect(_has('request-today-prices'), isTrue);
      expect(_has('request-sign-in'), isFalse);
      expect(find.text('Conakry Express'), findsOneWidget);
      await tapRequestNext(tester);
      expect(_has('ask-sending-to'), isTrue);
      expect(find.text('Test Receiver'), findsOneWidget);

      await _fillPeople(tester, sender: false);
      await _tap(tester, 'ask-send');
      final sent = fake.of('submitPackageRequest').single;
      expect(sent.containsKey('askAll'), isFalse);
      expect(sent['businessIds'], unorderedEquals(['b1', 'b2']));
    });

    testWidgets('an answer read for the other one never lands', (tester) async {
      final fake = _Gated();
      await _pump(tester, _Host(fake: fake), settle: false);
      await tester.pump();
      tester.state<_HostState>(find.byType(_Host)).become(_customer);
      await tester.pump();
      expect(fake.reads, hasLength(2));
      fake.reads[1].complete(_named());
      await tester.pumpAndSettle();
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-bring-in');
      expect(find.text('Conakry Express'), findsOneWidget);
      // The guest's read comes back last: too late.
      fake.reads[0].complete(_hidden());
      await tester.pumpAndSettle();
      expect(find.text('Conakry Express'), findsOneWidget);
    });

    testWidgets('signing out takes the names away at once', (tester) async {
      final fake = _Gated();
      await _pump(
        tester,
        _Host(fake: fake, customer: _customer),
        settle: false,
      );
      await tester.pump();
      fake.reads.single.complete(_named());
      await tester.pumpAndSettle();
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-bring-in');
      expect(find.text('Conakry Express'), findsOneWidget);

      tester.state<_HostState>(find.byType(_Host)).become(null);
      await tester.pump();
      // Before the server has answered for the guest.
      expect(find.text('Conakry Express'), findsNothing);
      fake.reads.last.complete(_hidden());
      await tester.pumpAndSettle();
      expect(find.textContaining('Conakry Express'), findsNothing);
      expect(_has('request-sign-in'), isTrue);
      expect(_has('ask-send'), isTrue);
    });
  });

  group('the switches off', () {
    testWidgets('a guest has the form as it was', (tester) async {
      final fake = FakePackageRequests()..options = _named();
      await _pump(tester, _Host(fake: fake));
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      final l10n = _l10n(tester, PackageRequestFormScreen);
      expect(find.text(l10n.spkItemsIntro('Guinea')), findsOneWidget);
      expect(find.text(l10n.spkBarrelRowNote), findsOneWidget);
      await _tap(tester, 'request-bring-in');
      expect(find.text(l10n.sqsCompareTitle), findsOneWidget);
      expect(_has('request-today-prices'), isFalse);
      expect(_has('request-sign-in'), isFalse);
      expect(_has('ask-select-all'), isTrue);
      await tapRequestNext(tester);
      expect(_has('ask-sending-to'), isTrue);
    });
  });

  group('a barrel with its price hidden', () {
    testWidgets('is sent, then its price shows to accept', (tester) async {
      final fake = FakePackageRequests()
        ..options = _named([
          _company('b1', 'Conakry Express', barrel: null, takesBarrels: true),
        ])
        ..submitted = const RequestSubmitted(
          requestId: 'r1',
          code: 'R-K7M4P',
          token: 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
          status: 'estimate_sent',
          totalCents: 15000,
        );
      await _pump(tester, _Host(fake: fake, customer: _customer));
      await _tap(tester, 'request-mode:sea');
      final l10n = _l10n(tester, PackageRequestFormScreen);
      expect(find.text(l10n.hbnItemsIntroBarrel), findsOneWidget);
      expect(find.text(l10n.hbnPriceAfterSend), findsOneWidget);
      await _tap(tester, 'request-barrels:plus');
      await _tap(tester, 'request-bring-in');
      await _tap(tester, 'request-planned-day');
      await tester.tap(find.text('28').first);
      await tester.pumpAndSettle();
      final confirm = find.text('OK');
      if (confirm.evaluate().isNotEmpty) {
        await tester.tap(confirm);
        await tester.pumpAndSettle();
      }
      await _tap(tester, 'request-window:10:00-12:00');
      await _fillPeople(tester, sender: false);
      await _tap(tester, 'request-send');
      final sent = fake.of('submitPackageRequest').single;
      expect(sent['hidesBarrelPrice'], isTrue);
      expect(sent['barrelPriceUnseen'], isTrue);

      expect(find.text(r'Your price: $150.00'), findsOneWidget);
      expect(find.text(l10n.hbnOpenToAccept), findsOneWidget);
      expect(find.text(l10n.hbnStepAccept), findsOneWidget);
      expect(find.text(l10n.hbnSeeYourPrice), findsOneWidget);
      expect(find.text(l10n.prqSeeRequest), findsNothing);
    });
  });

  group('the prices page', () {
    testWidgets('no price yet: asking, with no count, deadline or footer', (
      tester,
    ) async {
      final l10n = await _openAsk(tester, _ask());
      expect(find.text(l10n.hbnAsking), findsOneWidget);
      expect(_has('ask-held-until'), isFalse);
      expect(_has('ask-time-left'), isFalse);
      expect(_has('ask-footer'), isFalse);
      expect(_has('ask-cancel'), isTrue);
    });

    testWidgets('a company that only asked something has no name', (
      tester,
    ) async {
      final l10n = await _openAsk(
        tester,
        _ask(
          offers: [
            _offer(
              'x',
              state: 'waiting',
              anonymous: true,
              questions: [
                {'id': 'q1', 'text': 'How big is the TV?'},
              ],
            ),
          ],
        ),
      );
      expect(find.text('A company'), findsOneWidget);
      expect(find.text('A company has a question for you'), findsOneWidget);
      expect(find.text('How big is the TV?'), findsOneWidget);
      expect(find.text(l10n.askHasNotAnswered), findsNothing);
      expect(find.text(l10n.askSentWaiting), findsNothing);
      expect(_has('ask-answer-field:q1'), isTrue);
    });

    testWidgets('prices: the names with them, and what one leaves out', (
      tester,
    ) async {
      final l10n = await _openAsk(
        tester,
        _ask(
          offers: [
            _offer('a', total: 10000, leftOut: 'cars'),
            _offer('b', total: 20000),
          ],
        ),
      );
      expect(find.text(l10n.hbnChoosePrice), findsOneWidget);
      expect(find.text('You can choose until Wed, Nov 4.'), findsOneWidget);
      expect(find.text('Business a'), findsOneWidget);
      expect(find.text(l10n.hbnLeftCars), findsOneWidget);
      // A price for everything comes before a lower one for a part.
      expect(
        tester.getTopLeft(find.text('Business b')).dy,
        lessThan(tester.getTopLeft(find.text('Business a')).dy),
      );
      // Said again before they choose it.
      await _tap(tester, 'ask-choose:r-a');
      expect(_has('ask-choose-left-out'), isTrue);
    });

    testWidgets('nobody answered: nothing about who was asked', (tester) async {
      final l10n = await _openAsk(
        tester,
        _ask(status: 'ended', endReason: 'no_prices', canAskAgain: true),
      );
      expect(find.text(l10n.hbnNoPricesBody), findsOneWidget);
      expect(find.text(l10n.hbnAgainHint), findsOneWidget);
      expect(find.text(l10n.askAgainHint), findsNothing);
    });

    testWidgets('names shown: the page as it was', (tester) async {
      final l10n = await _openAsk(
        tester,
        _ask(hidden: false, offers: [_offer('c', state: 'waiting')]),
      );
      expect(find.text(l10n.askAnswered(1)), findsOneWidget);
      expect(find.text(l10n.askHasNotAnswered), findsOneWidget);
      expect(_has('ask-held-until'), isTrue);
      expect(_has('ask-footer'), isTrue);
    });

    testWidgets('the day in French ends the sentence once', (tester) async {
      await _openAsk(
        tester,
        _ask(offers: [_offer('a', total: 10000)]),
        locale: const Locale('fr'),
      );
      final text = tester.widget<Text>(find.byKey(const Key('ask-held-until')));
      expect(text.data, startsWith('Vous pouvez choisir'));
      expect(text.data, endsWith('nov.'));
      expect(text.data, isNot(endsWith('..')));
    });

    testWidgets('in French', (tester) async {
      await _openAsk(
        tester,
        _ask(
          offers: [
            _offer(
              'x',
              state: 'waiting',
              anonymous: true,
              questions: [
                {'id': 'q1', 'text': 'Quelle taille ?'},
              ],
            ),
          ],
        ),
        locale: const Locale('fr'),
      );
      expect(find.text('Une entreprise'), findsOneWidget);
      expect(find.textContaining('Nous demandons vos prix.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  // docs/BUSINESS_NUMBERS.md
  group('company numbers', () {
    Map<String, Object?> withPhone(Map<String, Object?> row) => {
      ...row,
      'businessPhone': '914-677-4969',
      'businessPhoneE164': '+19146774969',
    };

    testWidgets('signed in: Call and WhatsApp on the companies, and a tap '
        'never unticks one', (tester) async {
      final opened = <Uri>[];
      final fake = FakePackageRequests()
        ..options = _named([
          withPhone(_company('b1', 'Conakry Express')),
          _company('b2', 'Baobab Cargo', tv: 11000),
        ]);
      await _pump(
        tester,
        _Host(
          fake: fake,
          customer: _customer,
          openLink: (uri) async {
            opened.add(uri);
            return true;
          },
        ),
      );
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-bring-in');
      expect(find.text('(914) 677-4969'), findsOneWidget);
      expect(_has('business-phone:b2'), isFalse);
      Icon tick() => tester.widget<Icon>(find.byKey(const Key('request-tick:b1')));
      final before = tick().icon;
      await _tap(tester, 'business-call:b1');
      await _tap(tester, 'business-whatsapp:b1');
      expect(opened.map((u) => '$u'), [
        'tel:+19146774969',
        'https://wa.me/19146774969',
      ]);
      expect(tick().icon, before);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a guest sees no number, even one a server sent by mistake', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..options = _named([
          withPhone(_company('b1', 'Conakry Express')),
          _company('b2', 'Baobab Cargo', tv: 11000),
        ]);
      await _pump(tester, _Host(fake: fake));
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, _tvPlus);
      await _tap(tester, 'request-bring-in');
      expect(find.text('Conakry Express'), findsOneWidget);
      expect(_has('business-phone:b1'), isFalse);
      expect(_has('business-call:b1'), isFalse);
    });

    testWidgets('the prices page: a guest signs in with the app\'s sign-in '
        'and the numbers come', (tester) async {
      final fake = FakePackageRequests()
        ..askByToken = PackageAsk.fromMap({
          ..._askMap(offers: [_offer('a', total: 10000)]),
          'phonesForAccount': false,
        }, deviceNow: _server);
      await _pump(
        tester,
        PackageAskScreen(token: 'ask_tok', service: fake, clock: () => _server),
      );
      expect(_has('business-phone-sign-in-line:r-a'), isTrue);
      expect(_has('business-phone:r-a'), isFalse);
      await tester.tap(find.byKey(const Key('business-phone-sign-in:r-a')));
      await tester.pumpAndSettle();
      expect(_logins.single, const {'returnToPrevious': true});
      _onLogin = () => fake.askByToken = PackageAsk.fromMap({
        ..._askMap(
          offers: [
            {..._offer('a', total: 10000), ...withPhone(const {})},
          ],
        ),
        'phonesForAccount': true,
      }, deviceNow: _server);
      await tester.tap(find.byKey(const Key('fake-login')));
      await tester.pumpAndSettle();
      expect(find.text('(914) 677-4969'), findsOneWidget);
      expect(_has('business-whatsapp:r-a'), isTrue);
      expect(_has('business-phone-sign-in-line:r-a'), isFalse);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a company that only asked something: no number, no line', (
      tester,
    ) async {
      await _openAsk(
        tester,
        PackageAsk.fromMap({
          ..._askMap(offers: [_offer('x', state: 'waiting', anonymous: true)]),
          'phonesForAccount': false,
        }, deviceNow: _server),
      );
      expect(_has('business-phone-sign-in-line:r-x'), isFalse);
    });
  });
}
