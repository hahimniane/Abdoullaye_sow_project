import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/containers_screen.dart';
import 'package:my_flutter_app/services/container_manifest.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

/// The optional "other number" of the sender and the receiver: saved and
/// shown to staff only, same format and checks as the main phones.
ContainerLineDraft _draft({
  String owner = containerOwnerCustomer,
  String phone2 = '',
  String receiverPhone2 = '',
  bool same = false,
}) =>
    ContainerLineDraft(
      kind: containerLineKindBarrels,
      quantity: 1,
      ownerKind: owner,
      customerName: 'Fatou',
      customerPhone: '+16465550100',
      receiverName: 'Mariama',
      receiverPhone: '+224620000000',
      customerPhone2: phone2,
      receiverPhone2: receiverPhone2,
      senderIsReceiver: same,
      priceCents: 5000,
    );

ContainerLine _line(Map<String, dynamic> extra) => ContainerLine.fromMap('l1', {
      'businessId': 'b1',
      'containerId': 'c1',
      'kind': containerLineKindBarrels,
      'quantity': 2,
      'ownerKind': containerOwnerCustomer,
      'customerName': 'Fatou Diallo',
      ...extra,
    });

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
}) async {
  tester.view.physicalSize = const Size(390, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: Scaffold(body: SafeArea(child: child)),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  group('payload', () {
    test('both other numbers are stored like the main ones', () {
      final r = containerLineRecord(_draft(
        phone2: '+1 (718) 555-0101',
        receiverPhone2: '+224 621 000 000',
      ));
      expect(r['customerPhone2'], '+17185550101');
      expect(r['receiverPhone2'], '+224621000000');
    });

    test('empty stays empty (and is sent, so an edit can clear it)', () {
      final r = containerLineRecord(_draft());
      expect(r['customerPhone2'], '');
      expect(r['receiverPhone2'], '');
    });

    test('sender is the receiver: both sides carry the receiver\'s number',
        () {
      final r = containerLineRecord(_draft(
        same: true,
        phone2: '+17185550101',
        receiverPhone2: '+224621000000',
      ));
      expect(r['customerPhone2'], '+224621000000');
      expect(r['receiverPhone2'], '+224621000000');
    });

    test('stock has no sender, so no customerPhone2', () {
      final r = containerLineRecord(_draft(
        owner: containerOwnerStock,
        phone2: '+17185550101',
        receiverPhone2: '+224621000000',
      ));
      expect(r.containsKey('customerPhone2'), isFalse);
      expect(r['receiverPhone2'], '+224621000000');
    });

    test('the contacts correction carries them too', () {
      final u = containerLineContactsUpdate(
        const ContainerLineContactsDraft(
          customerName: 'Fatou',
          receiverName: 'Mariama',
          customerPhone2: '+17185550101',
          receiverPhone2: '+224621000000',
        ),
        _line({'receiverName': 'Mariama'}),
      );
      expect(u['customerPhone2'], '+17185550101');
      expect(u['receiverPhone2'], '+224621000000');
    });
  });

  group('validation', () {
    test('a typed but invalid other number is refused, empty is fine', () {
      expect(
        validateContainerLine(_draft(phone2: 'abc', receiverPhone2: '12'))
            .where((e) => e.endsWith('phone2_invalid')),
        ['customer_phone2_invalid', 'receiver_phone2_invalid'],
      );
      expect(
        validateContainerLine(_draft()).where((e) => e.contains('phone2')),
        isEmpty,
      );
    });

    test('a hidden sender number is not checked when sender is receiver', () {
      expect(
        validateContainerLine(_draft(same: true, phone2: 'abc'))
            .where((e) => e.contains('phone2')),
        isEmpty,
      );
    });

    test('contacts correction refuses an invalid other number', () {
      final errors = validateContainerLineContacts(
        const ContainerLineContactsDraft(
          customerName: 'F',
          receiverName: 'M',
          receiverPhone2: 'nope',
        ),
        _line({'receiverName': 'M'}),
      );
      expect(errors, contains('receiver_phone2_invalid'));
    });
  });

  group('reading and showing', () {
    test('fromMap reads both, absent reads empty', () {
      final l = _line({
        'customerPhone': '+16465550100',
        'customerPhone2': '+17185550101',
        'receiverPhone2': '+224621000000',
      });
      expect(l.customerPhone2, '+17185550101');
      expect(l.receiverPhone2, '+224621000000');
      expect(_line({}).customerPhone2, '');
    });

    test('joinPhones shows the main number then the other', () {
      expect(joinPhones('+1646', '+1718'), '+1646 · +1718');
      expect(joinPhones('+1646', ''), '+1646');
      expect(joinPhones('', ''), '');
    });
  });

  group('form', () {
    testWidgets(
        'the contacts sheet shows the optional fields and refuses an invalid '
        'one, accepts an empty one', (tester) async {
      await _pump(
        tester,
        containerLineContactsSheetForTesting(
          line: _line({
            'customerPhone': '+16465550100',
            'customerPhone2': '+17185550101',
            'receiverName': 'Mariama Bah',
            'receiverPhone': '+224620000000',
          }),
          customerCountryCode: 'US',
          receiverCountryCode: 'GN',
        ),
      );
      expect(find.text('Other number (optional)'), findsNWidgets(2));
      expect(find.byKey(const Key('contacts-phone2')), findsOneWidget);
      expect(find.byKey(const Key('contacts-receiver-phone2')), findsOneWidget);

      const refusal =
          "The receiver's other number doesn't look like a phone number.";
      await tester.enterText(
          find.byKey(const Key('contacts-receiver-phone2')), '12');
      await tester.tap(find.byKey(const Key('contacts-save')));
      await tester.pumpAndSettle();
      expect(find.text(refusal), findsOneWidget);

      // Emptied: the refusal clears as soon as the field is touched.
      await tester.enterText(
          find.byKey(const Key('contacts-receiver-phone2')), '');
      await tester.pumpAndSettle();
      expect(find.text(refusal), findsNothing);
      expect(
        validateContainerLineContacts(
          const ContainerLineContactsDraft(
            customerName: 'F',
            receiverName: 'M',
            receiverPhone2: '',
          ),
          _line({'receiverName': 'M'}),
        ),
        isEmpty,
      );
    });

    testWidgets('French label', (tester) async {
      await _pump(
        tester,
        containerLineContactsSheetForTesting(
          line: _line({'receiverName': 'Mariama'}),
          customerCountryCode: 'US',
          receiverCountryCode: 'GN',
        ),
        locale: const Locale('fr'),
      );
      expect(find.text('Autre numéro (facultatif)'), findsNWidgets(2));
    });
  });
}
