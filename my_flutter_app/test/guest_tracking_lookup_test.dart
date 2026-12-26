import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/models/guest_tracking_result.dart';
import 'package:my_flutter_app/providers/language_provider.dart';
import 'package:my_flutter_app/services/guest_tracking_service.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/guest_tracking_lookup.dart';
import 'package:provider/provider.dart';

class _FakeGuestTrackingService implements GuestTrackingLookupService {
  _FakeGuestTrackingService(this.handler);

  final Future<GuestTrackingResult> Function(String identifier) handler;
  final List<String> identifiers = [];

  @override
  Future<GuestTrackingResult> lookup(String identifier) {
    identifiers.add(identifier);
    return handler(identifier);
  }

  final List<({String trackingCode, String email})> claims = [];

  @override
  Future<String> claimQuoteRequest({
    required String trackingCode,
    required String email,
  }) async {
    claims.add((trackingCode: trackingCode, email: email));
    return 'request-id';
  }
}

const _success = GuestTrackingResult.found(
  GuestTrackingRecord(
    trackingCode: 'BS-K7M4P2',
    service: GuestTrackingServiceType.barrel,
    stage: GuestTrackingStage.inTransit,
    updatedAt: null,
  ),
);

Future<void> _pumpLookup(
  WidgetTester tester,
  GuestTrackingLookupService service, {
  Locale locale = const Locale('en'),
  VoidCallback? onSignIn,
  String? initialCode,
}) async {
  final language = LanguageProvider()..setLanguage(locale.languageCode);
  await tester.pumpWidget(
    ChangeNotifierProvider.value(
      value: language,
      child: MaterialApp(
        theme: AppTheme.light,
        locale: locale,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        supportedLocales: AppLocalizations.supportedLocales,
        home: Scaffold(
          body: SafeArea(
            child: GuestTrackingLookup(
              service: service,
              initialCode: initialCode,
              onSignIn: onSignIn ?? () {},
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pump();
}

Future<void> _enterAndSubmit(
  WidgetTester tester, [
  String identifier = 'bs k7m4p2',
]) async {
  await tester.enterText(find.byType(TextField), identifier);
  await tester.tap(find.text('Track'));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('success uppercases input and shows only public status fields', (
    tester,
  ) async {
    var signInCalls = 0;
    final service = _FakeGuestTrackingService((_) async => _success);
    await _pumpLookup(tester, service, onSignIn: () => signInCalls += 1);

    expect(find.text('Booking or tracking number'), findsOneWidget);
    expect(find.byType(TextField).evaluate().single.widget, isA<TextField>());
    expect(
      (tester.widget<TextField>(find.byType(TextField))).autofocus,
      isFalse,
    );

    await _enterAndSubmit(tester);

    expect(service.identifiers, ['BS K7M4P2']);
    expect(find.text('Tracking found'), findsOneWidget);
    expect(find.text('BS-K7M4P2'), findsOneWidget);
    expect(find.text('Barrel shipping'), findsOneWidget);
    expect(find.text('In transit'), findsOneWidget);
    expect(find.textContaining('For privacy'), findsOneWidget);
    expect(find.textContaining('receiver'), findsNothing);
    expect(find.textContaining(r'$'), findsNothing);

    await tester.drag(find.byType(ListView), const Offset(0, -300));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign in for full details'));
    expect(signInCalls, 1);
    await tester.tap(find.text('Track another number'));
    await tester.pump();
    expect(find.text('Tracking found'), findsNothing);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      '',
    );
  });

  testWidgets('not found is neutral and lets the guest try another number', (
    tester,
  ) async {
    final service = _FakeGuestTrackingService(
      (_) async => const GuestTrackingResult.notFound(),
    );
    await _pumpLookup(tester, service);
    await _enterAndSubmit(tester);

    expect(find.text('We could not find that number'), findsOneWidget);
    expect(
      find.text(
        'Check the number on your confirmation or receipt and try again.',
      ),
      findsOneWidget,
    );
  });

  testWidgets('required and malformed values show inline validation', (
    tester,
  ) async {
    final service = _FakeGuestTrackingService((_) async => _success);
    await _pumpLookup(tester, service);

    await tester.tap(find.text('Track'));
    await tester.pump();
    expect(find.text('Enter your booking or tracking number.'), findsOneWidget);

    await tester.enterText(find.byType(TextField), '***');
    await tester.tap(find.text('Track'));
    await tester.pump();
    expect(
      find.text('Enter a valid booking or tracking number.'),
      findsOneWidget,
    );
    expect(service.identifiers, isEmpty);
  });

  testWidgets('loading disables repeat submission and shows progress', (
    tester,
  ) async {
    final completion = Completer<GuestTrackingResult>();
    final service = _FakeGuestTrackingService((_) => completion.future);
    await _pumpLookup(tester, service);

    await tester.enterText(find.byType(TextField), 'BS-K7M4P2');
    await tester.tap(find.text('Track'));
    await tester.pump();

    expect(service.identifiers, hasLength(1));
    expect(find.text('Checking status…'), findsOneWidget);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    await tester.tap(find.text('Checking status…'), warnIfMissed: false);
    await tester.testTextInput.receiveAction(TextInputAction.search);
    await tester.pump();
    expect(service.identifiers, hasLength(1));

    completion.complete(_success);
    await tester.pumpAndSettle();
    expect(find.text('Tracking found'), findsOneWidget);
  });

  testWidgets('rate limiting and outages use safe localized messages', (
    tester,
  ) async {
    final rateLimited = _FakeGuestTrackingService(
      (_) => throw const GuestTrackingFailure(
        GuestTrackingFailureKind.rateLimited,
      ),
    );
    await _pumpLookup(tester, rateLimited);
    await _enterAndSubmit(tester);
    expect(find.textContaining('Too many checks'), findsOneWidget);
    expect(find.textContaining('resource-exhausted'), findsNothing);

    final unavailable = _FakeGuestTrackingService(
      (_) => throw const GuestTrackingFailure(
        GuestTrackingFailureKind.unavailable,
      ),
    );
    await _pumpLookup(tester, unavailable);
    await _enterAndSubmit(tester);
    expect(find.textContaining('temporarily unavailable'), findsOneWidget);
    expect(find.textContaining('Firebase'), findsNothing);
  });

  testWidgets('French success fits a narrow Samsung-sized surface', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final service = _FakeGuestTrackingService((_) async => _success);
    await _pumpLookup(tester, service, locale: const Locale('fr'));
    expect(find.text('Numéro de réservation ou de suivi'), findsOneWidget);

    await tester.enterText(find.byType(TextField), 'bs-k7m4p2');
    await tester.tap(find.text('Suivre'));
    await tester.pumpAndSettle();

    expect(find.text('Suivi trouvé'), findsOneWidget);
    expect(find.text('Expédition de barils'), findsOneWidget);
    expect(find.text('En transit'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('a code handed in by the caller is looked up unasked', (
    tester,
  ) async {
    // A guest tapping their own paid order used to land here on an empty
    // search, being asked for the number the app was already holding.
    final service = _FakeGuestTrackingService((_) async => _success);
    await _pumpLookup(tester, service, initialCode: 'BS-K7M4P2');
    await tester.pumpAndSettle();

    expect(service.identifiers, ['BS-K7M4P2']);
    expect(find.text('Tracking found'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('a container line code parses instead of failing as unsupported', () {
    // `lookupGuestTracking` answers CL- codes with service "container";
    // before the app knew it, the parse threw and the guest saw "temporarily
    // unavailable" for a code that was found.
    final result = GuestTrackingResult.fromMap({
      'version': 1,
      'found': true,
      'record': {
        'trackingCode': 'CL-K7M4P2',
        'service': 'container',
        'stage': 'in_transit',
        'updatedAtMs': 1767225600000,
      },
    });
    expect(result.record!.service, GuestTrackingServiceType.container);
    expect(result.record!.stage, GuestTrackingStage.inTransit);
    for (final stage in [
      'waiting_container',
      'booked',
      'in_transit',
      'arrived',
    ]) {
      expect(
        () => GuestTrackingRecord.fromMap({
          'trackingCode': 'CL-K7M4P2',
          'service': 'container',
          'stage': stage,
        }),
        returnsNormally,
      );
    }
  });

  // A package dropped off before any container has a stage of its own; the
  // lookup used to refuse it as "unsupported" and show a failure for a code
  // that was found.
  for (final (locale, stage) in [
    (const Locale('en'), 'Received, waiting for a container'),
    (const Locale('fr'), "Reçu, en attente d'un conteneur"),
  ]) {
    testWidgets('a waiting package reads as received, not as an error '
        '(${locale.languageCode})', (tester) async {
      final service = _FakeGuestTrackingService(
        (_) async => GuestTrackingResult.fromMap({
          'version': 1,
          'found': true,
          'record': {
            'trackingCode': 'CL-K7M4P2',
            'service': 'container',
            'stage': 'waiting_container',
          },
        }),
      );
      await _pumpLookup(
        tester,
        service,
        initialCode: 'CL-K7M4P2',
        locale: locale,
      );
      await tester.pumpAndSettle();
      expect(find.text(stage), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  for (final (locale, label, stage) in [
    (const Locale('en'), 'Air shipment', 'In the air'),
    (const Locale('fr'), 'Envoi par avion', 'En vol'),
  ]) {
    testWidgets('a package that flies is labelled as an air shipment '
        '(${locale.languageCode})', (tester) async {
      final service = _FakeGuestTrackingService(
        (_) async => const GuestTrackingResult.found(
          GuestTrackingRecord(
            trackingCode: 'CL-K7M4P2',
            service: GuestTrackingServiceType.container,
            stage: GuestTrackingStage.inTransit,
            air: true,
          ),
        ),
      );
      await _pumpLookup(
        tester,
        service,
        initialCode: 'CL-K7M4P2',
        locale: locale,
      );
      await tester.pumpAndSettle();
      expect(find.text(label), findsOneWidget);
      expect(find.text(stage), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  for (final (locale, label, stage) in [
    // A package at sea reads the website tracking page's words (12/17).
    (const Locale('en'), 'Container shipment', 'At sea'),
    (const Locale('fr'), 'Envoi en conteneur', 'En mer'),
  ]) {
    testWidgets('a container line is labelled as a container shipment '
        '(${locale.languageCode})', (tester) async {
      final service = _FakeGuestTrackingService(
        (_) async => const GuestTrackingResult.found(
          GuestTrackingRecord(
            trackingCode: 'CL-K7M4P2',
            service: GuestTrackingServiceType.container,
            stage: GuestTrackingStage.inTransit,
          ),
        ),
      );
      await _pumpLookup(
        tester,
        service,
        initialCode: 'CL-K7M4P2',
        locale: locale,
      );
      await tester.pumpAndSettle();

      // In the search field (handed in) and as the found record's heading.
      expect(find.text('CL-K7M4P2'), findsNWidgets(2));
      expect(find.text(label), findsOneWidget);
      expect(find.text(stage), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  // Owner decision 2026-10-18: a collected package's pickup fee is its own
  // row, once, inside the final price (Barrel $90 · Box $40 · Pickup fee $20
  // · Total $150).
  for (final (locale, label, amount) in [
    (const Locale('en'), 'Pickup fee', r'$20.00'),
    (const Locale('fr'), 'Frais de collecte', r'$20.00'),
  ]) {
    testWidgets('a collected package shows its pickup fee as its own row '
        '(${locale.languageCode})', (tester) async {
      final service = _FakeGuestTrackingService(
        (_) async => GuestTrackingResult.fromMap({
          'version': 1,
          'found': true,
          'record': {
            'trackingCode': 'CL-K7M4P2',
            'service': 'container',
            'stage': 'waiting_container',
            'payment': {
              'priceCents': 15000,
              'pickupFeeCents': 2000,
              'paidCents': 5000,
              'balanceCents': 10000,
            },
          },
        }),
      );
      await _pumpLookup(
        tester,
        service,
        initialCode: 'CL-K7M4P2',
        locale: locale,
      );
      await tester.pumpAndSettle();
      final row = find.byKey(const Key('guest-tracking-pickup-fee'));
      expect(row, findsOneWidget);
      expect(tester.widget<Text>(row).data, contains(amount.substring(1)));
      expect(find.text(label), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }

  test('no pickup fee, or an older server, adds no row and never exceeds '
      'the price', () {
    GuestTrackingRecord parse(Map<String, Object?> payment) =>
        GuestTrackingRecord.fromMap({
          'trackingCode': 'CL-K7M4P2',
          'service': 'container',
          'stage': 'booked',
          'payment': payment,
        });
    expect(parse({'priceCents': 15000}).payment!.pickupFeeCents, 0);
    expect(
      parse({
        'priceCents': 1000,
        'pickupFeeCents': 5000,
      }).payment!.pickupFeeCents,
      1000,
    );
  });

  test('a sailed container line reads its shipping details, nothing else', () {
    GuestTrackingRecord parse(String service, Object? shipping) =>
        GuestTrackingRecord.fromMap({
          'trackingCode': 'CL-K7M4P2',
          'service': service,
          'stage': 'in_transit',
          'shipping': shipping,
        });
    final shipping = parse('container', {
      'shippingLine': ' Maersk ',
      'containerNumber': 'MSKU1234565',
      'bookingNumber': '',
      'receiverName': 'must be ignored',
    }).shipping!;
    expect(shipping.shippingLine, 'Maersk');
    expect(shipping.containerNumber, 'MSKU1234565');
    expect(shipping.bookingNumber, '');
    expect(parse('container', {'bookingNumber': '  '}).shipping, isNull);
    expect(parse('container', 'MSKU1234565').shipping, isNull);
    expect(parse('container', null).shipping, isNull);
    expect(
      parse('barrel', {'containerNumber': 'MSKU1234565'}).shipping,
      isNull,
    );
  });

  for (final (locale, title, line, booking) in [
    (const Locale('en'), 'Shipping details', 'Shipping line', 'Booking number'),
    (
      const Locale('fr'),
      "Informations d'expédition",
      'Compagnie maritime',
      'Numéro de réservation',
    ),
  ]) {
    testWidgets('a sailed container shows the ship details '
        '(${locale.languageCode})', (tester) async {
      final service = _FakeGuestTrackingService(
        (_) async => const GuestTrackingResult.found(
          GuestTrackingRecord(
            trackingCode: 'CL-K7M4P2',
            service: GuestTrackingServiceType.container,
            stage: GuestTrackingStage.inTransit,
            shipping: GuestContainerShipping(
              shippingLine: 'Maersk',
              bookingNumber: 'BK-998877',
            ),
          ),
        ),
      );
      tester.view.physicalSize = const Size(360, 1600);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await _pumpLookup(
        tester,
        service,
        initialCode: 'CL-K7M4P2',
        locale: locale,
      );
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('guest-tracking-shipping')), findsOneWidget);
      expect(find.text(title), findsOneWidget);
      expect(find.text(line), findsOneWidget);
      expect(find.text('Maersk'), findsOneWidget);
      expect(find.text(booking), findsOneWidget);
      expect(find.text('BK-998877'), findsOneWidget);
      // Not known, so not listed.
      expect(
        find.text(
          locale.languageCode == 'en'
              ? 'Container number'
              : 'Numéro de conteneur',
        ),
        findsNothing,
      );
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('a box not yet sailed shows no ship details', (tester) async {
    final service = _FakeGuestTrackingService(
      (_) async => const GuestTrackingResult.found(
        GuestTrackingRecord(
          trackingCode: 'CL-K7M4P2',
          service: GuestTrackingServiceType.container,
          stage: GuestTrackingStage.booked,
        ),
      ),
    );
    await _pumpLookup(tester, service, initialCode: 'CL-K7M4P2');
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('guest-tracking-shipping')), findsNothing);
  });

  testWidgets('no initial code means no lookup fires', (tester) async {
    final service = _FakeGuestTrackingService((_) async => _success);
    await _pumpLookup(tester, service);
    await tester.pumpAndSettle();

    expect(service.identifiers, isEmpty);
  });
}
