import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/models/structured_address.dart';
import 'package:my_flutter_app/services/barrel_shipment_service.dart';
import 'package:my_flutter_app/widgets/structured_address_fields.dart';

/// docs/ADDRESS_ENTRY.md section 2: search first, a confirmed card after a
/// pick, manual fields on request, and the same value reaching the callers.

const _prediction = AddressPrediction(
  placeId: 'place-1',
  description: '3184 Webster Ave, Bronx, NY, USA',
  mainText: '3184 Webster Ave',
  secondaryText: 'Bronx, NY, USA',
);

const _details = BarrelAddressSuggestion(
  description: '3184 Webster Ave, Bronx, NY 10467, USA',
  placeId: 'place-1',
  borough: 'Bronx',
  postalCode: '10467',
  streetLine: '3184 Webster Ave',
  city: 'Bronx',
  state: 'New York',
  stateCode: 'NY',
  country: 'United States',
);

class _Host extends StatefulWidget {
  const _Host({
    this.search,
    this.details,
    this.locale = const Locale('en'),
    this.allowOtherCountry = false,
  });

  final Future<List<AddressPrediction>> Function(String, String)? search;
  final Future<BarrelAddressSuggestion> Function(String, String)? details;
  final Locale locale;
  final bool allowOtherCountry;

  @override
  State<_Host> createState() => _HostState();
}

class _HostState extends State<_Host> {
  final controller = TextEditingController();
  StructuredAddress address = StructuredAddress.empty;
  BarrelAddressSuggestion? lastSuggestion;

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      locale: widget.locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: Scaffold(
        body: SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: StructuredAddressFields(
              controller: controller,
              value: address,
              searchAddresses: widget.search,
              addressDetails: widget.details,
              allowOtherCountry: widget.allowOtherCountry,
              onChanged: (value, suggestion) {
                setState(() {
                  address = value;
                  if (suggestion != null) lastSuggestion = suggestion;
                });
              },
            ),
          ),
        ),
      ),
    );
  }
}

_HostState _state(WidgetTester tester) =>
    tester.state<_HostState>(find.byType(_Host));

Future<void> _type(WidgetTester tester, String text) async {
  await tester.enterText(find.byKey(const Key('address-search')), text);
  await tester.pump(const Duration(milliseconds: 300));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('type, rows appear, tap fetches details, card, Change', (
    tester,
  ) async {
    final searches = <String>[];
    final tokens = <String>[];
    final detailTokens = <String>[];
    await tester.pumpWidget(
      _Host(
        search: (q, t) async {
          searches.add(q);
          tokens.add(t);
          return [_prediction];
        },
        details: (id, t) async {
          detailTokens.add(t);
          return _details;
        },
      ),
    );
    expect(find.text('Pickup address'), findsOneWidget);

    // Fewer than 3 characters never searches.
    await _type(tester, '31');
    expect(searches, isEmpty);

    await _type(tester, '3184 Web');
    expect(searches, ['3184 Web']);
    // Location row first, the pin row with bold main text, the manual row last.
    expect(find.byKey(const Key('address-use-location')), findsOneWidget);
    expect(find.text('Use my current location'), findsOneWidget);
    final main = tester.widget<Text>(find.text('3184 Webster Ave'));
    expect(main.style?.fontWeight, FontWeight.w700);
    expect(find.text('Bronx, NY, USA'), findsOneWidget);
    expect(find.text('Enter the address yourself'), findsOneWidget);
    final location = tester.getTopLeft(
      find.byKey(const Key('address-use-location')),
    );
    final row = tester.getTopLeft(
      find.byKey(const Key('address-suggestion-0')),
    );
    final manual = tester.getTopLeft(
      find.byKey(const Key('address-enter-yourself')),
    );
    expect(location.dy, lessThan(row.dy));
    expect(row.dy, lessThan(manual.dy));
    expect(
      tester.getSize(find.byKey(const Key('address-suggestion-0'))).height,
      greaterThanOrEqualTo(44),
    );

    await tester.tap(find.byKey(const Key('address-suggestion-0')));
    await tester.pumpAndSettle();

    // Same session token for the search and the pick.
    expect(detailTokens.single, tokens.last);
    final result = _state(tester).address;
    expect(result.streetLine, '3184 Webster Ave');
    expect(result.city, 'Bronx');
    expect(result.state, 'NY');
    expect(result.postalCode, '10467');
    expect(_state(tester).lastSuggestion?.borough, 'Bronx');
    expect(find.byKey(const Key('address-card')), findsOneWidget);
    expect(find.text('Bronx, NY 10467'), findsOneWidget);
    expect(find.text('Apt, suite, floor (optional)'), findsOneWidget);
    expect(find.byKey(const Key('address-search')), findsNothing);

    // The apartment is the customer's own and rides along.
    await tester.enterText(
      find.byKey(const Key('address-apartment')),
      'Apt 4B',
    );
    await tester.pump();
    expect(
      _state(tester).address.composeLine(),
      '3184 Webster Ave, Apt 4B, Bronx, NY 10467, United States',
    );

    // Change goes back to search with the text kept.
    await tester.tap(find.byKey(const Key('address-change')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('address-card')), findsNothing);
    expect(
      tester
          .widget<TextFormField>(find.byKey(const Key('address-search')))
          .controller!
          .text,
      '3184 Webster Ave',
    );
    // A new search after a pick uses a new session token.
    await _type(tester, '3184 Webster Av');
    expect(tokens.last, isNot(tokens.first));
  });

  testWidgets(
    'manual mode: street, city, every US state, ZIP, no Country box',
    (tester) async {
      await tester.pumpWidget(_Host(search: (_, _) async => const []));
      await tester.tap(find.byKey(const Key('address-search')));
      await tester.pump();
      await tester.tap(find.byKey(const Key('address-enter-yourself')));
      await tester.pumpAndSettle();

      expect(find.byKey(const Key('address-street')), findsOneWidget);
      expect(find.byKey(const Key('address-city')), findsOneWidget);
      expect(find.byKey(const Key('address-zip')), findsOneWidget);
      expect(find.text('United States'), findsOneWidget);
      // Country is text, not a picker.
      expect(find.byType(DropdownButtonFormField<String>), findsOneWidget);

      await tester.enterText(
        find.byKey(const Key('address-street')),
        '9 Elm St',
      );
      await tester.enterText(find.byKey(const Key('address-city')), 'Albany');
      await tester.enterText(find.byKey(const Key('address-zip')), '12207');
      await tester.pump();
      // Every state is offered (the canonical us_locations list).
      final dropdown = tester.widget<DropdownButton<String>>(
        find.byType(DropdownButton<String>),
      );
      expect(dropdown.items!.length, greaterThanOrEqualTo(50));
      dropdown.onChanged!('NY');
      await tester.pumpAndSettle();
      expect(
        _state(tester).address.composeLine(),
        '9 Elm St, Albany, NY 12207, United States',
      );

      final source = File(
        'lib/widgets/structured_address_fields.dart',
      ).readAsStringSync();
      expect(source, contains('usStateOptions('));
      expect(source, contains('AutofillGroup('));
      expect(source, contains('AutofillHints.postalCode'));
    },
  );

  testWidgets('a caller that needs another country gets the picker back', (
    tester,
  ) async {
    await tester.pumpWidget(
      _Host(search: (_, _) async => const [], allowOtherCountry: true),
    );
    await tester.tap(find.byKey(const Key('address-search')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('address-enter-yourself')));
    await tester.pumpAndSettle();
    expect(find.byType(DropdownButtonFormField<String>), findsNWidgets(2));
  });

  testWidgets('a failing search says so quietly and typing still works', (
    tester,
  ) async {
    await tester.pumpWidget(
      _Host(search: (_, _) async => throw Exception('network')),
    );
    await _type(tester, '9 Elm St');
    expect(
      find.text('No suggestions right now. You can type the address.'),
      findsOneWidget,
    );
    expect(_state(tester).address.streetLine, '9 Elm St');
  });

  testWidgets('an address with no building number asks for it', (tester) async {
    await tester.pumpWidget(
      _Host(
        search: (_, _) async => [_prediction],
        details: (_, _) async => throw Exception('address_needs_number'),
      ),
    );
    await _type(tester, 'Webster Ave');
    await tester.tap(find.byKey(const Key('address-suggestion-0')));
    await tester.pumpAndSettle();
    expect(find.text('Add the building number.'), findsOneWidget);
    expect(find.byKey(const Key('address-search')), findsOneWidget);
  });

  testWidgets('the words are in French too', (tester) async {
    await tester.pumpWidget(
      _Host(
        locale: const Locale('fr'),
        search: (_, _) async => [_prediction],
        details: (_, _) async => _details,
      ),
    );
    await _type(tester, '3184 Web');
    expect(find.text('Utiliser ma position actuelle'), findsOneWidget);
    expect(find.text('Saisir l’adresse moi-même'), findsOneWidget);
    await tester.tap(find.byKey(const Key('address-suggestion-0')));
    await tester.pumpAndSettle();
    expect(find.text('Modifier'), findsOneWidget);
    expect(find.text('Appartement, étage (facultatif)'), findsOneWidget);
  });

  test('the customer pickup screens use the one shared widget', () {
    for (final path in const [
      'lib/screens/send_barrel_screen.dart',
      'lib/screens/send_freight_screen.dart',
      'lib/screens/package_request_form_screen.dart',
    ]) {
      final source = File(path).readAsStringSync();
      expect(source, contains('StructuredAddressFields('), reason: path);
      expect(source, contains('searchAddresses'), reason: path);
      expect(source, contains('addressDetails'), reason: path);
      expect(
        source.contains('pickupAddress: _pickupAddressController.text'),
        isFalse,
        reason: '$path must send the composed line',
      );
    }
  });
}
