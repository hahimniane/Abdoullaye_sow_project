import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/package_request_draft.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// "Is it electronic?" while the form is filled in
/// (docs/AI_REQUEST_CHECK.md §9, owner 12/19): the question is right under
/// the Other field, misspelled or not, and Send never takes a device with no
/// price. Everything here runs on a 375 px phone: an overflow fails the test.

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Test Sender',
  phone: '+19175177935',
);

Map<String, Object?> _option(String id, String name) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'gn', 'name': 'Guinea'},
  'shipsBySea': true,
  'shipsByAir': true,
  'barrelPriceCents': 20000,
  'area': {'city': 'Bronx', 'state': 'NY'},
  'bringIn': {
    'available': true,
    'locations': [
      {
        'id': 'loc-$id',
        'label': 'Shop',
        'address': '1 Main St, Bronx',
        'hours': RequestWeekHours.standard().toMap(),
      },
    ],
  },
  'collect': {'available': false},
  'routes': {'sea': null, 'air': null},
};

/// Answers "is it electronic?" with [kinds] by the words typed, as the AI
/// does; the check before Send asks nothing unless [beforeSend] says so.
FakePackageRequests _fake(
  Map<String, String> kinds, {
  int businesses = 1,
  Object? Function(Map<String, Object?> input)? beforeSend,
}) => FakePackageRequests()
  ..options = RequestOptions.fromResponse({
    'options': [
      for (var i = 1; i <= businesses; i++) _option('b$i', 'Company $i'),
    ],
    'aiCheck': true,
    'askEnabled': businesses > 1,
  })
  ..onCheck = (input) => input['stage'] != 'electronics'
      ? beforeSend?.call(input) ?? {'questions': const [], 'source': 'none'}
      : {
          'questions': const [],
          'source': 'ai',
          'checked': true,
          'electronics': [
            for (final item in input['items'] as List)
              if (kinds[((item as Map)['inside'] as Map)['otherText']]
                  case final kind?)
                {'id': item['id'], 'kind': kind},
          ],
        };

List<Map<String, Object?>> _electronicsCalls(FakePackageRequests fake) => [
  for (final call in fake.of('checkPackageRequestDraft'))
    if (call['stage'] == 'electronics') call,
];

class _Memory implements RequestDraftStorage {
  final data = <String, String>{};
  @override
  Future<String?> read(String key) async => data[key];
  @override
  Future<void> write(String key, String value) async => data[key] = value;
  @override
  Future<void> remove(String key) async => data.remove(key);
}

Future<void> _pump(
  WidgetTester tester,
  FakePackageRequests fake, {
  Locale locale = const Locale('en'),
}) async {
  tester.view.physicalSize = const Size(375, 7000);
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
        customer: _customer,
        clock: () => DateTime.utc(2026, 10, 22, 16),
        photoPicker: (_) async => null,
        addressSuggestions: (_) async => const [],
        draftStore: RequestDraftStore(storage: _Memory()),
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

Future<void> _type(WidgetTester tester, String key, String text) async {
  await reachRequestPart(tester, find.byKey(Key(key)));
  final finder = find.byKey(Key(key));
  final inner = find.descendant(of: finder, matching: find.byType(TextField));
  final target = inner.evaluate().isEmpty ? finder : inner.first;
  await tester.ensureVisible(target);
  await tester.enterText(target, text);
  await tester.pumpAndSettle();
}

Future<void> _leaveField(WidgetTester tester) async {
  FocusManager.instance.primaryFocus?.unfocus();
  await tester.pumpAndSettle();
}

/// An air package with Other ticked and [words] typed, the field still
/// focused.
Future<void> _other(WidgetTester tester, String words) async {
  await _tap(tester, 'request-mode:air');
  await _tap(tester, 'request-add-else');
  await _tap(tester, 'request-inside:0:tile:other');
  await _type(tester, 'request-inside:0:other', words);
}

/// The hand-over, the day and the receiver: ready to send.
Future<void> _ready(WidgetTester tester) async {
  await _tap(tester, 'request-bring-in');
  await _tap(tester, 'request-planned-day');
  await tester.tap(find.text('24'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();
  await _tap(tester, 'request-window:10:00-12:00');
  await _receiver(tester);
}

Future<void> _receiver(WidgetTester tester) async {
  await _type(tester, 'request-receiver-name', 'Test Receiver');
  await _type(tester, 'request-receiver-phone', '621234567');
}

Future<void> _sendWithoutPhoto(WidgetTester tester) async {
  await _tap(tester, 'request-send');
  await tester.tap(find.byKey(const Key('photo-reminder-without')));
  await tester.pumpAndSettle();
}

Map<String, Object?> _sentInside(FakePackageRequests fake) {
  final pieces = fake.of('submitPackageRequest').single['pieces'] as List;
  return Map<String, Object?>.from((pieces.single as Map)['inside'] as Map);
}

Finder get _question => find.byWidgetPredicate(
  (w) =>
      w.key is ValueKey<String> &&
      (w.key! as ValueKey<String>).value.startsWith(
        'request-electronics-question:',
      ),
);

bool _focused(WidgetTester tester, String key) => tester
    .widget<EditableText>(
      find.descendant(
        of: find.byKey(Key(key)),
        matching: find.byType(EditableText),
      ),
    )
    .focusNode
    .hasFocus;

void main() {
  testWidgets('"aifone": the question is right under the field, Send is '
      'refused, Yes asks the price', (tester) async {
    final fake = _fake({'aifone 13': 'phone'});
    await _pump(tester, fake);
    await _other(tester, 'aifone 13');
    expect(_question, findsNothing);
    expect(_electronicsCalls(fake), isEmpty);
    await _leaveField(tester);
    expect(_electronicsCalls(fake), hasLength(1));
    expect(find.text('Is this a phone?'), findsOneWidget);
    // Right under the field, before the weight.
    final field = tester.getRect(
      find.byKey(const Key('request-inside:0:other')),
    );
    final question = tester.getRect(_question);
    expect(question.top - field.bottom, inInclusiveRange(0, 24));
    expect(
      tester.getRect(find.byKey(const Key('request-inside:0:weight'))).top,
      greaterThan(question.bottom),
    );
    for (final label in ['Yes, a phone', 'Yes, another device', 'No']) {
      final button = find.ancestor(
        of: find.text(label),
        matching: find.byType(InkWell),
      );
      expect(tester.getSize(button.first).height, greaterThanOrEqualTo(56));
    }
    // Only item facts travel.
    final sent = '${_electronicsCalls(fake).single}';
    expect(sent, isNot(contains('Test Sender')));
    expect(sent, isNot(contains('9175177935')));

    // On a real phone's height, Next (always at the bottom) is refused
    // and comes back to the question (1.0.51: before, Send did).
    tester.view.physicalSize = const Size(375, 700);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('request-items-next')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('request-bring-in')), findsNothing);
    expect(fake.of('submitPackageRequest'), isEmpty);
    final shown = tester.getRect(_question);
    expect(shown.top, greaterThan(0));
    expect(shown.bottom, lessThan(700));
    // Not asked again: the answer is known.
    expect(_electronicsCalls(fake), hasLength(1));

    await tester.tap(find.text('Yes, a phone'));
    await tester.pumpAndSettle();
    expect(_question, findsNothing);
    expect(find.byKey(const Key('request-inside:0:other')), findsNothing);
    expect(_focused(tester, 'request-inside:0:paid:phone'), isTrue);
    // The words typed are kept as the phone nobody listed.
    expect(find.text('Another brand'), findsOneWidget);
    expect(
      find.widgetWithText(TextField, 'Write which phone it is'),
      findsOneWidget,
    );
    expect(find.text('aifone 13'), findsOneWidget);

    tester.view.physicalSize = const Size(375, 7000);
    await tester.pumpAndSettle();
    // Price and new/second hand are asked on the items screen: Next stays.
    await tester.tap(find.byKey(const Key('request-items-next')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('request-bring-in')), findsNothing);
    expect(fake.of('submitPackageRequest'), isEmpty);
    expect(find.text('Write the price you paid.'), findsOneWidget);
    expect(find.text('Tap new or second hand.'), findsOneWidget);
    await _type(tester, 'request-inside:0:paid:phone', '900');
    await _tap(tester, 'request-inside:0:condition:phone:used');
    await _ready(tester);
    await _sendWithoutPhoto(tester);
    expect(_sentInside(fake)['electronics'], [
      {
        'id': 'phone',
        'quantity': 1,
        'paidCents': 90000,
        'model': 'aifone 13',
        'condition': 'used',
      },
    ]);
    // The sent page says what is inside, never "Other".
    expect(
      tester.widget<Text>(find.byKey(const Key('request-piece-line:0'))).data,
      'Phone (aifone 13)',
    );
  });

  testWidgets('"Yes, another device" goes to Electronics and asks its price', (
    tester,
  ) async {
    final fake = _fake({'labtop dell': 'phone'});
    await _pump(tester, fake);
    await _other(tester, 'labtop dell');
    // Next is enough, the keyboard still up: the question stays on the
    // items screen (1.0.51).
    await _tap(tester, 'request-items-next');
    expect(find.text('Is this a phone?'), findsOneWidget);
    expect(find.byKey(const Key('request-bring-in')), findsNothing);
    await tester.tap(find.text('Yes, another device'));
    await tester.pumpAndSettle();
    expect(_focused(tester, 'request-inside:0:paid:electronics'), isTrue);
    expect(find.text('labtop dell'), findsOneWidget);
  });

  testWidgets('No: sends as typed and nothing asks again, the check before '
      'Send included', (tester) async {
    final fake = _fake(
      {'ma batterie de cuisine': 'electronics'},
      beforeSend: (input) => {
        'questions': [
          {
            'itemId': ((input['items'] as List).single as Map)['id'],
            'text': 'Is this electronic?',
            'choices': [
              {
                'label': 'Yes',
                'action': {'type': 'set_kind', 'kind': 'electronics'},
              },
              {
                'label': 'No',
                'action': {'type': 'keep'},
              },
            ],
          },
        ],
        'source': 'ai',
      },
    );
    await _pump(tester, fake);
    await _other(tester, 'ma batterie de cuisine');
    await _leaveField(tester);
    expect(find.text('Is this electronic?'), findsOneWidget);
    // Two buttons: the guess is already "electronic".
    expect(find.text('Yes, another device'), findsNothing);
    await tester.tap(find.text('No'));
    await tester.pumpAndSettle();
    expect(_question, findsNothing);
    // Leaving the field again does not ask again.
    await tester.tap(find.byKey(const Key('request-inside:0:other')));
    await _leaveField(tester);
    expect(_question, findsNothing);
    await _ready(tester);
    expect(
      tester
          .widget<Text>(
            find.descendant(
              of: find.byKey(const Key('last-look-row:items')),
              matching: find.text('ma batterie de cuisine'),
            ),
          )
          .data,
      isNotNull,
    );
    await _sendWithoutPhoto(tester);
    expect(_electronicsCalls(fake), hasLength(1));
    expect(_sentInside(fake)['otherText'], 'ma batterie de cuisine');
    expect(
      tester.widget<Text>(find.byKey(const Key('request-piece-line:0'))).data,
      'ma batterie de cuisine',
    );
  });

  testWidgets('read by the AI as not electronic: the check before Send does '
      'not ask about a device', (tester) async {
    final fake = _fake(
      const {},
      beforeSend: (input) => {
        'questions': [
          {
            'itemId': ((input['items'] as List).single as Map)['id'],
            'text': 'Is this a phone?',
            'choices': [
              {
                'label': 'Yes',
                'action': {'type': 'set_kind', 'kind': 'phone'},
              },
            ],
          },
        ],
        'source': 'ai',
      },
    );
    await _pump(tester, fake);
    await _other(tester, 'coque de telefon');
    await _ready(tester);
    await _sendWithoutPhoto(tester);
    expect(fake.of('submitPackageRequest'), hasLength(1));
  });

  testWidgets('other words remove the question; leaving the field asks '
      'about them', (tester) async {
    final fake = _fake({'aifone': 'phone', 'televizion': 'electronics'});
    await _pump(tester, fake);
    await _other(tester, 'aifone');
    await _leaveField(tester);
    expect(find.text('Is this a phone?'), findsOneWidget);
    await _type(tester, 'request-inside:0:other', 'televizion');
    expect(_question, findsNothing);
    await _leaveField(tester);
    expect(find.text('Is this electronic?'), findsOneWidget);
    // Back to the first words: known already.
    await _type(tester, 'request-inside:0:other', 'aifone');
    expect(find.text('Is this a phone?'), findsOneWidget);
    expect(_electronicsCalls(fake), hasLength(2));
  });

  testWidgets('a Yes undone, then the same words again: asked again', (
    tester,
  ) async {
    final fake = _fake({'aifone': 'phone'});
    await _pump(tester, fake);
    await _other(tester, 'aifone');
    await _leaveField(tester);
    await tester.tap(find.text('Yes, a phone'));
    await tester.pumpAndSettle();
    await _tap(tester, 'request-inside:0:tile:phone');
    await _tap(tester, 'request-inside:0:tile:other');
    await _type(tester, 'request-inside:0:other', 'aifone');
    expect(find.text('Is this a phone?'), findsOneWidget);
  });

  testWidgets('a failed call: the word list on the phone asks, in French', (
    tester,
  ) async {
    final fake = _fake(const {})
      ..refuse['checkPackageRequestDraft'] = FakePackageRequests.failure(
        'internal',
      );
    await _pump(tester, fake, locale: const Locale('fr'));
    await _other(tester, 'Un téléphone');
    await _leaveField(tester);
    expect(find.text('Est-ce un téléphone ?'), findsOneWidget);
    expect(find.text('Oui, un téléphone'), findsOneWidget);
    expect(find.text('Oui, un autre appareil'), findsOneWidget);
    expect(find.text('Non'), findsOneWidget);
    // Next is refused while it is open, said above Next.
    await _tap(tester, 'request-items-next');
    expect(find.byKey(const Key('request-bring-in')), findsNothing);
    expect(fake.of('submitPackageRequest'), isEmpty);
    expect(find.text('Répondez à la question pour envoyer.'), findsOneWidget);
    await tester.tap(find.text('Oui, un téléphone'));
    await tester.pumpAndSettle();
    expect(find.text('Répondez à la question pour envoyer.'), findsNothing);
    expect(_focused(tester, 'request-inside:0:paid:phone'), isTrue);
    // "Un téléphone" says nothing more than the picture: not kept.
    expect(find.text('Un téléphone'), findsNothing);
  });

  testWidgets('the field never left: Next asks, waits 3 seconds at most for '
      'a slow answer, then the word list', (tester) async {
    final fake = _fake(const {});
    await _pump(tester, fake);
    await _other(tester, 'riz');
    await _ready(tester);
    await _type(tester, 'request-inside:0:other', 'my phone');
    final hold = fake.hold['checkPackageRequestDraft'] = Completer<void>();
    await tester.tap(find.byKey(const Key('request-items-next')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 2900));
    expect(_question, findsNothing);
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pumpAndSettle();
    expect(find.text('Is this a phone?'), findsOneWidget);
    // It stays on the items screen with the question.
    expect(find.byKey(const Key('request-bring-in')), findsNothing);
    expect(fake.of('submitPackageRequest'), isEmpty);
    // The late answer ("not electronic") leaves the question where it is.
    hold.complete();
    await tester.pumpAndSettle();
    expect(find.text('Is this a phone?'), findsOneWidget);
  });

  testWidgets('a slow answer still opens the question: Send comes back to '
      'it', (tester) async {
    final fake = _fake({'aifone': 'phone'});
    await _pump(tester, fake);
    await _other(tester, 'riz');
    await _ready(tester);
    await _type(tester, 'request-inside:0:other', 'aifone');
    final hold = fake.hold['checkPackageRequestDraft'] = Completer<void>();
    await tester.tap(find.byKey(const Key('request-items-next')));
    await tester.pump();
    // 3 seconds at most: Next moves on without the answer.
    await tester.pump(const Duration(milliseconds: 3100));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('request-bring-in')), findsOneWidget);
    // The late answer opens the question; Send is refused and goes to it.
    hold.complete();
    await tester.pumpAndSettle();
    await _tap(tester, 'request-bring-in');
    await _tap(tester, 'request-send');
    expect(fake.of('submitPackageRequest'), isEmpty);
    expect(find.text('Is this a phone?'), findsOneWidget);
  });

  testWidgets('asking several businesses: Send is refused the same way', (
    tester,
  ) async {
    final fake = _fake({'labtop': 'laptop'}, businesses: 2);
    await _pump(tester, fake);
    await _other(tester, 'labtop');
    // Refused at Next, before the businesses are asked.
    await _tap(tester, 'request-items-next');
    expect(find.text('Is this a laptop?'), findsOneWidget);
    expect(find.byKey(const Key('request-bring-in')), findsNothing);
    expect(fake.of('submitPackageRequest'), isEmpty);
    await tester.tap(find.text('No'));
    await tester.pumpAndSettle();
    await _tap(tester, 'request-bring-in');
    await _receiver(tester);
    await _tap(tester, 'ask-send');
    await tester.tap(find.byKey(const Key('photo-reminder-without')));
    await tester.pumpAndSettle();
    expect(fake.of('submitPackageRequest'), hasLength(1));
  });

  // Build 84: the weight question was cut inside its box, and the red words
  // under an empty price were behind the keyboard.
  for (final lang in const ['en', 'fr']) {
    testWidgets('the weight question is whole above its box, and the price '
        'keeps room for its red words ($lang)', (tester) async {
      final l10n = await AppLocalizations.delegate.load(Locale(lang));
      await _pump(tester, _fake(const {}), locale: Locale(lang));
      await _tap(tester, 'request-mode:air');
      await _tap(tester, 'request-add-else');
      await _tap(tester, 'request-inside:0:tile:phone');
      await _tap(tester, 'request-inside:0:tile:clothes');
      final label = find.byKey(const Key('request-inside:0:weight:label'));
      final box = find.byKey(const Key('request-inside:0:weight'));
      expect(tester.widget<Text>(label).data, l10n.insWeightLabel);
      expect(tester.widget<Text>(label).maxLines, isNull);
      expect(tester.getRect(label).bottom, lessThan(tester.getRect(box).top));
      expect(tester.widget<TextField>(box).decoration?.labelText, isNull);
      expect(find.text(l10n.insWeightHelp), findsOneWidget);
      final price = tester.widget<TextField>(
        find.byKey(const Key('request-inside:0:paid:phone')),
      );
      expect(price.scrollPadding.bottom, greaterThanOrEqualTo(96));
    });
  }

  testWidgets('with the check off, nothing is asked', (tester) async {
    final off = _fake({'aifone': 'phone'})
      ..options = RequestOptions.fromResponse({
        'options': [_option('b1', 'Company 1')],
      });
    await _pump(tester, off);
    await _other(tester, 'aifone');
    await _leaveField(tester);
    expect(_question, findsNothing);
    expect(off.of('checkPackageRequestDraft'), isEmpty);
  });
}
