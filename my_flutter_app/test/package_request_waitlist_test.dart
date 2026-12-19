import 'dart:async';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/country_waitlist.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';

/// "Tell me when": the country picker's Other countries, and the short form
/// a country nobody ships to opens. Firebase is the fake service and a fake
/// joiner.

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

Map<String, Object?> _option(String id, String country) => {
  'businessId': 'b_$id',
  'businessName': 'Biz $country',
  'country': {'id': id, 'name': country},
  'bringIn': {
    'available': true,
    'locations': [
      {'id': 'loc1', 'label': 'Shop', 'address': '1 Main St'},
    ],
  },
};

RequestOptions _guineaAndSierraLeone() => RequestOptions.fromResponse({
  'options': [
    _option('guinea', 'Guinea'),
    _option('sierra-leone', 'Sierra Leone'),
  ],
});

class _Joiner {
  final calls = <Map<String, Object?>>[];
  Object? error;

  Future<WaitlistJoined> call(Map<String, Object?> payload) async {
    calls.add(payload);
    if (error != null) throw error!;
    return const WaitlistJoined();
  }
}

Future<void> _pump(
  WidgetTester tester, {
  required FakePackageRequests fake,
  required _Joiner joiner,
  String slug = '',
  RequestCustomer? customer = _customer,
  Locale locale = const Locale('en'),
  double width = 430,
}) async {
  tester.view.physicalSize = Size(width, 4000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: PackageRequestFormScreen(
        service: fake,
        slug: slug,
        customer: customer,
        clock: () => DateTime.utc(2026, 10, 22, 16),
        photoPicker: (_) async => null,
        addressSuggestions: (_) async => const [],
        waitlistJoiner: joiner.call,
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

/// Opens the country sheet, searches and taps the country.
Future<void> _pickCountry(WidgetTester tester, String search) async {
  await _tap(tester, 'request-country');
  await tester.enterText(find.byKey(const Key('lot-option-search')), search);
  await tester.pumpAndSettle();
  await tester.tap(find.text(search).last);
  await tester.pumpAndSettle();
}

/// Mali, with the form open.
Future<(FakePackageRequests, _Joiner)> _toMali(
  WidgetTester tester, {
  RequestCustomer? customer = _customer,
  Locale locale = const Locale('en'),
  double width = 430,
}) async {
  final fake = FakePackageRequests()..options = _guineaAndSierraLeone();
  final joiner = _Joiner();
  await _pump(
    tester,
    fake: fake,
    joiner: joiner,
    customer: customer,
    locale: locale,
    width: width,
  );
  await _pickCountry(tester, 'Mali');
  return (fake, joiner);
}

Future<void> _fillAll(WidgetTester tester) async {
  await _tap(tester, 'waitlist-kind');
  await tester.tap(find.text('Barrel').last);
  await tester.pumpAndSettle();
}

void main() {
  group('the country picker', () {
    testWidgets('served countries first, then Other countries', (tester) async {
      final fake = FakePackageRequests()..options = _guineaAndSierraLeone();
      await _pump(tester, fake: fake, joiner: _Joiner());
      // "Another country" under the big buttons opens the sheet.
      await _tap(tester, 'request-country');
      Finder inSheet(String text) => find.descendant(
        of: find.byType(BottomSheet),
        matching: find.text(text),
      );
      expect(find.text('Where is it going?'), findsWidgets);
      expect(inSheet('Other countries'), findsOneWidget);
      final guinea = tester.getTopLeft(inSheet('Guinea')).dy;
      final sierra = tester.getTopLeft(inSheet('Sierra Leone')).dy;
      final other = tester.getTopLeft(inSheet('Other countries')).dy;
      final afghanistan = tester.getTopLeft(inSheet('Afghanistan')).dy;
      expect(guinea, lessThan(sierra));
      expect(sierra, lessThan(other));
      expect(other, lessThan(afghanistan));
      // A served country is not listed twice.
      await tester.enterText(
        find.byKey(const Key('lot-option-search')),
        'Guinea',
      );
      await tester.pumpAndSettle();
      // The search field holds the word too: the list row is the second.
      expect(inSheet('Guinea'), findsNWidgets(2));
      expect(inSheet('Guinea-Bissau'), findsOneWidget);
      expect(inSheet('Sierra Leone'), findsNothing);
    });

    testWidgets('a business link keeps today\'s list', (tester) async {
      final fake = FakePackageRequests()
        ..options = RequestOptions.fromResponse({
          'business': {
            'businessId': 'b_guinea',
            'name': 'Biz Guinea',
            'acceptRequests': true,
          },
          'options': [
            _option('guinea', 'Guinea'),
            _option('sierra-leone', 'Sierra Leone'),
          ],
        });
      await _pump(tester, fake: fake, joiner: _Joiner(), slug: 'biz');
      // Its two countries are the buttons; nothing else to choose, so no
      // "Another country" and no list of every country.
      expect(find.byKey(const Key('request-country:guinea')), findsOneWidget);
      expect(
        find.byKey(const Key('request-country:sierra-leone')),
        findsOneWidget,
      );
      expect(find.byKey(const Key('request-country')), findsNothing);
      expect(find.text('Other countries'), findsNothing);
      expect(find.text('Afghanistan'), findsNothing);
    });
  });

  group('tell me when', () {
    testWidgets('an unserved country opens the form, prefilled', (
      tester,
    ) async {
      await _toMali(tester);
      expect(find.byKey(const Key('waitlist-form')), findsOneWidget);
      expect(
        find.text(
          "We're vetting trusted shipping companies for Mali. Leave your "
          "WhatsApp number and we'll tell you as soon as one is available.",
        ),
        findsOneWidget,
      );
      // The normal next steps are gone.
      expect(find.byKey(const Key('request-mode:sea')), findsNothing);
      expect(
        find.text('No business takes requests for this country yet.'),
        findsNothing,
      );
      expect(find.text('Fatou Diallo'), findsOneWidget);
      expect(find.text('United States'), findsOneWidget);
    });

    testWidgets('a served country does not open it', (tester) async {
      final fake = FakePackageRequests()..options = _guineaAndSierraLeone();
      await _pump(tester, fake: fake, joiner: _Joiner());
      await _pickCountry(tester, 'Guinea');
      expect(find.byKey(const Key('waitlist-form')), findsNothing);
    });

    testWidgets('each missing answer is named and nothing is sent', (
      tester,
    ) async {
      final (_, joiner) = await _toMali(tester, customer: null);
      await _tap(tester, 'waitlist-submit');
      expect(find.text('Enter your name.'), findsOneWidget);
      expect(
        find.text('Enter your WhatsApp number with its country code.'),
        findsOneWidget,
      );
      expect(find.text('Choose what you are sending.'), findsOneWidget);
      // No checkbox: pressing the button is the consent.
      expect(find.byKey(const Key('waitlist-consent')), findsNothing);
      expect(joiner.calls, isEmpty);
    });

    testWidgets('a good send says thanks and sends the payload', (
      tester,
    ) async {
      final (_, joiner) = await _toMali(tester);
      await _fillAll(tester);
      await _tap(tester, 'waitlist-submit');
      expect(joiner.calls, hasLength(1));
      final payload = joiner.calls.single;
      expect(payload['countryId'], 'mali');
      expect(payload['name'], 'Fatou Diallo');
      expect(payload['phone'], '+19175551234');
      expect(payload['fromText'], 'United States');
      expect(payload['itemKind'], 'barrel');
      expect(payload['consent'], true);
      expect(payload['lang'], 'en');
      expect(payload['source'], 'app');
      expect(
        find.text(
          'Thanks. We’ll message you on WhatsApp as soon as shipping to Mali opens.',
        ),
        findsOneWidget,
      );
      expect(find.byKey(const Key('waitlist-submit')), findsNothing);
    });

    testWidgets('Shipping from is a country list; its English name is sent', (
      tester,
    ) async {
      final (_, joiner) = await _toMali(tester);
      await _tap(tester, 'waitlist-from');
      await tester.enterText(
        find.byKey(const Key('lot-option-search')),
        'Canada',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Canada').last);
      await tester.pumpAndSettle();
      await _fillAll(tester);
      await _tap(tester, 'waitlist-submit');
      expect(joiner.calls.single['fromText'], 'Canada');
    });

    testWidgets('country_served shows Good news; Continue reloads', (
      tester,
    ) async {
      final (fake, joiner) = await _toMali(tester);
      joiner.error = FirebaseFunctionsException(
        message: 'served',
        code: 'failed-precondition',
        details: {'reason': 'country_served'},
      );
      await _fillAll(tester);
      await _tap(tester, 'waitlist-submit');
      expect(
        find.text('Good news, companies already ship there.'),
        findsOneWidget,
      );
      // A company now ships there.
      fake.options = RequestOptions.fromResponse({
        'options': [_option('mali', 'Mali'), _option('guinea', 'Guinea')],
      });
      await _tap(tester, 'waitlist-continue');
      expect(find.byKey(const Key('waitlist-form')), findsNothing);
      expect(find.byKey(const Key('request-form')), findsOneWidget);
      // Sea or Air is asked first; one tap answers.
      await _tap(tester, 'request-mode:sea');
      expect(find.byKey(const Key('request-bring-in')), findsOneWidget);
    });

    testWidgets('a rate limit and any other failure keep the form', (
      tester,
    ) async {
      final (_, joiner) = await _toMali(tester);
      await _fillAll(tester);
      joiner.error = FirebaseFunctionsException(
        message: 'x',
        code: 'resource-exhausted',
        details: {'reason': 'rate_limited'},
      );
      await _tap(tester, 'waitlist-submit');
      expect(
        find.text('Too many tries. Please try again later.'),
        findsOneWidget,
      );
      joiner.error = StateError('boom');
      await _tap(tester, 'waitlist-submit');
      expect(
        find.text("We couldn't send this. Please try again."),
        findsOneWidget,
      );
      expect(find.byKey(const Key('waitlist-submit')), findsOneWidget);
    });

    testWidgets('a send that never answers stops after 20 seconds', (
      tester,
    ) async {
      final never = _Never();
      await _pump(
        tester,
        fake: FakePackageRequests()..options = _guineaAndSierraLeone(),
        joiner: never,
      );
      await _pickCountry(tester, 'Mali');
      await _fillAll(tester);
      await tester.ensureVisible(find.byKey(const Key('waitlist-submit')));
      await tester.tap(find.byKey(const Key('waitlist-submit')));
      await tester.pump(const Duration(seconds: 1));
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      await tester.pump(const Duration(seconds: 21));
      await tester.pumpAndSettle();
      expect(
        find.text("We couldn't send this. Please try again."),
        findsOneWidget,
      );
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(never.started, 1);
    });

    testWidgets('in French on a narrow phone', (tester) async {
      await _toMali(tester, locale: const Locale('fr'), width: 320);
      expect(find.text('Autres pays'), findsNothing); // sheet closed
      expect(
        find.textContaining('nous vérifions des entreprises'),
        findsOneWidget,
      );
      expect(find.text('Votre nom'), findsOneWidget);
      expect(find.text('Votre numéro WhatsApp'), findsOneWidget);
      await _tap(tester, 'waitlist-submit');
      expect(find.text('Saisissez votre nom.'), findsNothing); // prefilled
      expect(find.text('Choisissez ce que vous envoyez.'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}

class _Never implements _Joiner {
  @override
  final calls = <Map<String, Object?>>[];
  @override
  Object? error;

  int started = 0;

  @override
  Future<WaitlistJoined> call(Map<String, Object?> payload) {
    started++;
    return Completer<WaitlistJoined>().future;
  }
}
