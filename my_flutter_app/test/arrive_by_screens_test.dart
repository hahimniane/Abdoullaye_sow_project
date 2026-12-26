import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/l10n/app_localizations.dart';
import 'package:my_flutter_app/services/arrive_by.dart';
import 'package:my_flutter_app/services/arrive_by_source.dart';
import 'package:my_flutter_app/services/package_asks.dart';
import 'package:my_flutter_app/services/package_requests.dart';
import 'package:my_flutter_app/theme/app_theme.dart';
import 'package:my_flutter_app/widgets/arrive_by_widgets.dart';

Widget _host(Widget child, {Locale locale = const Locale('en')}) =>
    MaterialApp(
      theme: AppTheme.light,
      locale: locale,
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates: AppLocalizations.localizationsDelegates,
      home: Scaffold(body: SingleChildScrollView(child: child)),
    );

void main() {
  final today = DateTime.utc(2026, 12, 22);

  testWidgets('sea date too soon warns and offers Switch to Air', (t) async {
    NeededBy? got;
    var switched = false;
    await t.pumpWidget(
      _host(
        NeededByQuestion(
          value: NeededBy(date: DateTime.utc(2026, 12, 31), reason: 'new_year'),
          today: today,
          mode: 'sea',
          airAvailable: true,
          onChanged: (v) => got = v,
          onSwitchToAir: () => switched = true,
        ),
      ),
    );
    expect(find.byKey(const Key('needed-by:warn:sea')), findsOneWidget);
    expect(find.text('Sea usually takes 4 to 8 weeks. Air is faster.'),
        findsOneWidget);
    await t.tap(find.byKey(const Key('needed-by:switch-air')));
    expect(switched, isTrue);
    await t.tap(find.byKey(const Key('needed-by:no-rush')));
    expect(got, isNull);
  });

  testWidgets('French and no warning when the date is far', (t) async {
    await t.pumpWidget(
      _host(
        NeededByQuestion(
          value: NeededBy(date: DateTime.utc(2027, 5, 16), reason: 'tabaski'),
          today: today,
          mode: 'sea',
          onChanged: (_) {},
        ),
        locale: const Locale('fr'),
      ),
    );
    expect(find.byKey(const Key('needed-by:warn:sea')), findsNothing);
    expect(find.text('Pas pressé'), findsOneWidget);
  });

  testWidgets('price card: arrives about, estimate line, can arrive', (t) async {
    await t.pumpWidget(
      _host(
        ArrivesAboutLines(
          transit: const Transit(minDays: 6, maxDays: 11),
          today: today,
          neededBy: NeededBy(date: DateTime.utc(2026, 12, 31)),
          canMeetValue: CanMeet.maybe,
        ),
      ),
    );
    expect(find.text('Arrives about 12/28 – 01/02/2027'), findsOneWidget);
    expect(find.text('Estimate, not a promise'), findsOneWidget);
    expect(find.text('Maybe by 12/31'), findsOneWidget);
  });

  testWidgets('an offer without transit shows nothing new', (t) async {
    await t.pumpWidget(
      _host(ArrivesAboutLines(transit: null, today: today)),
    );
    expect(find.byKey(const Key('arrives-about')), findsNothing);
  });

  testWidgets('business price form: required list, Yes/Maybe/Too late',
      (t) async {
    CanMeet? picked;
    await t.pumpWidget(
      _host(
        ArriveInAboutField(
          mode: 'sea',
          transit: null,
          onTransit: (_) {},
          today: today,
          neededBy: NeededBy(date: DateTime.utc(2026, 12, 31)),
          onCanMeet: (c) => picked = c,
          showError: true,
        ),
      ),
    );
    expect(find.text('Choose when it arrives'), findsOneWidget);
    expect(find.text('Can it arrive by 12/31?'), findsOneWidget);
    await t.tap(find.byKey(const Key('can-meet:no')));
    expect(picked, CanMeet.no);
  });

  testWidgets('needs-by line wording', (t) async {
    await t.pumpWidget(
      _host(NeedsByLine(
          neededBy: NeededBy(date: DateTime.utc(2026, 12, 31)), today: today)),
    );
    expect(find.text('Needs it by 12/31 (9 days)'), findsOneWidget);
  });

  group('wire', () {
    final request = PackageRequest.fromMap('r1', {
      'status': 'open',
      'neededBy': {'date': '2026-12-31', 'reason': 'new_year'},
      'transit': {'minDays': 3, 'maxDays': 5},
      'canMeet': 'yes',
      'arrival': {'from': '2026-12-25', 'to': '2026-12-27'},
    });

    test('request and offer read the new fields, old ones read null', () {
      expect(request.neededBy!.reason, 'new_year');
      expect(request.transit, const Transit(minDays: 3, maxDays: 5));
      expect(request.canMeet, CanMeet.yes);
      expect(request.arrival!.text(today), '12/25 – 12/27');
      final offer = AskOffer.fromMap({
        'requestId': 'x',
        'transit': {'minDays': 21, 'maxDays': 28},
        'canMeet': 'no',
      });
      expect(offer.transit!.maxDays, 28);
      expect(offer.canMeet, CanMeet.no);
      final old = AskOffer.fromMap({'requestId': 'y'});
      expect(old.transit, isNull);
      expect(old.canMeet, isNull);
    });

    test('sendEstimatePayload adds transit only when given', () {
      final check = checkEstimate(request: request, inputs: const {});
      final bare = sendEstimatePayload(
        businessId: 'b',
        request: request,
        baseVersion: 0,
        check: check,
      );
      expect(bare.containsKey('transit'), isFalse);
      expect(bare.containsKey('canMeet'), isFalse);
      final full = sendEstimatePayload(
        businessId: 'b',
        request: request,
        baseVersion: 0,
        check: check,
        transit: const Transit(minDays: 3, maxDays: 5),
        canMeet: CanMeet.maybe,
      );
      expect(full['transit'], {'minDays': 3, 'maxDays': 5});
      expect(full['canMeet'], 'maybe');
    });

    test('saved default is read from the business document', () {
      final doc = {
        'transitDefaults': {
          'GN_air': {'minDays': 5, 'maxDays': 7},
        },
      };
      expect(transitDefaultOf(doc, 'GN_air'),
          const Transit(minDays: 5, maxDays: 7));
      expect(transitDefaultOf(doc, 'GN_sea'), isNull);
      expect(transitDefaultOf(null, 'GN_air'), isNull);
    });
  });
}
