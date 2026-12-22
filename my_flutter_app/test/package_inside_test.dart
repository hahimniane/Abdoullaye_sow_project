// "What is inside?" on an air package (docs/PACKAGE_INSIDE.md): the app's
// rules mirror functions/package_inside.js.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/package_inside.dart';
import 'package:my_flutter_app/services/package_request_compare.dart';
import 'package:my_flutter_app/services/package_request_draft.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/widgets/package_inside_picker.dart';

String _en(String id) =>
    const {
      'phone': 'Phone',
      'laptop': 'Laptop',
      'clothes': 'Clothes',
      'other': 'Other',
    }[id] ??
    id;

void main() {
  group('reading the price paid', () {
    test('dollars, commas and cents', () {
      expect(readPaidCents('900'), 90000);
      expect(readPaidCents(r'$1,200'), 120000);
      expect(readPaidCents('450,50'), 45050);
      expect(readPaidCents(' 12.5 '), 1250);
    });
    test('refuses what is not a price', () {
      expect(readPaidCents(''), isNull);
      expect(readPaidCents('0'), isNull);
      expect(readPaidCents('abc'), isNull);
      expect(readPaidCents('100001'), isNull); // over $100,000
    });
    test('a number box keeps figures, never letters', () {
      expect(numbersOnly('nine900abc'), '900');
      expect(numbersOnly(r'$1,200.50'), '1,200.50');
      expect(numbersOnly('12.3.4'), '12.34');
      expect(numbersOnly('450,50'), '450,50');
      expect(numbersOnly('abc'), '');
    });
    test('weight in lb and kg', () {
      expect(readInsideWeight('40,5', 'lb'), 40.5);
      expect(readInsideWeight('2001', 'lb'), isNull);
      expect(readInsideWeight('901', 'kg'), isNull);
      expect(readInsideWeight('900', 'kg'), 900);
    });
  });

  group('the draft', () {
    test('nothing tapped', () {
      expect(InsideDraft().problems(), ['inside_empty']);
    });
    test('a phone needs the price paid; other needs words', () {
      final d = InsideDraft()
        ..toggle('phone')
        ..toggle('other');
      expect(d.problems(), [
        'inside_paid_required',
        'inside_condition_required',
        'inside_model_required',
        'inside_other_required',
      ]);
      expect(d.firstProblemField(), 'paid:phone');
      d.paid['phone'] = 'lots';
      expect(d.problems(), contains('inside_paid_invalid'));
      d.paid['phone'] = '900';
      expect(d.problems(), [
        'inside_condition_required',
        'inside_model_required',
        'inside_other_required',
      ]);
      expect(d.firstProblemField(), 'condition:phone');
      d.conditions['phone'] = 'used';
      expect(d.firstProblemField(), 'model:phone');
      d.models['phone'] = 'Tecno';
      expect(d.firstProblemField(), 'other');
      d.otherText = 'rice cooker';
      expect(d.problems(), isEmpty);
    });
    test('a bad weight is named in its unit', () {
      final d = InsideDraft(weightUnit: 'kg')
        ..toggle('clothes')
        ..weight = '1000';
      expect(d.problems(), ['weight_kg_invalid']);
      expect(d.firstProblemField(), 'weight');
      d.weight = '';
      expect(d.problems(), isEmpty, reason: 'the weight is optional');
    });
    test('the payload is the server shape, in picture order', () {
      final d = InsideDraft()
        ..toggle('clothes')
        ..toggle('laptop')
        ..toggle('phone')
        ..counts['phone'] = 2
        ..paid['phone'] = '900'
        ..paid['laptop'] = r'$1,200'
        ..conditions['phone'] = 'used'
        ..conditions['laptop'] = 'new'
        ..weight = '40.5';
      expect(d.toPayload(), {
        'electronics': [
          {
            'id': 'phone',
            'quantity': 2,
            'paidCents': 90000,
            'condition': 'used',
          },
          {
            'id': 'laptop',
            'quantity': 1,
            'paidCents': 120000,
            'condition': 'new',
          },
        ],
        'goods': ['clothes'],
        'weight': {'value': 40.5, 'unit': 'lb'},
      });
      expect(d.names(_en), 'Phone, Laptop, Clothes');
    });
    test('"Which one?" is sent only when typed, trimmed, and read back', () {
      final d = InsideDraft()
        ..toggle('phone')
        ..toggle('laptop')
        ..paid['phone'] = '600'
        ..paid['laptop'] = '800'
        ..models['phone'] = '  iPhone   13 '
        ..models['laptop'] = '   ';
      final e = (d.toPayload()['electronics'] as List).cast<Map>();
      expect(e[0]['model'], 'iPhone 13');
      expect(e[1].containsKey('model'), isFalse);
      expect(d.names(_en), 'Phone (iPhone 13), Laptop');
      d.models['phone'] = 'x' * 60;
      expect(d.modelOf('phone'), hasLength(insideMaxModel));
      final back = InsideDraft.fromJson(d.toJson());
      expect(back.models['phone'], hasLength(insideMaxModel));
      final view = InsideView.from({
        'electronics': [
          {
            'id': 'phone',
            'quantity': 2,
            'paidCents': 60000,
            'model': 'iPhone 13',
          },
          {'id': 'laptop', 'quantity': 1, 'paidCents': 80000},
        ],
        'goods': [],
      })!;
      expect(
        InsideView.itemName(view.electronics[0], _en),
        '2 × Phone (iPhone 13)',
      );
      expect(InsideView.itemName(view.electronics[1], _en), 'Laptop');
    });
    test('untapping a picture drops it', () {
      final d = InsideDraft()
        ..toggle('phone')
        ..toggle('phone');
      expect(d.picks, isEmpty);
    });
  });

  group('on a request', () {
    RequestDraft draft(RequestPieceDraft piece) => RequestDraft(
      businessId: 'b1',
      destinationCountryId: 'guinea',
      handoff: requestHandoffBringIn,
      pieces: [piece],
    );

    test('an air package with pictures needs no words', () {
      const piece = RequestPieceDraft(
        kind: requestPieceOther,
        inside: {
          'electronics': [],
          'goods': ['clothes'],
        },
      );
      expect(pieceNeedsDescription(piece), isFalse);
      final body = submitRequestPayload(draft(piece));
      final sent = (body['pieces'] as List).single as Map;
      expect(sent['inside'], {
        'electronics': [],
        'goods': ['clothes'],
      });
      expect(sent.containsKey('description'), isFalse);
    });

    test('sea keeps asking for words', () {
      const piece = RequestPieceDraft(kind: requestPieceOther);
      expect(pieceNeedsDescription(piece), isTrue);
    });

    test('the inside codes point at the items', () {
      for (final code in const [
        'inside_empty',
        'inside_paid_required',
        'inside_paid_invalid',
        'inside_condition_required',
        'inside_condition_invalid',
        'inside_other_required',
        'inside_quantity_invalid',
        'inside_invalid',
      ]) {
        expect(firstProblemSection([code]), RequestFormSection.items);
      }
    });

    test('the basket sends the pictures, and names the row by them', () {
      final basket = RequestBasket(
        others: const [
          BasketOther(
            inside: {
              'electronics': [],
              'goods': ['clothes'],
            },
            insideNames: 'Clothes',
          ),
        ],
      );
      expect(basket.others.single.valid, isTrue);
      expect(basket.others.single.name, 'Clothes');
    });

    test('a price paid reads in its own money (Guinea to USA)', () {
      InsideItem read(Map<String, Object?> extra) => InsideView.from({
        'electronics': [
          {'id': 'phone', 'quantity': 1, 'paidCents': 800000000, ...extra},
        ],
      })!.electronics.single;
      final francs = read({'currency': 'GNF'});
      expect(InsideView.paidText(francs, 'en'), '8,000,000 GNF');
      expect(InsideView.paidText(francs, 'fr'), '8\u00a0000\u00a0000 GNF');
      expect(InsideView.paidText(read({}), 'fr'), r'$8,000,000');
      expect(read({'currency': 'EUR'}).currency, '');
    });

    test('staff read what the server stored', () {
      final piece = RequestPiece.fromMap({
        'id': 'p1',
        'kind': 'box',
        'description': '2 × Phone, bought for \$900 each · Clothes',
        'inside': {
          'electronics': [
            {'id': 'phone', 'quantity': 2, 'paidCents': 90000},
          ],
          'goods': ['clothes', 'other'],
          'otherText': 'rice cooker',
          'weight': {'value': 40.5, 'unit': 'lb'},
        },
      });
      final view = InsideView.from(piece.inside)!;
      expect(InsideView.itemName(view.electronics.single, _en), '2 × Phone');
      expect(InsideView.dollars(view.electronics.single.paidCents), r'$900');
      expect(view.goodsLine(_en), 'Clothes, rice cooker');
      expect(view.names(_en), '2 × Phone, Clothes, rice cooker');
      expect(view.weightText('fr'), '40,5');
      expect(
        InsideView.from({
          'goods': ['gold'],
        }),
        isNull,
      );
    });
  });

  group('a saved form', () {
    test('keeps the pictures, the counts and what was typed', () {
      final inside = InsideDraft(weightUnit: 'kg')
        ..toggle('phone')
        ..toggle('other')
        ..counts['phone'] = 3
        ..paid['phone'] = '450,50'
        ..conditions['phone'] = 'used'
        ..otherText = 'rice cooker'
        ..weight = '12';
      final now = DateTime.utc(2026, 12, 18, 12).millisecondsSinceEpoch;
      final text = RequestFormDraft(
        countryId: 'guinea',
        mode: 'air',
        others: const [''],
        othersInside: [inside.toJson()],
      ).serialize(now)!;
      final back = RequestFormDraft.parse(text, nowMs: now)!;
      final again = InsideDraft.fromJson(back.othersInside.single);
      expect(again.toPayload(), inside.toPayload());
      expect(again.paid['phone'], '450,50');
      expect(again.conditions, {'phone': 'used'});
      expect(again.weightUnit, 'kg');
    });
    test('an older saved form, or a broken one, gives empty pictures', () {
      expect(InsideDraft.fromJson(null).picks, isEmpty);
      final odd = InsideDraft.fromJson({
        'picks': ['gold', 'phone', 'phone', 3],
        'counts': {'phone': 999},
        'paid': {'gold': '1', 'phone': 'about 900'},
        'conditions': {'phone': 'broken', 'gold': 'new'},
        'weightUnit': 'stone',
      });
      expect(odd.picks, ['phone']);
      expect(odd.countOf('phone'), insideMaxQuantity);
      expect(odd.paid, {'phone': '900'}, reason: 'letters never appear');
      expect(odd.conditions, isEmpty);
      expect(odd.weightUnit, 'lb');
    });
  });

  group('the words', () {
    for (final locale in const [Locale('en'), Locale('fr')]) {
      testWidgets('every picture has a name in ${locale.languageCode}', (
        tester,
      ) async {
        late AppLocalizations l10n;
        await tester.pumpWidget(
          Localizations(
            locale: locale,
            delegates: AppLocalizations.localizationsDelegates,
            child: Builder(
              builder: (context) {
                l10n = AppLocalizations.of(context)!;
                return const SizedBox();
              },
            ),
          ),
        );
        final names = {
          for (final id in [...insideElectronics, ...insideGoods])
            insideName(l10n, id),
        };
        expect(names, hasLength(10), reason: 'no two pictures share a name');
        if (locale.languageCode == 'fr') {
          expect(insideName(l10n, 'phone'), 'Téléphone');
          expect(
            l10n.insBought('Téléphone', r'$900'),
            r'Téléphone · acheté $900',
          );
        }
      });
    }
  });
  group('staff read new or second hand', () {
    final inside = InsideView.from({
      'electronics': [
        {
          'id': 'phone',
          'quantity': 1,
          'paidCents': 60000,
          'model': 'iPhone 13',
          'condition': 'used',
        },
        {'id': 'tablet', 'quantity': 2, 'paidCents': 20000, 'condition': 'new'},
        {
          'id': 'laptop',
          'quantity': 1,
          'paidCents': 100,
          'condition': 'broken',
        },
      ],
      'goods': ['clothes'],
      'weight': {'value': 40.5, 'unit': 'lb'},
    })!;

    // The same lines as the website's package-inside.test.ts.
    for (final (lang, electronics, goods, weight) in const [
      (
        'en',
        [
          r'Phone (iPhone 13) · second hand · bought for $600',
          r'2 × Tablet · new · bought for $200 each',
          r'Laptop · bought for $1',
        ],
        'Clothes',
        'Customer says about 40.5 lb',
      ),
      (
        'fr',
        [
          r'Téléphone (iPhone 13) · d’occasion · acheté $600',
          r'2 × Tablette · état neuf · achetés $200 chacun',
          r'Ordinateur portable · acheté $1',
        ],
        'Vêtements',
        '40,5 lb',
      ),
    ]) {
      testWidgets('in $lang', (tester) async {
        final l10n = await AppLocalizations.delegate.load(Locale(lang));
        final lines = insideStaffLines(l10n, inside);
        expect(lines.electronics, electronics);
        expect(lines.goods, goods);
        expect(lines.weight, contains(weight));
      });
    }
  });
  group('the weight staff read', () {
    Future<void> show(
      WidgetTester tester,
      String lang,
      Map<String, Object?> inside,
    ) async {
      tester.view.physicalSize = const Size(320, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          locale: Locale(lang),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: Scaffold(
            body: InsideStaffDetail(inside: InsideView.from(inside)!),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
    }

    const phone = [
      {'id': 'phone', 'quantity': 1, 'paidCents': 60000, 'condition': 'new'},
    ];

    for (final (lang, said, noWeight, weigh) in const [
      (
        'en',
        'Customer says about 2 kg · Weigh it at drop-off.',
        'The customer did not give the weight. Weigh it at drop-off.',
        'Weigh it at drop-off.',
      ),
      (
        'fr',
        'Le client dit environ 2 kg · Pesez-le au dépôt.',
        'Le client n’a pas donné le poids. Pesez-le au dépôt.',
        'Pesez-le au dépôt.',
      ),
    ]) {
      testWidgets('a box with only a phone keeps its weight ($lang)', (
        tester,
      ) async {
        await show(tester, lang, {
          'electronics': phone,
          'goods': <String>[],
          'weight': {'value': 2, 'unit': 'kg'},
        });
        expect(find.text(said), findsOneWidget);
        expect(find.text(''), findsNothing);
      });

      testWidgets('goods with no weight say so ($lang)', (tester) async {
        await show(tester, lang, {
          'electronics': <Object>[],
          'goods': ['clothes'],
        });
        expect(find.text(noWeight), findsOneWidget);
      });

      testWidgets('only a phone, no weight: nothing to weigh ($lang)', (
        tester,
      ) async {
        await show(tester, lang, {'electronics': phone, 'goods': <String>[]});
        expect(find.textContaining(weigh), findsNothing);
      });
    }
  });
}
