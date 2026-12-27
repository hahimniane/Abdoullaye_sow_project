import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/screens/package_request_form_screen.dart';
import 'package:my_flutter_app/services/app_analytics.dart';
import 'package:my_flutter_app/services/package_form_clarity.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/package_request_widgets.dart';

import 'fixtures/fake_package_requests.dart';
import 'fixtures/request_steps.dart';

/// Send a package, the last screens one question each (app 1.0.52,
/// docs/designs/send-last-screens/BUILD.md): who gets the request, the day,
/// and the people with Send. On 1.0.51 a Send refused for an empty name
/// jumped back to the OLD single page (owner, on his iPhone, 12/23).

const _customer = RequestCustomer(
  uid: 'u1',
  name: 'Fatou Diallo',
  phone: '+19175551234',
);

Map<String, Object?> _option(String id, String name) => {
  'businessId': id,
  'businessName': name,
  'country': {'id': 'guinea', 'name': 'Guinea'},
  'barrelPriceCents': 12000,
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
  'routes': {
    'sea': {
      'items': [
        {
          'id': 'i_phone',
          'categoryId': 'electronics',
          'label': 'Phone',
          'priceCents': 4000,
          'includedLb': 0,
        },
      ],
    },
    'air': null,
  },
  'departures': {
    'sea': {'dateKey': '', 'source': 'none'},
  },
};

FakePackageRequests _fake([List<String> names = const ['Conakry Express']]) =>
    FakePackageRequests()
      ..options = RequestOptions.fromResponse({
        'options': [
          for (var i = 0; i < names.length; i++) _option('b${i + 1}', names[i]),
        ],
      });

Future<void> _pump(
  WidgetTester tester,
  FakePackageRequests fake, {
  Locale locale = const Locale('en'),
  double height = 2400,
}) async {
  tester.view.physicalSize = Size(390, height);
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
      ),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, String key) async {
  final finder = find.byKey(Key(key));
  await reachRequestPart(tester, finder);
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _type(WidgetTester tester, String key, String text) async {
  await reachRequestPart(tester, find.byKey(Key(key)));
  final field = find.descendant(
    of: find.byKey(Key(key)),
    matching: find.byType(TextField),
  );
  final target = field.evaluate().isEmpty ? find.byKey(Key(key)) : field.first;
  await tester.ensureVisible(target);
  await tester.enterText(target, text);
  await tester.pumpAndSettle();
}

String _title(WidgetTester tester) =>
    tester.widget<Text>(find.byKey(const Key('request-step-title'))).data!;

String _summary(WidgetTester tester, String key) =>
    tester.widget<Text>(find.byKey(Key(key))).textSpan!.toPlainText();

/// A phone by sea, dropped off: up to the companies screen.
Future<void> _toCompanies(WidgetTester tester) async {
  await _tap(tester, 'request-mode:sea');
  await _tap(tester, 'request-item-phone|electronics:plus');
  await tapRequestNext(tester);
  await _tap(tester, 'request-bring-in');
}

/// Sat, Oct 24 and 10 AM - 12 PM on the day screen.
Future<void> _pickDay(WidgetTester tester) async {
  await _tap(tester, 'request-planned-day');
  await tester.tap(find.text('24'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('OK'));
  await tester.pumpAndSettle();
  await _tap(tester, 'request-window:10:00-12:00');
}

/// Only the new screens: no old header with its progress bar under it.
void _newStyleScreen(WidgetTester tester) {
  expect(find.byType(RequestPageHeader), findsNothing);
  expect(find.byKey(const Key('request-step-back')), findsOneWidget);
  expect(find.byKey(const Key('request-listen')), findsOneWidget);
  expect(find.byKey(const Key('request-help-whatsapp')), findsOneWidget);
}

void main() {
  group('the screens after the prices', () {
    RequestPage settle(
      RequestPage wanted, {
      bool namesHidden = false,
      bool viaBusiness = false,
      bool chosen = true,
      bool skipsWhen = false,
      bool whenAnswered = false,
      String handoff = requestHandoffBringIn,
      bool prices = true,
    }) => settleRequestPage(
      wanted,
      whereAnswered: true,
      whereHasQuestion: true,
      hasItems: true,
      handoff: handoff,
      pricesReady: prices,
      namesHidden: namesHidden,
      viaBusiness: viaBusiness,
      companyChosen: chosen,
      skipsWhen: skipsWhen,
      whenAnswered: whenAnswered,
    );

    test('a screen whose question cannot be answered yet settles back', () {
      // No company yet: the day and the people wait on the companies.
      expect(settle(RequestPage.when, chosen: false), RequestPage.compare);
      expect(settle(RequestPage.people, chosen: false), RequestPage.compare);
      expect(settle(RequestPage.compare, chosen: false), RequestPage.compare);
      // A company and no day: the people wait on the day.
      expect(settle(RequestPage.people), RequestPage.when);
      expect(
        settle(RequestPage.people, whenAnswered: true),
        RequestPage.people,
      );
      expect(settle(RequestPage.when), RequestPage.when);
      // No prices yet: the handoff (or the pickup address).
      expect(settle(RequestPage.people, prices: false), RequestPage.handoff);
      expect(
        settle(RequestPage.when, prices: false, handoff: requestHandoffCollect),
        RequestPage.pickup,
      );
    });

    test('the day is passed exactly when the old flow passed it', () {
      // The company arranges the hand-over, or several are asked.
      expect(settle(RequestPage.when, skipsWhen: true), RequestPage.people);
      expect(settle(RequestPage.people, skipsWhen: true), RequestPage.people);
      expect(settle(RequestPage.compare, skipsWhen: true), RequestPage.compare);
    });

    test('names hidden: no companies, no day, only the people', () {
      for (final page in [
        RequestPage.compare,
        RequestPage.when,
        RequestPage.people,
      ]) {
        expect(
          settle(page, namesHidden: true, chosen: false),
          RequestPage.people,
          reason: page.name,
        );
      }
      // The path agrees: "Step 4 of 4" on the people.
      expect(
        requestProgressOf(
          RequestStep.people,
          viaBusiness: false,
          namesHidden: true,
        ),
        const RequestProgress(4, 4),
      );
    });

    test('a business\'s own link has no companies screen', () {
      expect(settle(RequestPage.compare, viaBusiness: true), RequestPage.when);
      expect(
        settle(RequestPage.compare, viaBusiness: true, skipsWhen: true),
        RequestPage.people,
      );
      // Its one company blocked (a car it does not take): the screen says
      // why.
      expect(
        settle(RequestPage.compare, viaBusiness: true, chosen: false),
        RequestPage.compare,
      );
      expect(requestProgressOf(RequestStep.compare, viaBusiness: true), isNull);
    });

    test('settling twice changes nothing', () {
      for (final page in RequestPage.values) {
        for (final flags in [for (var bits = 0; bits < 64; bits++) bits]) {
          bool bit(int i) => flags & (1 << i) != 0;
          RequestPage once(RequestPage p) => settle(
            p,
            namesHidden: bit(0),
            viaBusiness: bit(1),
            chosen: bit(2),
            skipsWhen: bit(3),
            whenAnswered: bit(4),
            prices: bit(5),
          );
          final settled = once(page);
          expect(once(settled), settled, reason: '${page.name} $flags');
        }
      }
    });

    test('Back never lands on a screen the way forward passes', () {
      RequestPage? back(
        RequestPage page, {
        String handoff = requestHandoffBringIn,
        bool namesHidden = false,
        bool viaBusiness = false,
        bool skipsWhen = false,
      }) => previousRequestPage(
        page,
        handoff: handoff,
        whereHasQuestion: true,
        namesHidden: namesHidden,
        viaBusiness: viaBusiness,
        skipsWhen: skipsWhen,
      );
      expect(back(RequestPage.compare), RequestPage.handoff);
      expect(
        back(RequestPage.compare, handoff: requestHandoffCollect),
        RequestPage.pickup,
      );
      expect(back(RequestPage.when), RequestPage.compare);
      expect(back(RequestPage.when, viaBusiness: true), RequestPage.handoff);
      expect(back(RequestPage.people), RequestPage.when);
      expect(back(RequestPage.people, skipsWhen: true), RequestPage.compare);
      expect(
        back(RequestPage.people, skipsWhen: true, viaBusiness: true),
        RequestPage.handoff,
      );
      expect(
        back(
          RequestPage.people,
          namesHidden: true,
          handoff: requestHandoffCollect,
        ),
        RequestPage.pickup,
      );
    });

    test('each screen has its own analytics name', () {
      expect(requestScreenName(RequestPage.compare), 'compare');
      expect(requestScreenName(RequestPage.when), 'when');
      expect(requestScreenName(RequestPage.people), 'people');
    });
  });

  group('companies, day, people: one screen each', () {
    testWidgets('Next waits for each answer; Back keeps them', (tester) async {
      final events = <(String, Map<String, Object>)>[];
      AppAnalytics.testSink = (name, props) => events.add((name, props));
      addTearDown(() => AppAnalytics.testSink = null);
      await _pump(tester, _fake(['Conakry Express', 'Baobab Cargo']));
      await _toCompanies(tester);

      expect(_title(tester), 'Who gets your request?');
      expect(find.text('Step 4 of 6'), findsOneWidget);
      expect(find.text('Tap a company.'), findsOneWidget);
      _newStyleScreen(tester);
      expect(
        _summary(tester, 'request-compare-summary'),
        'Sending to: nothing yet',
      );
      expect(requestButtonEnabled('request-compare-next'), isFalse);
      await _tap(tester, 'request-business:b2');
      expect(
        _summary(tester, 'request-compare-summary'),
        'Sending to: Baobab Cargo',
      );
      await tapRequestNext(tester);

      expect(_title(tester), 'When do you bring it?');
      expect(find.text('Step 5 of 6'), findsOneWidget);
      _newStyleScreen(tester);
      expect(
        _summary(tester, 'request-when-summary'),
        'You bring it: Choose a day',
      );
      expect(requestButtonEnabled('request-when-next'), isFalse);
      await _pickDay(tester);
      expect(
        _summary(tester, 'request-when-summary'),
        'You bring it: Sat, Oct 24, 10:00 AM–12:00 PM',
      );
      await tapRequestNext(tester);

      expect(_title(tester), 'Who sends? Who receives?');
      expect(find.text('Step 6 of 6'), findsOneWidget);
      _newStyleScreen(tester);
      expect(find.byKey(const Key('request-send')), findsOneWidget);

      // Back: the day, then the company, both kept.
      await tester.tap(find.byKey(const Key('request-step-back')));
      await tester.pumpAndSettle();
      expect(_title(tester), 'When do you bring it?');
      expect(requestButtonEnabled('request-when-next'), isTrue);
      await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      expect(_title(tester), 'Who gets your request?');
      expect(
        _summary(tester, 'request-compare-summary'),
        'Sending to: Baobab Cargo',
      );
      final screens = [
        for (final e in events)
          if (e.$1 == r'$screen') e.$2['name'],
      ];
      expect(
        screens,
        containsAllInOrder([
          'Send a package - compare',
          'Send a package - when',
          'Send a package - people',
        ]),
      );
    });

    testWidgets('French: the three screens read in French', (tester) async {
      await _pump(tester, _fake(), locale: const Locale('fr'));
      await _toCompanies(tester);
      expect(_title(tester), 'Qui reçoit votre demande ?');
      await tapRequestNext(tester);
      expect(_title(tester), "Quand l'apportez-vous ?");
      await _pickDay(tester);
      await tapRequestNext(tester);
      expect(_title(tester), 'Qui envoie ? Qui reçoit ?');
      expect(tester.takeException(), isNull);
    });
  });

  group('Step 2 stops on its own problems', () {
    testWidgets('a box with no size: Next stays on Step 2, red, and never '
        'lets Send jump back there (regression, simulator 12/23)', (
      tester,
    ) async {
      final fake = _fake();
      await _pump(tester, fake, height: 800);
      await _tap(tester, 'request-mode:sea');
      await _tap(tester, 'request-add-box');
      await tapRequestNext(tester);

      // Still Step 2 (scrolled down to the box), the reason in red.
      expect(find.text('Step 2 of 6'), findsOneWidget);
      expect(find.byKey(const Key('request-bring-in')), findsNothing);
      expect(find.text('Choose a box size.'), findsWidgets);

      // A size picked: Next goes on.
      await _tap(tester, 'request-box-size:0:small');
      expect(find.text('Choose a box size.'), findsNothing);
      await tapRequestNext(tester);
      expect(find.byKey(const Key('request-bring-in')), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    test('only the items screen\'s own refusals stop it', () {
      expect(
        itemsScreenProblems([
          'box_size_invalid',
          'handoff_invalid',
          'sender_name_required',
          'car_not_offered',
          'air_unavailable',
          'inside_paid_required',
        ]),
        ['box_size_invalid', 'inside_paid_required'],
      );
      expect(itemsScreenProblems(const []), isEmpty);
    });
  });

  group('Send with empty boxes', () {
    testWidgets('stays on the people screen with a red banner that counts '
        'the empty boxes (regression, 1.0.51)', (tester) async {
      final fake = _fake();
      // A phone's height: Send is far below the names.
      await _pump(tester, fake, height: 800);
      await _toCompanies(tester);
      await tapRequestNext(tester);
      await _pickDay(tester);
      await tapRequestNext(tester);
      await _type(tester, 'request-sender-name', '');
      await _tap(tester, 'request-send');

      expect(fake.of('submitPackageRequest'), isEmpty);
      // Still the people screen, new style, never the old single page.
      expect(_title(tester), 'Who sends? Who receives?');
      _newStyleScreen(tester);
      expect(find.byKey(const Key('request-compare-next')), findsNothing);
      expect(find.byKey(const Key('request-planned-day')), findsNothing);
      // Sender name, receiver name and receiver phone are empty.
      final banner = find.byKey(const Key('request-people-banner'));
      expect(banner.hitTestable(), findsOneWidget);
      expect(
        find.text('3 boxes are empty. Fill them, then Send.'),
        findsOneWidget,
      );
      // The first empty box is in sight, its red line under it.
      final error = find.text('Enter your name.');
      expect(error.hitTestable(), findsOneWidget);
      expect(find.text('Enter the receiver’s name.'), findsOneWidget);
      // No second banner by Send.
      expect(find.byKey(const Key('request-form-banner')), findsNothing);

      // Filling them: the count goes down, then the banner goes.
      await _type(tester, 'request-receiver-name', 'Mariama Bah');
      await _type(tester, 'request-receiver-phone', '621234567');
      // Back up to the top, where the banner is.
      await tester.drag(
        find.byKey(const Key('request-form')),
        const Offset(0, 3000),
      );
      await tester.pumpAndSettle();
      expect(find.text('1 box is empty. Fill it, then Send.'), findsOneWidget);
      await _type(tester, 'request-sender-name', 'Fatou Diallo');
      expect(banner, findsNothing);
      expect(find.text('Enter your name.'), findsNothing);
      await _tap(tester, 'request-send');
      expect(fake.of('submitPackageRequest'), hasLength(1));
    });

    testWidgets('a refusal that belongs to the day goes to the day screen, '
        'new style', (tester) async {
      final fake = _fake()
        ..refuse['submitPackageRequest'] = FakePackageRequests.failure(
          'invalid-argument',
          {'reason': 'planned_day_closed'},
        );
      await _pump(tester, fake);
      await _toCompanies(tester);
      await tapRequestNext(tester);
      await _pickDay(tester);
      await tapRequestNext(tester);
      await _type(tester, 'request-receiver-name', 'Mariama Bah');
      await _type(tester, 'request-receiver-phone', '621234567');
      await _tap(tester, 'request-send');
      expect(fake.of('submitPackageRequest'), hasLength(1));
      expect(_title(tester), 'When do you bring it?');
      _newStyleScreen(tester);
      expect(find.byKey(const Key('request-people-banner')), findsNothing);
      expect(find.byKey(const Key('request-step-banner')), findsOneWidget);
    });
  });

  testWidgets('what is typed is saved on step changes and refusals, and Send '
      'carries the draft id (docs/UNSENT_REQUESTS.md)', (tester) async {
    final fake = _fake();
    await _pump(tester, fake);
    expect(find.byKey(const Key('request-draft-notice')), findsOneWidget);
    expect(fake.drafts, isEmpty);
    await _toCompanies(tester);
    expect([
      for (final d in fake.drafts) d['step'],
    ], containsAllInOrder(['items', 'handoff', 'compare']));
    await tapRequestNext(tester);
    await _pickDay(tester);
    await tapRequestNext(tester);
    expect(fake.drafts.last['step'], 'people');

    await _tap(tester, 'request-send');
    final refusal = (fake.drafts.last['errors']! as List).single as Map;
    expect(refusal['step'], 'people');
    expect(refusal['codes'], contains('receiver_name_required'));

    await _type(tester, 'request-receiver-name', 'Mariama Bah');
    await _type(tester, 'request-receiver-phone', '621234567');
    await tester.pump(const Duration(seconds: 4));
    final fields = fake.drafts.last['fields']! as Map;
    expect(fake.drafts.last['form'], 'to_africa');
    expect(fields['receiverName'], 'Mariama Bah');
    expect(fields['receiverPhoneRaw'], '621234567');
    expect(fields['shipMode'], 'sea');
    expect(fields['items'], contains('x 1'));

    await _tap(tester, 'request-send');
    final id = fake.of('submitPackageRequest').single['draftId'];
    expect(id, fake.drafts.first['draftId']);
    expect({for (final d in fake.drafts) d['draftId']}, {id});
  });

  testWidgets('a server refusal is saved with its reasons', (tester) async {
    final fake = _fake()
      ..refuse['submitPackageRequest'] = FakePackageRequests.failure(
        'invalid-argument',
        {'reason': 'planned_day_closed'},
      );
    await _pump(tester, fake);
    await _toCompanies(tester);
    await tapRequestNext(tester);
    await _pickDay(tester);
    await tapRequestNext(tester);
    await _type(tester, 'request-receiver-name', 'Mariama Bah');
    await _type(tester, 'request-receiver-phone', '621234567');
    await _tap(tester, 'request-send');
    expect(
      [
        for (final d in fake.drafts)
          for (final e in d['errors']! as List) ...(e as Map)['codes'] as List,
      ],
      ['planned_day_closed'],
    );
  });
}
