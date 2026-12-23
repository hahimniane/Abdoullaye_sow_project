import 'dart:async';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/country_waitlist.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/country_waitlist_form.dart';
import 'package:my_flutter_app/widgets/package_form_clarity_widgets.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// "We're working on it": the country picker's Other countries, and the
/// screen a country nobody ships to opens. Firebase is the fake service and a fake
/// joiner.

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175177935',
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
  double height = 4000,
}) async {
  tester.view.physicalSize = Size(width, height);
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
  await reachRequestPart(tester, finder);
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
  double height = 4000,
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
    height: height,
  );
  await _pickCountry(tester, 'Mali');
  return (fake, joiner);
}

String _shownPicture(WidgetTester tester) {
  final image = tester.widget<Image>(find.byKey(const Key('waitlist-picture')));
  return (image.image as AssetImage).assetName;
}

TextField _phoneField(WidgetTester tester) => tester.widget<TextField>(
  find.descendant(
    of: find.byKey(const Key('waitlist-phone')),
    matching: find.byType(TextField),
  ),
);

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

  group('we are working on it', () {
    testWidgets('an uncovered country takes the whole step', (tester) async {
      await _toMali(tester);
      expect(find.byKey(const Key('waitlist-form')), findsOneWidget);
      expect(find.text('USA'), findsOneWidget);
      expect(find.text('Mali'), findsOneWidget);
      expect(find.text('🇺🇸'), findsWidgets);
      expect(find.text('🇲🇱'), findsOneWidget);
      expect(find.text('We’re working on it'), findsOneWidget);
      expect(find.text('Sorry, shipping isn’t available yet.'), findsOneWidget);
      expect(
        find.text(
          'Your request counts. We focus on the countries people ask for most.',
          findRichText: true,
        ),
        findsOneWidget,
      );
      expect(find.text('Notify me when it opens'), findsOneWidget);
      expect(find.byIcon(Icons.notifications_none_rounded), findsOneWidget);
      expect(
        find.text(
          'By tapping, you agree to get a WhatsApp message when shipping opens.',
        ),
        findsOneWidget,
      );
      // One question only, the number, already filled in.
      expect(find.byType(TextField), findsOneWidget);
      expect(_phoneField(tester).controller!.text, '9175177935');
      expect(find.text('Fatou Diallo'), findsNothing);
      // Nothing of the normal step is left around it.
      expect(find.byKey(const Key('request-form')), findsNothing);
      expect(find.byType(RequestProgressBar), findsNothing);
      expect(find.byKey(const Key('request-country-chosen')), findsNothing);
      expect(find.byKey(const Key('request-mode:sea')), findsNothing);
      expect(find.textContaining('Nothing to pay now'), findsNothing);
      expect(find.text('Continue'), findsNothing);
    });

    testWidgets('its buttons keep the app typeface', (tester) async {
      await _toMali(tester);
      TextStyle styleOf(String text) => tester
          .widget<RichText>(
            find.descendant(
              of: find.text(text),
              matching: find.byType(RichText),
            ),
          )
          .text
          .style!;
      final family = styleOf('We’re working on it').fontFamily;
      expect(family, contains('PlusJakartaSans'));
      for (final words in [
        'Notify me when it opens',
        'Choose another destination',
      ]) {
        expect(
          styleOf(words).fontFamily,
          contains('PlusJakartaSans'),
          reason: words,
        );
      }
    });

    testWidgets('a served country does not open it', (tester) async {
      final fake = FakePackageRequests()..options = _guineaAndSierraLeone();
      await _pump(tester, fake: fake, joiner: _Joiner());
      await _pickCountry(tester, 'Guinea');
      expect(find.byKey(const Key('waitlist-form')), findsNothing);
      expect(find.byType(RequestProgressBar), findsOneWidget);
    });

    testWidgets('the picture runs from edge to edge and moves', (tester) async {
      await _toMali(tester, width: 375);
      final box = tester.getRect(find.byKey(const Key('waitlist-picture')));
      expect(box.left, 0);
      expect(box.width, 375);
      expect(box.height, closeTo(210, 0.5));
      expect(_shownPicture(tester), waitlistPicture);
    });

    testWidgets('motion turned off shows the still', (tester) async {
      addTearDown(
        tester.platformDispatcher.clearAccessibilityFeaturesTestValue,
      );
      // Android's setting, then the iPhone's.
      for (final features in const [
        FakeAccessibilityFeatures(disableAnimations: true),
        FakeAccessibilityFeatures(reduceMotion: true),
      ]) {
        tester.platformDispatcher.accessibilityFeaturesTestValue = features;
        await tester.pumpWidget(const SizedBox());
        await _toMali(tester);
        expect(_shownPicture(tester), waitlistStillPicture);
      }
    });

    testWidgets('a bad number says so, gets the focus, and is not sent', (
      tester,
    ) async {
      final (_, joiner) = await _toMali(tester, customer: null);
      final field = find.descendant(
        of: find.byKey(const Key('waitlist-phone')),
        matching: find.byType(TextField),
      );
      const message = 'Enter your WhatsApp number with its country code.';
      expect(find.text(message), findsNothing);
      await _tap(tester, 'waitlist-submit');
      expect(find.text(message), findsOneWidget);
      expect(_phoneField(tester).focusNode!.hasFocus, isTrue);
      expect(joiner.calls, isEmpty);
      // A good number clears it, and goes out with no name and no kind.
      await tester.enterText(field, '9175177935');
      await tester.pumpAndSettle();
      expect(find.text(message), findsNothing);
      await _tap(tester, 'waitlist-submit');
      expect(joiner.calls.single, {
        'countryId': 'mali',
        'name': '',
        'phone': '+19175177935',
        'fromText': 'United States',
        'itemKind': '',
        'consent': true,
        'lang': 'en',
        'source': 'app',
      });
    });

    testWidgets('Done: the still, one sentence, and a name already known is '
        'sent along', (tester) async {
      final (_, joiner) = await _toMali(tester);
      await _tap(tester, 'waitlist-submit');
      expect(joiner.calls.single['name'], 'Fatou Diallo');
      expect(joiner.calls.single['phone'], '+19175177935');
      expect(find.byKey(const Key('waitlist-done')), findsOneWidget);
      expect(find.text('Done!'), findsOneWidget);
      expect(
        find.text(
          'We’ll message you on WhatsApp as soon as shipping to Mali opens.',
        ),
        findsOneWidget,
      );
      expect(_shownPicture(tester), waitlistStillPicture);
      expect(find.byKey(const Key('waitlist-submit')), findsNothing);
      await _tap(tester, 'waitlist-choose-another');
      expect(find.byKey(const Key('request-country-buttons')), findsOneWidget);
    });

    testWidgets('Done starts at the picture on a short phone', (tester) async {
      await _toMali(tester, width: 375, height: 560);
      await _tap(tester, 'waitlist-submit');
      expect(find.byKey(const Key('waitlist-done')), findsOneWidget);
      final list = tester.getRect(find.byKey(const Key('request-waitlist')));
      final picture = tester.getRect(find.byKey(const Key('waitlist-picture')));
      expect(picture.top, list.top);
    });

    testWidgets('Choose another destination goes back to the list, none '
        'picked', (tester) async {
      await _toMali(tester);
      await _tap(tester, 'waitlist-choose-another');
      expect(find.byKey(const Key('waitlist-form')), findsNothing);
      expect(find.byKey(const Key('request-country-buttons')), findsOneWidget);
      expect(find.byKey(const Key('request-country-chosen')), findsNothing);
      expect(find.byKey(const Key('request-mode:sea')), findsNothing);
      expect(find.byType(RequestProgressBar), findsOneWidget);
      // And the normal flow goes on from there.
      await _tap(tester, 'request-country:guinea');
      expect(find.byKey(const Key('request-mode:sea')), findsOneWidget);
    });

    testWidgets('changing the language keeps the country, the number and the '
        'error in the new language', (tester) async {
      final fake = FakePackageRequests()..options = _guineaAndSierraLeone();
      final joiner = _Joiner()
        ..error = FirebaseFunctionsException(
          message: 'x',
          code: 'resource-exhausted',
          details: {'reason': 'rate_limited'},
        );
      await _pump(tester, fake: fake, joiner: joiner, customer: null);
      await _pickCountry(tester, 'Mali');
      await tester.enterText(find.byType(TextField), '9175177935');
      await _tap(tester, 'waitlist-submit');
      expect(
        find.text('Too many tries. Please try again later.'),
        findsOneWidget,
      );
      await _pump(
        tester,
        fake: fake,
        joiner: joiner,
        customer: null,
        locale: const Locale('fr'),
      );
      expect(find.byKey(const Key('waitlist-form')), findsOneWidget);
      expect(find.text('On y travaille'), findsOneWidget);
      expect(find.text('Mali'), findsOneWidget);
      expect(_phoneField(tester).controller!.text, '9175177935');
      expect(find.text('Trop d’essais. Réessayez plus tard.'), findsOneWidget);
      joiner.error = null;
      await _tap(tester, 'waitlist-submit');
      expect(joiner.calls.last['countryId'], 'mali');
      expect(joiner.calls.last['lang'], 'fr');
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
      // Then what is sent, on its own screen (1.0.51).
      expect(find.byKey(const Key('request-item-grid')), findsOneWidget);
    });

    testWidgets('a rate limit and any other failure keep the form', (
      tester,
    ) async {
      final (_, joiner) = await _toMali(tester);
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
      await tester.ensureVisible(find.byKey(const Key('waitlist-submit')));
      await tester.tap(find.byKey(const Key('waitlist-submit')));
      await tester.pump(const Duration(seconds: 1));
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.text('Sending…'), findsOneWidget);
      // A second tap while it is out sends nothing more.
      await tester.tap(find.byKey(const Key('waitlist-submit')));
      await tester.pump(const Duration(seconds: 21));
      await tester.pumpAndSettle();
      expect(
        find.text("We couldn't send this. Please try again."),
        findsOneWidget,
      );
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(never.started, 1);
    });

    testWidgets('the French words', (tester) async {
      await _toMali(tester, locale: const Locale('fr'), width: 375);
      for (final words in [
        'USA',
        'On y travaille',
        'Désolé, l’envoi n’est pas encore disponible.',
        'Numéro WhatsApp',
        'Prévenez-moi à l’ouverture',
        'En appuyant, vous acceptez de recevoir un message WhatsApp à l’ouverture.',
        'Choisir une autre destination',
      ]) {
        expect(find.text(words), findsOneWidget, reason: words);
      }
      expect(
        find.text(
          'Votre demande compte. Nous donnons la priorité aux pays les plus '
          'demandés.',
          findRichText: true,
        ),
        findsOneWidget,
      );
      await _tap(tester, 'waitlist-submit');
      expect(find.text('C’est noté !'), findsOneWidget);
      expect(
        find.text(
          'Nous vous écrirons sur WhatsApp dès que l’envoi vers ce pays ouvre.',
        ),
        findsOneWidget,
      );
    });

    for (final locale in const [Locale('en'), Locale('fr')]) {
      for (final width in const [375.0, 320.0]) {
        testWidgets('fits ${width.round()} px in ${locale.languageCode}, '
            'empty, refused and done', (tester) async {
          final (_, joiner) = await _toMali(
            tester,
            customer: null,
            locale: locale,
            width: width,
            height: 667,
          );
          expect(tester.takeException(), isNull);
          await _tap(tester, 'waitlist-submit');
          expect(tester.takeException(), isNull);
          await tester.enterText(find.byType(TextField), '9175177935');
          await _tap(tester, 'waitlist-submit');
          expect(joiner.calls, hasLength(1));
          expect(find.byKey(const Key('waitlist-done')), findsOneWidget);
          expect(tester.takeException(), isNull);
        });
      }
    }

    testWidgets('the longest country name wraps at 320 px', (tester) async {
      await tester.pumpWidget(const SizedBox());
      tester.view.physicalSize = const Size(320, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: ListView(
              children: [
                CountryWaitlistForm(
                  countryId: 'x',
                  countryName:
                      'South Georgia and the South Sandwich Islands (far away)',
                  countryFlag: '🇬🇸',
                  language: 'en',
                  joiner: _Joiner().call,
                  onServed: () {},
                  onChooseAnother: () {},
                ),
              ],
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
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
