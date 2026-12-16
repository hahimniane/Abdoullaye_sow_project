import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_ask_screen.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart'
    show PickedRequestPhoto;
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/theme/app_theme.dart';

import 'fixtures/fake_package_requests.dart';

/// "Send now, add the photo later" on a request sent to several businesses:
/// the customer must be able to add that photo from the app. The sent screen
/// and the prices page both carry one button; the photo goes once, by the
/// ask's own link, to every business asked. In English and in French.

final _server = DateTime.utc(2026, 11, 2, 16);
int get _nowMs => _server.millisecondsSinceEpoch;

/// A real 1x1 PNG, so the sniffing accepts it.
final Uint8List _png = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
);

PackageAsk _ask({required bool photoAskOpen}) => PackageAsk.fromMap({
  'id': 'ask1',
  'token': 'ask_tok',
  'status': 'open',
  'destination': {'id': 'guinea', 'name': 'Guinea'},
  'handoff': 'bring_in',
  'pieces': [
    {'id': 'p1', 'kind': 'other', 'description': 'TV'},
  ],
  'count': 2,
  'now': _nowMs,
  'endsAt': _nowMs + 6 * 3600 * 1000,
  'answerBy': _nowMs + 3600 * 1000,
  'canChoose': true,
  'canCancel': true,
  'photoAskOpen': photoAskOpen,
  'offers': [
    {
      'requestId': 'r-a',
      'businessId': 'a',
      'businessName': 'Business a',
      'state': 'waiting',
      'version': 1,
    },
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
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Widget _sent(
  FakePackageRequests fake, {
  bool photoLater = true,
  Future<PickedRequestPhoto?> Function(dynamic)? picker,
}) => PackageAskSentScreen(
  submitted: const AskSubmitted(askId: 'ask1', token: 'ask_tok', count: 2),
  asked: const [
    AskSentBusiness(businessId: 'a', name: 'Business a'),
    AskSentBusiness(businessId: 'b', name: 'Business b'),
  ],
  service: fake,
  clock: () => _server,
  photoLater: photoLater,
  photoPicker: picker ?? (_) async => PickedRequestPhoto(_png),
);

void main() {
  test('the ask page reads whether a photo is still wanted', () {
    expect(_ask(photoAskOpen: true).photoAskOpen, isTrue);
    expect(_ask(photoAskOpen: false).photoAskOpen, isFalse);
    // An older server says nothing: no button.
    expect(PackageAsk.fromMap({'id': 'x', 'token': 't'}).photoAskOpen, isFalse);
  });

  group('the sent screen', () {
    testWidgets('photo later: one button sends the photo by the ask link', (
      tester,
    ) async {
      final fake = FakePackageRequests();
      await _pump(tester, _sent(fake));
      expect(find.text('Add the photo when you have it'), findsOneWidget);
      expect(
        find.text('Add it here: it reaches every business you asked.'),
        findsOneWidget,
      );
      await _tap(tester, 'ask-photo-later-add');
      await tester.tap(find.text('Take a photo'));
      await tester.pumpAndSettle();
      expect(fake.of('addPackageRequestPhotoByToken').single, {
        'askToken': 'ask_tok',
        'bytes': _png.length,
      });
      expect(
        find.text('Photo sent to every business you asked.'),
        findsOneWidget,
      );
      // Sent once: no second button.
      expect(find.byKey(const Key('ask-photo-later-add')), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('no "photo later": no card', (tester) async {
      await _pump(tester, _sent(FakePackageRequests(), photoLater: false));
      expect(find.byKey(const Key('ask-photo-later')), findsNothing);
    });

    testWidgets('a refusal is shown and the button stays for another try', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..refuse['addPackageRequestPhotoByToken'] = FakePackageRequests.failure(
          'unavailable',
        );
      await _pump(tester, _sent(fake));
      await _tap(tester, 'ask-photo-later-add');
      await tester.tap(find.text('Choose from photos'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('ask-photo-later-error')), findsOneWidget);
      expect(find.byKey(const Key('ask-photo-later-add')), findsOneWidget);
      expect(find.byKey(const Key('ask-photo-later-sent')), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a file that is not a photo is refused before any call', (
      tester,
    ) async {
      final fake = FakePackageRequests();
      await _pump(
        tester,
        _sent(
          fake,
          picker: (_) async =>
              PickedRequestPhoto(Uint8List.fromList([1, 2, 3, 4])),
        ),
      );
      await _tap(tester, 'ask-photo-later-add');
      await tester.tap(find.text('Take a photo'));
      await tester.pumpAndSettle();
      expect(fake.of('addPackageRequestPhotoByToken'), isEmpty);
      expect(find.byKey(const Key('ask-photo-later-error')), findsOneWidget);
    });

    testWidgets('closing the camera without a photo changes nothing', (
      tester,
    ) async {
      final fake = FakePackageRequests();
      await _pump(tester, _sent(fake, picker: (_) async => null));
      await _tap(tester, 'ask-photo-later-add');
      await tester.tap(find.text('Take a photo'));
      await tester.pumpAndSettle();
      expect(fake.of('addPackageRequestPhotoByToken'), isEmpty);
      expect(find.byKey(const Key('ask-photo-later-add')), findsOneWidget);
      expect(find.byKey(const Key('ask-photo-later-error')), findsNothing);
    });

    testWidgets('French on a narrow phone, no overflow', (tester) async {
      final fake = FakePackageRequests();
      await _pump(tester, _sent(fake), locale: const Locale('fr'), width: 320);
      expect(find.text('Ajoutez la photo quand vous l’avez'), findsOneWidget);
      expect(
        find.text(
          'Ajoutez-la ici : elle arrive chez toutes les entreprises que vous avez sollicitées.',
        ),
        findsOneWidget,
      );
      await _tap(tester, 'ask-photo-later-add');
      await tester.tap(find.text('Prendre une photo'));
      await tester.pumpAndSettle();
      expect(
        find.text('Photo envoyée à toutes les entreprises sollicitées.'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    });
  });

  group('the prices page', () {
    Widget page(FakePackageRequests fake) => PackageAskScreen(
      token: 'ask_tok',
      service: fake,
      clock: () => _server,
      photoPicker: (_) async => PickedRequestPhoto(_png),
    );

    testWidgets('a photo still wanted: the button is on the page', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..askPages.addAll([
          _ask(photoAskOpen: true),
          _ask(photoAskOpen: false),
        ]);
      await _pump(tester, page(fake));
      expect(find.byKey(const Key('ask-photo-later-add')), findsOneWidget);
      await _tap(tester, 'ask-photo-later-add');
      await tester.tap(find.text('Take a photo'));
      await tester.pumpAndSettle();
      expect(fake.of('addPackageRequestPhotoByToken').single, {
        'askToken': 'ask_tok',
        'bytes': _png.length,
      });
      // The page read the ask again (no photo wanted any more) and the
      // "sent" line is still there.
      expect(
        find.text('Photo sent to every business you asked.'),
        findsOneWidget,
      );
      expect(find.byKey(const Key('ask-photo-later-add')), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('no photo wanted: no card', (tester) async {
      final fake = FakePackageRequests()
        ..askByToken = _ask(photoAskOpen: false);
      await _pump(tester, page(fake));
      expect(find.byKey(const Key('ask-photo-later')), findsNothing);
      expect(find.byKey(const Key('ask-offer:r-a')), findsOneWidget);
    });
  });
}
