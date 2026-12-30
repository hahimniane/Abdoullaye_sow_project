import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/business_requests_screen.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/screens/package_request_settings_screen.dart';
import 'package:my_flutter_app/screens/waiting_packages_screen.dart';
import 'package:my_flutter_app/services/package_request_service.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/to_us_business.dart';
import 'package:my_flutter_app/services/to_us_business_service.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/estimate_steps.dart';

/// Guinea -> USA by air as the business meets it (docs/GUINEA_TO_USA.md
/// sections 9.3 and 9.4): the request card, the hand-over, the drop-off
/// share, and the route settings - in English and French, on a 320 px phone,
/// and with large text.

final _nowMs = DateTime.utc(2026, 12, 20, 16).millisecondsSinceEpoch;

class _FakeToUs implements ToUsBusinessService {
  _FakeToUs({ToUsBizRoute? route}) : first = route ?? const ToUsBizRoute();

  final ToUsBizRoute first;
  final routes = StreamController<ToUsBizRoute>.broadcast();
  final saves = <Map<String, Object?>>[];
  RequestFailure? refuse;
  bool silent = false;

  /// How many times the route was read, and how long a read takes.
  int reads = 0;
  Duration wait = Duration.zero;

  @override
  Stream<ToUsBizRoute> watchRoute(String businessId) async* {
    reads++;
    if (wait > Duration.zero) await Future<void>.delayed(wait);
    if (!silent) yield first;
    yield* routes.stream;
  }

  @override
  Future<ToUsBizRoute> saveRoute(Map<String, Object?> payload) async {
    saves.add(payload);
    if (refuse != null) throw refuse!;
    return ToUsBizRoute.fromRoutes({'guinea': payload});
  }

  @override
  Future<void> saveHandover(Map<String, Object?> payload) async {
    saves.add(payload);
    if (refuse != null) throw refuse!;
  }
}

PackageRequest _req({
  String status = 'new',
  Map<String, Object?> toUs = const {},
  Map<String, dynamic> extra = const {},
}) => PackageRequest.fromMap('r1', {
  'businessId': 'b1',
  'businessName': 'Keetah Wayz',
  'code': 'R-GWYFF',
  'direction': 'to_us',
  'originCountryId': 'guinea',
  'originCountryName': 'Guinea',
  'destinationCountryId': 'united-states',
  'destinationCountryName': 'United States',
  'handoff': 'bring_in',
  'handoffToArrange': true,
  'shipMode': 'air',
  'location': {
    'id': 'to_us_guinea',
    'label': 'Kaloum office',
    'address': 'Rue KA-020, Kaloum, Conakry',
  },
  'startedBy': 'receiver',
  'payer': 'receiver',
  'sender': {'name': 'Mamadou Bah', 'phoneE164': '+224620000000'},
  'receiver': {
    'name': 'Awa Diallo',
    'phoneE164': '+16025550123',
    'address': {
      'street': '12 Main St',
      'apartment': 'Apt 4B',
      'city': 'Phoenix',
      'state': 'AZ',
      'zip': '85001',
    },
  },
  'toUs': {
    'arrival': {'city': 'New York', 'state': 'NY'},
    'dropoff': {
      'label': 'Kaloum office',
      'address': 'Rue KA-020, Kaloum, Conakry',
    },
    'receiverOutsideArrivalState': true,
    'handover': {'mode': 'undecided', 'mailCents': null},
    'handoverWish': 'mail',
    'dropoffMessage': {'status': 'switched_off'},
    ...toUs,
  },
  'pieces': [
    {
      'id': 'p1',
      'kind': 'box',
      'description': 'Phone',
      'inside': {
        'electronics': [
          {
            'id': 'phone',
            'quantity': 1,
            'paidCents': 800000000,
            'currency': 'GNF',
            'condition': 'new',
          },
        ],
        'goods': <String>[],
      },
    },
  ],
  'status': status,
  'createdAt': DateTime.fromMillisecondsSinceEpoch(_nowMs - 3600000),
  ...extra,
});

const _route = ToUsBizRoute(
  draft: ToUsBizRouteDraft(
    on: true,
    label: 'Kaloum office',
    address: 'Rue KA-020, Kaloum, Conakry',
    phone: '+224620000000',
    arrivalCity: 'New York',
    arrivalState: 'NY',
  ),
  updatedByLaawol: true,
);

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  String lang = 'en',
  double width = 430,
  double text = 1,
  double height = 6000,
}) async {
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: Locale(lang),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      builder: (context, app) => MediaQuery(
        data: MediaQuery.of(
          context,
        ).copyWith(textScaler: TextScaler.linear(text)),
        child: app!,
      ),
      home: child,
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await revealEstimatePart(tester, finder, key: key);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  group('the request card', () {
    Widget card(PackageRequest request) => Scaffold(
      body: BusinessRequestsList(
        requests: [request],
        stage: BusinessRequestStage.needsEstimate,
        service: FakePackageRequests(),
        onOpen: (_) {},
        onAgreedByPhone: (_) {},
        nowMs: _nowMs,
      ),
    );

    testWidgets('says the route, who started, who pays, where they live', (
      tester,
    ) async {
      await _pump(tester, card(_req()));
      expect(find.text('Guinea → USA'), findsOneWidget);
      // The route line's plane, and the big AIR label (Guinea -> USA always
      // flies: docs/REQUEST_REMINDERS.md §3).
      expect(find.byIcon(Icons.flight), findsNWidgets(2));
      expect(find.byKey(const Key('request-mode-label:air')), findsOneWidget);
      expect(find.text('Lives far from New York'), findsOneWidget);
      expect(find.text('Asked: mail it on'), findsOneWidget);
      expect(
        find.text('Started by: receiver · Pays: receiver'),
        findsOneWidget,
      );
      expect(find.text('Lives in Phoenix, AZ'), findsOneWidget);
      // No day is asked on this route, so none is missing.
      expect(find.textContaining('No day given'), findsNothing);
    });

    testWidgets('says the hand-over once decided', (tester) async {
      await _pump(
        tester,
        card(
          _req(
            toUs: const {
              'handover': {'mode': 'mail', 'mailCents': 2500},
            },
          ),
        ),
      );
      expect(find.text(r'Mail it on · $25.00'), findsOneWidget);
      expect(find.text('Asked: mail it on'), findsNothing);
    });

    testWidgets('any other request has none of it', (tester) async {
      await _pump(
        tester,
        card(_req(extra: const {'direction': null, 'toUs': null})),
      );
      expect(find.byKey(const Key('to-us-biz-badge')), findsNothing);
      expect(find.textContaining('No day given'), findsOneWidget);
    });

    testWidgets('French on a 320 px phone, large text', (tester) async {
      await _pump(tester, card(_req()), lang: 'fr', width: 320, text: 1.6);
      expect(find.text('Guinée → USA'), findsOneWidget);
      expect(find.text('Habite loin de New York'), findsOneWidget);
      expect(
        find.text('Demandé par : le destinataire · Paie : le destinataire'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });

    testWidgets('Expected in the Waiting list says the route too', (
      tester,
    ) async {
      await _pump(
        tester,
        Scaffold(
          body: SingleChildScrollView(
            child: ExpectedRequestCard(request: _req(status: 'confirmed')),
          ),
        ),
        lang: 'fr',
        width: 320,
      );
      expect(find.text('Guinée → USA'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('the staff page', () {
    Future<_FakeToUs> open(
      WidgetTester tester,
      PackageRequest request, {
      List<Uri>? links,
      String lang = 'en',
      double width = 430,
      double text = 1,
    }) async {
      final fake = FakePackageRequests()..initialDocs['r1'] = request;
      final toUs = _FakeToUs();
      await _pump(
        tester,
        PackageEstimateScreen(
          businessId: 'b1',
          requestId: 'r1',
          initial: request,
          service: fake,
          myUid: 'me',
          nowMs: () => _nowMs,
          onCall: (_) async {},
          toUsService: toUs,
          onOpenLink: (uri) async {
            links?.add(uri);
            return true;
          },
        ),
        lang: lang,
        width: width,
        text: text,
      );
      return toUs;
    }

    testWidgets('starts from the wish; the mailing price is saved', (
      tester,
    ) async {
      final toUs = await open(tester, _req());
      expect(
        find.text('12 Main St, Apt 4B, Phoenix, AZ 85001'),
        findsOneWidget,
      );
      expect(find.text('Started by: receiver'), findsOneWidget);
      expect(find.text('Lives far from New York'), findsOneWidget);
      expect(find.text('Asked: mail it on'), findsOneWidget);
      expect(find.text('Receiver in the USA'), findsOneWidget);
      expect(find.text('Air price · Price coming'), findsOneWidget);
      expect(find.text('The receiver pays the mailing.'), findsOneWidget);
      expect(find.text('After arrival in New York'), findsOneWidget);
      expect(find.textContaining('8,000,000 GNF'), findsOneWidget);
      await tester.enterText(
        find.byKey(const Key('to-us-biz-mail-price')),
        '20000',
      );
      await _tap(tester, 'to-us-biz-save');
      expect(
        find.text(r'Enter a mailing price between $0 and $10,000.'),
        findsOneWidget,
      );
      expect(toUs.saves, isEmpty);
      await tester.enterText(
        find.byKey(const Key('to-us-biz-mail-price')),
        '25.50',
      );
      await _tap(tester, 'to-us-biz-save');
      expect(toUs.saves.single, {
        'action': 'to_us_handover',
        'businessId': 'b1',
        'requestId': 'r1',
        'mode': 'mail',
        'mailCents': 2550,
      });
      expect(find.text('Saved.'), findsOneWidget);
    });

    testWidgets('pick up sends no price; a refusal is said in words', (
      tester,
    ) async {
      final toUs = await open(tester, _req());
      toUs.refuse = FakePackageRequests.failure('failed-precondition', {
        'reason': 'request_closed',
      });
      await _tap(tester, 'to-us-biz-pickup');
      expect(find.byKey(const Key('to-us-biz-mail-price')), findsNothing);
      await _tap(tester, 'to-us-biz-save');
      expect(toUs.saves.single.containsKey('mailCents'), isFalse);
      expect(find.byKey(const Key('to-us-biz-error')), findsOneWidget);
    });

    testWidgets('a saved choice shows no Save until it changes', (
      tester,
    ) async {
      await open(
        tester,
        _req(
          toUs: const {
            'handover': {'mode': 'pickup', 'atMs': 5},
          },
        ),
      );
      expect(find.byKey(const Key('to-us-biz-save')), findsNothing);
      await _tap(tester, 'to-us-biz-mail');
      expect(find.byKey(const Key('to-us-biz-save')), findsOneWidget);
    });

    testWidgets('shares the drop-off address on WhatsApp', (tester) async {
      final links = <Uri>[];
      await open(tester, _req(), links: links);
      expect(find.text('Tell Mamadou Bah where to bring it'), findsOneWidget);
      await _tap(tester, 'to-us-biz-share');
      expect(links.single.path, '/224620000000');
      expect(
        links.single.queryParameters['text'],
        startsWith(
          'Bring the package to Kaloum office, Rue KA-020, Kaloum, Conakry. '
          'Request R-GWYFF.',
        ),
      );
    });

    testWidgets('a hidden number is never put in the link', (tester) async {
      final links = <Uri>[];
      await open(
        tester,
        _req(extra: const {'contactSealed': true}),
        links: links,
      );
      await _tap(tester, 'to-us-biz-share');
      expect(links.single.path, '/');
    });

    testWidgets('no share when the sender started it', (tester) async {
      await open(
        tester,
        _req(
          toUs: const {
            'dropoffMessage': {'status': 'not_needed'},
          },
        ),
      );
      expect(find.byKey(const Key('to-us-biz-share')), findsNothing);
    });

    testWidgets('French: the country and the heading are for the company', (
      tester,
    ) async {
      await open(tester, _req(), lang: 'fr');
      expect(find.textContaining('United States'), findsNothing);
      expect(find.textContaining('États-Unis'), findsOneWidget);
      // docs/BUSINESS_REQUEST_SIMPLE.md: "What they send".
      expect(find.text('Ce qu’ils envoient'), findsOneWidget);
      expect(find.text('Qu’envoyez-vous ?'), findsNothing);
    });

    testWidgets('another request has no such card', (tester) async {
      await open(tester, _req(extra: const {'direction': null}));
      expect(find.byKey(const Key('to-us-biz-staff')), findsNothing);
    });

    testWidgets('French on a 320 px phone, large text', (tester) async {
      await open(tester, _req(), lang: 'fr', width: 320, text: 1.5);
      expect(find.text('Qui paie ?'), findsOneWidget);
      expect(find.text('Retrait à New York'), findsOneWidget);
      expect(find.text('Envoyer par la poste'), findsOneWidget);
      expect(find.text('Dites à Mamadou Bah où l’apporter'), findsOneWidget);
      expect(find.text('Partager sur WhatsApp'), findsOneWidget);
      expect(find.textContaining('8\u00a0000\u00a0000 GNF'), findsOneWidget);
      expect(tester.takeException(), isNull);
      for (final key in ['pickup', 'mail', 'save', 'share']) {
        expect(
          tester.getSize(find.byKey(Key('to-us-biz-$key'))).height,
          greaterThanOrEqualTo(44),
          reason: key,
        );
      }
    });
  });

  group('the route settings', () {
    Future<_FakeToUs> open(
      WidgetTester tester, {
      ToUsBizRoute? route,
      bool canEdit = true,
      String lang = 'en',
      double width = 430,
      double text = 1,
      double height = 9000,
      Duration wait = Duration.zero,
    }) async {
      final toUs = _FakeToUs(route: route)..wait = wait;
      await _pump(
        tester,
        PackageRequestSettingsScreen(
          businessId: 'b1',
          canEdit: canEdit,
          service: FakePackageRequests()
            ..settings = const PackageRequestSettings(requestSlug: 'keetah'),
          locations: (_) => Stream.value(const []),
          toUsService: toUs,
        ),
        lang: lang,
        width: width,
        text: text,
        height: height,
      );
      return toUs;
    }

    testWidgets('never set up: the switch alone; on asks for the office', (
      tester,
    ) async {
      final toUs = await open(tester);
      expect(
        find.text('We ship from Guinea to the USA by air'),
        findsOneWidget,
      );
      expect(find.byKey(const Key('to-us-route-address')), findsNothing);
      expect(find.byKey(const Key('to-us-route-save')), findsNothing);

      await _tap(tester, 'to-us-route-on');
      await _tap(tester, 'to-us-route-save');
      expect(
        find.text('Enter your office address in Conakry.'),
        findsOneWidget,
      );
      expect(toUs.saves, isEmpty);

      await tester.enterText(
        find.byKey(const Key('to-us-route-address')),
        'Rue KA-020, Kaloum',
      );
      await tester.enterText(
        find.byKey(const Key('to-us-route-phone')),
        '620000000',
      );
      // The state first, from every US state; then a city of it.
      await _tap(tester, 'to-us-route-city');
      await tester.enterText(
        find.byKey(const Key('lot-option-search')),
        'new york',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('New York').last);
      await tester.pumpAndSettle();
      await _tap(tester, 'to-us-route-city');
      await tester.enterText(
        find.byKey(const Key('lot-option-search')),
        'new york',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('New York').last);
      await tester.pumpAndSettle();
      await _tap(tester, 'to-us-route-save');

      expect(toUs.saves.single, {
        'action': 'to_us_route',
        'businessId': 'b1',
        'originCountryId': 'guinea',
        'on': true,
        'dropoff': {
          'label': '',
          'address': 'Rue KA-020, Kaloum',
          'phoneE164': '+224620000000',
        },
        'arrival': {'city': 'New York', 'state': 'NY'},
        'weightUnit': 'lb',
        'air': {'items': <Object?>[], 'perLbCents': <String, Object?>{}},
      });
      expect(find.text('Saved.'), findsOneWidget);
    });

    testWidgets('a city not in the list is typed; another state clears it', (
      tester,
    ) async {
      final toUs = await open(tester, route: _route);
      expect(find.text('Set up by Laawol'), findsOneWidget);
      await _tap(tester, 'to-us-route-city');
      await tester.enterText(find.byKey(const Key('lot-option-search')), 'zzz');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Other city'));
      await tester.pumpAndSettle();
      await tester.enterText(
        find.byKey(const Key('to-us-route-city-typed')),
        'Valley Stream',
      );
      await _tap(tester, 'to-us-route-save');
      expect(toUs.saves.single['arrival'], {
        'city': 'Valley Stream',
        'state': 'NY',
      });
      // It opens again as typed, not as a city of the list.
      expect(find.byKey(const Key('to-us-route-city-typed')), findsOneWidget);

      await _tap(tester, 'to-us-route-state');
      await tester.enterText(
        find.byKey(const Key('lot-option-search')),
        'ariz',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Arizona'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('to-us-route-city-typed')), findsNothing);
      await _tap(tester, 'to-us-route-save');
      expect(
        find.text('Enter the US city where packages arrive.'),
        findsOneWidget,
      );
      expect(toUs.saves, hasLength(1));
    });

    testWidgets('prices use the price list editor; a bad one opens it', (
      tester,
    ) async {
      final toUs = await open(tester, route: _route);
      await _tap(tester, 'to-us-route-prices');
      const field = Key('ppl-rate-field:guinea:air:general');
      await tester.enterText(find.byKey(field), '1.2.3');
      await _tap(tester, 'to-us-route-prices');
      expect(find.byKey(field), findsNothing);
      await _tap(tester, 'to-us-route-save');
      expect(find.byKey(const Key('to-us-route-error')), findsOneWidget);
      expect(find.byKey(field), findsOneWidget);
      await tester.enterText(find.byKey(field), '9');
      await _tap(tester, 'to-us-route-save');
      expect((toUs.saves.single['air'] as Map)['perLbCents'], {'general': 900});
    });

    testWidgets('office hours are sent once a day is open', (tester) async {
      final toUs = await open(tester, route: _route);
      await _tap(tester, 'to-us-route-hours');
      final monday = find.descendant(
        of: find.byKey(const Key('to-us-route-day:mon')),
        matching: find.byType(Switch),
      );
      await tester.tap(monday);
      await tester.pumpAndSettle();
      expect(
        find.descendant(
          of: find.byKey(const Key('to-us-route-day:mon')),
          matching: find.textContaining(RegExp(r'^9:00\sAM$')),
        ),
        findsOneWidget,
      );
      await _tap(tester, 'to-us-route-save');
      final hours = (toUs.saves.single['dropoff'] as Map)['hours'] as Map;
      expect(hours['mon'], {'open': true, 'from': '09:00', 'to': '18:00'});
      expect((hours['tue'] as Map)['open'], isFalse);
    });

    testWidgets('typing is kept when the route changes under it', (
      tester,
    ) async {
      final toUs = await open(tester, route: _route);
      await tester.enterText(
        find.byKey(const Key('to-us-route-label')),
        'Matam',
      );
      toUs.routes.add(const ToUsBizRoute());
      await tester.pumpAndSettle();
      expect(find.text('Matam'), findsOneWidget);
    });

    testWidgets('on a phone: down to the end and back up, the route is not '
        'loaded again and what was typed stays', (tester) async {
      final toUs = await open(
        tester,
        route: _route,
        height: 850,
        wait: const Duration(milliseconds: 300),
      );
      final page = find.byKey(const Key('request-settings'));
      final address = find.byKey(const Key('to-us-route-address'));
      await tester.ensureVisible(address);
      await tester.pumpAndSettle();
      await tester.enterText(address, 'Nongo, Conakry');
      // A field being typed in is never thrown away; any other one was.
      FocusManager.instance.primaryFocus?.unfocus();
      await tester.pumpAndSettle();
      final accept = find.byKey(const Key('settings-accept'));
      for (var i = 0; i < 8; i++) {
        await tester.drag(page, const Offset(0, -700));
        await tester.pump(const Duration(milliseconds: 20));
      }
      await tester.pumpAndSettle();
      expect(accept.hitTestable(), findsNothing);
      for (var i = 0; i < 8; i++) {
        await tester.drag(page, const Offset(0, 700));
        await tester.pump(const Duration(milliseconds: 20));
      }
      await tester.pumpAndSettle();
      expect(accept.hitTestable(), findsOneWidget);
      expect(find.text('Nongo, Conakry'), findsOneWidget);
      expect(toUs.reads, 1);
    });

    testWidgets('staff read it and cannot change it', (tester) async {
      await open(tester, route: _route, canEdit: false);
      expect(find.byKey(const Key('to-us-route-save')), findsNothing);
      expect(find.text('Rue KA-020, Kaloum, Conakry'), findsOneWidget);
      final toggle = tester.widget<SwitchListTile>(
        find.byKey(const Key('to-us-route-on')),
      );
      expect(toggle.onChanged, isNull);
    });

    testWidgets('a read that never answers ends in Retry', (tester) async {
      final toUs = _FakeToUs()..silent = true;
      tester.view.physicalSize = const Size(430, 9000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: PackageRequestSettingsScreen(
            businessId: 'b1',
            canEdit: true,
            service: FakePackageRequests(),
            locations: (_) => Stream.value(const []),
            toUsService: toUs,
          ),
        ),
      );
      await tester.pump();
      await tester.pump(const Duration(seconds: 21));
      expect(find.text('Try again'), findsOneWidget);
    });

    testWidgets('French on a 320 px phone, large text, all of it open', (
      tester,
    ) async {
      await open(tester, route: _route, lang: 'fr', width: 320, text: 1.3);
      expect(find.text('Paramètres du trajet'), findsOneWidget);
      expect(find.text('Configuré par Laawol'), findsOneWidget);
      expect(find.text('Bureau à Conakry'), findsOneWidget);
      await _tap(tester, 'to-us-route-prices');
      await _tap(tester, 'to-us-route-hours');
      final monday = find.descendant(
        of: find.byKey(const Key('to-us-route-day:mon')),
        matching: find.byType(Switch),
      );
      await tester.tap(monday);
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      for (final key in ['state', 'city', 'prices', 'hours', 'save']) {
        expect(
          tester.getSize(find.byKey(Key('to-us-route-$key'))).height,
          greaterThanOrEqualTo(44),
          reason: key,
        );
      }
    });
  });
}
