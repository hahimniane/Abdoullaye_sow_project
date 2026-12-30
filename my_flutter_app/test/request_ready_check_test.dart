import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image/image.dart' as img;
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/services/request_check.dart';
import 'package:my_flutter_app/services/request_check_photos.dart';

/// "Can a company price this?" (docs/AI_REQUEST_CHECK.md §10): the phone's
/// copy of the three rule questions (same answers as
/// functions/request_ai_check.js), the ready answer read again, the photos
/// that travel, and the lines the check moves itself with Undo (§10.8).

const _destinations = <CheckDestination>[
  (id: 'gn', name: 'Guinea', dial: '224'),
  (id: 'sl', name: 'Sierra Leone', dial: '232'),
];

CheckInput _input(
  List<CheckItem> items, {
  String mode = 'air',
  int round = 1,
  CheckReceiver? receiver,
  List<CheckPhoto> photos = const [],
  List<String>? kinds,
}) => checkInputFor(
  items,
  lang: 'en',
  mode: mode,
  countryId: 'gn',
  draftId: 'd1',
  kinds: kinds ?? offeredCheckKinds(mode, barrel: true, cars: true),
  round: round,
  receiver: receiver,
  destinations: _destinations,
  countries: const ['gn', 'sl'],
).withPhotos(photos);

CheckItem _package(
  String id, {
  List<String> picks = const [],
  String otherText = '',
  List<CheckElectronic> electronics = const [],
}) => CheckItem(
  id: id,
  kind: 'package',
  inside: CheckInside(
    picks: picks,
    otherText: otherText,
    electronics: electronics,
  ),
);

Future<ReadyRuleCopy> _copy(String lang) async =>
    ReadyRuleCopy.of(await AppLocalizations.delegate.load(Locale(lang)));

void main() {
  late ReadyRuleCopy en;
  late ReadyRuleCopy fr;
  setUpAll(() async {
    en = await _copy('en');
    fr = await _copy('fr');
  });

  group('rule 1: the receiver number against the country', () {
    test('a Sierra Leone number on a Guinea request asks, blocking', () {
      final input = _input(
        [
          _package('l1', picks: ['clothes']),
        ],
        receiver: (dial: '232', digits: 8),
      );
      final q = readyRuleQuestions(input, en).single;
      expect(q.id, 'rule-receiver');
      expect(q.itemId, isNull);
      expect(q.blocking, isTrue);
      expect(
        q.text,
        "The receiver's number is from Sierra Leone. Is it going to "
        'Sierra Leone?',
      );
      expect(q.choices[0].label, 'Yes, Sierra Leone');
      expect(q.choices[0].action, const CheckAction.setCountry('sl'));
      expect(q.choices[1].label, 'No, Guinea');
      expect(
        q.choices[1].action,
        const CheckAction.focusField('receiverPhone'),
      );
      final french = readyRuleQuestions(input, fr).single;
      expect(french.choices.map((c) => c.label), [
        'Oui, Sierra Leone',
        'Non, Guinea',
      ]);
    });

    test('a code we do not serve (+1), the same country or a short number '
        'is not asked', () {
      for (final receiver in <CheckReceiver>[
        (dial: '1', digits: 10),
        (dial: '224', digits: 9),
        (dial: '232', digits: 5),
      ]) {
        final input = _input([
          _package('l1', picks: ['clothes']),
        ], receiver: receiver);
        expect(readyRuleQuestions(input, en), isEmpty, reason: '$receiver');
      }
    });

    test('the receiver from the number the form holds: code and digit count, '
        'never the number', () {
      expect(checkReceiverOf('+23276123456'), (dial: '232', digits: 8));
      expect(checkReceiverOf('+224621234567'), (dial: '224', digits: 9));
      expect(checkReceiverOf('+19175551234'), (dial: '1', digits: 10));
      expect(checkReceiverOf('621234567'), isNull);
      expect(checkReceiverOf(''), isNull);
      final json = jsonEncode(
        _input(const [], receiver: checkReceiverOf('+23276123456')).toJson(),
      );
      expect(json, contains('"receiver":{"dial":"232","digits":8}'));
      expect(json, isNot(contains('76123456')));
    });

    test('destinations get their calling codes', () {
      expect(
        checkDestinationsOf(const [
          (id: 'gn', name: 'Guinea'),
          (id: 'sl', name: 'Sierra Leone'),
        ]),
        _destinations,
      );
    });
  });

  group('rule 2: a device bought for under \$20', () {
    test(r'"$1 for this phone?" with Change the price; no price: Write it', () {
      final input = _input([
        _package(
          'l1',
          picks: ['phone'],
          electronics: [(id: 'phone', quantity: 1, paidCents: 100, model: '')],
        ),
        _package(
          'l2',
          picks: ['laptop'],
          electronics: [(id: 'laptop', quantity: 1, paidCents: 0, model: '')],
        ),
        _package(
          'l3',
          picks: ['tablet'],
          electronics: [
            (id: 'tablet', quantity: 1, paidCents: 2000, model: 'iPad'),
          ],
        ),
      ]);
      final qs = readyRuleQuestions(input, en);
      expect(qs.map((q) => q.id), ['rule-paid-l1', 'rule-paid-l2']);
      expect(qs[0].text, r'Did you really pay $1 for this phone?');
      expect(qs[0].choices.single.label, 'Change the price');
      expect(qs[0].choices.single.action, const CheckAction.focusField('paid'));
      expect(qs[1].text, 'What price did you pay for this laptop?');
      expect(qs[1].choices.single.label, 'Write the price');
      expect(qs.every((q) => q.blocking), isTrue);
      expect(
        readyRuleQuestions(input, fr)[0].text,
        r'Avez-vous vraiment payé $1 pour ce téléphone ?',
      );
      expect(checkPriceText(1550), r'$15.50');
    });
  });

  group('rule 3: nothing a company can price', () {
    test('an empty air package, two letters by sea, a box with no size', () {
      expect(
        readyRuleQuestions(_input([_package('l1')]), en).single.text,
        'What is in this package?',
      );
      // A picture or words are enough.
      expect(
        readyRuleQuestions(
          _input([
            _package('l1', picks: ['clothes']),
            _package('l2', picks: ['other'], otherText: 'pagne'),
          ]),
          en,
        ),
        isEmpty,
      );
      final sea = _input(mode: 'sea', [
        const CheckItem(id: 's1', kind: 'other', description: 'ab'),
        const CheckItem(id: 's2', kind: 'other', description: 'Pots'),
        checkBoxItem('b1', size: ''),
        checkBoxItem('b2', size: 'medium'),
      ]);
      final qs = readyRuleQuestions(sea, en);
      expect(qs.map((q) => q.id), ['rule-contents-s1', 'rule-size-b1']);
      expect(
        qs[0].choices.single.action,
        const CheckAction.focusField('contents'),
      );
      expect(qs[1].text, 'What size is this box?');
      expect(qs[1].choices.single.action, const CheckAction.focusField('size'));
      expect(
        readyRuleQuestions(sea, fr)[1].text,
        'Quelle est la taille de cette boîte ?',
      );
    });

    test('at most 3, the receiver first', () {
      final input = _input(
        [for (var i = 0; i < 5; i++) _package('l$i')],
        receiver: (dial: '232', digits: 8),
      );
      final qs = readyRuleQuestions(input, en);
      expect(qs, hasLength(maxCheckQuestionsReady));
      expect(qs.first.id, 'rule-receiver');
    });
  });

  group('the ready answer, read again', () {
    final photo = CheckPhoto(itemId: 'l1', data: base64Encode([1, 2, 3]));

    Map<String, Object?> question(
      String text,
      List<Map<String, Object?>> choices, {
      String? itemId = 'l1',
      bool blocking = true,
      Object? photoIndex,
    }) => {
      'id': 'x',
      'itemId': itemId,
      'text': text,
      'choices': choices,
      'blocking': blocking,
      'photoIndex': ?photoIndex,
    };

    Map<String, Object?> choice(String label, Map<String, Object?> action) => {
      'label': label,
      'action': action,
    };

    final keep = choice('This photo is right', {'type': 'keep'});

    test('a photo question keeps "This photo is right"; any other blocking '
        'question loses its keep', () {
      final input = _input(
        [
          _package('l1', picks: ['clothes']),
        ],
        photos: [photo],
      );
      final qs = validateCheckQuestions({
        'questions': [
          question('This photo shows a person, not the items.', [
            choice('Change the photo', {
              'type': 'focus_field',
              'field': 'photo',
            }),
            keep,
          ], photoIndex: 0),
          question('What is inside the box?', [
            choice('Add what is inside', {
              'type': 'focus_field',
              'field': 'contents',
            }),
            choice('No', {'type': 'keep'}),
          ]),
        ],
      }, input);
      expect(qs, hasLength(2));
      expect(qs[0].blocking, isTrue);
      expect(qs[0].photoIndex, 0);
      expect(isPhotoQuestion(qs[0]), isTrue);
      expect(qs[0].choices.last.action.isKeep, isTrue);
      expect(qs[1].choices.map((c) => c.label), ['Add what is inside']);
      expect(checkBlocks(qs), isTrue);
    });

    test('a photo index that is not there is dropped; up to 3 questions', () {
      final input = _input(
        [
          _package('l1', picks: ['clothes']),
        ],
        photos: [photo],
      );
      final qs = validateCheckQuestions({
        'questions': [
          for (var i = 0; i < 5; i++)
            question(
              'Question $i?',
              [
                choice('Change the photo', {
                  'type': 'focus_field',
                  'field': 'photo',
                }),
              ],
              photoIndex: 3,
              blocking: false,
            ),
        ],
      }, input);
      expect(qs, hasLength(3));
      expect(qs.every((q) => q.photoIndex == null && !q.blocking), isTrue);
    });

    test(r'only the paid rule may say "$1"; set_country only to an offered '
        'destination', () {
      final input = _input([
        _package(
          'l1',
          picks: ['phone'],
          electronics: [(id: 'phone', quantity: 1, paidCents: 100, model: '')],
        ),
      ]);
      final qs = validateCheckQuestions({
        'questions': [
          question(r'Did you really pay $1 for this phone?', [
            choice('Change the price', {
              'type': 'focus_field',
              'field': 'paid',
            }),
          ]),
          question(r'Costs $40, OK?', [
            choice('Change the price', {
              'type': 'focus_field',
              'field': 'model',
            }),
          ]),
          question('Going to Mali?', [
            choice('Yes, Mali', {'type': 'set_country', 'country': 'ml'}),
          ], itemId: null),
          question('Going to Sierra Leone?', [
            choice('Yes, Sierra Leone', {
              'type': 'set_country',
              'country': 'sl',
            }),
          ], itemId: null),
        ],
      }, input);
      expect(qs.map((q) => q.text), [
        r'Did you really pay $1 for this phone?',
        'Going to Sierra Leone?',
      ]);
    });

    test("today's check (no round) knows none of it", () {
      final input = _input([
        _package('l1', picks: ['clothes']),
      ], round: 0);
      final qs = validateCheckQuestions({
        'questions': [
          question('Bad photo', [
            choice('Change the photo', {
              'type': 'focus_field',
              'field': 'photo',
            }),
          ]),
          question('Sea?', [
            choice('Change', {'type': 'focus_field', 'field': 'mode'}),
          ], itemId: null),
        ],
      }, input);
      expect(qs.single.text, 'Sea?');
      expect(qs.single.blocking, isFalse);
      final json = input.toJson();
      for (final key in ['round', 'photos', 'receiver', 'countries']) {
        expect(json.containsKey(key), isFalse, reason: key);
      }
    });

    test("the receiver question is worked out again from today's number", () {
      final input = _input(
        [
          _package('l1', picks: ['clothes']),
        ],
        receiver: (dial: '232', digits: 8),
      );
      final qs = readReadyCheckResult(
        {'questions': const [], 'fixes': const []},
        input,
        en,
      );
      expect(qs.single.id, 'rule-receiver');
      // A new number gives the same signature: the call is reused.
      expect(
        input.readySignature,
        _input([
          _package('l1', picks: ['clothes']),
        ]).readySignature,
      );
    });

    test('a ready input carries round, photos, receiver and countries', () {
      final json = _input(
        [
          _package('l1', picks: ['clothes']),
        ],
        round: 2,
        photos: [photo],
        receiver: (dial: '224', digits: 9),
      ).toJson();
      expect(json['round'], 2);
      expect(json['photos'], [
        {'itemId': 'l1', 'data': photo.data},
      ]);
      expect(json['receiver'], {'dial': '224', 'digits': 9});
      expect(json['countries'], ['gn', 'sl']);
      expect(json['kinds'], isNotEmpty);
    });
  });

  group('photos', () {
    test('the first photo of every line first, at most 4', () {
      expect(
        checkPhotoOrder([
          (itemId: 'a', count: 3),
          (itemId: 'b', count: 1),
          (itemId: 'c', count: 2),
        ]),
        [
          (itemId: 'a', index: 0),
          (itemId: 'b', index: 0),
          (itemId: 'c', index: 0),
          (itemId: 'a', index: 1),
        ],
      );
    });

    test('longest side 768 px, never larger than it is', () {
      expect(checkPhotoSize(1600, 1200), (width: 768, height: 576));
      expect(checkPhotoSize(900, 1600), (width: 432, height: 768));
      expect(checkPhotoSize(640, 480), (width: 640, height: 480));
    });

    testWidgets('a real 1600 x 1200 photo comes back 768 x 576, JPEG, '
        'under 250 KB; something that is not a photo is left out', (
      tester,
    ) async {
      final big = img.Image(width: 1600, height: 1200);
      for (final p in big) {
        p
          ..r = p.x % 256
          ..g = p.y % 256
          ..b = (p.x * p.y) % 256;
      }
      final original = Uint8List.fromList(img.encodeJpg(big, quality: 90));
      final small = await tester.runAsync(() => shrinkCheckPhoto(original));
      expect(small, isNotNull);
      expect(small!.length, lessThanOrEqualTo(checkPhotoMaxBytes));
      expect(small.sublist(0, 2), [0xFF, 0xD8]);
      final back = img.decodeJpg(small)!;
      expect((back.width, back.height), (768, 576));
      final junk = await tester.runAsync(
        () => shrinkCheckPhoto(Uint8List.fromList([1, 2, 3])),
      );
      expect(junk, isNull);
    });

    test('a photo that cannot shrink or stays over 250 KB is left out; each '
        'is shrunk once', () async {
      final ok = Uint8List.fromList([1]);
      final big = Uint8List.fromList([2]);
      final broken = Uint8List.fromList([3]);
      var calls = 0;
      Future<Uint8List?> shrink(Uint8List bytes) async {
        calls++;
        if (bytes == big) return Uint8List(checkPhotoMaxBytes + 1);
        if (bytes == broken) return null;
        return Uint8List.fromList([9, 9]);
      }

      final cache = <Uint8List, Future<Uint8List?>>{};
      final lines = [
        (itemId: 'a', photos: [big, ok]),
        (itemId: 'b', photos: [broken]),
        (itemId: 'c', photos: [ok, ok, ok, ok]),
      ];
      final out = await checkPhotosFor(lines, shrink, cache: cache);
      expect(out.photos.map((p) => p.itemId), ['c', 'a', 'c', 'c']);
      expect(out.bytes, hasLength(4));
      expect(out.photos.first.data, base64Encode([9, 9]));
      final before = calls;
      await checkPhotosFor(lines, shrink, cache: cache);
      expect(calls, before);
    });
  });

  group('wrong category: moved by the check (§10.8)', () {
    Map<String, Object?> fix(String itemId, String kind, [String text = '']) =>
        {
          'itemId': itemId,
          'action': {'type': 'set_kind', 'kind': kind},
          'text': text,
        };

    test('air: Other or the one picture moves; a kind not offered, one '
        'undone or a second fix for a line is dropped', () {
      final input = _input(
        [
          _package('l1', picks: ['other'], otherText: 'aifone 13'),
          _package('l2', picks: ['clothes']),
          _package('l3', picks: ['clothes', 'shoes']),
        ],
        kinds: ['phone', 'laptop', 'clothes'],
      );
      final fixes = readCheckFixes({
        'fixes': [
          fix('l1', 'phone', 'We moved "aifone 13" to Phones.'),
          fix('l1', 'laptop'),
          fix('l2', 'laptop'),
          fix('l3', 'phone'),
          fix('l2', 'food'),
          fix('zz', 'phone'),
        ],
      }, input);
      expect(fixes.map((f) => [f.itemId, f.from, f.to, f.move]), [
        ['l1', 'other', 'phone', CheckMove.otherPicture],
        ['l2', 'clothes', 'laptop', CheckMove.swapPicture],
      ]);
      expect(fixes.first.text, 'We moved "aifone 13" to Phones.');
      expect(fixes.first.needsMore, isTrue);
      expect(fixes.first.toJson(), {
        'itemId': 'l1',
        'from': 'other',
        'to': 'phone',
      });
      final again = readCheckFixes(
        {
          'fixes': [fix('l1', 'phone')],
        },
        input,
        undone: {fixes.first.key},
      );
      expect(again, isEmpty);
    });

    test('sea: something else, a box and barrels move between lines', () {
      final input = _input(mode: 'sea', [
        const CheckItem(id: 's1', kind: 'other', description: 'a drum'),
        checkBoxItem('b1', size: 'medium'),
        checkBarrelItem('barrel', 2),
      ]);
      final fixes = readCheckFixes({
        'fixes': [
          fix('s1', 'barrel'),
          fix('b1', 'car', 'We moved it to Cars.'),
          fix('barrel', 'box'),
        ],
      }, input);
      expect(fixes.map((f) => f.move), [
        CheckMove.otherToBarrel,
        CheckMove.boxToCar,
        CheckMove.barrelToBox,
      ]);
      expect(fixes.map((f) => f.needsMore), [false, true, true]);
    });

    test('regression: a line the customer said is not a device is never '
        'moved to a device picture', () {
      final input = _input([
        _package('l1', picks: ['other'], otherText: 'galaxy pagne'),
      ]);
      final raw = {
        'fixes': [fix('l1', 'phone')],
      };
      expect(readCheckFixes(raw, input), hasLength(1));
      expect(readCheckFixes(raw, input, noDevice: {'l1'}), isEmpty);
      expect(
        readCheckFixes(
          {
            'fixes': [fix('l1', 'clothes')],
          },
          input,
          noDevice: {'l1'},
        ),
        hasLength(1),
      );
    });

    test('a moved line is not asked about too', () {
      const q = CheckQuestion(
        id: 'q-1',
        itemId: 'l1',
        text: 'Which phone?',
        choices: [CheckChoice('Add', CheckAction.focusField('model'))],
      );
      const other = CheckQuestion(
        id: 'q-2',
        itemId: null,
        text: 'Sea?',
        choices: [CheckChoice('Change', CheckAction.focusField('mode'))],
      );
      const moved = CheckAutoFix(
        itemId: 'l1',
        from: 'other',
        to: 'phone',
        move: CheckMove.otherPicture,
      );
      expect(withoutFixedLines([q, other], [moved]), [other]);
    });

    test('Undo puts the package back exactly', () {
      final draft = InsideDraft()
        ..picks.addAll(['clothes', 'other'])
        ..otherText = 'samsung s23';
      final before = InsideDraft.fromJson(draft.toJson());
      moveInsidePicture(draft, 'phone');
      expect(draft.picks, ['clothes', 'phone']);
      expect(draft.models['phone'], 'samsung s23');
      restoreInside(draft, before);
      expect(draft.picks, ['clothes', 'other']);
      expect(draft.otherText, 'samsung s23');
      expect(draft.models, isEmpty);
      swapInsidePicture(draft, 'clothes', 'shoes');
      expect(draft.picks, ['shoes', 'other']);
    });
  });
}
