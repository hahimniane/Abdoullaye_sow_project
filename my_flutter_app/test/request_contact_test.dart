import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/business_requests_screen.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';

import 'fixtures/fake_package_requests.dart';

/// docs/REQUEST_CONTACT.md: the customer's number stays hidden until they
/// accept. A sealed request has empty phone numbers and `contactSealed`.

final _nowMs = DateTime.utc(2026, 10, 22, 16).millisecondsSinceEpoch;

PackageRequest _req(String id, String status, {bool sealed = false}) =>
    PackageRequest.fromMap(id, {
      'businessId': 'b1',
      'code': 'R-${id.toUpperCase()}AAAA',
      'handoff': 'bring_in',
      'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
      'plannedDate': '2026-10-24',
      'foundVia': 'laawol',
      if (sealed) 'contactSealed': true,
      'sender': {
        'name': 'Fatou Diallo',
        'phoneE164': sealed ? '' : '+19175551234',
        'uid': 'u1',
      },
      'receiver': {
        'name': 'Mariama Bah',
        'phoneE164': sealed ? '' : '+224621234567',
      },
      'destinationCountryId': 'guinea',
      'destinationCountryName': 'Guinea',
      'pieces': [
        {'id': 'p1', 'kind': 'barrel', 'estimateCents': 12000},
      ],
      'status': status,
      if (status == 'estimate_sent')
        'estimate': {
          'version': 1,
          'totalCents': 12000,
          'pieces': [
            {'id': 'p1', 'cents': 12000},
          ],
        },
      'whatsappUnreachable': sealed,
      'createdAt': DateTime.fromMillisecondsSinceEpoch(_nowMs - 3600000),
    });

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
}) async {
  tester.view.physicalSize = const Size(430, 2400);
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

Future<void> _openEstimate(
  WidgetTester tester,
  PackageRequest request, {
  Locale locale = const Locale('en'),
}) async {
  final fake = FakePackageRequests()..initialDocs[request.id] = request;
  await _pump(
    tester,
    PackageEstimateScreen(
      businessId: 'b1',
      requestId: request.id,
      service: fake,
      myUid: 'me',
      nowMs: () => _nowMs,
      onCall: (_) async {},
    ),
    locale: locale,
  );
}

void main() {
  test('contactSealed reads true only when the server says true', () {
    expect(_req('a', 'new', sealed: true).contactSealed, isTrue);
    expect(_req('a', 'new').contactSealed, isFalse);
    final sealed = _req('a', 'new', sealed: true);
    expect(sealed.senderPhone, isEmpty);
    expect(sealed.senderName, 'Fatou Diallo');
  });

  group('the estimate screen', () {
    testWidgets('sealed: names stay, number replaced by the lock line',
        (tester) async {
      await _openEstimate(tester, _req('a', 'estimate_sent', sealed: true));
      expect(find.text('Fatou Diallo'), findsWidgets);
      expect(find.textContaining('Mariama Bah'), findsOneWidget);
      expect(
        find.text('The number appears when the customer accepts the price'),
        findsOneWidget,
      );
      expect(find.byKey(const Key('estimate-call-customer')), findsNothing);
      expect(find.byKey(const Key('estimate-agreed-by-phone')), findsNothing);
      expect(find.textContaining('+1'), findsNothing);
      expect(
        find.text('Customer not reachable on WhatsApp yet'),
        findsOneWidget,
      );
    });

    testWidgets('not sealed: number, call and agreed-by-phone as before',
        (tester) async {
      await _openEstimate(tester, _req('a', 'estimate_sent'));
      expect(find.byKey(const Key('estimate-call-customer')), findsOneWidget);
      expect(find.byKey(const Key('estimate-agreed-by-phone')), findsOneWidget);
      expect(find.byKey(const Key('request-contact-lock')), findsNothing);
    });

    testWidgets('sealed, in French', (tester) async {
      await _openEstimate(
        tester,
        _req('a', 'estimate_sent', sealed: true),
        locale: const Locale('fr'),
      );
      expect(
        find.text('Le numéro apparaît quand le client accepte le prix'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });
  });

  group('the request card', () {
    Future<void> openList(WidgetTester tester, PackageRequest r) => _pump(
      tester,
      Scaffold(
        body: BusinessRequestsList(
          requests: [r],
          stage: BusinessRequestStage.waitingForCustomer,
          service: FakePackageRequests(),
          onOpen: (_) {},
          onAgreedByPhone: (_) {},
          nowMs: _nowMs,
        ),
      ),
    );

    testWidgets('sealed: lock line, no Customer agreed by phone',
        (tester) async {
      await openList(tester, _req('a', 'estimate_sent', sealed: true));
      expect(find.byKey(const Key('request-contact-lock')), findsOneWidget);
      expect(
        find.byKey(const ValueKey('request-agreed-by-phone:a')),
        findsNothing,
      );
    });

    testWidgets('not sealed: Customer agreed by phone stays', (tester) async {
      await openList(tester, _req('a', 'estimate_sent'));
      expect(find.byKey(const Key('request-contact-lock')), findsNothing);
      expect(
        find.byKey(const ValueKey('request-agreed-by-phone:a')),
        findsOneWidget,
      );
    });
  });

  testWidgets('contact_hidden reads in both languages', (tester) async {
    late AppLocalizations en;
    late AppLocalizations fr;
    await _pump(tester, Builder(builder: (c) {
      en = AppLocalizations.of(c)!;
      return const SizedBox();
    }));
    await _pump(tester, Builder(builder: (c) {
      fr = AppLocalizations.of(c)!;
      return const SizedBox();
    }), locale: const Locale('fr'));
    const refusal = RequestRefusal(
      code: 'failed-precondition',
      reasons: ['contact_hidden'],
    );
    expect(
      requestRefusalText(en, refusal),
      'Only the customer can accept this price. Their number appears when they do.',
    );
    expect(
      requestRefusalText(fr, refusal),
      'Seul le client peut accepter ce prix. Son numéro apparaît à ce moment-là.',
    );
  });
}
