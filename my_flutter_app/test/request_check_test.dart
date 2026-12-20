import 'dart:convert';
import 'dart:io';

import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/services/request_check.dart';

// The check before Send (docs/AI_REQUEST_CHECK.md). The word list and the
// validation are a copy of functions/request_ai_check.js: the server's own
// cases run here exactly as they run there and on the website.

void main() {
  final cases =
      jsonDecode(
            File(
              'functions/test/fixtures/request-ai-check-cases.json',
            ).readAsStringSync(),
          )
          as Map<String, dynamic>;

  CheckCopy copyFor(String lang) =>
      CheckCopy.of(lookupAppLocalizations(Locale(lang)));

  group('the word list matches the server (ARB copy)', () {
    for (final c in cases['wordList'] as List) {
      test(c['name'], () {
        final input = CheckInput.fromJson(
          Map<String, Object?>.from(c['input'] as Map),
        );
        expect(
          jsonDecode(
            jsonEncode([
              for (final q in wordListQuestions(input, copyFor(input.lang)))
                q.toJson(),
            ]),
          ),
          c['expected'],
        );
      });
    }
  });

  group('validation matches the server', () {
    for (final c in cases['validate'] as List) {
      test(c['name'], () {
        final input = CheckInput.fromJson(
          Map<String, Object?>.from(c['input'] as Map),
        );
        final options = (c['options'] as Map?) ?? const {};
        expect(
          jsonDecode(
            jsonEncode([
              for (final q in validateCheckQuestions(
                c['raw'],
                input,
                exclude: [...(options['exclude'] as List? ?? const [])],
                max: options['max'] as int? ?? maxCheckQuestions,
              ))
                q.toJson(),
            ]),
          ),
          c['expected'],
        );
      });
    }
  });

  InsideDraft airOther(String words, {List<String> also = const []}) {
    final d = InsideDraft();
    d.picks.addAll([...also, 'other']);
    d.otherText = words;
    return d;
  }

  group('what the check sends', () {
    test('item facts only: no photos, no VIN, no names', () {
      final input = checkInputFor(
        [
          checkElseItem(
            'l1',
            air: true,
            inside: airOther('Un téléphone', also: ['clothes']),
          ),
          checkCarItem(
            'c1',
            year: '2015',
            make: 'Toyota',
            model: 'Camry',
            runs: true,
          ),
          checkBarrelItem('barrel', 2),
        ],
        lang: 'fr',
        mode: 'air',
        countryId: 'GN',
        draftId: 'd1',
        kinds: offeredCheckKinds('air', barrel: false, cars: false),
      );
      expect(input.toJson()['items'], [
        {
          'id': 'l1',
          'kind': 'package',
          'description': '',
          'count': 1,
          'inside': {
            'picks': ['clothes', 'other'],
            'otherText': 'Un téléphone',
            'electronics': [],
          },
        },
        {
          'id': 'c1',
          'kind': 'car',
          'description': '',
          'count': 1,
          'car': {
            'year': '2015',
            'make': 'Toyota',
            'model': 'Camry',
            'runs': true,
          },
        },
        {'id': 'barrel', 'kind': 'barrel', 'description': '', 'count': 2},
      ]);
      expect(input.country, 'gn');
      expect(input.toJson().keys, {
        'lang',
        'mode',
        'country',
        'direction',
        'draftId',
        'kinds',
        'items',
      });
    });

    test('offers only the pictures the form has', () {
      expect(offeredCheckKinds('sea', barrel: true, cars: false), [
        'barrel',
        'box',
      ]);
      expect(offeredCheckKinds('sea', barrel: false, cars: true), [
        'box',
        'car',
      ]);
      expect(
        offeredCheckKinds('air', barrel: true, cars: true),
        allOf(contains('phone'), isNot(contains('barrel'))),
      );
    });

    test('the same basket is the same check, whatever the draft id', () {
      CheckInput of(String words, String draftId) => checkInputFor(
        [checkElseItem('s1', air: false, description: words)],
        lang: 'en',
        mode: 'sea',
        countryId: 'gn',
        draftId: draftId,
        kinds: const ['box'],
      );
      expect(of('x', 'a').signature, of('x', 'b').signature);
      expect(of('x', 'a').signature, isNot(of('y', 'a').signature));
    });

    test("'Un téléphone' under Other asks 'Is this a phone?' in English", () {
      final input = checkInputFor(
        [checkElseItem('l1', air: true, inside: airOther('Un téléphone'))],
        lang: 'en',
        mode: 'air',
        countryId: 'gn',
        draftId: 'd',
        kinds: offeredCheckKinds('air', barrel: false, cars: false),
      );
      expect(
        [for (final q in wordListQuestions(input, copyFor('en'))) q.text],
        ['Is this a phone?'],
      );
    });

    test('a barrel alone asks nothing', () {
      final input = checkInputFor(
        [checkBarrelItem('barrel', 1)],
        lang: 'fr',
        mode: 'sea',
        countryId: 'gn',
        draftId: 'd',
        kinds: offeredCheckKinds('sea', barrel: true, cars: true),
      );
      expect(wordListQuestions(input, copyFor('fr')), isEmpty);
    });

    test('the server answer is checked again against the basket', () {
      final input = checkInputFor(
        [checkElseItem('l1', air: true, inside: airOther('Un téléphone'))],
        lang: 'en',
        mode: 'air',
        countryId: 'gn',
        draftId: 'd',
        kinds: offeredCheckKinds('air', barrel: false, cars: false),
      );
      final questions = readCheckResult({
        'questions': [
          {
            'itemId': 'l1',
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
          {
            'itemId': 'zz',
            'text': 'Ghost?',
            'choices': [
              {
                'label': 'Yes',
                'action': {'type': 'set_kind', 'kind': 'phone'},
              },
            ],
          },
        ],
        'source': 'rules',
      }, input);
      expect([for (final q in questions) q.id], ['q-1']);
      expect(readCheckResult('nonsense', input), isEmpty);
    });
  });

  group('"Is it electronic?" while filling in (§9)', () {
    CheckInput inputOf(
      Map<String, InsideDraft> lines, {
      String mode = 'air',
      List<CheckItem> more = const [],
    }) => checkInputFor(
      [
        for (final e in lines.entries)
          checkElseItem(
            e.key,
            air: mode == 'air',
            description: e.value.otherText,
            inside: e.value,
          ),
        ...more,
      ],
      lang: 'en',
      mode: mode,
      countryId: 'gn',
      draftId: 'd1',
      kinds: offeredCheckKinds(mode, barrel: false, cars: false),
    );
    final en = copyFor('en');
    final fr = copyFor('fr');
    CheckItem item(String words, {List<String> also = const []}) =>
        inputOf({'l1': airOther(words, also: also)}).items.single;
    List<(String, CheckAction)> choicesOf(CheckQuestion? q) => [
      for (final c in q!.choices) (c.label, c.action),
    ];

    test('only air packages with words under Other are sent', () {
      final phone = InsideDraft()..picks.add('phone');
      final input = electronicsInput(
        inputOf(
          {'l1': airOther('aifone'), 'l2': airOther('  '), 'l3': phone},
          more: [checkListItem('i0', 'Documents', 1)],
        ),
      )!;
      expect([for (final i in input.items) i.id], ['l1']);
      expect(input.toJson()['stage'], 'electronics');
      expect(input.toJson()['draftId'], 'd1');
      expect(electronicsInput(inputOf({'l1': airOther('')})), isNull);
      expect(
        electronicsInput(inputOf({'s1': airOther('phone')}, mode: 'sea')),
        isNull,
      );
      // The check before Send never carries a stage.
      expect(
        inputOf({'l1': airOther('x')}).toJson().containsKey('stage'),
        isFalse,
      );
    });

    test('reading the answer: unknown lines and kinds are left out', () {
      final input = inputOf({'l1': airOther('aifone'), 'l2': airOther('riz')});
      final read = readElectronics({
        'checked': true,
        'electronics': [
          {'id': 'l1', 'kind': 'phone'},
          {'id': 'l2', 'kind': 'spaceship'},
          {'id': 'ghost', 'kind': 'phone'},
          'nonsense',
        ],
      }, input)!;
      expect(read.checked, isTrue);
      expect(read.kinds, {'l1': 'phone'});
      // An old server answers without `electronics`: a failed call.
      expect(
        readElectronics({'questions': [], 'source': 'rules'}, input),
        isNull,
      );
      expect(readElectronics('nonsense', input), isNull);
      expect(readElectronics(null, input), isNull);
    });

    test('the word list answers for the four device kinds only', () {
      final read = wordListElectronics(
        inputOf({
          'a': airOther('Un téléphone'),
          'b': airOther('ordinateur portable'),
          'c': airOther('my tablets'),
          'd': airOther('Télévision'),
          'e': airOther('vêtements'),
          'f': airOther('tablette de chocolat'),
          'g': airOther('coque samsung'),
        }),
      );
      expect(read.checked, isFalse);
      expect(read.kinds, {
        'a': 'phone',
        'b': 'laptop',
        'c': 'tablet',
        'd': 'electronics',
      });
    });

    test('the word list ignores the pictures already ticked: Phone ticked and '
        '"telephone samsung" is still a phone, asked as electronic', () {
      final ticked = item('telephone samsung', also: ['phone']);
      // Nor does it depend on the pictures the form offers.
      final input = CheckInput(
        lang: 'en',
        mode: 'air',
        items: [ticked],
        kinds: const [],
      );
      expect(wordListElectronics(input).kinds, {'l1': 'phone'});
      final memory = ElectronicsMemory();
      memory.settle(memory.start(input)!, null);
      final q = memory.question(ticked, en)!;
      expect(q.text, 'Is this electronic?');
      expect(choicesOf(q), const [
        ('Yes', CheckAction.setKind('electronics')),
        ('No', CheckAction.keep()),
      ]);
    });

    test('the question: the guess, another device, no', () {
      final q = electronicsQuestion(item('aifone'), 'phone', en);
      expect(q!.text, 'Is this a phone?');
      expect(q.itemId, 'l1');
      expect(choicesOf(q), const [
        ('Yes, a phone', CheckAction.setKind('phone')),
        ('Yes, another device', CheckAction.setKind('electronics')),
        ('No', CheckAction.keep()),
      ]);
      expect(checkMustAnswer([q]), isTrue);
      final tv = electronicsQuestion(item('televizion'), 'electronics', en);
      expect(tv!.text, 'Is this electronic?');
      expect(choicesOf(tv), const [
        ('Yes', CheckAction.setKind('electronics')),
        ('No', CheckAction.keep()),
      ]);
    });

    test('the question in French', () {
      (String, List<String>) ask(String kind) {
        final q = electronicsQuestion(item('x'), kind, fr)!;
        return (q.text, [for (final c in q.choices) c.label]);
      }

      final phone = ask('phone');
      expect(phone.$1, 'Est-ce un téléphone ?');
      expect(phone.$2, ['Oui, un téléphone', 'Oui, un autre appareil', 'Non']);
      final laptop = ask('laptop');
      expect(laptop.$1, 'Est-ce un ordinateur portable ?');
      expect(laptop.$2, [
        'Oui, un ordinateur',
        'Oui, un autre appareil',
        'Non',
      ]);
      final tablet = ask('tablet');
      expect(tablet.$1, 'Est-ce une tablette ?');
      expect(tablet.$2, ['Oui, une tablette', 'Oui, un autre appareil', 'Non']);
      final electronic = ask('electronics');
      expect(electronic.$1, 'Est-ce un appareil électronique ?');
      expect(electronic.$2, ['Oui', 'Non']);
    });

    test('a picture already ticked becomes "electronic", then nothing', () {
      expect(
        electronicsQuestion(item('phone', also: ['phone']), 'phone', en)!.text,
        'Is this electronic?',
      );
      expect(
        electronicsQuestion(
          item('phone', also: ['phone', 'electronics']),
          'phone',
          en,
        ),
        isNull,
      );
      // Electronics ticked: no second button, its price is another thing's.
      expect(
        choicesOf(
          electronicsQuestion(
            item('phone', also: ['electronics']),
            'phone',
            en,
          ),
        ).length,
        2,
      );
    });

    test('the words kept in "Which one?"', () {
      for (final plain in [
        'phone',
        'Phones',
        'Un téléphone',
        'mon ordinateur portable',
        'des tablettes',
        'The TV',
        'la télé',
        '  ',
      ]) {
        expect(modelFromWords(plain), '', reason: plain);
      }
      expect(modelFromWords('  samsung   s23 '), 'samsung s23');
      expect(
        modelFromWords('un téléphone iPhone 13'),
        'un téléphone iPhone 13',
      );
      expect(modelFromWords('x' * 60), hasLength(40));
      final draft = airOther('samsung s23');
      moveInsidePicture(draft, 'phone');
      expect(draft.models, {'phone': 'samsung s23'});
      expect(draft.otherText, '');
      // Never over a model already typed, never for goods.
      final typed = airOther('samsung s23')..models['phone'] = 'iPhone 13';
      moveInsidePicture(typed, 'phone');
      expect(typed.models, {'phone': 'iPhone 13'});
      final goods = airOther('samba shoes');
      moveInsidePicture(goods, 'shoes');
      expect(goods.models, isEmpty);
    });

    group('memory', () {
      const none = (checked: true, kinds: <String, String>{});
      const phone = (checked: true, kinds: {'l1': 'phone'});

      test('the same words on a line are asked about once', () {
        final memory = ElectronicsMemory();
        final first = memory.start(inputOf({'l1': airOther('aifone')}));
        expect(first!.items.single.id, 'l1');
        expect(memory.start(inputOf({'l1': airOther(' Aifone ')})), isNull);
        // Other words, or another line, are asked about; l1 is not again.
        final next = memory.start(
          inputOf({'l1': airOther('aifone'), 'l2': airOther('aifone')}),
        );
        expect([for (final i in next!.items) i.id], ['l2']);
        expect(memory.start(inputOf({'l1': airOther('riz')})), isNotNull);
      });

      test('other words remove the question, the same ones bring it back', () {
        final memory = ElectronicsMemory();
        final input = memory.start(inputOf({'l1': airOther('aifone')}))!;
        expect(memory.question(item('aifone'), en), isNull);
        memory.settle(input, phone);
        expect(memory.question(item('aifone'), en)!.text, 'Is this a phone?');
        expect(memory.question(item('aifon'), en), isNull);
        expect(memory.question(item('aifone'), en), isNotNull);
      });

      test('No closes it for good; the check before Send stays quiet', () {
        final memory = ElectronicsMemory();
        final input = memory.start(inputOf({'l1': airOther('aifone')}))!;
        memory.settle(input, phone);
        final ask = electronicsQuestion(item('aifone'), 'phone', en)!;
        const beauty = CheckQuestion(
          id: 'q',
          itemId: 'l1',
          text: 'Beauty?',
          choices: [CheckChoice('Yes', CheckAction.setKind('beauty'))],
        );
        expect(memory.keepOpen([ask, beauty], input), hasLength(2));
        memory.answeredNo(item('aifone'));
        expect(memory.question(item('aifone'), en), isNull);
        expect(memory.keepOpen([ask, beauty], input), [beauty]);
        memory.settle(input, phone);
        expect(memory.question(item('aifone'), en), isNull);
        // Other words are a new thing.
        expect(
          memory.keepOpen([ask], inputOf({'l1': airOther('samsoung')})),
          hasLength(1),
        );
      });

      test('read by the AI as not electronic: settled; by the word list: '
          'not', () {
        final memory = ElectronicsMemory();
        final input = memory.start(inputOf({'l1': airOther('riz')}))!;
        memory.settle(input, null);
        expect(memory.isSettled(item('riz')), isFalse);
        memory.settle(input, none);
        expect(memory.isSettled(item('riz')), isTrue);
      });

      test('a late answer opens a question, never changes one', () {
        final memory = ElectronicsMemory();
        final input = memory.start(inputOf({'l1': airOther('aifone')}))!;
        memory.settle(input, null);
        expect(memory.question(item('aifone'), en), isNull);
        memory.settle(input, phone);
        expect(memory.question(item('aifone'), en), isNotNull);
        final other = ElectronicsMemory();
        final words = other.start(inputOf({'l1': airOther('phone')}))!;
        other.settle(words, null);
        other.settle(words, none);
        expect(other.question(item('phone'), en), isNotNull);
      });

      test('without the AI, the word list adds to what the server found', () {
        final memory = ElectronicsMemory();
        // Phone ticked already: an unchecked server says nothing.
        final lines = {
          'l1': airOther('phone', also: ['phone']),
        };
        final input = memory.start(inputOf(lines))!;
        memory.settle(input, (checked: false, kinds: const {}));
        expect(
          memory.question(item('phone', also: ['phone']), en)!.text,
          'Is this electronic?',
        );
      });
    });
  });

  group('a tapped answer', () {
    final air = checkInputFor(
      [
        checkElseItem(
          'l1',
          air: true,
          inside: airOther('Un téléphone', also: ['clothes']),
        ),
      ],
      lang: 'en',
      mode: 'air',
      countryId: 'gn',
      draftId: 'd',
      kinds: offeredCheckKinds('air', barrel: false, cars: false),
    );
    CheckInput sea(String words) => checkInputFor(
      [checkElseItem('s1', air: false, description: words)],
      lang: 'en',
      mode: 'sea',
      countryId: 'gn',
      draftId: 'd',
      kinds: offeredCheckKinds('sea', barrel: true, cars: true),
    );

    test(
      "'Yes, a phone' moves Other to the phone picture and opens its price",
      () {
        final fix = planCheckFix(air, 'l1', const CheckAction.setKind('phone'));
        expect(fix.kind, CheckFixKind.movePicture);
        expect(fix.target, 'phone');
        expect(fix.field, 'paid');
        expect(fix.insideId, 'phone');
        expect(fix.opensItems, isTrue);
        final draft = airOther('Un téléphone', also: ['clothes']);
        moveInsidePicture(draft, fix.target);
        expect(draft.picks, ['clothes', 'phone']);
        expect(draft.otherText, '');
      },
    );

    test("'Yes, shoes' needs nothing typed: stays on the last look", () {
      final fix = planCheckFix(air, 'l1', const CheckAction.setKind('shoes'));
      expect(fix.kind, CheckFixKind.movePicture);
      expect(fix.opensItems, isFalse);
    });

    test('moving twice converges (idempotent)', () {
      final draft = airOther('phone');
      moveInsidePicture(draft, 'phone');
      moveInsidePicture(draft, 'phone');
      expect(draft.picks, ['phone']);
    });

    test('sea: barrel, box and car', () {
      expect(
        planCheckFix(
          sea('baril'),
          's1',
          const CheckAction.setKind('barrel'),
        ).kind,
        CheckFixKind.toBarrel,
      );
      final box = planCheckFix(
        sea('box'),
        's1',
        const CheckAction.setKind('box'),
      );
      expect((box.kind, box.field), (CheckFixKind.toBox, 'box'));
      final car = planCheckFix(
        sea('toyota'),
        's1',
        const CheckAction.setKind('car'),
      );
      expect((car.kind, car.field), (CheckFixKind.toCar, 'car'));
    });

    test('focus fields, mode, keep and a stale item', () {
      expect(
        planCheckFix(air, 'l1', const CheckAction.focusField('model')).insideId,
        '',
      );
      final described = planCheckFix(
        sea('asdf'),
        's1',
        const CheckAction.focusField('description'),
      );
      expect(
        (described.kind, described.field),
        (CheckFixKind.focus, 'description'),
      );
      expect(
        planCheckFix(air, null, const CheckAction.focusField('mode')).kind,
        CheckFixKind.mode,
      );
      expect(
        planCheckFix(air, 'l1', const CheckAction.keep()).kind,
        CheckFixKind.none,
      );
      expect(
        planCheckFix(air, 'gone', const CheckAction.setKind('phone')).kind,
        CheckFixKind.none,
      );
      // A sea target on an air package changes nothing.
      expect(
        planCheckFix(air, 'l1', const CheckAction.setKind('barrel')).kind,
        CheckFixKind.none,
      );
    });
  });
}
