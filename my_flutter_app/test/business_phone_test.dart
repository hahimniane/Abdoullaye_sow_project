import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/business_phone.dart';
import 'package:my_flutter_app/services/package_price_list.dart'
    show BasketResult;
import 'package:my_flutter_app/services/package_request_compare.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/to_us_route.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_compare_widgets.dart';

/// Company numbers for signed-in customers (docs/BUSINESS_NUMBERS.md): the
/// pure reading of a number, the options' new field, and the compare row's
/// Call / WhatsApp, which never tick the row. English and French.

RequestOption _option({String phone = '', String e164 = ''}) =>
    RequestOption.fromMap({
      'businessId': 'nensona',
      'businessName': 'Nensona',
      'businessPhone': phone,
      'businessPhoneE164': e164,
      'country': {'id': 'guinea', 'name': 'Guinea'},
      'bringIn': {
        'available': true,
        'locations': [
          {'id': 'l1', 'label': 'Shop', 'address': '1 Main St'},
        ],
      },
    });

Future<void> _pumpCard(
  WidgetTester tester, {
  required RequestOption option,
  required ValueNotifier<bool> ticked,
  required List<Uri> opened,
  bool showPhone = true,
  String lang = 'en',
}) async {
  tester.view.physicalSize = const Size(340, 1200);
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
        body: ValueListenableBuilder<bool>(
          valueListenable: ticked,
          builder: (_, value, _) => RequestComparisonCard(
            row: ComparisonRow(
              option: option,
              basket: const BasketResult(
                pieces: [],
                pricedCents: 4000,
                unpricedCount: 0,
                allPriced: true,
                totalCents: 4000,
                weighsAtCounter: false,
                errors: [],
              ),
              mode: 'sea',
            ),
            selected: value,
            tickBox: true,
            locale: lang,
            showPhone: showPhone,
            openLink: (uri) async {
              opened.add(uri);
              return true;
            },
            onTap: () => ticked.value = !ticked.value,
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('reading a company number', () {
    test('a US number shows US style and dials its E.164', () {
      final n = BusinessPhone.of('914-677-4969', e164: '+19146774969')!;
      expect(n.display, '(914) 677-4969');
      expect(n.call.toString(), 'tel:+19146774969');
      expect(n.whatsApp.toString(), 'https://wa.me/19146774969');
    });

    test('a number abroad shows as saved', () {
      final n = BusinessPhone.of('+224 621 23 45 67', e164: '+224621234567')!;
      expect(n.display, '+224 621 23 45 67');
      expect(n.whatsApp.toString(), 'https://wa.me/224621234567');
    });

    test('no E.164: Call only, never a WhatsApp guess', () {
      final n = BusinessPhone.of('914 677 4969')!;
      expect(n.display, '(914) 677-4969');
      expect(n.call.toString(), 'tel:9146774969');
      expect(n.whatsApp, isNull);
      // Even a "+" number: the server is the one that says it is clear.
      expect(BusinessPhone.of('+19146774969')!.whatsApp, isNull);
    });

    test('nothing to dial is nothing', () {
      expect(BusinessPhone.of(''), isNull);
      expect(BusinessPhone.of('  '), isNull);
      expect(BusinessPhone.of('call us'), isNull);
    });

    test('the options read the E.164 number, missing = none', () {
      expect(
        _option(phone: '9146774969', e164: '+19146774969').businessPhoneE164,
        '+19146774969',
      );
      expect(
        RequestOption.fromMap({
          'businessId': 'a',
          'businessPhone': '9146774969',
        }).businessPhoneE164,
        '',
      );
      final toUs = ToUsOption.fromMap({
        'direction': toUsDirection,
        'businessId': 'keetah',
        'businessName': 'Keetah Wayz',
        'businessPhone': '9146774969',
        'businessPhoneE164': '+19146774969',
        'origin': {'id': 'guinea', 'name': 'Guinea', 'city': 'Conakry'},
        'arrival': {'city': 'New York', 'state': 'NY'},
      })!;
      expect(toUs.businessPhoneE164, '+19146774969');
      expect(toUs.toRequestOption().businessPhoneE164, '+19146774969');
    });
  });

  group('a compare row with a number', () {
    testWidgets(
      'shows the number, Call and WhatsApp; they never tick the row',
      (tester) async {
        final ticked = ValueNotifier(false);
        final opened = <Uri>[];
        await _pumpCard(
          tester,
          option: _option(phone: '914-677-4969', e164: '+19146774969'),
          ticked: ticked,
          opened: opened,
        );
        expect(find.text('(914) 677-4969'), findsOneWidget);
        await tester.tap(find.byKey(const Key('business-call:nensona')));
        await tester.pumpAndSettle();
        await tester.tap(find.byKey(const Key('business-whatsapp:nensona')));
        await tester.pumpAndSettle();
        expect(opened.map((u) => '$u'), [
          'tel:+19146774969',
          'https://wa.me/19146774969',
        ]);
        expect(ticked.value, isFalse);
        // The row itself still ticks.
        await tester.tap(find.text('Nensona'));
        await tester.pumpAndSettle();
        expect(ticked.value, isTrue);
        // A 44-point tap target.
        expect(
          tester.getSize(find.byKey(const Key('business-call:nensona'))).height,
          greaterThanOrEqualTo(44),
        );
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets('no E.164 number: Call, no WhatsApp', (tester) async {
      await _pumpCard(
        tester,
        option: _option(phone: '914-677-4969'),
        ticked: ValueNotifier(false),
        opened: [],
      );
      expect(find.byKey(const Key('business-call:nensona')), findsOneWidget);
      expect(find.byKey(const Key('business-whatsapp:nensona')), findsNothing);
    });

    testWidgets('a guest sees no number, even if one came', (tester) async {
      await _pumpCard(
        tester,
        option: _option(phone: '914-677-4969', e164: '+19146774969'),
        ticked: ValueNotifier(false),
        opened: [],
        showPhone: false,
      );
      expect(find.byKey(const Key('business-phone:nensona')), findsNothing);
      expect(find.byKey(const Key('business-call:nensona')), findsNothing);
    });

    testWidgets('no number: nothing', (tester) async {
      await _pumpCard(
        tester,
        option: _option(),
        ticked: ValueNotifier(false),
        opened: [],
      );
      expect(find.byKey(const Key('business-phone:nensona')), findsNothing);
    });

    testWidgets('in French on a narrow phone', (tester) async {
      await _pumpCard(
        tester,
        option: _option(phone: '914-677-4969', e164: '+19146774969'),
        ticked: ValueNotifier(false),
        opened: [],
        lang: 'fr',
      );
      expect(find.text('Appeler'), findsOneWidget);
      expect(find.text('WhatsApp'), findsOneWidget);
      expect(find.text('(914) 677-4969'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });
}
