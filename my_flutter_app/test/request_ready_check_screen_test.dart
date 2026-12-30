import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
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

/// "Can a company price this?" on the app's form (docs/AI_REQUEST_CHECK.md
/// §10, only with `aiReady`): Send waits up to 12 s with "Checking your
/// request...", blocking questions have no "Send anyway", an answer that
/// changes the form runs the next round (3 at most, then Send goes), "This
/// photo is right" is kept on the request, and a line under the wrong
/// picture is moved at once with Undo (§10.8).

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

FakePackageRequests _fake({bool ready = true}) =>
    FakePackageRequests()
      ..options = RequestOptions.fromResponse({
        'options': [_option()],
        'aiCheck': true,
        'aiReady': ready,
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

final _small = Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0, 7, 7]);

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
        photoPicker: (_) async =>
            PickedRequestPhoto(Uint8List.fromList([0xFF, 0xD8, 0xFF, 1, 2])),
        photoShrinker: (_) async => _small,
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

/// An air laptop "bought" for [paid] dollars, new, "HP 15".
Future<void> _laptop(WidgetTester tester, String paid) async {
  await _tap(tester, 'request-mode:air');
  await _tap(tester, 'request-add-else');
  await _tap(tester, 'request-inside:0:tile:laptop');
  await _type(tester, 'request-inside:0:paid:laptop', paid);
  await _tap(tester, 'request-inside:0:condition:laptop:new');
  await _type(tester, 'request-inside:0:model:laptop', 'HP 15');
  await _ready(tester);
}

Future<void> _airOther(WidgetTester tester, String words) async {
  await _tap(tester, 'request-mode:air');
  await _tap(tester, 'request-add-else');
  await _tap(tester, 'request-inside:0:tile:other');
  await _type(tester, 'request-inside:0:other', words);
  await _ready(tester);
}

/// The ready check's calls (not "is it electronic?").
List<Map<String, Object?>> _readyCalls(FakePackageRequests fake) => [
  for (final call in fake.of('checkPackageRequestDraft'))
    if (call['stage'] == null) call,
];

String _lineId(FakePackageRequests fake) {
  final call = _readyCalls(fake).last;
  return '${((call['items'] as List).first as Map)['id']}';
}

Object? _answer(
  Map<String, Object?> input,
  Object? Function(String lineId) ready,
) {
  if (input['stage'] == 'electronics') {
    return {
      'questions': const [],
      'source': 'ai',
      'checked': true,
      'electronics': const [],
    };
  }
  return ready('${((input['items'] as List).first as Map)['id']}');
}

Map<String, Object?> _fixTo(String lineId, String kind, String text) => {
  'questions': const [],
  'fixes': [
    {
      'itemId': lineId,
      'action': {'type': 'set_kind', 'kind': kind},
      'text': text,
    },
  ],
  'source': 'ai',
  'checked': true,
};

void main() {
  testWidgets('a laptop "bought" for \$1: blocking, no Send anyway; each '
      'change runs the next round, after round 3 Send goes (nobody is '
      'trapped)', (tester) async {
    final fake = _fake()
      ..refuse['checkPackageRequestDraft'] = FakePackageRequests.failure(
        'internal',
      );
    await _pump(tester, fake);
    await _laptop(tester, '1');
    for (final (round, next) in [(1, '5'), (2, '10'), (3, '15')]) {
      await _tap(tester, 'request-send');
      expect(fake.of('submitPackageRequest'), isEmpty);
      // The phone's own rule question (the call failed).
      expect(find.text('Fix this to send'), findsOneWidget);
      expect(
        find.byKey(const Key('request-ai-check-send-anyway')),
        findsNothing,
      );
      expect(find.byKey(const Key('request-send')), findsNothing);
      expect(
        find.byKey(const Key('request-ai-check-must-answer')),
        findsOneWidget,
      );
      expect(_readyCalls(fake).last['round'], round);
      // From round 2 the receiver was typed before the last look opened:
      // its calling code and digit count only.
      if (round > 1) {
        expect(_readyCalls(fake).last['receiver'], {
          'dial': '224',
          'digits': 9,
        });
      }
      final change = find.byKey(
        Key('request-ai-check-choice:rule-paid-${_lineId(fake)}:0'),
      );
      expect(
        find.descendant(of: change, matching: find.text('Change the price')),
        findsOneWidget,
      );
      expect(tester.getSize(change).height, greaterThanOrEqualTo(48));
      await tester.tap(change);
      await tester.pumpAndSettle();
      // The price, focused.
      final paid = find.byKey(const Key('request-inside:0:paid:laptop'));
      expect(paid, findsOneWidget);
      final editable = tester.widget<EditableText>(
        find.descendant(of: paid, matching: find.byType(EditableText)),
      );
      expect(editable.focusNode.hasFocus, isTrue);
      await _type(tester, 'request-inside:0:paid:laptop', next);
    }
    final calls = _readyCalls(fake).length;
    await _tap(tester, 'request-send');
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    await tester.tap(find.byKey(const Key('photo-reminder-without')));
    await tester.pumpAndSettle();
    expect(fake.of('submitPackageRequest'), hasLength(1));
    expect(_readyCalls(fake), hasLength(calls));
    expect({for (final c in _readyCalls(fake)) c['round']}, {1, 2, 3});
  });

  testWidgets('Send waits 12 s at most with "Checking your request...", '
      'then the rule questions only', (tester) async {
    final fake = _fake()..hold['checkPackageRequestDraft'] = Completer<void>();
    await _pump(tester, fake);
    await _laptop(tester, '1');
    final send = find.byKey(const Key('request-send'));
    await tester.scrollUntilVisible(
      send,
      300,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    await tester.tap(send);
    await tester.pump();
    expect(find.byKey(const Key('request-ai-checking')), findsOneWidget);
    expect(find.text('Checking your request...'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 11900));
    expect(find.byKey(const Key('request-ai-checking')), findsOneWidget);
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('request-ai-checking')), findsNothing);
    expect(
      find.text(r'Did you really pay $1 for this laptop?'),
      findsOneWidget,
    );
    expect(fake.of('submitPackageRequest'), isEmpty);
    // What travelled (started as the last look opened, before the
    // receiver was typed: Send reused it): item facts and the round, never
    // a name or a number.
    expect(_readyCalls(fake), hasLength(1));
    final input = _readyCalls(fake).single;
    expect(input['round'], 1);
    expect(input['countries'], ['gn']);
    expect(input['kinds'], isNotEmpty);
    final sent = jsonEncode(input);
    for (final secret in ['Fatou', 'Mariama', '621234567', '9175551234']) {
      expect(sent, isNot(contains(secret)));
    }
  });

  testWidgets('a line under the wrong picture is moved at once and said '
      'above Send; Send again sends it with autoFixed', (tester) async {
    final fake = _fake()
      ..onCheck = (input) => _answer(
        input,
        (id) => _fixTo(id, 'clothes', 'We moved it to Clothes.'),
      );
    await _pump(tester, fake);
    await _airOther(tester, 'Des habits');
    await _tap(tester, 'request-send');
    expect(fake.of('submitPackageRequest'), isEmpty);
    final id = _lineId(fake);
    expect(find.byKey(Key('request-ai-fix:$id')), findsOneWidget);
    expect(find.text('We moved it to Clothes.'), findsOneWidget);
    expect(find.text('Undo'), findsOneWidget);
    expect(
      tester.getSize(find.byKey(Key('request-ai-fix-undo:$id'))).height,
      greaterThanOrEqualTo(48),
    );
    await _tap(tester, 'request-send');
    await tester.tap(find.byKey(const Key('photo-reminder-without')));
    await tester.pumpAndSettle();
    final payload = fake.of('submitPackageRequest').single;
    expect(payload['autoFixed'], [
      {'itemId': id, 'from': 'other', 'to': 'clothes'},
    ]);
    final inside = ((payload['pieces'] as List).single as Map)['inside'] as Map;
    expect(jsonEncode(inside['goods']), contains('clothes'));
    expect(jsonEncode(inside), isNot(contains('Des habits')));
  });

  testWidgets('Annuler (French) puts it back and it is not moved again', (
    tester,
  ) async {
    final fake = _fake()
      ..onCheck = (input) => _answer(
        input,
        (id) => _fixTo(id, 'clothes', "Nous l'avons mis sous Vêtements."),
      );
    await _pump(tester, fake, locale: const Locale('fr'));
    await _airOther(tester, 'Des habits');
    await _tap(tester, 'request-send');
    final id = _lineId(fake);
    expect(find.text("Nous l'avons mis sous Vêtements."), findsOneWidget);
    expect(find.text('Annuler'), findsOneWidget);
    await _tap(tester, 'request-ai-fix-undo:$id');
    expect(find.byKey(Key('request-ai-fix:$id')), findsNothing);
    await _tap(tester, 'request-send');
    await tester.tap(find.byKey(const Key('photo-reminder-without')));
    await tester.pumpAndSettle();
    final payload = fake.of('submitPackageRequest').single;
    expect(payload.containsKey('autoFixed'), isFalse);
    expect(jsonEncode(payload['pieces']), contains('Des habits'));
  });

  testWidgets('moved to Phones: the price paid opens at once and Send waits '
      'for it', (tester) async {
    final fake = _fake()
      ..onCheck = (input) => _answer(
        input,
        (id) => _fixTo(id, 'phone', 'We moved "aifone" to Phones.'),
      );
    await _pump(tester, fake);
    await _airOther(tester, 'aifone');
    await _tap(tester, 'request-send');
    expect(fake.of('submitPackageRequest'), isEmpty);
    final paid = find.byKey(const Key('request-inside:0:paid:phone'));
    expect(paid, findsOneWidget);
    final editable = tester.widget<EditableText>(
      find.descendant(of: paid, matching: find.byType(EditableText)),
    );
    expect(editable.focusNode.hasFocus, isTrue);
    expect(find.byKey(const Key('request-inside:0:other')), findsNothing);
  });

  testWidgets('a photo question shows the photo; "This photo is right" '
      'sends with photoChecked', (tester) async {
    final fake = _fake()
      ..onCheck = (input) => _answer(
        input,
        (id) => {
          'questions': [
            {
              'id': 'p1',
              'itemId': id,
              'text': 'This photo shows a person, not the items.',
              'blocking': true,
              'photoIndex': 0,
              'choices': [
                {
                  'label': 'Change the photo',
                  'action': {'type': 'focus_field', 'field': 'photo'},
                },
                {
                  'label': 'This photo is right',
                  'action': {'type': 'keep'},
                },
              ],
            },
          ],
          'fixes': const [],
          'source': 'ai',
          'checked': true,
        },
      );
    await _pump(tester, fake);
    await _tap(tester, 'request-mode:sea');
    await _tap(tester, 'request-add-else');
    await _type(tester, 'request-else-description:0', 'Cooking pots');
    await _tap(tester, 'request-add-photo:0');
    await tester.tap(find.text('Choose from photos'));
    await tester.pumpAndSettle();
    await _ready(tester);
    await _tap(tester, 'request-send');
    final input = _readyCalls(fake).last;
    expect(input['photos'], [
      {'itemId': _lineId(fake), 'data': base64Encode(_small)},
    ]);
    expect(find.byKey(const Key('request-ai-check-photo:q-1')), findsOneWidget);
    expect(find.text('Fix this to send'), findsOneWidget);
    expect(find.byKey(const Key('request-ai-check-send-anyway')), findsNothing);
    await _tap(tester, 'request-ai-check-choice:q-1:1');
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    await _tap(tester, 'request-send');
    final payload = fake.of('submitPackageRequest').single;
    expect(payload['photoChecked'], 'customer_kept');
  });

  testWidgets('aiReady off: today exactly (no round, photos or receiver)', (
    tester,
  ) async {
    final fake = _fake(ready: false);
    await _pump(tester, fake);
    await _laptop(tester, '1');
    await _tap(tester, 'request-send');
    expect(find.byKey(const Key('request-ai-checking')), findsNothing);
    expect(find.text('Fix this to send'), findsNothing);
    await tester.tap(find.byKey(const Key('photo-reminder-without')));
    await tester.pumpAndSettle();
    expect(fake.of('submitPackageRequest'), hasLength(1));
    for (final call in fake.of('checkPackageRequestDraft')) {
      for (final key in ['round', 'photos', 'receiver', 'countries']) {
        expect(call.containsKey(key), isFalse, reason: key);
      }
    }
    final payload = fake.of('submitPackageRequest').single;
    expect(payload.containsKey('autoFixed'), isFalse);
    expect(payload.containsKey('photoChecked'), isFalse);
  });

  testWidgets('regression: "No, Guinea" is not asked again in round 2, and '
      'the receiver is no longer sent', (tester) async {
    final fake = FakePackageRequests()
      ..options = RequestOptions.fromResponse({
        'options': [
          _option(),
          {
            ..._option(),
            'businessId': 'b2',
            'businessName': 'Freetown Cargo',
            'country': {'id': 'sl', 'name': 'Sierra Leone'},
          },
        ],
        'aiCheck': true,
        'aiReady': true,
      })
      ..refuse['checkPackageRequestDraft'] = FakePackageRequests.failure(
        'internal',
      );
    await _pump(tester, fake);
    await _tap(tester, 'request-country:gn');
    await _tap(tester, 'request-mode:sea');
    await _tap(tester, 'request-barrels:plus');
    await _ready(tester);
    await _type(tester, 'request-receiver-phone', '+23276123456');
    await _tap(tester, 'request-send');
    expect(
      find.text(
        "The receiver's number is from Sierra Leone. Is it going to "
        'Sierra Leone?',
      ),
      findsOneWidget,
    );
    await _tap(tester, 'request-ai-check-choice:rule-receiver:1');
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    await _tap(tester, 'request-send');
    expect(find.byKey(const Key('request-ai-check')), findsNothing);
    final round2 = _readyCalls(fake).last;
    expect(round2['round'], 2);
    expect(round2.containsKey('receiver'), isFalse);
    expect(fake.of('submitPackageRequest'), hasLength(1));
  });

  testWidgets('regression: "No" to "Is this a phone?" while filling in: a '
      'later fix to Phones is ignored', (tester) async {
    final fake = _fake()
      ..onCheck = (input) {
        final id = '${((input['items'] as List).first as Map)['id']}';
        if (input['stage'] == 'electronics') {
          return {
            'questions': const [],
            'source': 'ai',
            'checked': true,
            'electronics': [
              {'id': id, 'kind': 'phone'},
            ],
          };
        }
        return _fixTo(id, 'phone', 'We moved it to Phones.');
      };
    await _pump(tester, fake);
    await _tap(tester, 'request-mode:air');
    await _tap(tester, 'request-add-else');
    await _tap(tester, 'request-inside:0:tile:other');
    await _type(tester, 'request-inside:0:other', 'Galaxy pagne');
    await tapRequestNext(tester);
    final id =
        '${((fake.of('checkPackageRequestDraft').first['items'] as List).first as Map)['id']}';
    expect(find.text('Is this a phone?'), findsOneWidget);
    await _tap(tester, 'request-ai-check-choice:el-$id:2');
    await _ready(tester);
    await _tap(tester, 'request-send');
    expect(find.byKey(Key('request-ai-fix:$id')), findsNothing);
    expect(find.byKey(const Key('request-inside:0:paid:phone')), findsNothing);
    await tester.tap(find.byKey(const Key('photo-reminder-without')));
    await tester.pumpAndSettle();
    final payload = fake.of('submitPackageRequest').single;
    expect(payload.containsKey('autoFixed'), isFalse);
    expect(jsonEncode(payload['pieces']), contains('Galaxy pagne'));
  });

  group('the panel', () {
    const blocking = CheckQuestion(
      id: 'q-1',
      itemId: 'l1',
      text: 'Cette photo montre une personne.',
      blocking: true,
      photoIndex: 0,
      choices: [
        CheckChoice('Changer la photo', CheckAction.focusField('photo')),
        CheckChoice('La photo est bonne', CheckAction.keep()),
      ],
    );
    const plain = CheckQuestion(
      id: 'q-2',
      itemId: 'l2',
      text: 'Is this a box?',
      choices: [
        CheckChoice('Yes, a box', CheckAction.setKind('box')),
        CheckChoice('No', CheckAction.keep()),
      ],
    );

    Future<void> card(
      WidgetTester tester,
      String lang,
      List<CheckQuestion> questions, {
      List<CheckAutoFix> fixes = const [],
      ValueChanged<CheckAutoFix>? onUndo,
    }) async {
      tester.view.physicalSize = const Size(320, 1400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.light,
          locale: Locale(lang),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: SingleChildScrollView(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  if (fixes.isNotEmpty)
                    RequestAutoFixList(fixes: fixes, onUndo: onUndo ?? (_) {}),
                  RequestCheckCard(
                    questions: questions,
                    photos: [_small],
                    onAnswer: (_, _) {},
                    onSendAnyway: () {},
                  ),
                  const RequestCheckingPanel(),
                ],
              ),
            ),
          ),
        ),
      );
      await tester.pump();
    }

    for (final lang in ['en', 'fr']) {
      testWidgets('blocking: red bar and title, the photo, no Send anyway '
          '($lang, 320 px)', (tester) async {
        final l10n = await AppLocalizations.delegate.load(Locale(lang));
        await card(tester, lang, const [blocking, plain]);
        expect(tester.takeException(), isNull);
        expect(find.text(l10n.rqrFixTitle), findsOneWidget);
        expect(find.text(l10n.rqcTitle), findsNothing);
        expect(
          find.byKey(const Key('request-ai-check-blocking:q-1')),
          findsOneWidget,
        );
        expect(
          find.byKey(const Key('request-ai-check-blocking:q-2')),
          findsNothing,
        );
        expect(
          find.byKey(const Key('request-ai-check-photo:q-1')),
          findsOneWidget,
        );
        expect(
          find.byKey(const Key('request-ai-check-photo:q-2')),
          findsNothing,
        );
        expect(
          find.byKey(const Key('request-ai-check-send-anyway')),
          findsNothing,
        );
        expect(find.text(l10n.rqcMustAnswer), findsOneWidget);
        expect(find.text(l10n.rqrChecking), findsOneWidget);
        for (var i = 0; i < 2; i++) {
          final button = find.byKey(Key('request-ai-check-choice:q-1:$i'));
          expect(tester.getSize(button).height, greaterThanOrEqualTo(48));
        }
      });

      testWidgets('not blocking: Quick check and Send anyway ($lang)', (
        tester,
      ) async {
        final l10n = await AppLocalizations.delegate.load(Locale(lang));
        await card(tester, lang, const [plain]);
        expect(find.text(l10n.rqcTitle), findsOneWidget);
        expect(find.text(l10n.rqrFixTitle), findsNothing);
        expect(
          find.byKey(const Key('request-ai-check-send-anyway')),
          findsOneWidget,
        );
      });

      testWidgets('a moved line: its sentence and Undo ($lang)', (
        tester,
      ) async {
        final l10n = await AppLocalizations.delegate.load(Locale(lang));
        final undone = <String>[];
        await card(
          tester,
          lang,
          const [plain],
          fixes: const [
            CheckAutoFix(
              itemId: 'l1',
              from: 'other',
              to: 'phone',
              move: CheckMove.otherPicture,
            ),
          ],
          onUndo: (f) => undone.add(f.itemId),
        );
        expect(tester.takeException(), isNull);
        expect(find.text(l10n.rqfMoved), findsOneWidget);
        expect(find.text(l10n.rqfUndo), findsOneWidget);
        await tester.tap(find.byKey(const Key('request-ai-fix-undo:l1')));
        expect(undone, ['l1']);
      });
    }
  });
}
