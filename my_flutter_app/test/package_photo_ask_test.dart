import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:image_picker/image_picker.dart' show ImageSource;
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/my_package_requests_screen.dart';
import 'package:my_flutter_app/screens/package_estimate_screen.dart';
import 'package:my_flutter_app/screens/package_request_detail_screen.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/notification_routing.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';

/// "Ask for a photo": the pure helpers, the notification route, the
/// customer's block (asked / not asked / done / upload errors), the list
/// chip, and the staff action (asked, too soon, WhatsApp not sent).

// Thursday, Oct 22, 2026, noon in New York.
final _nowMs = DateTime.utc(2026, 10, 22, 16).millisecondsSinceEpoch;

/// A real 1x1 PNG, so the sniffing and the preview both accept it.
final Uint8List _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

PackageRequest _req(
  String status, {
  Map<String, dynamic>? photoAsk,
  List<Map<String, dynamic>>? pieces,
}) => PackageRequest.fromMap('r1', {
  'businessId': 'b1',
  'businessName': 'Conakry Express',
  'code': 'R-K7M4P',
  'token': 'tok_abcdefghijklmnopqrstuvwxyz0123456789ABCDE',
  'handoff': 'bring_in',
  'location': {'id': 'loc1', 'label': 'Bronx shop', 'address': '1 Main St'},
  'plannedDate': '2026-10-24',
  'sender': {'name': 'Fatou Diallo', 'phoneE164': '+19175551234', 'uid': 'u1'},
  'receiver': {'name': 'Mariama Bah', 'phoneE164': '+224621234567'},
  'destinationCountryId': 'guinea',
  'destinationCountryName': 'Guinea',
  'pieces':
      pieces ??
      [
        {'id': 'p1', 'kind': 'other', 'description': 'Flat-screen TV'},
        {
          'id': 'p2',
          'kind': 'other',
          'description': 'Sewing machine',
          'photoPaths': ['packageRequestPhotos/b1/u1/a.jpg'],
        },
      ],
  'status': status,
  'createdAt': DateTime.fromMillisecondsSinceEpoch(_nowMs - 3600000),
  'photoAsk': ?photoAsk,
});

Map<String, dynamic> _ask({
  List<String> pieceIds = const ['p1'],
  String note = 'Show me the back of it.',
  int? doneAtMs,
}) => {
  'askedAtMs': _nowMs - 600000,
  'askedByName': 'Aissatou',
  'note': note,
  'pieceIds': pieceIds,
  'doneAtMs': doneAtMs,
};

Future<void> _pump(
  WidgetTester tester,
  Widget child, {
  Locale locale = const Locale('en'),
  double width = 430,
}) async {
  tester.view.physicalSize = Size(width, 2400);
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
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  group('the helpers', () {
    test('reads both shapes of photoAsk', () {
      final doc = RequestPhotoAsk.fromMap(_ask(doneAtMs: 5))!;
      expect(doc.askedAtMs, _nowMs - 600000);
      expect(doc.askedByName, 'Aissatou');
      expect(doc.pieceIds, ['p1']);
      expect(doc.done, isTrue);
      final view = RequestPhotoAsk.fromMap({
        'askedAt': _nowMs,
        'note': 'n',
        'pieceIds': ['p1', 'p1', 'p2'],
        'done': false,
      })!;
      expect(view.askedAtMs, _nowMs);
      expect(view.pieceIds, ['p1', 'p2']);
      expect(view.done, isFalse);
      expect(RequestPhotoAsk.fromMap(null), isNull);
      expect(RequestPhotoAsk.fromMap('x'), isNull);
    });

    test('pieces needing a photo are asked ones with none', () {
      final request = _req('new', photoAsk: _ask(pieceIds: ['p1', 'p2']));
      expect([for (final p in piecesNeedingPhoto(request)) p.id], ['p1']);
      expect(
        [for (final p in piecesAskedForPhoto(request)) p.id],
        ['p1', 'p2'],
      );
      expect(piecesNeedingPhoto(_req('new')), isEmpty);
    });

    test('waiting for a photo: asked, not done, new or estimate sent', () {
      expect(isWaitingForPhoto(_req('new', photoAsk: _ask())), isTrue);
      expect(
        isWaitingForPhoto(_req('estimate_sent', photoAsk: _ask())),
        isTrue,
      );
      expect(isWaitingForPhoto(_req('confirmed', photoAsk: _ask())), isFalse);
      expect(isWaitingForPhoto(_req('declined', photoAsk: _ask())), isFalse);
      expect(
        isWaitingForPhoto(_req('new', photoAsk: _ask(doneAtMs: 9))),
        isFalse,
      );
      expect(isWaitingForPhoto(_req('new')), isFalse);
    });

    test('a piece takes at most 5 photos', () {
      final five = _req(
        'new',
        photoAsk: _ask(),
        pieces: [
          {
            'id': 'p1',
            'kind': 'other',
            'photoPaths': [for (var i = 0; i < 5; i++) 'a/$i.jpg'],
          },
        ],
      );
      expect(canAddPhotoTo(five, five.pieces.single), isFalse);
      final one = _req('new', photoAsk: _ask());
      expect(canAddPhotoTo(one, one.pieces.first), isTrue);
      expect(canAddPhotoTo(one, one.pieces.last), isFalse, reason: 'not asked');
    });

    test('staff can ask on a new request with a piece without a photo', () {
      expect(canAskForPhoto(_req('new')), isTrue);
      expect(canAskForPhoto(_req('estimate_sent')), isFalse);
      final all = _req(
        'new',
        pieces: [
          {
            'id': 'p1',
            'kind': 'other',
            'photoPaths': ['a.jpg'],
          },
        ],
      );
      expect(canAskForPhoto(all), isFalse);
    });

    test('ask again waits for retryAtMs', () {
      expect(photoAskTooSoon(_nowMs + 1, _nowMs), isTrue);
      expect(photoAskTooSoon(_nowMs, _nowMs), isFalse);
      expect(photoAskTooSoon(0, _nowMs), isFalse);
    });

    test('answers and refusals', () {
      final asked = RequestPhotoAsked.fromResponse({
        'success': true,
        'whatsapp': 'not_sent',
        'reason': 'no_whatsapp',
        'pieceIds': ['p1'],
        'askedAtMs': 5,
        'retryAtMs': 9,
      });
      expect(asked.whatsappSent, isFalse);
      expect(asked.retryAtMs, 9);
      final added = RequestPhotoAdded.fromResponse({
        'success': true,
        'pieceId': 'p1',
        'done': true,
        'photoCount': 2,
      }, 'zz');
      expect(added.done, isTrue);
      expect(added.photoCount, 2);
      final refusal = parseRequestRefusal('failed-precondition', {
        'code': 'photo_ask_too_soon',
        'retryAtMs': 123,
      });
      expect(refusal.has('photo_ask_too_soon'), isTrue);
      expect(refusal.retryAtMs, 123);
      // Only the message names it.
      expect(
        parseRequestRefusal(
          'invalid-argument',
          null,
          message: 'photo_limit',
        ).has('photo_limit'),
        isTrue,
      );
      // An ordinary English message is not a reason.
      expect(
        parseRequestRefusal(
          'internal',
          null,
          message: 'Something broke',
        ).reasons,
        isEmpty,
      );
    });
  });

  group('the notification', () {
    test('a photo ask opens the request with the photo block in focus', () {
      for (final audience in NotificationAudience.values) {
        final route = routeForNotificationData({
          'type': 'package_photo_ask',
          'requestId': 'r1',
          'businessId': 'b1',
        }, audience: audience);
        expect(route!.name, '/package-request-detail');
        final args = route.arguments as PackageRequestDetailArguments;
        expect(args.requestId, 'r1');
        expect(args.focusPhoto, isTrue);
      }
    });

    test('without a request id the tap is ignored', () {
      expect(routeForNotificationData({'type': 'package_photo_ask'}), isNull);
    });

    test('a tap waits for the app, then opens (cold start, background)', () {
      final data = {'type': 'package_photo_ask', 'requestId': 'r1'};
      final early = decideNotificationTap(
        data,
        appReady: false,
        audience: NotificationAudience.customer,
      );
      expect(early.action, NotificationTapAction.wait);
      final ready = decideNotificationTap(
        data,
        appReady: true,
        audience: NotificationAudience.customer,
      );
      expect(ready.action, NotificationTapAction.open);
      expect(ready.route!.name, '/package-request-detail');
    });
  });

  group('the customer\'s request', () {
    Future<FakePackageRequests> open(
      WidgetTester tester,
      PackageRequest request, {
      FakePackageRequests? service,
      Locale locale = const Locale('en'),
      double width = 430,
      bool focus = false,
      Future<PickedRequestPhoto?> Function(ImageSource)? picker,
    }) async {
      final fake = service ?? FakePackageRequests();
      fake.initialDocs['r1'] = request;
      await _pump(
        tester,
        PackageRequestDetailScreen(
          requestId: 'r1',
          service: fake,
          focusPhoto: focus,
          photoPicker: picker ?? (_) async => PickedRequestPhoto(_png),
        ),
        locale: locale,
        width: width,
      );
      return fake;
    }

    Future<void> addPhoto(WidgetTester tester, String pieceId) async {
      await _tap(tester, 'photo-ask-add:$pieceId');
      await tester.tap(find.text('Take a photo'));
      await tester.pumpAndSettle();
    }

    testWidgets('asked: the block is at the top with the note and one button', (
      tester,
    ) async {
      await open(tester, _req('new', photoAsk: _ask()));
      expect(find.text('Conakry Express asked for a photo'), findsOneWidget);
      expect(find.text('Show me the back of it.'), findsOneWidget);
      expect(find.byKey(const Key('photo-ask-piece:p1')), findsOneWidget);
      expect(find.text('Add a photo'), findsOneWidget);
      // The block comes before everything else on the page.
      final blockTop = tester.getTopLeft(
        find.byKey(const Key('photo-ask-block')),
      );
      final cardTop = tester.getTopLeft(
        find.text('What are you sending?').first,
      );
      expect(blockTop.dy, lessThan(cardTop.dy));
    });

    testWidgets('opened from the notification it is drawn to be seen', (
      tester,
    ) async {
      await open(tester, _req('new', photoAsk: _ask()), focus: true);
      expect(find.byKey(const Key('photo-ask-block')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('not asked: no block', (tester) async {
      await open(tester, _req('new'));
      expect(find.byKey(const Key('photo-ask-block')), findsNothing);
      expect(find.byKey(const Key('photo-ask-done')), findsNothing);
    });

    testWidgets('done: one quiet line, no block', (tester) async {
      await open(tester, _req('new', photoAsk: _ask(doneAtMs: _nowMs)));
      expect(find.byKey(const Key('photo-ask-block')), findsNothing);
      expect(
        find.text('Photo sent. Conakry Express will send your price.'),
        findsOneWidget,
      );
    });

    testWidgets('camera, send, thumbnail and the sent line', (tester) async {
      final fake = await open(tester, _req('new', photoAsk: _ask()));
      await addPhoto(tester, 'p1');
      final call = fake.of('addPackageRequestPhoto').single;
      expect(call['requestId'], 'r1');
      expect(call['pieceId'], 'p1');
      expect(call['bytes'], _png.length);
      expect(find.byKey(const Key('photo-ask-sent:p1:0')), findsOneWidget);
      expect(
        find.text('Sent. The business will send your price.'),
        findsOneWidget,
      );
      // Another photo may follow (up to 5), as a quieter button.
      expect(find.text('Add another photo'), findsOneWidget);
    });

    testWidgets('the last photo collapses the block to the quiet line', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..photoAdded = const RequestPhotoAdded(
          pieceId: 'p1',
          done: true,
          photoCount: 1,
        );
      await open(tester, _req('new', photoAsk: _ask()), service: fake);
      await addPhoto(tester, 'p1');
      expect(find.byKey(const Key('photo-ask-block')), findsNothing);
      expect(
        find.text('Photo sent. Conakry Express will send your price.'),
        findsOneWidget,
      );
      // What was sent stays in view under the line.
      expect(find.byKey(const Key('photo-ask-done-thumb:0')), findsOneWidget);
    });

    // 2026-12-16, the first real ask: opened from the WhatsApp button on a
    // signed-out phone, the photo went through the call that needs an
    // account and was refused ("This app couldn't be verified").
    testWidgets('opened from the link, the photo goes with the link code', (
      tester,
    ) async {
      const token = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
      final fake = FakePackageRequests()
        ..byToken = _req('new', photoAsk: _ask());
      await _pump(
        tester,
        PackageRequestDetailScreen(
          token: token,
          service: fake,
          photoPicker: (_) async => PickedRequestPhoto(_png),
        ),
      );
      await addPhoto(tester, 'p1');
      expect(fake.of('addPackageRequestPhoto'), isEmpty);
      final call = fake.of('addPackageRequestPhotoByToken').single;
      expect(call['token'], token);
      expect(call['pieceId'], 'p1');
      expect(call.containsKey('requestId'), isFalse);
      expect(find.byKey(const Key('photo-ask-sent:p1:0')), findsOneWidget);
    });

    testWidgets('says once when the final price is set', (tester) async {
      final fake = FakePackageRequests()..byToken = _req('new');
      await _pump(
        tester,
        PackageRequestDetailScreen(
          token: 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG',
          service: fake,
        ),
      );
      final note = tester.widget<Text>(
        find.byKey(const Key('request-pay-note')),
      );
      expect(
        note.data,
        'Nothing to pay now. You pay the business when you hand over your '
        'items; the final price is set when they are weighed.',
      );
      expect(
        find.textContaining('set when the business sees your pieces'),
        findsNothing,
      );
    });

    testWidgets('shows progress while it goes up, never a stuck spinner', (
      tester,
    ) async {
      final fake = FakePackageRequests();
      final gate = Completer<void>();
      fake.hold['addPackageRequestPhoto'] = gate;
      await open(tester, _req('new', photoAsk: _ask()), service: fake);
      await _tap(tester, 'photo-ask-add:p1');
      await tester.tap(find.text('Take a photo'));
      await tester.pump(const Duration(milliseconds: 300));
      expect(find.byKey(const Key('photo-ask-progress')), findsOneWidget);
      expect(find.text('Sending your photo…'), findsWidgets);
      gate.complete();
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('photo-ask-progress')), findsNothing);
    });

    testWidgets('a failed upload says why and Try again sends the same photo', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..refuse['addPackageRequestPhoto'] = FakePackageRequests.failure(
          'unavailable',
        );
      await open(tester, _req('new', photoAsk: _ask()), service: fake);
      await addPhoto(tester, 'p1');
      expect(find.byKey(const Key('photo-ask-error:p1')), findsOneWidget);
      expect(find.byKey(const Key('photo-ask-progress')), findsNothing);
      fake.refuse.clear();
      await _tap(tester, 'photo-ask-retry:p1');
      expect(fake.of('addPackageRequestPhoto'), hasLength(2));
      expect(find.byKey(const Key('photo-ask-error:p1')), findsNothing);
      expect(find.byKey(const Key('photo-ask-sent:p1:0')), findsOneWidget);
    });

    const cases = {
      'photo_bytes_invalid': 'That photo could not be read. Try another one.',
      'photo_not_asked': 'The business is not asking for a photo of this item.',
      'photo_limit': 'You already sent 5 photos for this item.',
      'request_closed': 'This request is closed.',
    };
    for (final entry in cases.entries) {
      testWidgets('refusal ${entry.key} has friendly words', (tester) async {
        final fake = FakePackageRequests()
          ..refuse['addPackageRequestPhoto'] = FakePackageRequests.failure(
            'failed-precondition',
            {'code': entry.key},
          );
        await open(tester, _req('new', photoAsk: _ask()), service: fake);
        await addPhoto(tester, 'p1');
        expect(
          tester.widget<Text>(find.byKey(const Key('photo-ask-error:p1'))).data,
          entry.value,
        );
        // A photo that can never be accepted offers no retry.
        expect(find.byKey(const Key('photo-ask-retry:p1')), findsNothing);
      });
    }

    testWidgets('an unknown error reads as the generic one', (tester) async {
      final fake = FakePackageRequests()
        ..refuse['addPackageRequestPhoto'] = FakePackageRequests.failure(
          'internal',
        );
      await open(tester, _req('new', photoAsk: _ask()), service: fake);
      await addPhoto(tester, 'p1');
      expect(find.byKey(const Key('photo-ask-error:p1')), findsOneWidget);
      expect(find.byKey(const Key('photo-ask-retry:p1')), findsOneWidget);
    });

    testWidgets('a photo that is not an image is refused before it goes', (
      tester,
    ) async {
      final fake = await open(
        tester,
        _req('new', photoAsk: _ask()),
        picker: (_) async => PickedRequestPhoto(Uint8List.fromList([1, 2, 3])),
      );
      await addPhoto(tester, 'p1');
      expect(fake.of('addPackageRequestPhoto'), isEmpty);
      expect(
        find.text('Only photos can be added (JPEG, PNG or WebP).'),
        findsOneWidget,
      );
    });

    testWidgets('cancelling the camera sends nothing', (tester) async {
      final fake = await open(
        tester,
        _req('new', photoAsk: _ask()),
        picker: (_) async => null,
      );
      await addPhoto(tester, 'p1');
      expect(fake.of('addPackageRequestPhoto'), isEmpty);
      expect(find.byKey(const Key('photo-ask-progress')), findsNothing);
    });

    testWidgets('reads in French on a narrow phone', (tester) async {
      await open(
        tester,
        _req('new', photoAsk: _ask()),
        locale: const Locale('fr'),
        width: 320,
      );
      expect(
        find.text('Conakry Express vous demande une photo'),
        findsOneWidget,
      );
      expect(find.text('Ajouter une photo'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  });

  group('the list', () {
    testWidgets('a "Photo needed" chip only on a request waiting for one', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..initialMine = [
          PackageRequest.fromMap('w', {
            'businessName': 'Conakry Express',
            'status': 'new',
            'photoAsk': _ask(),
            'pieces': [
              {'id': 'p1', 'kind': 'other'},
            ],
          }),
          PackageRequest.fromMap('d', {
            'businessName': 'Baobab Cargo',
            'status': 'new',
            'photoAsk': _ask(doneAtMs: 5),
            'pieces': [
              {'id': 'p1', 'kind': 'other'},
            ],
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
      expect(find.text('Photo needed'), findsOneWidget);
      expect(
        find.byKey(const Key('request-card-photo-needed')),
        findsOneWidget,
      );
    });
  });

  group('the business asks', () {
    Future<FakePackageRequests> open(
      WidgetTester tester,
      PackageRequest request, {
      FakePackageRequests? service,
      Locale locale = const Locale('en'),
      int? now,
    }) async {
      final fake = service ?? FakePackageRequests();
      fake.initialDocs[request.id] = request;
      await _pump(
        tester,
        PackageEstimateScreen(
          businessId: 'b1',
          requestId: request.id,
          service: fake,
          myUid: 'me',
          nowMs: () => now ?? _nowMs,
          onCall: (_) async {},
        ),
        locale: locale,
      );
      return fake;
    }

    Future<void> ask(WidgetTester tester, {String note = ''}) async {
      await _tap(tester, 'photo-ask-button');
      if (note.isNotEmpty) {
        await tester.enterText(find.byKey(const Key('request-reason')), note);
      }
      await tester.tap(find.byKey(const Key('request-reason-confirm')));
      await tester.pumpAndSettle();
    }

    testWidgets('asks with a note; says when and that WhatsApp went out', (
      tester,
    ) async {
      final fake = await open(tester, _req('new'));
      await ask(tester, note: 'Show me the back.');
      final call = fake.of('askPackageRequestPhoto').single;
      expect(call, {
        'businessId': 'b1',
        'requestId': 'r1',
        'note': 'Show me the back.',
      });
      expect(find.byKey(const Key('photo-ask-whatsapp-sent')), findsOneWidget);
      // Asking again is closed until the server says it opens.
      final button = tester.widget<OutlinedButton>(
        find.byKey(const Key('photo-ask-button')),
      );
      expect(button.onPressed, isNotNull, reason: 'the doc has not moved yet');
    });

    testWidgets('the document shows Waiting for photo and when it was asked', (
      tester,
    ) async {
      await open(
        tester,
        _req('new', photoAsk: {..._ask(), 'retryAtMs': _nowMs + 3600000}),
      );
      expect(find.text('Waiting for photo'), findsOneWidget);
      expect(find.byKey(const Key('photo-ask-asked-at')), findsOneWidget);
      expect(find.textContaining('Asked '), findsOneWidget);
      final button = tester.widget<OutlinedButton>(
        find.byKey(const Key('photo-ask-button')),
      );
      expect(button.onPressed, isNull);
      expect(find.byKey(const Key('photo-ask-retry-at')), findsOneWidget);
      expect(find.text('Ask again'), findsOneWidget);
    });

    testWidgets('too soon: the refusal closes the button until retryAtMs', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..refuse['askPackageRequestPhoto'] = FakePackageRequests.failure(
          'failed-precondition',
          {'code': 'photo_ask_too_soon', 'retryAtMs': _nowMs + 1800000},
        );
      await open(tester, _req('new'), service: fake);
      await ask(tester);
      expect(find.text('It is too soon to ask again.'), findsOneWidget);
      final button = tester.widget<OutlinedButton>(
        find.byKey(const Key('photo-ask-button')),
      );
      expect(button.onPressed, isNull);
      expect(find.byKey(const Key('photo-ask-retry-at')), findsOneWidget);
    });

    testWidgets('WhatsApp not sent is said plainly', (tester) async {
      final fake = FakePackageRequests()
        ..photoAsked = const RequestPhotoAsked(
          whatsappSent: false,
          reason: 'not_reachable',
          pieceIds: ['p1'],
          askedAtMs: 1,
          retryAtMs: 0,
        );
      await open(tester, _req('new'), service: fake);
      await ask(tester);
      expect(
        find.byKey(const Key('photo-ask-whatsapp-not-sent')),
        findsOneWidget,
      );
      expect(find.textContaining('WhatsApp did not go through'), findsWidgets);
      // The estimate can still be priced and sent.
      expect(find.byKey(const Key('estimate-send')), findsOneWidget);
    });

    testWidgets(
      'no button once every piece has a photo or the request moved on',
      (tester) async {
        await open(tester, _req('estimate_sent'));
        expect(find.byKey(const Key('photo-ask-staff')), findsNothing);
      },
    );

    testWidgets('a note is cut at 200 characters', (tester) async {
      final fake = await open(tester, _req('new'));
      await _tap(tester, 'photo-ask-button');
      await tester.enterText(
        find.byKey(const Key('request-reason')),
        'x' * 150,
      );
      // The field caps at 200; a paste of more is cut by the field itself.
      await tester.enterText(
        find.byKey(const Key('request-reason')),
        'y' * 260,
      );
      await tester.tap(find.byKey(const Key('request-reason-confirm')));
      await tester.pumpAndSettle();
      // The field cuts at 200, so the server never sees a longer note.
      final note = fake.of('askPackageRequestPhoto').single['note'] as String;
      expect(note.length, 200);
    });

    testWidgets('French on a narrow phone', (tester) async {
      await open(tester, _req('new'), locale: const Locale('fr'));
      expect(find.text('Demander une photo'), findsWidgets);
      expect(tester.takeException(), isNull);
    });
  });
}
