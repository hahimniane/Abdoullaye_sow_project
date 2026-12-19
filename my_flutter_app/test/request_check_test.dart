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
