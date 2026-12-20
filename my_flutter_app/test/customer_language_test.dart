// "Writes in French" / "Writes in English": the language a customer writes in,
// for staff (the twin of admin_web/src/lib/customer-language.test.ts). The
// open WhatsApp conversation is in whatsapp_thread_test.dart.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/models/support_case.dart';
import 'package:my_flutter_app/screens/business_requests_screen.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/screens/waiting_packages_screen.dart';
import 'package:my_flutter_app/services/customer_language.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/customer_language_tag.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';
import 'package:my_flutter_app/widgets/whatsapp_widgets.dart';

import 'fixtures/fake_package_requests.dart';

final _nowMs = DateTime.utc(2026, 10, 22, 16).millisecondsSinceEpoch;

PackageRequest _req(Map<String, dynamic> extra) => PackageRequest.fromMap('a', {
  'businessId': 'b1',
  'code': 'R-AAAAA',
  'handoff': 'bring_in',
  'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
  'plannedDate': '2026-10-24',
  'sender': {'name': 'Fatou Diallo', 'phoneE164': '+19175177935'},
  'receiver': {'name': 'Mariama Bah', 'phoneE164': '+19175177935'},
  'destinationCountryId': 'guinea',
  'destinationCountryName': 'Guinea',
  'pieces': [
    {'id': 'p1', 'kind': 'barrel', 'estimateCents': 12000},
  ],
  'status': 'new',
  'createdAt': DateTime.fromMillisecondsSinceEpoch(_nowMs - 3600000),
  ...extra,
});

/// The number is hidden until the customer accepts.
const _sealed = {
  'contactSealed': true,
  'sender': {'name': 'Fatou Diallo', 'phoneE164': ''},
  'receiver': {'name': 'Mariama Bah', 'phoneE164': ''},
};

/// The name too: several businesses were asked and none is chosen yet.
const _ask = {
  'contactSealed': true,
  'sender': {'name': '', 'phoneE164': ''},
  'receiver': {'name': '', 'phoneE164': ''},
  'askId': 'ask1',
  'ask': {'state': 'open', 'count': 3},
};

SupportCase _conversation(Map<String, dynamic> extra) =>
    SupportCase.fromMap('wa_b1_19175177935', {
      'caseType': 'whatsapp',
      'inbox': 'b1',
      'businessId': 'b1',
      'businessName': 'Conakry Express',
      'whatsappPhone': '+19175177935',
      'customerName': 'Fatou Diallo',
      'whatsappState': 'needs_reply',
      'status': 'waiting_for_business',
      'lastMessage': 'Bonjour, mon baril est arrivé ?',
      'updatesStopped': true,
      'unreadCount': 2,
      ...extra,
    });

Future<void> _pump(
  WidgetTester tester,
  Widget child,
  String lang,
  double width,
) async {
  tester.view
    ..physicalSize = Size(width, 2400)
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: Locale(lang),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: child,
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  test('a conversation shows only a language we know', () {
    String of(Map<String, dynamic> row) {
      expect(
        SupportCase.fromMap('x', row).customerLanguage,
        conversationLanguage(row),
      );
      return conversationLanguage(row);
    }

    expect(of({'customerLanguage': 'en', 'whatsappLang': 'en'}), 'en');
    expect(of({'customerLanguage': 'fr', 'whatsappLang': 'en'}), 'fr');
    expect(of({'customerLanguage': '', 'whatsappLang': 'en'}), '');
    expect(of({'customerLanguage': '', 'whatsappLang': 'fr'}), '');
    expect(of({'whatsappLang': 'fr'}), 'fr');
    expect(
      of({'whatsappLang': 'en'}),
      '',
      reason: 'older rows: English was also the fallback',
    );
    expect(of({}), '');
  });

  test('a request shows its form\'s language, a card order none', () {
    String of(Map<String, dynamic> row) {
      expect(_req(row).customerLanguage, requestLanguage(row));
      return requestLanguage(row);
    }

    expect(of({'language': 'fr'}), 'fr');
    expect(of({'language': 'en'}), 'en');
    expect(
      of({
        'language': 'en',
        'cardOrder': {'orderId': 'o1'},
      }),
      '',
    );
    expect(of({'language': 'en', 'cardOrder': null}), 'en');
    expect(of({'language': 'es'}), '');
    expect(of({}), '');
  });

  for (final (lang, french, english) in const [
    ('en', 'Writes in French', 'Writes in English'),
    ('fr', 'Écrit en français', 'Écrit en anglais'),
  ]) {
    testWidgets('a WhatsApp conversation in the list, in $lang', (
      tester,
    ) async {
      for (final width in const [375.0, 320.0]) {
        for (final (extra, words) in [
          ({'customerLanguage': 'fr'}, french),
          ({'customerLanguage': 'en'}, english),
          ({'customerLanguage': '', 'whatsappLang': 'fr'}, ''),
          ({'whatsappLang': 'en'}, ''),
        ]) {
          await _pump(
            tester,
            Scaffold(
              body: WhatsAppConversationCard(
                supportCase: _conversation(extra),
                onTap: () {},
              ),
            ),
            lang,
            width,
          );
          expect(
            find.byType(CustomerLanguageTag),
            findsNWidgets(words.isEmpty ? 0 : 1),
          );
          if (words.isNotEmpty) expect(find.text(words), findsOneWidget);
          expect(tester.takeException(), isNull);
        }
      }
    });

    testWidgets('a request in the list, the price screen and Expected, in '
        '$lang', (tester) async {
      final fake = FakePackageRequests();
      for (final width in const [375.0, 320.0]) {
        for (final (name, row, words) in [
          ('open', {'language': 'fr'}, french),
          ('number hidden', {..._sealed, 'language': 'fr'}, french),
          ('name hidden', {..._ask, 'language': 'en'}, english),
          (
            'card order',
            {
              'language': 'en',
              'cardOrder': {'orderId': 'o1'},
            },
            '',
          ),
        ]) {
          final request = _req(row);
          fake.initialDocs['a'] = request;
          for (final (screen, child) in [
            (
              'list',
              Scaffold(
                body: BusinessRequestCard(
                  request: request,
                  service: fake,
                  onTap: () {},
                  onAgreedByPhone: () {},
                  nowMs: _nowMs,
                ),
              ),
            ),
            (
              'price',
              PackageEstimateScreen(
                businessId: 'b1',
                requestId: 'a',
                service: fake,
                myUid: 'me',
                nowMs: () => _nowMs,
                onCall: (_) async {},
              ),
            ),
            if (name == 'open' || name == 'card order')
              (
                'expected',
                Scaffold(body: ExpectedRequestCard(request: request)),
              ),
          ]) {
            final reason = '$screen, $name, $width';
            await _pump(tester, child, lang, width);
            expect(
              find.text(french),
              findsNWidgets(words == french ? 1 : 0),
              reason: reason,
            );
            expect(
              find.text(english),
              findsNWidgets(words == english ? 1 : 0),
              reason: reason,
            );
            if (name == 'number hidden') {
              expect(find.byType(RequestContactLockLine), findsOneWidget);
            }
            if (name == 'name hidden') {
              expect(find.textContaining('Fatou'), findsNothing);
            }
            expect(tester.takeException(), isNull, reason: reason);
          }
        }
      }
    });
  }
}
