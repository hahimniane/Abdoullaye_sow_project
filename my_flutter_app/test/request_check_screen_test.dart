import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/package_request_draft.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/request_check.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/request_check_card.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// The check before Send (docs/AI_REQUEST_CHECK.md) on the app's form: the
/// card takes the place of Send, "Send anyway" is always there, one tap
/// moves the item, the check comes before the photo reminder, and nothing
/// is called while the server has the check off.

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

Map<String, Object?> _option() => {
  'businessId': 'b1',
  'businessName': 'Dala Shipping',
  'country': {'id': 'gn', 'name': 'Guinea'},
  'shipsBySea': true,
  'shipsByAir': true,
  'barrelPriceCents': 20000,
  'area': {'city': 'Bronx', 'state': 'NY'},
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
  'collect': {'available': false},
  'routes': {'sea': null, 'air': null},
};

FakePackageRequests _fake({bool aiCheck = true}) =>
    FakePackageRequests()
      ..options = RequestOptions.fromResponse({
        'options': [_option()],
        'aiCheck': aiCheck,
      });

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
  tester.view.physicalSize = const Size(430, 7000);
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
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      finder,
      300,
      scrollable: find.byType(Scrollable).first,
    );
  }
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _type(WidgetTester tester, String key, String text) async {
  await reachRequestPart(tester, find.byKey(Key(key)));
  final finder = find.byKey(Key(key));
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      finder,
      300,
      scrollable: find.byType(Scrollable).first,
    );
  }
  final field = find.descendant(of: finder, matching: find.byType(TextField));
  final target = field.evaluate().isEmpty ? finder : field.first;
  await tester.ensureVisible(target);
  await tester.enterText(target, text);
  await tester.pumpAndSettle();
}

/// An air package with only "Other" ticked and [words] under it, then the
/// hand-over, the day and the receiver: the form is ready to send.
Future<void> _airOther(WidgetTester tester, String words) async {
  await _tap(tester, 'request-mode:air');
  await _tap(tester, 'request-add-else');
  await _tap(tester, 'request-inside:0:tile:other');
  await _type(tester, 'request-inside:0:other', words);
  await _ready(tester);
}

Future<void> _ready(WidgetTester tester) async {
  await _tap(tester, 'request-bring-in');
  await _tap(tester, 'request-planned-day');
  await tester.tap(find.text('24'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();
  await _tap(tester, 'request-window:10:00-12:00');
  await _type(tester, 'request-receiver-name', 'Mariama Bah');
  await _type(tester, 'request-receiver-phone', '621234567');
}

/// The photo reminder comes after the check: "Send without a photo".
Future<void> _withoutPhoto(WidgetTester tester) async {
  expect(find.byKey(const Key('photo-reminder-without')), findsOneWidget);
  await tester.tap(find.byKey(const Key('photo-reminder-without')));
  await tester.pumpAndSettle();
}

/// The calls of the check before Send (not "is it electronic?").
List<Map<String, Object?>> _beforeSend(FakePackageRequests fake) => [
  for (final call in fake.of('checkPackageRequestDraft'))
    if (call['stage'] == null) call,
];

const _phoneQuestion = {
  'questions': [
    {
      'id': 'wl-x',
      'itemId': 'WILL_BE_SET',
      'text': 'Is this a phone?',
      'choices': [
        {
          'label': 'Yes, a phone',
          'action': {'type': 'set_kind', 'kind': 'phone'},
        },
        {
          'label': 'No',
          'action': {'type': 'keep'},
        },
      ],
    },
  ],
  'source': 'rules',
};

void main() {
  testWidgets("a phone only the check before Send recognised: the question "
      "replaces Send, 'Yes, a phone' moves it and opens the price paid", (
    tester,
  ) async {
    final fake = _fake()
      // Nothing while filling in (no AI), then the model's question.
      ..onCheck = (input) => input['stage'] == 'electronics'
          ? {
              'questions': const [],
              'source': 'none',
              'checked': false,
              'electronics': const [],
            }
          : jsonDecode(
              jsonEncode(_phoneQuestion).replaceFirst(
                'WILL_BE_SET',
                '${((input['items'] as List).single as Map)['id']}',
              ),
            );
    await _pump(tester, fake);
    await _airOther(tester, 'Un aifone');
    // The check starts as the last look opens: item facts only.
    final asked = _beforeSend(fake);
    expect(asked, hasLength(1));
    final input = asked.single;
    expect(input.keys.toSet(), {
      'lang',
      'mode',
      'country',
      'direction',
      'draftId',
      'kinds',
      'items',
    });
    expect(input['mode'], 'air');
    expect(input['country'], 'gn');
    final sent = jsonEncode(input);
    for (final secret in ['Fatou', 'Mariama', '621234567', '9175551234']) {
      expect(sent, isNot(contains(secret)));
    }
    final item = (input['items'] as List).single as Map;
    expect(item['kind'], 'package');
    expect((item['inside'] as Map)['otherText'], 'Un aifone');
    await _tap(tester, 'request-send');
    expect(find.byKey(const Key('request-ai-check')), findsOneWidget);
    expect(find.text('Quick check'), findsOneWidget);
    expect(find.text('Is this a phone?'), findsOneWidget);
    expect(find.byKey(const Key('request-send')), findsNothing);
    // A phone is never sent without its price: no Send anyway (owner 12/19).
    expect(find.byKey(const Key('request-ai-check-send-anyway')), findsNothing);
    expect(find.text('Answer the question to send.'), findsOneWidget);
    expect(fake.of('submitPackageRequest'), isEmpty);
    // The same basket reuses the run the last look started.
    expect(_beforeSend(fake), hasLength(1));
    // Big buttons.
    final yes = find.byKey(const Key('request-ai-check-choice:q-1:0'));
    expect(tester.getSize(yes).height, greaterThanOrEqualTo(56));
    await tester.tap(yes);
    await tester.pumpAndSettle();
    // Moved: the phone's price paid is there and focused; Other is gone.
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    expect(find.byKey(const Key('request-inside:0:other')), findsNothing);
    final paid = find.byKey(const Key('request-inside:0:paid:phone'));
    expect(paid, findsOneWidget);
    final editable = tester.widget<EditableText>(
      find.descendant(of: paid, matching: find.byType(EditableText)),
    );
    expect(editable.focusNode.hasFocus, isTrue);
    expect(fake.of('submitPackageRequest'), isEmpty);
    // The price and "new" said, Send goes (the check is not asked again).
    await _type(tester, 'request-inside:0:paid:phone', '900');
    await _tap(tester, 'request-inside:0:condition:phone:new');
    await _tap(tester, 'request-send');
    await _withoutPhoto(tester);
    expect(fake.of('submitPackageRequest'), hasLength(1));
    final piece =
        (fake.of('submitPackageRequest').single['pieces'] as List).single
            as Map;
    final inside = piece['inside'] as Map;
    expect(inside['goods'], isEmpty);
    expect((inside['electronics'] as List).single, containsPair('id', 'phone'));
  });

  testWidgets('a failed check falls back to the word list (French); Non, '
      'then the photo reminder', (tester) async {
    final fake = _fake()
      ..refuse['checkPackageRequestDraft'] = FakePackageRequests.failure(
        'internal',
      );
    await _pump(tester, fake, locale: const Locale('fr'));
    await _airOther(tester, 'Du parfum');
    await _tap(tester, 'request-send');
    expect(find.text('Petite vérification'), findsOneWidget);
    expect(find.text('Ce sont des produits de beauté ?'), findsOneWidget);
    expect(find.text('Oui, produits de beauté'), findsOneWidget);
    expect(find.text('Envoyer quand même'), findsOneWidget);
    expect(fake.of('submitPackageRequest'), isEmpty);
    await _tap(tester, 'request-ai-check-choice:wl-${_firstElseKey(fake)}:1');
    await _tap(tester, 'request-send');
    await _withoutPhoto(tester);
    expect(fake.of('submitPackageRequest'), hasLength(1));
  });

  testWidgets('a phone with no price: Send goes to the price, its error on '
      'the screen (owner 12/19)', (tester) async {
    final fake = _fake();
    await _pump(tester, fake);
    await _tap(tester, 'request-mode:air');
    await _tap(tester, 'request-add-else');
    await _tap(tester, 'request-inside:0:tile:phone');
    await _ready(tester);
    tester.view.physicalSize = const Size(390, 700);
    await tester.pumpAndSettle();
    // Twice: the second refusal must come back to the price as well.
    for (var i = 0; i < 2; i++) {
      await _tap(tester, 'request-send');
      expect(fake.of('submitPackageRequest'), isEmpty);
      final error = find.text('Write the price you paid.');
      expect(error, findsOneWidget);
      final box = tester.getRect(error);
      expect(box.top, greaterThan(0));
      expect(box.bottom, lessThan(700));
      final editable = tester.widget<EditableText>(
        find.descendant(
          of: find.byKey(const Key('request-inside:0:paid:phone')),
          matching: find.byType(EditableText),
        ),
      );
      expect(editable.focusNode.hasFocus, isTrue);
    }
  });

  testWidgets('nobody said new or second hand: Send goes to the buttons, the '
      'second package included, and the rest stays said', (tester) async {
    final fake = _fake();
    await _pump(tester, fake);
    await _tap(tester, 'request-mode:air');
    await _tap(tester, 'request-add-else');
    await _tap(tester, 'request-inside:0:tile:clothes');
    await _tap(tester, 'request-add-else');
    await _tap(tester, 'request-inside:1:tile:laptop');
    await _ready(tester);
    await _tap(tester, 'request-send');
    const price = 'Write the price you paid.';
    const condition = 'Tap new or second hand.';
    expect(find.text(price), findsOneWidget);
    expect(find.text(condition), findsOneWidget);
    // The price typed does not hide what is still missing.
    await _type(tester, 'request-inside:1:paid:laptop', '400');
    expect(find.text(price), findsNothing);
    expect(find.text(condition), findsOneWidget);
    tester.view.physicalSize = const Size(375, 700);
    await tester.pumpAndSettle();
    for (var i = 0; i < 2; i++) {
      await _tap(tester, 'request-send');
      expect(fake.of('submitPackageRequest'), isEmpty);
      for (final shown in [
        find.text('New or second hand?'),
        find.byKey(const Key('request-inside:1:condition:laptop:new')),
        find.text(condition),
      ]) {
        final box = tester.getRect(shown);
        expect(box.top, greaterThan(0));
        expect(box.bottom, lessThan(700));
      }
    }
    await _tap(tester, 'request-inside:1:condition:laptop:used');
    expect(find.text(condition), findsNothing);
    // A laptop needs its brand or model too (R-XNVZF).
    const model = 'Choose or write the brand and model.';
    expect(find.text(model), findsOneWidget);
    await _type(tester, 'request-inside:1:model:laptop', 'HP 15');
    expect(find.text(model), findsNothing);
    await _tap(tester, 'request-send');
    await _withoutPhoto(tester);
    final pieces = fake.of('submitPackageRequest').single['pieces'] as List;
    expect(((pieces.last as Map)['inside'] as Map)['electronics'], [
      {
        'id': 'laptop',
        'quantity': 1,
        'paidCents': 40000,
        'model': 'HP 15',
        'condition': 'used',
      },
    ]);
    // The check never gets it.
    expect(
      jsonEncode(fake.of('checkPackageRequestDraft')),
      isNot(contains('condition')),
    );
  });

  testWidgets('"No" closes the question; Send then sends without asking '
      'again', (tester) async {
    final fake = _fake()
      ..refuse['checkPackageRequestDraft'] = FakePackageRequests.failure(
        'internal',
      );
    await _pump(tester, fake);
    await _airOther(tester, 'Perfume');
    await _tap(tester, 'request-send');
    await _tap(tester, 'request-ai-check-choice:wl-${_firstElseKey(fake)}:1');
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    await _tap(tester, 'request-send');
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    await _withoutPhoto(tester);
    expect(fake.of('submitPackageRequest'), hasLength(1));
  });

  testWidgets('a slow check holds Send 3 seconds at most, then the word '
      'list on the phone asks', (tester) async {
    final fake = _fake()..hold['checkPackageRequestDraft'] = Completer<void>();
    await _pump(tester, fake);
    await _airOther(tester, 'Perfume');
    final send = find.byKey(const Key('request-send'));
    await tester.scrollUntilVisible(
      send,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    await tester.tap(send);
    await tester.pump();
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    await tester.pump(const Duration(milliseconds: 2900));
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pumpAndSettle();
    expect(find.text('Are these beauty products?'), findsOneWidget);
    expect(fake.of('submitPackageRequest'), isEmpty);
  });

  testWidgets('a barrel shows nothing and sends at once (word list too)', (
    tester,
  ) async {
    final fake = _fake()
      ..refuse['checkPackageRequestDraft'] = FakePackageRequests.failure(
        'internal',
      );
    await _pump(tester, fake);
    await _tap(tester, 'request-mode:sea');
    await _tap(tester, 'request-barrels:plus');
    await _ready(tester);
    await _tap(tester, 'request-send');
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    expect(fake.of('submitPackageRequest'), hasLength(1));
  });

  testWidgets('sea: "un carton" becomes a box line, opened on the items', (
    tester,
  ) async {
    final fake = _fake()
      ..refuse['checkPackageRequestDraft'] = FakePackageRequests.failure(
        'internal',
      );
    await _pump(tester, fake);
    await _tap(tester, 'request-mode:sea');
    await _tap(tester, 'request-add-else');
    await _type(tester, 'request-else-description:0', 'un carton');
    await _ready(tester);
    await _tap(tester, 'request-send');
    expect(find.text('Is this a box?'), findsOneWidget);
    await _tap(tester, 'request-ai-check-choice:wl-${_firstElseKey(fake)}:0');
    expect(find.byKey(const Key('request-else-description:0')), findsNothing);
    expect(find.byKey(const Key('request-remove-box:0')), findsOneWidget);
    expect(fake.of('submitPackageRequest'), isEmpty);
  });

  testWidgets('the check off: never called, Send goes as before', (
    tester,
  ) async {
    final fake = _fake(aiCheck: false);
    await _pump(tester, fake);
    await _airOther(tester, 'Un téléphone');
    await _tap(tester, 'request-send');
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    await _withoutPhoto(tester);
    expect(fake.of('checkPackageRequestDraft'), isEmpty);
    expect(fake.of('submitPackageRequest'), hasLength(1));
  });

  group('the card', () {
    const questions = [
      CheckQuestion(
        id: 'q-1',
        itemId: 'l1',
        text: 'Ce sont des produits de beauté ?',
        choices: [
          CheckChoice('Oui, produits de beauté', CheckAction.setKind('beauty')),
          CheckChoice('Non', CheckAction.keep()),
        ],
      ),
      CheckQuestion(
        id: 'q-2',
        itemId: null,
        text: 'Une voiture ne peut pas voyager par avion. Changer ?',
        choices: [
          CheckChoice('Changer', CheckAction.focusField('mode')),
          CheckChoice('Non', CheckAction.keep()),
        ],
      ),
    ];

    testWidgets('two questions fit a 320 px phone in French', (tester) async {
      tester.view.physicalSize = const Size(320, 900);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final answered = <String>[];
      var anyway = 0;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          locale: const Locale('fr'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: RequestCheckCard(
                questions: questions,
                onAnswer: (q, c) => answered.add('${q.id}:${c.label}'),
                onSendAnyway: () => anyway++,
              ),
            ),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      expect(find.text('Petite vérification'), findsOneWidget);
      for (var q = 1; q <= 2; q++) {
        for (var i = 0; i < 2; i++) {
          final button = find.byKey(Key('request-ai-check-choice:q-$q:$i'));
          expect(tester.getSize(button).height, greaterThanOrEqualTo(56));
        }
      }
      await tester.tap(find.byKey(const Key('request-ai-check-choice:q-1:0')));
      await tester.tap(find.byKey(const Key('request-ai-check-send-anyway')));
      expect(answered, ['q-1:Oui, produits de beauté']);
      expect(anyway, 1);
    });

    // Build 84: "Yes, another device" ended in "..." on a phone.
    for (final width in const [320.0, 375.0]) {
      for (final lang in const ['en', 'fr']) {
        testWidgets('every answer is whole, $lang at ${width.toInt()} px', (
          tester,
        ) async {
          tester.view.physicalSize = Size(width, 900);
          tester.view.devicePixelRatio = 1;
          addTearDown(tester.view.resetPhysicalSize);
          addTearDown(tester.view.resetDevicePixelRatio);
          final l10n = await AppLocalizations.delegate.load(Locale(lang));
          final labels = [
            l10n.rqcYesPhone,
            l10n.rqcYesAnotherDevice,
            l10n.rqcNo,
          ];
          await tester.pumpWidget(
            MaterialApp(
              theme: AppTheme.light,
              locale: Locale(lang),
              supportedLocales: AppLocalizations.supportedLocales,
              localizationsDelegates: AppLocalizations.localizationsDelegates,
              home: Scaffold(
                body: SingleChildScrollView(
                  padding: const EdgeInsets.all(16),
                  child: CheckChoices(
                    question: CheckQuestion(
                      id: 'q-1',
                      itemId: 'l1',
                      text: l10n.rqcAskPhone,
                      choices: [
                        for (final label in labels)
                          CheckChoice(label, const CheckAction.keep()),
                      ],
                    ),
                    enabled: true,
                    onAnswer: (_) {},
                  ),
                ),
              ),
            ),
          );
          expect(tester.takeException(), isNull);
          for (final label in labels) {
            final text = tester.renderObject<RenderParagraph>(
              find.descendant(
                of: find.text(label),
                matching: find.byType(RichText),
              ),
            );
            expect(text.didExceedMaxLines, isFalse, reason: label);
            expect(text.overflow, isNot(TextOverflow.ellipsis));
          }
        });
      }
    }

    testWidgets('a laptop question has no Send anyway (owner 12/19)', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: RequestCheckCard(
              questions: const [
                CheckQuestion(
                  id: 'q-1',
                  itemId: 'l1',
                  text: 'Is this a laptop?',
                  choices: [
                    CheckChoice('Yes, a laptop', CheckAction.setKind('laptop')),
                    CheckChoice('No', CheckAction.keep()),
                  ],
                ),
              ],
              onAnswer: (_, _) {},
              onSendAnyway: () => fail('no Send anyway for a laptop'),
            ),
          ),
        ),
      );
      expect(
        find.byKey(const Key('request-ai-check-send-anyway')),
        findsNothing,
      );
      expect(
        find.byKey(const Key('request-ai-check-must-answer')),
        findsOneWidget,
      );
      expect(checkMustAnswer(const []), isFalse);
    });

    testWidgets('busy: nothing can be tapped twice', (tester) async {
      var anyway = 0;
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: RequestCheckCard(
              questions: questions,
              busy: true,
              onAnswer: (_, _) => fail('answered while busy'),
              onSendAnyway: () => anyway++,
            ),
          ),
        ),
      );
      await tester.tap(find.byKey(const Key('request-ai-check-choice:q-1:0')));
      await tester.tap(find.byKey(const Key('request-ai-check-send-anyway')));
      expect(anyway, 0);
    });
  });
}

/// The id the form gave its first "Something else" line, as it was sent to
/// the check.
String _firstElseKey(FakePackageRequests fake) {
  for (final call in fake.of('checkPackageRequestDraft').reversed) {
    for (final item in call['items'] as List) {
      final m = item as Map;
      if (m['kind'] == 'other' || m['kind'] == 'package') return '${m['id']}';
    }
  }
  return '';
}
