// "Send a package" from Guinea to the USA in the app, the twin of the
// website's admin_web/src/components/to-us-request-form.tsx.
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/my_package_requests_screen.dart';
import 'package:my_flutter_app/screens/package_request_detail_screen.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/guest_tracking_service.dart';
import 'package:my_flutter_app/models/guest_tracking_result.dart';
import 'package:my_flutter_app/services/package_request_service.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/to_us_route.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/to_us_request_block.dart';
import 'package:my_flutter_app/theme/app_colors.dart';
import 'package:my_flutter_app/widgets/to_us_widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/to_us_route.dart';

const _awa = RequestCustomer(
  uid: 'u1',
  name: 'Awa Diallo',
  phone: '+19175177935',
);

final _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9'
  'awAAAABJRU5ErkJggg==',
);

RequestOptions _fromUsa({List<String> countries = const ['guinea', 'mali']}) =>
    RequestOptions.fromResponse({
      'business': countries.length == 1
          ? {'businessId': 'biz-keetah', 'name': 'Keetah Wayz', 'slug': 'kw'}
          : null,
      'options': [
        for (final id in countries)
          {
            'businessId': 'biz-keetah',
            'businessName': 'Keetah Wayz',
            'country': {'id': id, 'name': id},
            'shipsBySea': true,
            'shipsByAir': true,
            'bringIn': {
              'available': true,
              'locations': [
                {'id': 'l', 'label': 'Bronx', 'address': '1 Main St'},
              ],
            },
            'collect': {'available': false},
            'routes': {'sea': null, 'air': null},
          },
      ],
    });

Future<void> _pump(
  WidgetTester tester,
  FakePackageRequests fake, {
  String lang = 'en',
  double width = 320,
  double height = 3200,
  double textScale = 1,
  RequestCustomer? customer = _awa,
  String slug = '',
  bool startWithBarrel = false,
}) async {
  SharedPreferences.setMockInitialValues({});
  tester.view.physicalSize = Size(width, height);
  tester.view.devicePixelRatio = 1;
  tester.platformDispatcher.textScaleFactorTestValue = textScale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: Locale(lang),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: PackageRequestFormScreen(
        service: fake,
        slug: slug,
        customer: customer,
        startWithBarrel: startWithBarrel,
        clock: () => DateTime.utc(2026, 12, 20, 16),
        photoPicker: (_) async => PickedRequestPhoto(_png),
        addressSuggestions: (_) async => const [],
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Finder _key(String key) => find.byKey(Key(key));

Future<void> _tap(WidgetTester tester, String key) async {
  await tester.ensureVisible(_key(key));
  await tester.tap(_key(key));
  await tester.pumpAndSettle();
}

Future<void> _type(WidgetTester tester, String key, String text) async {
  final field = find.descendant(
    of: _key(key),
    matching: find.byType(EditableText),
  );
  await tester.enterText(field.first, text);
  await tester.pumpAndSettle();
}

Future<void> _add(WidgetTester tester, String id) =>
    _tap(tester, 'to-us-$id:plus');

/// Picks a row of the open sheet by its words, searching first.
Future<void> _choose(WidgetTester tester, String words) async {
  await tester.enterText(find.byType(EditableText).last, words);
  await tester.pumpAndSettle();
  await tester.tap(find.text(words).last);
  await tester.pumpAndSettle();
}

FakePackageRequests _fake([List<Map<String, Object?>>? rows]) =>
    FakePackageRequests()
      ..options = _fromUsa()
      ..toUsAnswer = toUsAnswer(rows);

/// From the choice of the way to "What's inside?", as family in the USA.
Future<void> _toItems(
  WidgetTester tester, {
  String state = 'Arizona',
  String city = 'Phoenix',
  String wish = 'mail',
}) async {
  await _tap(tester, 'to-us-way-to-us');
  await _tap(tester, 'to-us-who:receiver');
  await _type(tester, 'to-us-sender-name', 'Mamadou');
  await _type(tester, 'to-us-sender-phone', '620000000');
  await _tap(tester, 'to-us-continue');
  await _tap(tester, 'to-us-state');
  await _choose(tester, state);
  await _tap(tester, 'to-us-city');
  await _choose(tester, city);
  if (wish.isNotEmpty) await _tap(tester, 'to-us-wish:$wish');
  await _tap(tester, 'to-us-continue');
  await _tap(tester, 'to-us-pays:me');
}

void main() {
  group('which way?', () {
    testWidgets('is asked first when a business flies from Guinea', (t) async {
      await _pump(t, _fake());
      expect(find.text('From Guinea to the USA'), findsOneWidget);
      expect(find.text('From the USA to Africa'), findsOneWidget);
      expect(find.text('By plane only'), findsOneWidget);
      expect(find.text('Step 1 of 7'), findsOneWidget);
      await _tap(t, 'to-us-way-from-us');
      expect(find.text('From Guinea to the USA'), findsNothing);
      expect(_key('request-progress-text'), findsOneWidget);
    });

    testWidgets('in French', (t) async {
      await _pump(t, _fake(), lang: 'fr');
      expect(find.text('De la Guinée vers les USA'), findsOneWidget);
      expect(find.text('Des USA vers l’Afrique'), findsOneWidget);
    });

    testWidgets('is not asked without the route, nor from the barrel tile', (
      t,
    ) async {
      await _pump(t, FakePackageRequests()..options = _fromUsa());
      expect(_key('to-us-way-to-us'), findsNothing);
      await _pump(t, _fake(), startWithBarrel: true);
      expect(_key('to-us-way-to-us'), findsNothing);
    });

    testWidgets('is asked on a business link that filled in its one country', (
      t,
    ) async {
      final fake = _fake()..options = _fromUsa(countries: ['guinea']);
      await _pump(t, fake, slug: 'kw');
      expect(_key('to-us-way-to-us'), findsOneWidget);
      expect(fake.of('listToUsOptions').single, {'slug': 'kw'});
    });
  });

  testWidgets('the whole path, far from New York: names prefilled, mail '
      'chosen, the weight tapped, then the office', (t) async {
    final fake = _fake();
    await _pump(t, fake);
    await _tap(t, 'to-us-way-to-us');
    expect(find.text('Where are you now?'), findsOneWidget);
    expect(find.text('Step 2 of 7'), findsOneWidget);
    await _tap(t, 'to-us-who:receiver');

    // Nothing typed: Continue says what is missing.
    await _tap(t, 'to-us-continue');
    expect(find.text('Enter the name.'), findsOneWidget);
    expect(find.text('Enter the number.'), findsOneWidget);
    await _type(t, 'to-us-sender-name', 'Mamadou');
    await _type(t, 'to-us-sender-phone', '620000000');
    await _tap(t, 'to-us-continue');

    expect(find.text('You receive in the USA'), findsOneWidget);
    expect(find.text('Awa Diallo'), findsOneWidget);
    await _tap(t, 'to-us-continue');
    expect(find.text('Choose the state.'), findsOneWidget);
    await _tap(t, 'to-us-state');
    await _choose(t, 'Arizona');
    await _tap(t, 'to-us-city');
    await _choose(t, 'Phoenix');
    expect(
      find.text('You live far from New York. How do you get it?'),
      findsOneWidget,
    );
    await _tap(t, 'to-us-continue');
    expect(find.text('Choose how it reaches the receiver.'), findsOneWidget);
    await _tap(t, 'to-us-wish:mail');
    await _tap(t, 'to-us-continue');

    expect(find.text('Who pays?'), findsOneWidget);
    expect(find.text('The receiver pays the mailing.'), findsOneWidget);
    await _tap(t, 'to-us-pays:me');

    expect(_key('to-us-weight-card'), findsNothing);
    await _add(t, 'box');
    await _add(t, 'clothes');
    expect(find.text('How heavy is it all together?'), findsOneWidget);
    await _tap(t, 'to-us-continue');
    expect(
      find.text('Say how heavy it is, or tap I don’t know.'),
      findsOneWidget,
    );
    await _tap(t, 'to-us-weight:suitcase');
    expect(find.widgetWithText(TextField, '23'), findsOneWidget);
    await _tap(t, 'to-us-continue');

    expect(find.text('Last look'), findsOneWidget);
    expect(find.text('Conakry → New York'), findsOneWidget);
    expect(find.text('Mailed to Phoenix, AZ'), findsOneWidget);
    expect(find.text('About 23 kg'), findsOneWidget);
    expect(find.text('Keetah Wayz'), findsOneWidget);
    await _tap(t, 'to-us-send');

    final sent = fake.of('submitPackageRequest').single;
    expect(sent['direction'], 'to_us');
    expect(sent['startedBy'], 'receiver');
    expect(sent['payer'], 'receiver');
    expect(sent['handoverWish'], 'mail');
    expect((sent['sender']! as Map)['phoneE164'], '+224620000000');
    final piece = (sent['pieces']! as List).single as Map;
    expect((piece['inside'] as Map)['weight'], {'value': 23.0, 'unit': 'kg'});

    expect(_key('request-sent-title'), findsOneWidget);
    expect(
      find.text('Tell Mamadou to bring the package to Kaloum office, Conakry.'),
      findsOneWidget,
    );
    expect(_key('to-us-maps'), findsOneWidget);
    expect(_key('to-us-call'), findsOneWidget);
    expect(_key('to-us-share'), findsOneWidget);
    expect(
      t.widget<Text>(_key('to-us-office-hours')).data,
      startsWith('Mon–Sat 9:00'),
    );
    expect(t.takeException(), isNull);
  });

  testWidgets('picking the state does not bring the keyboard back on the '
      'phone field', (t) async {
    // Seen on the simulator 2026-12-20: closing the list gave the phone
    // field its focus back and the page jumped up to it.
    await _pump(t, _fake());
    await _tap(t, 'to-us-way-to-us');
    await _tap(t, 'to-us-who:sender');
    await _type(t, 'to-us-sender-name', 'Mamadou');
    await _type(t, 'to-us-sender-phone', '620000000');
    await _tap(t, 'to-us-continue');
    await _type(t, 'to-us-receiver-phone', '2125550101');
    await _tap(t, 'to-us-state');
    await _choose(t, 'New York');
    expect(
      t
          .widgetList<EditableText>(find.byType(EditableText))
          .where((field) => field.focusNode.hasFocus),
      isEmpty,
    );
  });

  testWidgets('a box alone: the line under it says to tap what is in it, and '
      'a refused Continue moves up to it', (t) async {
    await _pump(t, _fake());
    await _toItems(t);
    final hint = _key('to-us-tap-contents');
    expect(hint, findsNothing);
    await _add(t, 'box');
    expect(hint, findsOneWidget);
    await _tap(t, 'to-us-weight:suitcase');
    await _tap(t, 'to-us-continue');
    expect(find.text('What’s inside?'), findsOneWidget);
    final words = find.text(
      'Now tap what is in it too: clothes, food, a phone…',
    );
    expect(t.widget<Text>(words).style?.color, AppColors.errorRed);
    expect(words.hitTestable(), findsOneWidget);
    await _add(t, 'clothes');
    expect(hint, findsNothing);
  });

  testWidgets('"to Africa" shows the African side of the globe', (t) async {
    await _pump(t, _fake());
    expect(find.text(ToUsGlobe.africa), findsOneWidget);
    expect(find.byIcon(Icons.public), findsNothing);
  });

  testWidgets('I don\'t know clears the box, typing clears I don\'t know, and '
      'the business is told first', (t) async {
    final fake = _fake();
    await _pump(t, fake);
    await _toItems(t);
    await _add(t, 'food');
    await _tap(t, 'to-us-weight:small_bag');
    await _tap(t, 'to-us-weight:unknown');
    expect(find.widgetWithText(TextField, '5'), findsNothing);
    expect(find.text('The business will weigh it.'), findsOneWidget);
    await _type(t, 'to-us-weight', '7,5');
    expect(find.text('The business will weigh it.'), findsNothing);
    await _tap(t, 'to-us-weight:unknown');
    await _tap(t, 'to-us-continue');
    expect(find.text('Weight not known'), findsOneWidget);
    await _tap(t, 'to-us-send');
    final sent = fake.of('submitPackageRequest').single;
    final piece = (sent['pieces']! as List).single as Map;
    expect(piece['description'], 'Weight not known · 1 × Food');
    expect(piece['inside'], isNot(contains('weight')));
  });

  testWidgets('electronics alone: no weight, the price in francs, new or '
      'second hand (French)', (t) async {
    final fake = _fake();
    await _pump(t, fake, lang: 'fr');
    await _toItems(t);
    await _add(t, 'laptop');
    expect(_key('to-us-weight-card'), findsNothing);
    await _tap(t, 'to-us-continue');
    expect(find.text('Combien l’avez-vous payé ?'), findsOneWidget);
    await _tap(t, 'to-us-continue');
    expect(find.text('Écrivez le prix payé.'), findsOneWidget);
    expect(_key('to-us-condition:laptop:error'), findsOneWidget);
    await _type(t, 'to-us-paid:laptop', '8 000 000');
    await _tap(t, 'to-us-condition:laptop:used');
    // The model is required too (R-XNVZF): said on its box, in French.
    await _tap(t, 'to-us-continue');
    expect(
      find.text('Choisissez ou écrivez la marque et le modèle.'),
      findsOneWidget,
    );
    expect(find.text('Lequel ?'), findsOneWidget);
    await _type(t, 'to-us-model:laptop', 'HP 15');
    await _tap(t, 'to-us-continue');
    expect(find.text('Dernière vérification'), findsOneWidget);
    await _tap(t, 'to-us-send');
    final sent = fake.of('submitPackageRequest').single;
    final inside = ((sent['pieces']! as List).single as Map)['inside'] as Map;
    final laptop = (inside['electronics'] as List).single as Map;
    expect(laptop['currency'], 'GNF');
    expect(laptop['condition'], 'used');
    expect(inside, isNot(contains('weight')));
    expect(t.takeException(), isNull);
  });

  testWidgets('on a short phone a refused Continue moves up to what is '
      'missing', (t) async {
    await _pump(t, _fake(), height: 420);
    await _tap(t, 'to-us-way-to-us');
    await _tap(t, 'to-us-who:receiver');
    await _type(t, 'to-us-sender-name', 'Mamadou');
    await _type(t, 'to-us-sender-phone', '620000000');
    await _tap(t, 'to-us-continue');
    await _type(t, 'to-us-receiver-name', '');
    await _tap(t, 'to-us-continue');
    final error = t.getRect(find.text('Enter your name.'));
    expect(error.top, greaterThan(100));
    expect(error.bottom, lessThan(420));
  });

  testWidgets('every stepper is 44 px to tap', (t) async {
    await _pump(t, _fake());
    await _toItems(t);
    final plus = t.getSize(_key('to-us-box:plus'));
    expect(plus.width, greaterThanOrEqualTo(44));
    expect(plus.height, greaterThanOrEqualTo(44));
  });

  testWidgets('in New York it is picked up: nothing to choose', (t) async {
    await _pump(t, _fake());
    await _toItems(t, state: 'New York', city: 'Albany', wish: '');
    expect(find.text('What’s inside?'), findsOneWidget);
  });

  testWidgets('several businesses: one is picked, and a guest never reads '
      'which', (t) async {
    final fake = _fake([
      toUsRow(hidden: true),
      toUsRow(id: 'b2', hidden: true, phoneCents: 3000),
    ]);
    await _pump(t, fake, customer: null);
    await _tap(t, 'to-us-way-to-us');
    await _tap(t, 'to-us-who:sender');
    expect(find.text('You send from Guinea'), findsOneWidget);
    await _type(t, 'to-us-sender-name', 'Mamadou');
    await _type(t, 'to-us-sender-phone', '620000000');
    await _tap(t, 'to-us-continue');
    await _type(t, 'to-us-receiver-name', 'Awa');
    await _type(t, 'to-us-receiver-phone', '9175177935');
    await _tap(t, 'to-us-state');
    await _choose(t, 'Arizona');
    await _tap(t, 'to-us-city');
    await _choose(t, 'Other city');
    await _type(t, 'to-us-city-typed', 'Tinytown');
    await _tap(t, 'to-us-wish:pickup');
    await _tap(t, 'to-us-continue');
    await _tap(t, 'to-us-pays:other');
    await _add(t, 'item-phone|electronics');
    await _tap(t, 'to-us-continue');
    expect(find.text('Pick a business'), findsOneWidget);
    expect(find.text('A company'), findsNWidgets(2));
    expect(find.textContaining('Keetah'), findsNothing);
    expect(find.text(r'$25.00'), findsOneWidget);
    await _tap(t, 'to-us-business:b2');
    expect(find.text(r'$30.00'), findsOneWidget);
    await _tap(t, 'to-us-send');
    expect(_key('to-us-next'), findsOneWidget);
    expect(_key('to-us-share'), findsNothing);
    expect(_key('to-us-maps'), findsNothing);
    expect(find.text('The company sends you its price.'), findsOneWidget);
  });

  // docs/BUSINESS_NUMBERS.md
  for (final signedIn in [true, false]) {
    testWidgets('several named businesses: their numbers only for an account '
        '(signed in: $signedIn)', (t) async {
      Map<String, Object?> phoned(Map<String, Object?> row) => {
        ...row,
        'businessPhone': '914-598-9154',
        'businessPhoneE164': '+19145989154',
      };
      final fake = _fake([
        phoned(toUsRow()),
        phoned(toUsRow(id: 'b2', name: 'Conakry Air', phoneCents: 3000)),
      ]);
      await _pump(t, fake, customer: signedIn ? _awa : null);
      await _tap(t, 'to-us-way-to-us');
      await _tap(t, 'to-us-who:sender');
      await _type(t, 'to-us-sender-name', 'Mamadou');
      await _type(t, 'to-us-sender-phone', '620000000');
      await _tap(t, 'to-us-continue');
      await _type(t, 'to-us-receiver-name', 'Awa');
      await _type(t, 'to-us-receiver-phone', '9175177935');
      await _tap(t, 'to-us-state');
      await _choose(t, 'Arizona');
      await _tap(t, 'to-us-city');
      await _choose(t, 'Other city');
      await _type(t, 'to-us-city-typed', 'Tinytown');
      await _tap(t, 'to-us-wish:pickup');
      await _tap(t, 'to-us-continue');
      await _tap(t, 'to-us-pays:other');
      await _add(t, 'item-phone|electronics');
      await _tap(t, 'to-us-continue');
      expect(find.text('Pick a business'), findsOneWidget);
      expect(
        _key('business-call:b2'),
        signedIn ? findsOneWidget : findsNothing,
      );
      expect(
        _key('business-whatsapp:b2'),
        signedIn ? findsOneWidget : findsNothing,
      );
      expect(
        find.text('(914) 598-9154'),
        signedIn ? findsNWidgets(2) : findsNothing,
      );
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('a refusal goes back to its screen, with a new key', (t) async {
    final fake = _fake();
    await _pump(t, fake);
    await _toItems(t);
    await _add(t, 'clothes');
    await _tap(t, 'to-us-weight:big_box');
    await _tap(t, 'to-us-continue');
    fake.refuse['submitPackageRequest'] = const RequestFailure(
      RequestRefusal(
        code: 'invalid-argument',
        reasons: ['receiver_phone_invalid'],
      ),
    );
    await _tap(t, 'to-us-send');
    expect(find.text('You receive in the USA'), findsOneWidget);
    expect(find.text('Enter the number.'), findsOneWidget);
    fake.refuse.clear();
    await _type(t, 'to-us-receiver-phone', '9175177936');
    for (var i = 0; i < 4 && _key('to-us-send').evaluate().isEmpty; i++) {
      if (_key('to-us-pays:me').evaluate().isNotEmpty) {
        await _tap(t, 'to-us-pays:me');
      } else {
        await _tap(t, 'to-us-continue');
      }
    }
    await _tap(t, 'to-us-send');
    final keys = [
      for (final c in fake.of('submitPackageRequest')) c['idempotencyKey'],
    ];
    expect(keys.toSet().length, 2);
  });

  testWidgets('Back goes one step back, then to the choice', (t) async {
    await _pump(t, _fake());
    await _tap(t, 'to-us-way-to-us');
    await _tap(t, 'to-us-who:sender');
    expect(find.text('You send from Guinea'), findsOneWidget);
    await t.tap(find.byIcon(Icons.arrow_back_ios_new));
    await t.pumpAndSettle();
    expect(find.text('Where are you now?'), findsOneWidget);
    await t.tap(find.byIcon(Icons.arrow_back_ios_new));
    await t.pumpAndSettle();
    expect(_key('to-us-way-from-us'), findsOneWidget);
  });

  testWidgets('a photo goes up in the business\'s folder at Send', (t) async {
    final fake = _fake();
    await _pump(t, fake);
    await _toItems(t);
    await _add(t, 'clothes');
    await _tap(t, 'to-us-weight:small_bag');
    await _tap(t, 'to-us-add-photo');
    await t.tap(find.text('Choose from photos').last);
    await t.pumpAndSettle();
    expect(find.byType(RequestPhotoTile), findsOneWidget);
    await _tap(t, 'to-us-continue');
    await _tap(t, 'to-us-send');
    final sent = fake.of('submitPackageRequest').single;
    expect(((sent['pieces']! as List).single as Map)['photoPaths'], isNotEmpty);
  });

  for (final lang in ['en', 'fr']) {
    testWidgets('nothing is cut off at 320 px with large text ($lang)', (
      t,
    ) async {
      await _pump(t, _fake(), lang: lang, textScale: 1.5, height: 5000);
      await _toItems(t);
      for (final id in ['box', 'clothes', 'phone', 'electronics']) {
        await _add(t, id);
      }
      await _tap(t, 'to-us-weight:unknown');
      await _tap(t, 'to-us-continue');
      for (final id in ['phone', 'electronics']) {
        await _type(t, 'to-us-paid:$id', '1500000');
        await _tap(t, 'to-us-condition:$id:new');
      }
      // A phone needs at least its brand (R-XNVZF).
      await _tap(t, 'to-us:model:phone');
      await t.tap(find.text('Samsung').last);
      await t.pumpAndSettle();
      await _tap(t, 'to-us-continue');
      await _tap(t, 'to-us-send');
      expect(_key('request-sent-code'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  group('the request\'s page', () {
    PackageRequest request(Map<String, Object?> more) =>
        PackageRequest.fromMap('r1', {
          'code': 'R-K7M4P',
          'status': 'new',
          'businessName': 'Keetah Wayz',
          'direction': 'to_us',
          'origin': {'id': 'guinea', 'name': 'Guinea'},
          'startedBy': 'receiver',
          'payer': 'receiver',
          'receiver': {'name': 'Awa'},
          'receiverCity': 'Phoenix',
          'receiverState': 'AZ',
          'toUs': {
            'dropoff': {
              'label': 'Kaloum office',
              'address': 'Rue KA-020',
              'phoneE164': '+224620000000',
            },
            'arrival': {'city': 'New York', 'state': 'NY'},
            'handover': {'mode': 'undecided'},
            'handoverWish': 'mail',
          },
          ...more,
        });

    Future<List<String>> pump(
      WidgetTester t,
      PackageRequest r, {
      String lang = 'en',
      GuestTrackingLookupService? tracking,
    }) async {
      final opened = <String>[];
      t.view.physicalSize = const Size(320, 2400);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          locale: Locale(lang),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: SingleChildScrollView(
              child: ToUsRequestBlock(
                request: r,
                view: r.toUsView!,
                tracking: tracking,
                onOpenLink: (url) async {
                  opened.add(url);
                  return true;
                },
              ),
            ),
          ),
        ),
      );
      await t.pumpAndSettle();
      return opened;
    }

    testWidgets(
      'says the route, the office, who pays, and shares the address',
      (t) async {
        final opened = await pump(t, request({}));
        expect(find.text('Guinea → USA'), findsOneWidget);
        expect(find.text('It arrives in New York.'), findsOneWidget);
        expect(find.text('Price coming'), findsOneWidget);
        expect(find.text('Awa'), findsOneWidget);
        expect(find.text('Mailed to you'), findsOneWidget);
        expect(find.text('Phoenix, AZ'), findsOneWidget);
        expect(find.text('Kaloum office'), findsOneWidget);
        await _tap(t, 'to-us-share');
        await _tap(t, 'to-us-maps');
        await _tap(t, 'to-us-call');
        expect(opened[0], startsWith('https://wa.me/?text=Bring'));
        expect(opened[1], startsWith('https://www.google.com/maps/'));
        expect(opened[2], 'tel:+224620000000');
      },
    );

    testWidgets('in French', (t) async {
      await pump(t, request({}), lang: 'fr');
      expect(find.text('Guinée → USA'), findsOneWidget);
      expect(find.text('Où apporter le colis'), findsOneWidget);
      expect(find.text('Envoyé chez vous par la poste'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('a hidden company: no name, no office', (t) async {
      await pump(
        t,
        request({
          'toUs': {
            'arrival': {'city': 'New York', 'state': 'NY'},
            'companyHidden': true,
          },
        }),
      );
      expect(find.text('A company'), findsOneWidget);
      expect(find.text('Keetah Wayz'), findsNothing);
      expect(_key('to-us-maps'), findsNothing);
      expect(_key('to-us-share'), findsNothing);
    });

    testWidgets('once received, the line follows the tracking', (t) async {
      final tracking = _Tracking();
      await pump(
        t,
        request({'status': 'received', 'trackingCode': 'CT-ABC'}),
        tracking: tracking,
      );
      expect(tracking.asked, ['CT-ABC']);
      expect(_key('to-us-maps'), findsNothing);
      bool done(ToUsMark m) => find
          .descendant(
            of: _key('to-us-mark:${m.name}'),
            matching: find.byIcon(Icons.check),
          )
          .evaluate()
          .isNotEmpty;
      expect(done(ToUsMark.plane), isTrue);
      expect(done(ToUsMark.arrived), isFalse);
    });
  });

  group('the screens around it', () {
    PackageRequest sent([Map<String, Object?> toUs = const {}]) =>
        PackageRequest.fromMap('r1', {
          'code': 'R-K7M4P',
          'status': 'new',
          'businessName': 'Keetah Wayz',
          'business': {
            'id': 'biz-keetah',
            'name': 'Keetah Wayz',
            'phone': '+17185550000',
          },
          'direction': 'to_us',
          'originCountryId': 'guinea',
          'originCountryName': 'Guinea',
          'countryId': 'united-states',
          'countryName': 'United States',
          'startedBy': 'receiver',
          'payer': 'receiver',
          'receiver': {
            'name': 'Awa',
            'address': {'city': 'Phoenix', 'state': 'AZ'},
          },
          'toUs': {
            'dropoff': {'label': 'Kaloum office', 'address': 'Rue KA-020'},
            'arrival': {'city': 'New York', 'state': 'NY'},
            'handover': {'mode': 'undecided'},
            ...toUs,
          },
          'pieces': [
            {'id': 'p1', 'kind': 'box', 'description': 'About 23 kg'},
          ],
        });

    Future<void> show(WidgetTester t, Widget home, {String lang = 'en'}) async {
      t.view.physicalSize = const Size(320, 3000);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          locale: Locale(lang),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: home,
        ),
      );
      await t.pumpAndSettle();
      expect(t.takeException(), isNull);
    }

    for (final lang in ['en', 'fr']) {
      testWidgets('the request\'s page has the route\'s block, and no day, '
          'place or Pay now ($lang)', (t) async {
        final l10n = lookupAppLocalizations(Locale(lang));
        final fake = FakePackageRequests()..initialDocs['r1'] = sent();
        await show(
          t,
          PackageRequestDetailScreen(requestId: 'r1', service: fake),
          lang: lang,
        );
        expect(_key('to-us-block'), findsOneWidget);
        expect(find.text('Kaloum office'), findsOneWidget);
        expect(find.text(l10n.prqWhereWhen), findsNothing);
        expect(_key('pay-now-card'), findsNothing);
        expect(_key('request-call-business'), findsOneWidget);
      });
    }

    testWidgets('a hidden company has no name and no phone there', (t) async {
      final fake = FakePackageRequests()
        ..initialDocs['r1'] = sent({'namesHidden': true});
      await show(t, PackageRequestDetailScreen(requestId: 'r1', service: fake));
      expect(find.textContaining('Keetah'), findsNothing);
      expect(_key('request-call-business'), findsNothing);
      expect(find.text('Kaloum office'), findsNothing);
    });

    testWidgets('My requests shows the route', (t) async {
      final fake = FakePackageRequests()..initialMine = [sent()];
      await show(t, MyPackageRequestsScreen(service: fake, customer: _awa));
      expect(find.text('Guinea → USA'), findsOneWidget);
      expect(find.text('Keetah Wayz'), findsOneWidget);
      expect(find.textContaining('United States'), findsNothing);
    });
  });

  testWidgets('what is typed is saved on step changes and refusals, and Send '
      'carries the draft id (docs/UNSENT_REQUESTS.md)', (t) async {
    final fake = _fake();
    await _pump(t, fake);
    await _tap(t, 'to-us-way-to-us');
    expect(_key('request-draft-notice'), findsOneWidget);
    expect(fake.drafts, isEmpty);
    await _tap(t, 'to-us-who:receiver');
    expect(fake.drafts.last['form'], 'to_us');
    expect(fake.drafts.last['step'], 'guinea');

    await _tap(t, 'to-us-continue');
    expect(fake.drafts.last['errors'], [
      {
        'step': 'guinea',
        'codes': ['sender_name_required', 'sender_phone_invalid'],
      },
    ]);

    await _type(t, 'to-us-sender-name', 'Mamadou');
    await _type(t, 'to-us-sender-phone', '620000000');
    await t.pump(const Duration(seconds: 4));
    final typed = fake.drafts.last['fields']! as Map;
    expect(typed['senderName'], 'Mamadou');
    expect(typed['senderPhone'], '+224620000000');
    expect(typed['senderPhoneRaw'], '620000000');
    expect(typed['senderCountry'], 'GN');
    await _tap(t, 'to-us-continue');
    expect(fake.drafts.last['step'], 'usa');

    await _tap(t, 'to-us-state');
    await _choose(t, 'Arizona');
    await _tap(t, 'to-us-city');
    await _choose(t, 'Phoenix');
    await _tap(t, 'to-us-wish:mail');
    await _tap(t, 'to-us-continue');
    await _tap(t, 'to-us-pays:me');
    await _add(t, 'box');
    await _add(t, 'clothes');
    await _tap(t, 'to-us-weight:suitcase');
    await _tap(t, 'to-us-continue');
    await _tap(t, 'to-us-send');

    final id = fake.of('submitPackageRequest').single['draftId'];
    expect(id, fake.drafts.first['draftId']);
    expect({for (final d in fake.drafts) d['draftId']}, {id});
  });
}

class _Tracking implements GuestTrackingLookupService {
  final asked = <String>[];

  @override
  Future<GuestTrackingResult> lookup(String identifier) async {
    asked.add(identifier);
    return GuestTrackingResult.fromMap({
      'version': 1,
      'found': true,
      'record': {
        'trackingCode': identifier,
        'service': 'container',
        'stage': 'in_transit',
      },
    });
  }

  @override
  Future<String> claimQuoteRequest({
    required String trackingCode,
    required String email,
  }) => throw UnimplementedError();
}
