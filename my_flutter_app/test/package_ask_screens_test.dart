import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/business_requests_screen.dart';
import 'package:my_flutter_app/screens/my_package_requests_screen.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/services/package_request_service.dart'
    show RequestLockGrant;
import 'package:my_flutter_app/screens/package_ask_screen.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart'
    show PickedRequestPhoto, RequestCustomer;
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/estimate_steps.dart';

/// Ask several businesses: the customer's page of prices, the staff cards of
/// an open ask (no name, no number), the Closed pile and My requests. In
/// English and on a narrow French phone. Firebase is the fake service.

final _server = DateTime.utc(2026, 11, 2, 16);
int get _nowMs => _server.millisecondsSinceEpoch;

Map<String, dynamic> _offer(
  String id,
  String state, {
  int? total,
  bool slow = false,
  bool choosable = false,
  List<Map<String, dynamic>> questions = const [],
}) => {
  'requestId': 'r-$id',
  'businessId': id,
  'businessName': 'Business $id',
  'state': state,
  'totalCents': total,
  'version': 1,
  'choosable': choosable,
  'slow': slow,
  'questions': questions,
  'when': {
    'locations': [
      {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
    ],
  },
};

PackageAsk _ask({
  String status = 'open',
  List<Map<String, dynamic>>? offers,
  Map<String, dynamic>? chosen,
  bool canChoose = true,
  bool canSwitch = false,
  bool canAskAgain = false,
  String nextAskToken = '',
  String endReason = '',
  bool? phonesForAccount,
}) => PackageAsk.fromMap({
  'phonesForAccount': ?phonesForAccount,
  'id': 'ask1',
  'token': 'ask_tok',
  'status': status,
  'endReason': endReason,
  'destination': {'id': 'guinea', 'name': 'Guinea'},
  'handoff': 'bring_in',
  'pieces': [
    {'id': 'p1', 'kind': 'other', 'description': 'TV'},
  ],
  'count': 3,
  'now': _nowMs,
  'endsAt': _nowMs + 6 * 3600 * 1000,
  'answerBy': _nowMs + 3600 * 1000,
  'canChoose': canChoose,
  'canSwitch': canSwitch,
  'canAskAgain': canAskAgain,
  'canCancel': status == 'open',
  'nextAskToken': nextAskToken,
  'chosen': chosen,
  'offers':
      offers ??
      [
        _offer('a', 'priced', total: 20000, choosable: true),
        _offer('b', 'priced', total: 15000, choosable: true),
        _offer('c', 'waiting'),
      ],
}, deviceNow: _server);

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  double width = 360,
}) async {
  tester.view.physicalSize = Size(width, 3000);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: child,
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await revealEstimatePart(tester, finder, key: key);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Widget _screen(FakePackageRequests fake) =>
    PackageAskScreen(token: 'ask_tok', service: fake, clock: () => _server);

PackageRequest _child(
  String id,
  String status, {
  Map<String, dynamic> ask = const {'state': 'open', 'count': 3},
  Map<String, dynamic> extra = const {},
}) => PackageRequest.fromMap(id, {
  'businessId': 'b1',
  'code': 'R-$id',
  'token': 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
  'handoff': 'bring_in',
  'plannedDate': '2026-11-04',
  'destinationCountryName': 'Guinea',
  'pieces': [
    {'id': 'p1', 'kind': 'other', 'description': 'TV'},
  ],
  'status': status,
  'ask': {'areaLabel': 'Bronx, NY 10456', ...ask},
  // A well-behaved server sends none of this; the screen must not show it
  // even if it were there.
  'sender': {'name': 'Fatou Diallo', 'phoneE164': '+19175551234'},
  'createdAt': DateTime.fromMillisecondsSinceEpoch(_nowMs - 3600000),
  ...extra,
});

void main() {
  group('the ask page', () {
    testWidgets('prices, a waiting business, sort and the footer', (
      tester,
    ) async {
      final fake = FakePackageRequests()..askByToken = _ask();
      await _pump(tester, _screen(fake));
      expect(find.byKey(const Key('ask-offer:r-a')), findsOneWidget);
      expect(find.byKey(const Key('ask-offer:r-c')), findsOneWidget);
      expect(find.byKey(const Key('ask-choose:r-a')), findsOneWidget);
      expect(find.byKey(const Key('ask-choose:r-c')), findsNothing);
      // The lowest price comes first.
      expect(
        tester.getTopLeft(find.byKey(const Key('ask-offer:r-b'))).dy,
        lessThan(tester.getTopLeft(find.byKey(const Key('ask-offer:r-a'))).dy),
      );
      await _tap(tester, 'ask-sort:rating');
      expect(find.byKey(const Key('ask-offer:r-a')), findsOneWidget);
      expect(find.byKey(const Key('ask-cancel')), findsOneWidget);
      expect(fake.of('getPackageRequestByToken').single, {
        'askToken': 'ask_tok',
      });
      expect(tester.takeException(), isNull);
    });

    testWidgets('Choose opens the when sheet and sends nothing yet', (
      tester,
    ) async {
      final fake = FakePackageRequests()..askByToken = _ask();
      await _pump(tester, _screen(fake));
      await _tap(tester, 'ask-choose:r-b');
      expect(find.byKey(const Key('ask-choose-confirm')), findsOneWidget);
      expect(fake.of('confirmPackageEstimate'), isEmpty);
      expect(tester.takeException(), isNull);
    });

    testWidgets('the chosen view, with See your request', (tester) async {
      final fake = FakePackageRequests()
        ..askByToken = _ask(
          status: 'chosen',
          canChoose: false,
          canSwitch: true,
          chosen: {
            'requestId': 'r-b',
            'businessId': 'b',
            'businessName': 'Business b',
            'token': 'child_tok',
            'code': 'R-B1',
            'totalCents': 15000,
            'plannedDate': '2026-11-04',
            'plannedWindow': {'from': '09:00', 'to': '11:00'},
            'location': {'label': 'Bronx shop', 'address': '1 Main St'},
          },
          offers: [
            _offer('a', 'not_chosen', total: 20000),
            _offer('b', 'chosen', total: 15000),
          ],
        );
      await _pump(tester, _screen(fake));
      expect(find.byKey(const Key('ask-chosen-title')), findsOneWidget);
      expect(find.byKey(const Key('ask-chosen-total')), findsOneWidget);
      expect(find.byKey(const Key('ask-see-request')), findsOneWidget);
      expect(find.byKey(const Key('ask-switch')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('an ended ask offers Ask again, once', (tester) async {
      final fake = FakePackageRequests()
        ..askByToken = _ask(
          status: 'ended',
          canChoose: false,
          canAskAgain: true,
          endReason: 'no_choice',
          offers: [_offer('a', 'closed', total: 20000)],
        );
      await _pump(tester, _screen(fake));
      expect(find.byKey(const Key('ask-ended-title')), findsOneWidget);
      await _tap(tester, 'ask-again');
      expect(fake.of('confirmPackageEstimate').single, {
        'askToken': 'ask_tok',
        'action': 'ask_again',
      });
      expect(tester.takeException(), isNull);
    });

    testWidgets('a business question can be answered', (tester) async {
      final fake = FakePackageRequests()
        ..askByToken = _ask(
          offers: [
            _offer(
              'a',
              'priced',
              total: 20000,
              choosable: true,
              questions: [
                {'id': 'q1', 'text': 'How big is the TV?'},
              ],
            ),
            _offer('b', 'waiting'),
          ],
        );
      await _pump(tester, _screen(fake));
      await tester.ensureVisible(find.byKey(const Key('ask-answer-field:q1')));
      await tester.enterText(
        find.byKey(const Key('ask-answer-field:q1')),
        '55 inches',
      );
      await _tap(tester, 'ask-answer-send:q1');
      final call = fake.of('confirmPackageEstimate').single;
      expect(call['action'], 'answer');
      expect(call['questionId'], 'q1');
      expect(call['text'], '55 inches');
      expect(tester.takeException(), isNull);
    });

    testWidgets('a business that leaves an item out, a corrected price, and '
        'a photo for a question, in French on a narrow phone', (tester) async {
      final fake = FakePackageRequests()
        ..askByToken = _ask(
          offers: [
            {
              ..._offer(
                'a',
                'priced',
                total: 101500,
                choosable: true,
                questions: [
                  {
                    'id': 'q1',
                    'text': '"Glove": Please send a photo.',
                    'textFr': '« Glove » : Merci d’envoyer une photo.',
                    'pieceId': 'p2',
                    'asks': ['photo'],
                  },
                ],
              ),
              'declined': [
                {'id': 'p3', 'kind': 'other', 'description': 'Price'},
              ],
              'takes': {'count': 2, 'of': 3},
              'raises': [
                {
                  'fromCents': 7500,
                  'toCents': 101500,
                  'reason': 'more_items',
                  'text': '50 boxes',
                },
              ],
            },
            _offer('b', 'priced', total: 120000, choosable: true),
          ],
        );
      await _pump(
        tester,
        PackageAskScreen(
          token: 'ask_tok',
          service: fake,
          clock: () => _server,
          photoPicker: (_) async => PickedRequestPhoto(
            base64Decode(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
            ),
          ),
        ),
        locale: const Locale('fr'),
        width: 340,
      );
      // The whole price first, though the partial one is lower.
      final whole = tester.getTopLeft(find.byKey(const ValueKey('ask-offer:r-b')));
      final part = tester.getTopLeft(find.byKey(const ValueKey('ask-offer:r-a')));
      expect(whole.dy, lessThan(part.dy));
      expect(
        find.text('Prend 2 sur 3 articles. Ne prend pas : Price.'),
        findsOneWidget,
      );
      expect(find.byKey(const Key('ask-offer-raise:r-a')), findsOneWidget);
      expect(
        find.textContaining('Plus d’articles que compté au départ. 50 boxes'),
        findsOneWidget,
      );
      expect(find.text('« Glove » : Merci d’envoyer une photo.'), findsOneWidget);
      // A photo-only question has no answer box.
      expect(find.byKey(const Key('ask-answer-field:q1')), findsNothing);
      await _tap(tester, 'ask-question-photo:q1');
      await tester.tap(find.text('Prendre une photo'));
      await tester.pumpAndSettle();
      final photo = fake.of('addPackageRequestPhotoByToken').single;
      expect(photo['requestId'], 'r-a');
      expect(photo['pieceId'], 'p2');
      // Choosing it says what stays behind, before confirming.
      await _tap(tester, 'ask-choose:r-a');
      expect(find.byKey(const Key('ask-choose-leaves-out')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('an unknown link says so, in French on a narrow phone', (
      tester,
    ) async {
      final fake = FakePackageRequests();
      await _pump(
        tester,
        _screen(fake),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.byType(PackageAskScreen), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('French prices on a narrow phone do not overflow', (
      tester,
    ) async {
      final fake = FakePackageRequests()..askByToken = _ask();
      await _pump(
        tester,
        _screen(fake),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.byKey(const Key('ask-offer:r-a')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  // docs/BUSINESS_NUMBERS.md
  group('company numbers on the ask page', () {
    Map<String, dynamic> withPhone(Map<String, dynamic> offer) => {
      ...offer,
      'businessPhone': '914-677-4969',
      'businessPhoneE164': '+19146774969',
    };

    testWidgets('the signed-in owner sees each number with Call and WhatsApp',
        (tester) async {
      final opened = <Uri>[];
      final fake = FakePackageRequests()
        ..askByToken = _ask(
          phonesForAccount: true,
          offers: [
            withPhone(_offer('a', 'priced', total: 20000, choosable: true)),
            // Saved without a clear number: Call only.
            {
              ..._offer('b', 'priced', total: 15000, choosable: true),
              'businessPhone': '914 598 9154',
              'businessPhoneE164': '',
            },
            _offer('c', 'waiting'),
          ],
        );
      await _pump(
        tester,
        PackageAskScreen(
          token: 'ask_tok',
          service: fake,
          clock: () => _server,
          openLink: (uri) async {
            opened.add(uri);
            return true;
          },
        ),
      );
      expect(find.text('(914) 677-4969'), findsOneWidget);
      expect(find.text('(914) 598-9154'), findsOneWidget);
      expect(find.byKey(const Key('business-whatsapp:r-a')), findsOneWidget);
      expect(find.byKey(const Key('business-whatsapp:r-b')), findsNothing);
      // A company with no number on file shows nothing.
      expect(find.byKey(const Key('business-phone:r-c')), findsNothing);
      expect(find.byKey(const Key('business-phone-sign-in-line:r-a')),
          findsNothing);
      await _tap(tester, 'business-call:r-a');
      await _tap(tester, 'business-whatsapp:r-a');
      expect(opened.map((u) => '$u'), [
        'tel:+19146774969',
        'https://wa.me/19146774969',
      ]);
      // Calling is not choosing.
      expect(find.byKey(const Key('ask-choose-confirm')), findsNothing);
      expect(fake.of('confirmPackageEstimate'), isEmpty);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a guest sees no number, signs in and the page reads again',
        (tester) async {
      final fake = FakePackageRequests()
        ..askByToken = _ask(phonesForAccount: false);
      var signIns = 0;
      await _pump(
        tester,
        PackageAskScreen(
          token: 'ask_tok',
          service: fake,
          clock: () => _server,
          signIn: (_) async {
            signIns++;
            fake.askByToken = _ask(
              phonesForAccount: true,
              offers: [
                withPhone(
                  _offer('a', 'priced', total: 20000, choosable: true),
                ),
                _offer('b', 'priced', total: 15000, choosable: true),
                _offer('c', 'waiting'),
              ],
            );
          },
        ),
      );
      expect(
        find.byKey(const Key('business-phone-sign-in-line:r-a')),
        findsOneWidget,
      );
      expect(find.text('Sign in to see their phone number'), findsNWidgets(3));
      expect(find.byKey(const Key('business-phone:r-a')), findsNothing);
      expect(find.byKey(const Key('business-call:r-a')), findsNothing);
      final reads = fake.of('getPackageRequestByToken').length;
      await _tap(tester, 'business-phone-sign-in:r-a');
      expect(signIns, 1);
      expect(fake.of('getPackageRequestByToken').length, reads + 1);
      expect(find.text('(914) 677-4969'), findsOneWidget);
      expect(find.text('Sign in to see their phone number'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('an older server: no number and no sign-in line', (
      tester,
    ) async {
      final fake = FakePackageRequests()..askByToken = _ask();
      await _pump(tester, _screen(fake));
      expect(find.byKey(const Key('business-phone:r-a')), findsNothing);
      expect(
        find.byKey(const Key('business-phone-sign-in-line:r-a')),
        findsNothing,
      );
    });

    testWidgets('the chosen company: its number with Call and WhatsApp', (
      tester,
    ) async {
      final opened = <Uri>[];
      final fake = FakePackageRequests()
        ..askByToken = _ask(
          status: 'chosen',
          canChoose: false,
          chosen: {
            'requestId': 'r-b',
            'businessId': 'b',
            'businessName': 'Business b',
            'businessPhone': '914-677-4969',
            'businessPhoneE164': '+19146774969',
            'token': 'child_tok',
            'code': 'R-B1',
            'totalCents': 15000,
          },
          offers: [_offer('b', 'chosen', total: 15000)],
        );
      await _pump(
        tester,
        PackageAskScreen(
          token: 'ask_tok',
          service: fake,
          clock: () => _server,
          openLink: (uri) async {
            opened.add(uri);
            return true;
          },
        ),
      );
      expect(find.byKey(const Key('business-phone:chosen')), findsOneWidget);
      expect(find.text('(914) 677-4969'), findsOneWidget);
      await _tap(tester, 'business-call:chosen');
      await _tap(tester, 'business-whatsapp:chosen');
      expect(opened.map((u) => '$u'), [
        'tel:+19146774969',
        'https://wa.me/19146774969',
      ]);
      expect(tester.takeException(), isNull);
    });

    testWidgets('in French on a narrow phone: owner, guest and chosen', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..askByToken = _ask(
          phonesForAccount: true,
          offers: [
            withPhone(_offer('a', 'priced', total: 20000, choosable: true)),
          ],
        );
      await _pump(
        tester,
        _screen(fake),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.text('Appeler'), findsOneWidget);
      expect(find.text('WhatsApp'), findsOneWidget);
      expect(tester.takeException(), isNull);

      fake.askByToken = _ask(phonesForAccount: false);
      await _pump(
        tester,
        PackageAskScreen(
          key: const Key('guest'),
          token: 'ask_tok',
          service: fake,
          clock: () => _server,
        ),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(
        find.text('Connectez-vous pour voir leur numéro'),
        findsNWidgets(3),
      );
      expect(find.text('Se connecter'), findsNWidgets(3));
      expect(tester.takeException(), isNull);

      fake.askByToken = _ask(
        status: 'chosen',
        canChoose: false,
        chosen: {
          'requestId': 'r-b',
          'businessName': 'Business b',
          'businessPhone': '+224 621 23 45 67',
          'businessPhoneE164': '+224621234567',
          'code': 'R-B1',
          'totalCents': 15000,
        },
        offers: [_offer('b', 'chosen', total: 15000)],
      );
      await _pump(
        tester,
        PackageAskScreen(
          key: const Key('chosen'),
          token: 'ask_tok',
          service: fake,
          clock: () => _server,
        ),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(find.text('+224 621 23 45 67'), findsOneWidget);
      expect(find.text('Appeler'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('staff see an open ask without a name or a number', () {
    testWidgets('the card hides the customer and offers the three actions', (
      tester,
    ) async {
      final fake = FakePackageRequests()..initialOpen = [_child('c1', 'new')];
      await _pump(
        tester,
        BusinessRequestsScreen(
          businessId: 'b1',
          service: fake,
          canManageSettings: true,
          myUid: 'me',
        ),
      );
      expect(find.byKey(const Key('ask-open-to')), findsOneWidget);
      expect(find.byKey(const Key('ask-area')), findsOneWidget);
      expect(find.byKey(const Key('ask-lock-line')), findsOneWidget);
      expect(find.text('Fatou Diallo'), findsNothing);
      expect(find.textContaining('917'), findsNothing);
      expect(find.byKey(const Key('ask-send-price:c1')), findsOneWidget);
      expect(find.byKey(const Key('ask-not-for-us:c1')), findsOneWidget);
      expect(find.byKey(const Key('ask-question-btn:c1')), findsOneWidget);
      expect(find.byKey(const Key('request-agreed-by-phone:c1')), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a list price sent for the business can be changed', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..initialOpen = [
          _child(
            'c2',
            'estimate_sent',
            ask: const {'state': 'open', 'count': 3, 'listPriceAuto': true},
            extra: {
              'estimate': {
                'version': 1,
                'totalCents': 16000,
                'pieces': [
                  {'id': 'p1', 'cents': 16000},
                ],
              },
            },
          ),
        ];
      await _pump(
        tester,
        BusinessRequestsScreen(
          businessId: 'b1',
          service: fake,
          canManageSettings: true,
          myUid: 'me',
        ),
      );
      await _tap(tester, 'requests-chip-waiting');
      expect(find.byKey(const Key('ask-list-price-pill')), findsOneWidget);
      expect(find.byKey(const Key('ask-change-price')), findsOneWidget);
      expect(find.byKey(const Key('request-agreed-by-phone:c2')), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets(
      'a price sent by hand is changed from the card, never sent again',
      (tester) async {
        // Regression: after "Send price" the card still said "Send price".
        final fake = FakePackageRequests()
          ..initialOpen = [
            _child(
              'c4',
              'estimate_sent',
              ask: {'state': 'open', 'count': 4, 'endsAtMs': _nowMs + 3600000},
              extra: {
                'estimate': {
                  'version': 1,
                  'totalCents': 10000,
                  'pieces': [
                    {'id': 'p1', 'cents': 10000},
                  ],
                },
              },
            ),
          ];
        await _pump(
          tester,
          BusinessRequestsScreen(
            businessId: 'b1',
            service: fake,
            canManageSettings: true,
            myUid: 'me',
          ),
        );
        await _tap(tester, 'requests-chip-waiting');
        expect(find.byKey(const Key('ask-send-price:c4')), findsNothing);
        expect(find.byKey(const Key('ask-change-price')), findsOneWidget);
        expect(find.byKey(const Key('ask-total-sent')), findsOneWidget);
        // Its own price, not "Your list price was sent for you".
        expect(find.byKey(const Key('ask-list-price-pill')), findsNothing);
        expect(find.textContaining('Nothing to do'), findsNothing);
        expect(find.textContaining('Your price is held until'), findsOneWidget);
        // "Not for us" moves to the request once a price is out.
        expect(find.byKey(const Key('ask-not-for-us:c4')), findsNothing);
        expect(find.byKey(const Key('ask-question-btn:c4')), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets('Not for us sends a decline with no reason needed', (
      tester,
    ) async {
      final fake = FakePackageRequests()..initialOpen = [_child('c1', 'new')];
      await _pump(
        tester,
        BusinessRequestsScreen(
          businessId: 'b1',
          service: fake,
          canManageSettings: true,
          myUid: 'me',
        ),
      );
      await _tap(tester, 'ask-not-for-us:c1');
      await tester.tap(find.text('Not for us').last);
      await tester.pumpAndSettle();
      expect(fake.of('declinePackageRequest'), hasLength(1));
      expect(tester.takeException(), isNull);
    });
  });

  group('the Closed pile', () {
    testWidgets('lists what ended, with the counters', (tester) async {
      final fake = FakePackageRequests()
        ..initialOpen = []
        ..initialOutcomes = [
          _child(
            'x1',
            'declined',
            ask: const {'state': 'lost', 'count': 3, 'closedAtMs': 1},
          ),
        ]
        ..initialAskStats = AskStats(
          months: {
            askMonthKey(DateTime.now()): const AskMonth(
              asked: 3,
              priced: 2,
              won: 1,
            ),
          },
        );
      await _pump(
        tester,
        BusinessRequestsScreen(
          businessId: 'b1',
          service: fake,
          canManageSettings: true,
          myUid: 'me',
        ),
      );
      await _tap(tester, 'requests-chip-closed');
      expect(find.byKey(const Key('ask-outcome:x1')), findsOneWidget);
      expect(find.byKey(const Key('ask-stat-sent')), findsOneWidget);
      expect(find.text('Fatou Diallo'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  });

  group('My requests', () {
    testWidgets('an open ask is listed above the requests', (tester) async {
      final fake = FakePackageRequests()
        ..initialMine = []
        ..initialMyAsks = [
          AskSummary.fromMap('ask1', {
            'status': 'open',
            'token': 'ask_tok',
            'count': 3,
            'endsAtMs': _nowMs + 3600000,
            'createdAtMs': _nowMs - 1000,
            'destination': {'name': 'Guinea'},
          }),
        ];
      await _pump(
        tester,
        MyPackageRequestsScreen(
          service: fake,
          customer: const RequestCustomer(
            uid: 'u1',
            name: 'Fatou Diallo',
            phone: '+19175551234',
          ),
        ),
      );
      expect(find.byKey(const Key('my-ask:ask1')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('the estimate screen of an open ask', () {
    testWidgets('no name or number, a usual range, a higher price says why', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..grant = RequestLockGrant(
          lock: RequestLock(uid: 'me', name: 'Me', untilMs: 1 << 50),
          version: 1,
          usualRange: const AskUsualRange(lowCents: 4000, highCents: 6500),
        );
      final request = _child(
        'c3',
        'estimate_sent',
        extra: {
          'estimate': {
            'version': 1,
            'totalCents': 5000,
            'pieces': [
              {'id': 'p1', 'cents': 5000},
            ],
          },
        },
      );
      await _pump(
        tester,
        PackageEstimateScreen(
          businessId: 'b1',
          requestId: 'c3',
          initial: request,
          service: fake,
          myUid: 'me',
          nowMs: () => _nowMs,
        ),
      );
      fake.doc('c3').add(request);
      await tester.pumpAndSettle();
      expect(find.text('Fatou Diallo'), findsNothing);
      expect(find.textContaining('917'), findsNothing);
      expect(find.byKey(const Key('estimate-call-customer')), findsNothing);
      expect(find.byKey(const Key('estimate-agreed-by-phone')), findsNothing);
      // docs/BUSINESS_REQUEST_SIMPLE.md: a sent price opens the form with
      // "Change my price"; the usual range and privacy notes sit under More
      // options.
      await openChangePrice(tester);
      await openMoreOptions(tester);
      expect(find.byKey(const Key('ask-usual-range')), findsOneWidget);
      expect(find.byKey(const Key('ask-private-note')), findsOneWidget);
      // docs/REQUEST_FIXES.md §2: no reason box at or under the last price.
      expect(find.byKey(const Key('estimate-raise')), findsNothing);
      await tester.enterText(find.byKey(const Key('estimate-price:p1')), '60');
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('estimate-raise')), findsOneWidget);
      expect(find.textContaining(r'$50.00'), findsWidgets);
      await _tap(tester, 'estimate-send');
      expect(fake.of('sendPackageEstimate'), isEmpty);
      expect(
        find.text('The price is higher than the one you sent. Choose why.'),
        findsWidgets,
      );
      await _tap(tester, 'estimate-raise-reason');
      await tester.tap(find.text('I typed the wrong number').last);
      await tester.pumpAndSettle();
      await _tap(tester, 'estimate-send');
      final sent = fake.of('sendPackageEstimate').single;
      expect(sent['raise'], {'reason': 'typo'});
      expect(tester.takeException(), isNull);
    });

    testWidgets('ask about one item, refuse one item, in French too', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..grant = RequestLockGrant(
          lock: RequestLock(uid: 'me', name: 'Me', untilMs: 1 << 50),
          version: 0,
        );
      final request = _child(
        'c5',
        'new',
        ask: {
          'state': 'open',
          'count': 2,
          'questions': [
            {
              'id': 'q1',
              'text': '"Glove": What is it?',
              'textFr': '« Glove » : C’est quoi ?',
              'pieceId': 'p2',
              'asks': ['what'],
              'answer': 'Work gloves',
              'answeredAtMs': _nowMs,
            },
          ],
        },
        extra: {
          'pieces': [
            {'id': 'p1', 'kind': 'box', 'description': 'Large box'},
            {
              'id': 'p2',
              'kind': 'other',
              'description': 'Glove',
              'said': 'Work gloves',
            },
          ],
        },
      );
      await _pump(
        tester,
        PackageEstimateScreen(
          businessId: 'b1',
          requestId: 'c5',
          initial: request,
          service: fake,
          myUid: 'me',
          nowMs: () => _nowMs,
        ),
        locale: const Locale('fr'),
        width: 340,
      );
      fake.doc('c5').add(request);
      await tester.pumpAndSettle();
      // The answer shows on the item's own line, not in a list above.
      expect(find.byKey(const Key('ask-questions')), findsNothing);
      expect(find.byKey(const Key('estimate-said:p2')), findsOneWidget);
      expect(find.text('Le client dit : Work gloves'), findsOneWidget);
      expect(
        find.text('Vous avez demandé : « Glove » : C’est quoi ?'),
        findsOneWidget,
      );
      // Ask about the box: one ready question, no typing.
      await _tap(tester, 'estimate-ask-item:p1');
      await _tap(tester, 'item-question-send');
      expect(
        find.text('Choisissez une question ou écrivez-en une.'),
        findsOneWidget,
      );
      await _tap(tester, 'item-question-ask:photo');
      await _tap(tester, 'item-question-send');
      final asked = fake.of('sendPackageEstimate').single;
      expect(asked['action'], 'question');
      expect(asked['pieceId'], 'p1');
      expect(asked['asks'], ['photo']);
      // Refuse the glove; price the box; the glove goes as refused.
      await _tap(tester, 'estimate-decline-item:p2');
      expect(find.byKey(const Key('estimate-declined:p2')), findsOneWidget);
      expect(find.byKey(const Key('estimate-taken')), findsOneWidget);
      await tester.enterText(find.byKey(const Key('estimate-price:p1')), '35');
      await _tap(tester, 'estimate-send');
      final sent = fake.of('sendPackageEstimate').last;
      expect(sent['pieces'], [
        {'id': 'p1', 'cents': 3500},
        {'id': 'p2', 'declined': true},
      ]);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a pickup with no day yet is not flagged as missing one', (
      tester,
    ) async {
      // The day is asked once the customer has chosen.
      final fake = FakePackageRequests()
        ..grant = RequestLockGrant(
          lock: RequestLock(uid: 'me', name: 'Me', untilMs: 1 << 50),
          version: 1,
        );
      final request = _child(
        'c5',
        'new',
        extra: const {'handoff': 'collect', 'plannedDate': ''},
      );
      await _pump(
        tester,
        PackageEstimateScreen(
          businessId: 'b1',
          requestId: 'c5',
          initial: request,
          service: fake,
          myUid: 'me',
          nowMs: () => _nowMs,
        ),
      );
      fake.doc('c5').add(request);
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('ask-facts')), findsOneWidget);
      expect(find.text('No day given'), findsNothing);
      expect(tester.takeException(), isNull);
    });
  });

  group('an ask after the customer decided', () {
    testWidgets('a lost ask says how it ended, once', (tester) async {
      final fake = FakePackageRequests();
      final request = _child(
        'c6',
        'customer_declined',
        ask: const {'state': 'lost', 'count': 4},
      );
      await _pump(
        tester,
        PackageEstimateScreen(
          businessId: 'b1',
          requestId: 'c6',
          initial: request,
          service: fake,
          myUid: 'me',
          nowMs: () => _nowMs,
        ),
      );
      fake.doc('c6').add(request);
      await tester.pumpAndSettle();
      // docs/BUSINESS_REQUEST_SIMPLE.md §3: the closed summary's one line.
      expect(find.text('The customer chose another company'), findsOneWidget);
      expect(find.byKey(const Key('estimate-closed')), findsOneWidget);
      expect(find.byType(TextField), findsNothing);
      // The status pill would add "Customer said no" beside it.
      final facts = find.byKey(const Key('ask-facts'));
      expect(
        find.descendant(of: facts, matching: find.text('Customer said no')),
        findsNothing,
      );
      expect(find.text('Fatou Diallo'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('the history line of a chosen ask reads in words', (
      tester,
    ) async {
      // Regression: the line read "Updated" (and "chosen" on the website).
      for (final (locale, words) in const [
        (Locale('en'), 'The customer chose you'),
        (Locale('fr'), 'Le client vous a choisi'),
      ]) {
        late String text;
        await _pump(
          tester,
          Builder(
            builder: (context) {
              text = requestHistoryText(
                AppLocalizations.of(context)!,
                RequestHistoryEntry.fromMap(const {
                  'action': 'chosen',
                  'atMs': 1,
                  'byName': 'Fatou Diallo',
                }),
              );
              return const SizedBox.shrink();
            },
          ),
          locale: locale,
        );
        expect(text, words);
      }
    });
  });
}
