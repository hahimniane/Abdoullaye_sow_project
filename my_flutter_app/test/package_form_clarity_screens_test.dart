import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/package_form_clarity.dart';
import 'package:my_flutter_app/services/package_request_draft.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_form_clarity_widgets.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

Map<String, Object?> _option(String id, String name) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': 20000,
  'area': {'city': 'Bronx', 'state': 'NY'},
  'bringIn': {
    'available': true,
    'locations': [
      {
        'id': 'loc1',
        'label': 'Bronx shop',
        'address': '1 Main St, Bronx',
        'hours': RequestWeekHours.standard().toMap(),
      },
    ],
  },
  'collect': {'available': false},
  'routes': {'sea': null, 'air': null},
};

Widget _app(Widget child, {Locale locale = const Locale('en')}) => MaterialApp(
  theme: AppTheme.light,
  locale: locale,
  supportedLocales: AppLocalizations.supportedLocales,
  localizationsDelegates: AppLocalizations.localizationsDelegates,
  home: Scaffold(body: child),
);

class _Memory implements RequestDraftStorage {
  final data = <String, String>{};
  @override
  Future<String?> read(String key) async => data[key];
  @override
  Future<void> write(String key, String value) async => data[key] = value;
  @override
  Future<void> remove(String key) async => data.remove(key);
}

Future<void> _form(
  WidgetTester tester,
  FakePackageRequests fake, {
  RequestDraftStore? store,
  Locale locale = const Locale('en'),
}) async {
  tester.view.physicalSize = const Size(430, 3200);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: PackageRequestFormScreen(
        service: fake,
        customer: _customer,
        clock: () => DateTime.utc(2026, 10, 22, 16),
        photoPicker: (_) async => null,
        addressSuggestions: (_) async => const [],
        draftStore: store ?? RequestDraftStore(storage: _Memory()),
      ),
    ),
  );
  await tester.pumpAndSettle();
  // Sea or Air is always asked (docs/SHIP_MODE_CHOICE.md): one tap.
  final sea = find.byKey(const Key('request-mode:sea'));
  if (sea.evaluate().isNotEmpty) {
    await tester.tap(sea);
    await tester.pumpAndSettle();
  }
}

/// The day (Oct [day], 2026) and a window on the day screen.
Future<void> _pickDayAndWindow(WidgetTester tester, String day) async {
  await _tap(tester, 'request-planned-day');
  await tester.tap(find.text(day));
  await tester.pumpAndSettle();
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();
  await _tap(tester, 'request-window:10:00-12:00');
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await reachRequestPart(tester, finder);
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      finder,
      300,
      scrollable: find.byType(Scrollable).first,
    );
  }
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  group('"Add a photo first?" sheet', () {
    for (final entry in {
      'photo-reminder-add': PhotoReminderChoice.addPhoto,
      'photo-reminder-without': PhotoReminderChoice.sendWithout,
      'photo-reminder-later': PhotoReminderChoice.sendLater,
    }.entries) {
      testWidgets('${entry.key} answers ${entry.value.name}', (tester) async {
        PhotoReminderChoice? got;
        await tester.pumpWidget(
          _app(
            Builder(
              builder: (context) => TextButton(
                onPressed: () async =>
                    got = await showPhotoReminderSheet(context),
                child: const Text('open'),
              ),
            ),
          ),
        );
        await tester.tap(find.text('open'));
        await tester.pumpAndSettle();
        expect(find.text('Add a photo first?'), findsOneWidget);
        expect(
          find.text('A photo lets the business send your price right away.'),
          findsOneWidget,
        );
        expect(find.text('Send without a photo'), findsOneWidget);
        expect(find.text('Send now, add the photo later'), findsOneWidget);
        await tester.tap(find.byKey(Key(entry.key)));
        await tester.pumpAndSettle();
        expect(got, entry.value);
      });
    }

    testWidgets('in French', (tester) async {
      await tester.pumpWidget(
        _app(
          Builder(
            builder: (context) => TextButton(
              onPressed: () => showPhotoReminderSheet(context),
              child: const Text('open'),
            ),
          ),
          locale: const Locale('fr'),
        ),
      );
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.text('Ajouter une photo d’abord ?'), findsOneWidget);
      expect(
        find.text('Envoyer maintenant, ajouter la photo plus tard'),
        findsOneWidget,
      );
    });
  });

  testWidgets('the progress bar says Step N of M, in both languages', (
    tester,
  ) async {
    await tester.pumpWidget(
      _app(const RequestProgressBar(progress: RequestProgress(2, 6))),
    );
    expect(find.text('Step 2 of 6'), findsOneWidget);
    await tester.pumpWidget(
      _app(
        const RequestProgressBar(progress: RequestProgress(2, 5)),
        locale: const Locale('fr'),
      ),
    );
    expect(find.text('Étape 2 sur 5'), findsOneWidget);
  });

  testWidgets('the draft banner offers Continue and Start over', (
    tester,
  ) async {
    var cont = 0, over = 0;
    await tester.pumpWidget(
      _app(
        RequestDraftBanner(
          hadPhotos: true,
          onContinue: () => cont++,
          onStartOver: () => over++,
        ),
      ),
    );
    expect(find.text('Continue where you left off?'), findsOneWidget);
    expect(find.textContaining('Add them again'), findsOneWidget);
    await tester.tap(find.byKey(const Key('request-draft-continue')));
    await tester.tap(find.byKey(const Key('request-draft-start-over')));
    expect((cont, over), (1, 1));
  });

  group('the form', () {
    testWidgets('one business: preselected, named, no number, trust line', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..options = RequestOptions.fromResponse({
          'options': [_option('b1', 'Dala Shipping')],
        });
      await _form(tester, fake);
      expect(find.textContaining(RegExp(r'^Step \d of \d$')), findsOneWidget);
      await _tap(tester, 'request-barrels:plus');
      await _tap(tester, 'request-bring-in');
      // Preselected: Continue is possible at once, the check is filled.
      final check = tester.widget<Icon>(
        find.byKey(const Key('request-check:b1')),
      );
      expect(check.icon, Icons.check_circle);
      expect(
        find.text('Dala Shipping is accepting requests for Guinea right now.'),
        findsOneWidget,
      );
      expect(find.text('Bronx, NY'), findsOneWidget);
      expect(find.textContaining(RegExp(r'\d+ businesses')), findsNothing);
      // Who gets it, its own screen (1.0.52), then the day, then the names.
      expect(find.text('Step 4 of 6'), findsOneWidget);
      await tapRequestNext(tester);
      expect(find.text('Step 5 of 6'), findsOneWidget);
      await _pickDayAndWindow(tester, '24');
      await tapRequestNext(tester);
      expect(find.text('Step 6 of 6'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.byKey(const Key('request-send')),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.byKey(const Key('request-trust-line')), findsOneWidget);
      expect(
        find.text(
          'Only the business you chose sees your number. It answers here in the app.',
        ),
        findsOneWidget,
      );
      expect(find.byKey(const Key('request-payment-note')), findsOneWidget);
    });

    testWidgets('a box with no photo or price asks before sending', (
      tester,
    ) async {
      final fake = FakePackageRequests()
        ..options = RequestOptions.fromResponse({
          'options': [_option('b1', 'Dala Shipping')],
        });
      await _form(tester, fake);
      await _tap(tester, 'request-add-else');
      await tester.enterText(
        find.byKey(const Key('request-else-description:0')),
        'A big TV',
      );
      await _tap(tester, 'request-bring-in');
      // Day and window, then people.
      await _pickDayAndWindow(tester, '24');
      await tapRequestNext(tester);
      await tester.scrollUntilVisible(
        find.byKey(const Key('request-send')),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      expect(find.byKey(const Key('request-send')), findsOneWidget);
    });

    testWidgets('a kept draft is offered, then put back or dropped', (
      tester,
    ) async {
      final storage = _Memory();
      final now = DateTime.utc(2026, 10, 22, 16);
      final store = RequestDraftStore(storage: storage, clock: () => now);
      await store.save(
        'u1.all',
        const RequestFormDraft(
          countryId: 'guinea',
          mode: 'sea',
          barrels: 2,
          senderName: 'Kept Name',
        ),
      );
      final fake = FakePackageRequests()
        ..options = RequestOptions.fromResponse({
          'options': [_option('b1', 'Dala Shipping')],
        });
      await _form(tester, fake, store: store);
      expect(find.text('Continue where you left off?'), findsOneWidget);
      await tester.tap(find.byKey(const Key('request-draft-continue')));
      await tester.pumpAndSettle();
      expect(find.text('Continue where you left off?'), findsNothing);
      expect(
        find.descendant(
          of: find.byKey(const Key('request-barrels')),
          matching: find.text('2'),
        ),
        findsOneWidget,
      );
    });

    testWidgets('a guest who signs in keeps what they typed: the form stays '
        'and its draft becomes the account\'s (owner report 12/30)', (
      tester,
    ) async {
      final storage = _Memory();
      final now = DateTime.utc(2026, 10, 22, 16);
      final store = RequestDraftStore(storage: storage, clock: () => now);
      await store.save(
        'guest.all',
        const RequestFormDraft(
          countryId: 'guinea',
          mode: 'sea',
          barrels: 2,
          senderName: 'Kept Name',
        ),
      );
      final fake = FakePackageRequests()
        ..options = RequestOptions.fromResponse({
          'options': [_option('b1', 'Dala Shipping')],
        });
      Widget form(RequestCustomer? customer) => MaterialApp(
        theme: AppTheme.light,
        supportedLocales: AppLocalizations.supportedLocales,
        localizationsDelegates: AppLocalizations.localizationsDelegates,
        home: PackageRequestFormScreen(
          service: fake,
          customer: customer,
          clock: () => now,
          photoPicker: (_) async => null,
          addressSuggestions: (_) async => const [],
          draftStore: store,
        ),
      );
      tester.view.physicalSize = const Size(430, 3200);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      // A guest's answers, on screen.
      await tester.pumpWidget(form(null));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('request-draft-continue')));
      await tester.pumpAndSettle();
      Finder twoBarrels() => find.descendant(
        of: find.byKey(const Key('request-barrels')),
        matching: find.text('2'),
      );
      expect(twoBarrels(), findsOneWidget);

      // Signed in with a phone: same form, same answers.
      await tester.pumpWidget(form(_customer));
      await tester.pumpAndSettle();
      expect(twoBarrels(), findsOneWidget);
      expect(find.text('Continue where you left off?'), findsNothing);
      expect((await store.load('u1.all'))?.barrels, 2);
      expect(await store.load('guest.all'), isNull);
    });

    testWidgets('a guest draft left behind is offered to the account that '
        'signs in on this phone', (tester) async {
      final storage = _Memory();
      final now = DateTime.utc(2026, 10, 22, 16);
      final store = RequestDraftStore(storage: storage, clock: () => now);
      await store.save(
        'guest.all',
        const RequestFormDraft(countryId: 'guinea', mode: 'sea', barrels: 3),
      );
      final fake = FakePackageRequests()
        ..options = RequestOptions.fromResponse({
          'options': [_option('b1', 'Dala Shipping')],
        });
      await _form(tester, fake, store: store);
      expect(find.text('Continue where you left off?'), findsOneWidget);
      expect((await store.load('u1.all'))?.barrels, 3);
      expect(await store.load('guest.all'), isNull);
    });

    testWidgets('Start over forgets the draft', (tester) async {
      final storage = _Memory();
      final now = DateTime.utc(2026, 10, 22, 16);
      final store = RequestDraftStore(storage: storage, clock: () => now);
      await store.save(
        'u1.all',
        const RequestFormDraft(countryId: 'guinea', mode: 'sea', barrels: 1),
      );
      final fake = FakePackageRequests()
        ..options = RequestOptions.fromResponse({
          'options': [_option('b1', 'Dala Shipping')],
        });
      await _form(tester, fake, store: store);
      await tester.tap(find.byKey(const Key('request-draft-start-over')));
      await tester.pumpAndSettle();
      expect(find.text('Continue where you left off?'), findsNothing);
      expect(storage.data, isEmpty);
    });
  });

  group('French country names and the waiting list', () {
    FakePackageRequests two() =>
        FakePackageRequests()
          ..options = RequestOptions.fromResponse({
            'options': [
              _option('b1', 'Dala Shipping'),
              {
                ..._option('b2', 'Freetown Cargo'),
                'country': {'id': 'sierra-leone', 'name': 'Sierra Leone'},
              },
            ],
          });

    testWidgets('French picker shows and finds French names', (tester) async {
      await _form(tester, two(), locale: const Locale('fr'));
      await _tap(tester, 'request-country');
      expect(find.text('Guinée'), findsWidgets);
      expect(find.text('Sierra Leone'), findsWidgets);
      // English search still finds it, accents do not matter in French.
      await tester.enterText(
        find.byKey(const Key('lot-option-search')),
        'guinea',
      );
      await tester.pumpAndSettle();
      expect(find.text('Guinée'), findsWidgets);
      await tester.enterText(
        find.byKey(const Key('lot-option-search')),
        'etats',
      );
      await tester.pumpAndSettle();
      expect(find.text('États-Unis'), findsWidgets);
    });

    testWidgets('uncovered country: no progress, no checkbox, consent note', (
      tester,
    ) async {
      await _form(tester, two());
      await _tap(tester, 'request-country');
      await tester.enterText(
        find.byKey(const Key('lot-option-search')),
        'Mali',
      );
      await tester.pumpAndSettle();
      await tester.tap(find.text('Mali').last);
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('request-progress-text')), findsNothing);
      expect(find.byType(CheckboxListTile), findsNothing);
      expect(find.byKey(const Key('waitlist-consent-note')), findsOneWidget);
      expect(find.byKey(const Key('waitlist-choose-another')), findsOneWidget);
    });
  });
}
