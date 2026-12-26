import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/estimate_display.dart';
import 'package:my_flutter_app/services/package_price_list.dart';
import 'package:my_flutter_app/services/package_request_compare.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_compare_widgets.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';
import 'package:my_flutter_app/widgets/price_clarity.dart';

/// What the customer reads of a price (docs/PRICE_CLARITY.md): In the total,
/// Free, a crossed-out normal price, You save, Known so far - in English and
/// on a narrow French phone.

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
}) async {
  tester.view.physicalSize = const Size(360, 1600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: Scaffold(
        body: Padding(padding: const EdgeInsets.all(16), child: child),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

PackageRequest _request(Map<String, dynamic> estimate) =>
    PackageRequest.fromMap('r1', {
      'businessId': 'b1',
      'businessName': 'Conakry Express',
      'code': 'R-AAAA',
      'handoff': 'bring_in',
      'destinationCountryName': 'Guinea',
      'pieces': [
        {'id': 'p1', 'kind': 'barrel'},
        {'id': 'p2', 'kind': 'other', 'description': 'Flat-screen TV'},
      ],
      'status': 'estimated',
      'estimate': estimate,
    });

Map<String, dynamic> _est({
  bool oneTotal = false,
  required int total,
  required List<Map<String, dynamic>> pieces,
}) => {
  'version': 1,
  'totalCents': total,
  'oneTotal': oneTotal,
  'pieces': pieces,
};

bool _crossedOut(WidgetTester tester, String text) {
  var found = false;
  for (final w in tester.widgetList<RichText>(find.byType(RichText))) {
    w.text.visitChildren((span) {
      if (span is TextSpan &&
          span.text == text &&
          span.style?.decoration == TextDecoration.lineThrough) {
        found = true;
      }
      return true;
    });
  }
  return found;
}

BasketResult _partial() => const BasketResult(
  pieces: [],
  pricedCents: 12000,
  unpricedCount: 1,
  allPriced: false,
  totalCents: null,
  weighsAtCounter: false,
  errors: [],
);

void main() {
  for (final locale in const [Locale('en'), Locale('fr')]) {
    Future<AppLocalizations> l10nOf(WidgetTester t) async =>
        AppLocalizations.delegate.load(locale);

    group('price table (${locale.languageCode}, 360 wide)', () {
      testWidgets('discount: crossed-out normal price and You save', (
        tester,
      ) async {
        final l10n = await l10nOf(tester);
        final request = _request(
          _est(
            total: 14000,
            pieces: [
              {'id': 'p1', 'cents': 9000, 'listCents': 10000},
              {'id': 'p2', 'cents': 5000},
            ],
          ),
        );
        await _pump(
          tester,
          RequestPriceTable(request: request),
          locale: locale,
        );
        expect(tester.takeException(), isNull);
        expect(_crossedOut(tester, r'$100.00'), isTrue);
        expect(find.text(l10n.pclYouSave), findsOneWidget);
        expect(find.byKey(const Key('request-you-save')), findsOneWidget);
        expect(find.text(l10n.pclInTheTotal), findsNothing);
      });

      testWidgets('an air package reads as the customer, not as the orders '
          'given to the business', (tester) async {
        final l10n = await l10nOf(tester);
        await _pump(
          tester,
          RequestPriceTable(
            explain: true,
            request: PackageRequest.fromMap('r1', {
              'businessId': 'b1',
              'businessName': 'Conakry Express',
              'code': 'R-AAAA',
              'handoff': 'bring_in',
              'shipMode': 'air',
              'destinationCountryName': 'Guinea',
              'pieces': [
                {
                  'id': 'p1',
                  'kind': 'other',
                  'description': 'Phone, Clothes',
                  'inside': {
                    'electronics': [
                      {
                        'id': 'phone',
                        'quantity': 1,
                        'paidCents': 40000,
                        'condition': 'used',
                      },
                    ],
                    'goods': ['clothes'],
                  },
                },
              ],
              'status': 'requested',
            }),
          ),
          locale: locale,
        );
        expect(tester.takeException(), isNull);
        expect(find.textContaining(l10n.insElecNote), findsOneWidget);
        expect(find.textContaining(l10n.insGoodsNote), findsOneWidget);
        expect(find.textContaining(l10n.insPriceOnValue), findsNothing);
        expect(find.textContaining(l10n.insWeighAtDropoff), findsNothing);
      });

      testWidgets('free line says Free, never the price', (tester) async {
        final l10n = await l10nOf(tester);
        final request = _request(
          _est(
            total: 5000,
            pieces: [
              {'id': 'p1', 'cents': 0, 'free': true, 'listCents': 10000},
              {'id': 'p2', 'cents': 5000},
            ],
          ),
        );
        await _pump(
          tester,
          RequestPriceTable(request: request),
          locale: locale,
        );
        expect(tester.takeException(), isNull);
        expect(find.textContaining(l10n.pclFree), findsOneWidget);
        expect(_crossedOut(tester, r'$100.00'), isTrue);
        expect(find.text(r'$0.00'), findsNothing);
      });

      testWidgets(
        'one total: In the total per line, one Price for everything',
        (tester) async {
          final l10n = await l10nOf(tester);
          final request = _request(
            _est(
              oneTotal: true,
              total: 15000,
              pieces: [
                {'id': 'p1', 'cents': 7500, 'listCents': 10000},
                {'id': 'p2', 'cents': 7500, 'listCents': 10000},
              ],
            ),
          );
          await _pump(
            tester,
            RequestPriceTable(request: request),
            locale: locale,
          );
          expect(tester.takeException(), isNull);
          expect(find.text(l10n.pclInTheTotal), findsNWidgets(2));
          expect(find.text(l10n.pclPriceForEverything), findsOneWidget);
          expect(_crossedOut(tester, r'$200.00'), isTrue);
          expect(find.byKey(const Key('request-you-save')), findsOneWidget);
        },
      );

      testWidgets('an unpriced line says the business will price it', (
        tester,
      ) async {
        final l10n = await l10nOf(tester);
        await _pump(
          tester,
          LinePriceText(clarity: null, id: 'p1', cents: null),
          locale: locale,
        );
        expect(find.text(l10n.pclBusinessWillPrice), findsOneWidget);
        expect(tester.takeException(), isNull);
      });

      testWidgets('no saving: no You save row', (tester) async {
        final request = _request(
          _est(
            total: 20000,
            pieces: [
              {'id': 'p1', 'cents': 10000, 'listCents': 10000},
              {'id': 'p2', 'cents': 10000, 'listCents': 10000},
            ],
          ),
        );
        await _pump(
          tester,
          RequestPriceTable(request: request),
          locale: locale,
        );
        expect(find.byKey(const Key('request-you-save')), findsNothing);
      });
    });

    group('offer note and Known so far (${locale.languageCode})', () {
      testWidgets('saving note under an offer total', (tester) async {
        final l10n = await l10nOf(tester);
        final clarity = clarityOf({
          'oneTotal': false,
          'normalItemsCents': 15000,
          'savedCents': 1000,
          'pieces': [
            {
              'id': 'p1',
              'cents': 14000,
              'normalCents': 15000,
              'savedCents': 1000,
            },
          ],
        });
        await _pump(
          tester,
          SavingNote(clarity: clarity, totalCents: 14000),
          locale: locale,
        );
        expect(tester.takeException(), isNull);
        expect(find.textContaining(l10n.pclYouSave), findsOneWidget);
        expect(_crossedOut(tester, r'$150.00'), isTrue);
      });

      testWidgets('a partial comparison row drops the old Known so far label', (
        tester,
      ) async {
        final l10n = await l10nOf(tester);
        final option = RequestOption.fromMap({
          'businessId': 'b1',
          'businessName': 'Conakry Express',
          'country': {'id': 'guinea', 'name': 'Guinea'},
          'bringIn': {'available': true, 'locations': []},
          'collect': {'available': false},
          'routes': {'sea': null, 'air': null},
        });
        final row = ComparisonRow(
          option: option,
          basket: _partial(),
          mode: 'sea',
        );
        await _pump(
          tester,
          RequestComparisonCard(
            row: row,
            selected: false,
            onTap: () {},
            locale: locale.languageCode,
          ),
          locale: locale,
        );
        expect(tester.takeException(), isNull);
        // The old "Known so far" label was replaced by named lines.
        expect(find.text(l10n.pclKnownSoFar), findsNothing);
        // Named Priced / Waiting lines are covered in
        // package_request_compare_test and the customer screen tests.
        expect(find.byKey(const Key('request-row-total:b1')), findsOneWidget);
      });
    });
  }

  test('French strings differ from English', () async {
    final en = await AppLocalizations.delegate.load(const Locale('en'));
    final fr = await AppLocalizations.delegate.load(const Locale('fr'));
    expect(fr.pclKnownSoFar, isNot(en.pclKnownSoFar));
    expect(fr.pclYouSave, isNot(en.pclYouSave));
    expect(fr.pclNotFullPrice, isNot(en.pclNotFullPrice));
  });
}
