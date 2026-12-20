// "Writes in French" / "Writes in English": the language a customer writes in,
// for staff only (the twin of admin_web/src/lib/customer-language.test.ts), and
// the app's language a support message carries. The open WhatsApp conversation
// is in whatsapp_thread_test.dart.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/models/support_case.dart';
import 'package:my_flutter_app/models/support_message.dart';
import 'package:my_flutter_app/screens/business_requests_screen.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/screens/receive_request_sheet.dart';
import 'package:my_flutter_app/screens/request_messages_screen.dart';
import 'package:my_flutter_app/screens/support_inbox_screen.dart';
import 'package:my_flutter_app/screens/support_thread_screen.dart';
import 'package:my_flutter_app/screens/waiting_packages_screen.dart';
import 'package:my_flutter_app/services/customer_language.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/services/support_service.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/customer_language_tag.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';
import 'package:my_flutter_app/widgets/support_entry_button.dart';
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

/// A case in our own support, not WhatsApp. The status is a short word: the
/// square test font makes the longer ones overflow the row, real fonts do not.
SupportCase _case(String customerLanguage) => SupportCase.fromMap('case-1', {
  'caseType': 'barrel_shipment',
  'businessId': 'b1',
  'businessName': 'Conakry Express',
  'customerUid': 'customer-1',
  'customerName': 'Fatou Diallo',
  'relatedLabel': 'BARREL-001',
  'subject': 'Question about my barrel',
  'status': 'resolved',
  'lastMessage': 'Bonjour, mon baril est arrivé ?',
  'customerLanguage': customerLanguage,
});

class _Support implements SupportRepository {
  _Support(this.supportCase);

  final SupportCase supportCase;
  final opened = <SupportCaseOpenRequest>[];
  final sent = <String>[];

  @override
  Stream<List<SupportCase>> watchInbox({
    required SupportInboxScope scope,
    String? businessId,
  }) => Stream.value([supportCase]);

  @override
  Stream<SupportCase?> watchCase(String caseId) => Stream.value(supportCase);

  @override
  Stream<SupportMessageWindow> watchMessages(
    String caseId,
    String uid, {
    int limit = supportMessagePageSize,
  }) => Stream.value(
    SupportMessageWindow(
      messages: [
        SupportMessage.fromMap('m1', {
          'senderId': 'customer-1',
          'senderRole': 'customer',
          'senderName': 'Fatou Diallo',
          'content': 'Bonjour, mon baril est arrivé ?',
          'messageType': 'text',
        }),
      ],
      reachedLimit: false,
    ),
  );

  @override
  Future<void> markRead(String caseId) async {}

  @override
  Future<void> setTyping(String caseId, bool typing) async {}

  @override
  Stream<List<Map<String, dynamic>>> watchInternalNotes(String caseId) =>
      Stream.value(const []);

  @override
  Future<String> createOrOpenCase(SupportCaseOpenRequest request) async {
    opened.add(request);
    return 'case-1';
  }

  @override
  Future<String?> sendMessage({
    required String caseId,
    required String content,
    required String language,
    SupportReplyReference? replyTo,
  }) async {
    sent.add(language);
    return null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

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
      routes: {'/support-thread': (_) => const Scaffold()},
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
    expect(
      of({'language': 'en', 'customerLanguage': 'fr'}),
      'fr',
      reason: 'French words on an English form',
    );
    expect(of({'language': 'en', 'customerLanguage': ''}), 'en');
    expect(of({'language': 'fr', 'customerLanguage': 'es'}), 'fr');
    expect(
      of({
        'language': 'en',
        'customerLanguage': 'fr',
        'cardOrder': {'orderId': 'o1'},
      }),
      '',
    );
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

    testWidgets('a support case: staff read it, the customer never, in $lang', (
      tester,
    ) async {
      for (final width in const [375.0, 320.0]) {
        for (final scope in SupportInboxScope.values) {
          for (final (language, words) in [
            ('fr', french),
            ('en', english),
            ('', ''),
          ]) {
            await _pump(
              tester,
              SupportInboxScreen(
                scope: scope,
                supportRepository: _Support(_case(language)),
                businessIdOverride: 'b1',
              ),
              lang,
              width,
            );
            final shown =
                words.isNotEmpty && scope != SupportInboxScope.customer;
            expect(find.text('Question about my barrel'), findsOneWidget);
            expect(
              find.byIcon(Icons.translate),
              findsNWidgets(shown ? 1 : 0),
              reason: '$scope, $language',
            );
            if (shown) expect(find.text(words), findsOneWidget);
            expect(tester.takeException(), isNull);
          }
        }
        for (final (uid, isAdmin, staff) in const [
          ('staff-1', false, true),
          ('admin-1', true, true),
          ('customer-1', false, false),
          // Not read yet who is looking.
          ('', false, false),
        ]) {
          await _pump(
            tester,
            SupportThreadScreen(
              caseId: 'case-1',
              supportRepository: _Support(_case('fr')),
              userIdOverride: uid,
              isAdminOverride: isAdmin,
            ),
            lang,
            width,
          );
          expect(
            find.text(french),
            findsNWidgets(staff ? 1 : 0),
            reason: '"$uid"',
          );
          expect(tester.takeException(), isNull);
        }
      }
    });

    testWidgets('a support message and a new case carry the app\'s language, '
        '$lang', (tester) async {
      final support = _Support(_case(''));
      await _pump(
        tester,
        SupportThreadScreen(
          caseId: 'case-1',
          supportRepository: support,
          userIdOverride: 'customer-1',
          isAdminOverride: false,
        ),
        lang,
        375,
      );
      await tester.enterText(find.byType(TextField).last, 'ok');
      await tester.tap(find.byIcon(Icons.send));
      await tester.pumpAndSettle();
      expect(support.sent, [lang]);

      await _pump(
        tester,
        Scaffold(
          body: SupportEntryButton(
            relatedCollection: 'barrelShipments',
            relatedId: 's1',
            subject: 'Question',
            relatedLabel: 'BARREL-001',
            supportRepository: support,
          ),
        ),
        lang,
        375,
      );
      await tester.tap(find.byIcon(Icons.support_agent_outlined));
      // The button keeps turning behind the sheet: nothing settles.
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      await tester.enterText(find.byType(TextField), 'ok');
      await tester.tap(find.byIcon(Icons.chat_bubble_outline));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(support.opened.single.toJson(), {
        'relatedCollection': 'barrelShipments',
        'relatedId': 's1',
        'subject': 'Question',
        'language': lang,
        'message': 'ok',
        'priority': 'normal',
      });
    });

    testWidgets('the messages with the customer and the Received form, in '
        '$lang', (tester) async {
      for (final width in const [375.0, 320.0]) {
        // From the price screen, as staff get there.
        final request = _req({
          'language': 'en',
          'customerLanguage': 'fr',
          'messagesOpen': true,
        });
        final fake = FakePackageRequests()..initialDocs['a'] = request;
        await _pump(
          tester,
          PackageEstimateScreen(
            businessId: 'b1',
            requestId: 'a',
            service: fake,
            myUid: 'me',
            nowMs: () => _nowMs,
            onCall: (_) async {},
          ),
          lang,
          width,
        );
        await tester.tap(find.byKey(const Key('request-talk')));
        await tester.pumpAndSettle();
        expect(find.byType(RequestMessagesScreen), findsOneWidget);
        expect(find.text(french), findsOneWidget);
        expect(tester.takeException(), isNull);

        // The customer's side never shows it.
        await _pump(
          tester,
          RequestMessagesScreen(
            requestId: 'a',
            asCustomer: true,
            businessName: 'Conakry Express',
            token: 'tok',
            customerLanguage: 'fr',
            service: fake,
          ),
          lang,
          width,
        );
        expect(find.byType(CustomerLanguageTag), findsNothing);

        for (final (row, words) in [
          ({'language': 'fr', 'status': 'confirmed'}, french),
          ({'language': 'en', 'status': 'confirmed'}, english),
          (
            {
              'language': 'en',
              'status': 'confirmed',
              'cardOrder': {'orderId': 'o1'},
            },
            '',
          ),
        ]) {
          await _pump(
            tester,
            Scaffold(
              body: ReceiveRequestSheet(
                businessId: 'b1',
                request: _req(row),
                service: fake,
              ),
            ),
            lang,
            width,
          );
          expect(
            find.byIcon(Icons.translate),
            findsNWidgets(words.isEmpty ? 0 : 1),
          );
          if (words.isNotEmpty) expect(find.text(words), findsOneWidget);
          expect(tester.takeException(), isNull);
        }
      }
    });
  }

  test('what sendSupportMessage is asked', () {
    expect(supportMessagePayload(caseId: 'c1', content: 'ok', language: 'fr'), {
      'caseId': 'c1',
      'content': 'ok',
      'messageType': 'text',
      'language': 'fr',
    });
  });
}
