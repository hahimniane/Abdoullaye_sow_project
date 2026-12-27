import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/data/calling_code_catalog.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/models/destination_country.dart';
import 'package:my_flutter_app/services/phone_missing_code.dart';
import 'package:my_flutter_app/widgets/country_phone_field.dart';

Widget _host({
  required TextEditingController controller,
  Locale locale = const Locale('en'),
  bool showClearButton = false,
  String initialCountryCode = 'US',
}) {
  return MaterialApp(
    locale: locale,
    supportedLocales: AppLocalizations.supportedLocales,
    localizationsDelegates: AppLocalizations.localizationsDelegates,
    home: Scaffold(
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: CountryPhoneField(
          fieldKey: const Key('phone-field'),
          controller: controller,
          labelText: 'Phone',
          showClearButton: showClearButton,
          initialCountryCode: initialCountryCode,
        ),
      ),
    ),
  );
}

void main() {
  testWidgets('the country button leaves the floating label readable', (
    tester,
  ) async {
    // Seen on the simulator 2026-12-20: the button covered the bottom of
    // "Your WhatsApp number" once a number was typed.
    final controller = TextEditingController();
    addTearDown(controller.dispose);
    await tester.pumpWidget(_host(controller: controller));
    await tester.enterText(find.byKey(const Key('phone-field')), '620000002');
    await tester.pumpAndSettle();
    final pill = find.byKey(const Key('phone-country-pill'));
    final drawn = find.descendant(
      of: pill,
      matching: find.byType(DecoratedBox),
    );
    // 8 px: the empty bottom of the label's line box (24 px at 40 px tall).
    expect(
      tester.getRect(drawn.first).top,
      greaterThanOrEqualTo(tester.getRect(find.text('Phone')).bottom - 8),
    );
    expect(tester.getSize(pill).height, greaterThanOrEqualTo(44));
  });

  testWidgets('a long error under the number is shown whole, not cut', (
    tester,
  ) async {
    // Seen on the simulator 2026-12-17 (French, phone width): the message
    // ended in "...".
    const message =
        'Indiquez le téléphone du destinataire avec l’indicatif du pays.';
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final controller = TextEditingController();
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      MaterialApp(
        locale: const Locale('fr'),
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: Scaffold(
          body: Padding(
            padding: const EdgeInsets.all(16),
            child: CountryPhoneField(
              controller: controller,
              labelText: 'Téléphone',
              errorText: message,
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final text = tester.widget<Text>(find.text(message));
    expect(text.maxLines, greaterThanOrEqualTo(2));
    // Two lines tall at this width: the sentence wrapped.
    expect(tester.getSize(find.text(message)).height, greaterThan(24));
  });

  testWidgets('the help line under the number is shown whole, not cut', (
    tester,
  ) async {
    // Seen on the phone check 2026-12-22: "then enter the mobile num…".
    tester.view.physicalSize = const Size(360, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    for (final locale in const [Locale('en'), Locale('fr')]) {
      final controller = TextEditingController();
      addTearDown(controller.dispose);
      late String help;
      await tester.pumpWidget(
        MaterialApp(
          locale: locale,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: Padding(
              padding: const EdgeInsets.all(16),
              child: Builder(
                builder: (context) {
                  help = AppLocalizations.of(
                    context,
                  )!.phoneVerificationCountryCodeHelp;
                  return CountryPhoneField(
                    controller: controller,
                    labelText: 'Phone',
                    helperText: help,
                  );
                },
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final text = tester.widget<Text>(find.text(help));
      expect(text.maxLines, greaterThanOrEqualTo(2));
      expect(tester.getSize(find.text(help)).height, greaterThan(24));
    }
  });

  test('catalog exposes common and formerly missing calling codes', () {
    expect(CallingCodeCatalog.optionForCountryCode('US')?.dialCode, '+1');
    expect(CallingCodeCatalog.optionForCountryCode('GN')?.dialCode, '+224');
    expect(CallingCodeCatalog.optionForCountryCode('HK')?.dialCode, '+852');
    expect(
      CallingCodeCatalog.composeInternationalPhone(
        callingCode: '+224',
        nationalNumber: '622 12 34 56',
      ),
      '+224622123456',
    );
    expect(
      CallingCodeCatalog.optionForPhoneNumber('+224622123456')?.countryCode,
      'GN',
    );
  });

  test('a country reference resolves by ISO code, catalogue id or name', () {
    // Containers store their destination as a catalogue or business
    // destination id; business addresses store the country's name.
    expect(CallingCodeCatalog.countryCodeForReference('GN'), 'GN');
    expect(CallingCodeCatalog.countryCodeForReference('gn'), 'GN');
    expect(CallingCodeCatalog.countryCodeForReference('guinea'), 'GN');
    expect(CallingCodeCatalog.countryCodeForReference('United States'), 'US');
    expect(CallingCodeCatalog.countryCodeForReference("Côte d'Ivoire"), 'CI');
    expect(CallingCodeCatalog.countryCodeForReference(''), isNull);
    expect(CallingCodeCatalog.countryCodeForReference(null), isNull);
    expect(CallingCodeCatalog.countryCodeForReference('Atlantis'), isNull);
    // A business's own destination document can carry an id the catalogue
    // does not know; its code still answers.
    expect(
      CallingCodeCatalog.countryCodeForReference(
        'dest-7',
        extra: const [
          DestinationCountry(id: 'dest-7', name: 'Senegal', code: 'SN'),
        ],
      ),
      'SN',
    );
  });

  testWidgets('local typing is saved with the selected country code', (
    tester,
  ) async {
    final controller = TextEditingController();
    addTearDown(controller.dispose);
    await tester.pumpWidget(_host(controller: controller));

    await tester.enterText(find.byKey(const Key('phone-field')), '7185550100');
    await tester.pump();

    expect(controller.text, '+17185550100');
    expect(
      tester
          .widget<TextFormField>(find.byKey(const Key('phone-field')))
          .controller
          ?.text,
      '7185550100',
    );
  });

  // R-8Q7RP (2026-12-27): "+623567481" in a Guinea box was kept as an
  // Indonesian number (+62), so the receiver could never be reached.
  test('a local number typed after a + gets its country code back', () {
    expect(withMissingCode('+623567481', 'GN'), '+224623567481');
    expect(withMissingCode('+771234567', 'SN'), '+221771234567');
    expect(withMissingCode('+0707123456', 'CI'), '+2250707123456');
    expect(withMissingCode('+224623567481', 'GN'), '+224623567481');
    expect(withMissingCode('+6281234567890', 'GN'), '+6281234567890');
    expect(withMissingCode('+672312345', 'GN'), '+672312345');
    expect(withMissingCode('+623567481', 'US'), '+623567481');
  });

  testWidgets('a Guinean number pasted after a + stays Guinean', (
    tester,
  ) async {
    final controller = TextEditingController();
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      _host(controller: controller, initialCountryCode: 'GN'),
    );
    await tester.enterText(find.byKey(const Key('phone-field')), '+623567481');
    await tester.pump();
    expect(controller.text, '+224623567481');
    expect(find.text('+224'), findsOneWidget);
    // Marliatou's "+620000000": no trunk "0" is lost on the way.
    await tester.enterText(find.byKey(const Key('phone-field')), '');
    await tester.enterText(find.byKey(const Key('phone-field')), '+620000000');
    await tester.pump();
    expect(controller.text, '+224620000000');
  });

  testWidgets('a Guinean number typed key by key after a + stays Guinean', (
    tester,
  ) async {
    final controller = TextEditingController();
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      _host(controller: controller, initialCountryCode: 'GN'),
    );
    final field = find.byKey(const Key('phone-field'));
    for (final key in '+623567481'.split('')) {
      final shown = tester.widget<TextFormField>(field).controller?.text ?? '';
      await tester.enterText(field, '$shown$key');
      await tester.pump();
    }
    expect(controller.text, '+224623567481');
    expect(tester.widget<TextFormField>(field).controller?.text, '623567481');
  });

  testWidgets('changing country replaces the previous dial code', (
    tester,
  ) async {
    final controller = TextEditingController(text: '+17185550100');
    addTearDown(controller.dispose);
    await tester.pumpWidget(_host(controller: controller));

    await tester.tap(find.text('+1'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Guinea'));
    await tester.pumpAndSettle();

    expect(controller.text, '+2247185550100');
    expect(
      tester
          .widget<TextFormField>(find.byKey(const Key('phone-field')))
          .controller
          ?.text,
      '7185550100',
    );
  });

  testWidgets('country selector copy is localized in French', (tester) async {
    final controller = TextEditingController();
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      _host(controller: controller, locale: const Locale('fr')),
    );

    await tester.tap(find.text('+1'));
    await tester.pumpAndSettle();

    expect(find.text('Sélectionner l’indicatif du pays'), findsOneWidget);
    expect(find.text('Rechercher un pays ou un indicatif'), findsOneWidget);
  });

  testWidgets('clear button removes a saved phone and resets the country', (
    tester,
  ) async {
    final controller = TextEditingController(text: '+23276123456');
    addTearDown(controller.dispose);
    await tester.pumpWidget(
      _host(controller: controller, showClearButton: true),
    );

    expect(find.text('+232'), findsOneWidget);
    expect(
      tester
          .widget<TextFormField>(find.byKey(const Key('phone-field')))
          .controller
          ?.text,
      '76123456',
    );

    await tester.tap(find.byIcon(Icons.clear_rounded));
    await tester.pump();

    expect(controller.text, '');
    expect(find.text('+1'), findsOneWidget);
    expect(find.byIcon(Icons.clear_rounded), findsNothing);
    expect(
      tester
          .widget<TextFormField>(find.byKey(const Key('phone-field')))
          .controller
          ?.text,
      '',
    );
  });
}
