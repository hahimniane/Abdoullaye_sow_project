import 'dart:io';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/data/country_catalog.dart';
import 'package:my_flutter_app/services/country_waitlist.dart';
import 'package:my_flutter_app/services/package_requests.dart';

RequestOptions _served(List<(String id, String name)> countries) =>
    RequestOptions.fromResponse({
      'options': [
        for (final (i, c) in countries.indexed)
          {
            'businessId': 'b$i',
            'businessName': 'Biz $i',
            'country': {'id': c.$1, 'name': c.$2},
            'bringIn': {
              'available': true,
              'locations': [
                {'id': 'l', 'label': 'Shop', 'address': '1 Main St'},
              ],
            },
          },
      ],
    });

void main() {
  group('country ids match the website', () {
    const pairs = {
      'Mali': 'mali',
      "Côte d'Ivoire": 'c-te-d-ivoire',
      'Curaçao': 'cura-ao',
      'Åland Islands': 'land-islands',
      'Falkland Islands (Malvinas)': 'falkland-islands-malvinas',
      'American Samoa': 'american-samoa',
      'Antigua and Barbuda': 'antigua-and-barbuda',
      'Sierra Leone': 'sierra-leone',
    };

    test('the slug rule gives the website ids', () {
      pairs.forEach((name, id) => expect(countrySlug(name), id, reason: name));
    });

    test('every catalog id is the slug of its name', () {
      for (final c in CountryCatalog.all) {
        expect(countrySlug(c.name), c.id, reason: c.name);
      }
    });

    test('the app catalog and the website catalog carry the same ids', () {
      final file = File('../admin_web/src/lib/country-catalog.ts');
      if (!file.existsSync()) return;
      final web = RegExp(
        r'\{ id: "([^"]+)", name: "([^"]+)", code: "([A-Z]{2})" \}',
      ).allMatches(file.readAsStringSync()).toList();
      expect(web.length, CountryCatalog.all.length);
      for (final m in web) {
        final app = CountryCatalog.all.firstWhere((c) => c.id == m[1]);
        expect(app.name, m[2]);
        expect(app.code, m[3]);
      }
    });
  });

  group('served', () {
    final options = _served([
      ('guinea', 'Guinea'),
      ('sierra-leone', 'Sierra Leone'),
    ]);

    test('a country somebody ships to is served', () {
      expect(servedCountryIds(options), {'guinea', 'sierra-leone'});
      expect(needsWaitlist(options, 'guinea'), isFalse);
      expect(needsWaitlist(options, 'mali'), isTrue);
      expect(needsWaitlist(options, ''), isFalse);
    });

    test('an option whose id is old but whose name maps counts', () {
      final old = _served([('legacy-doc', "Côte d'Ivoire")]);
      expect(needsWaitlist(old, 'c-te-d-ivoire'), isFalse);
    });

    test('others are every catalog country not served, A to Z', () {
      final others = otherCountries(options);
      expect(others.length, CountryCatalog.all.length - 2);
      expect(others.any((c) => c.id == 'guinea'), isFalse);
      expect(others.any((c) => c.id == 'mali'), isTrue);
      final names = [for (final c in others) c.name.toLowerCase()];
      expect(names, [...names]..sort());
    });
  });

  group('payload and problems', () {
    test('a complete form builds the call', () {
      final form = WaitlistForm(
        name: '  Fatou ',
        phone: '+19175177935',
        fromText: ' ',
        itemKind: 'car',
        consent: true,
      );
      expect(waitlistProblems(form), isEmpty);
      expect(waitlistPayload('mali', form, 'fr'), {
        'countryId': 'mali',
        'name': 'Fatou',
        'phone': '+19175177935',
        'fromText': 'United States',
        'itemKind': 'car',
        'consent': true,
        'lang': 'fr',
        'source': 'app',
      });
      expect(waitlistPayload('mali', form, 'de')['lang'], 'en');
    });

    test('only the number is asked: no name and no kind is fine', () {
      const form = WaitlistForm(phone: '+19175177935', consent: true);
      expect(waitlistProblems(form), isEmpty);
      final payload = waitlistPayload('mali', form, 'en');
      expect(payload['name'], '');
      expect(payload['fromText'], 'United States');
      expect(payload['itemKind'], '');
      // A whole country waits with no way named.
      expect(payload.containsKey('shipMode'), isFalse);
    });

    // 12/21: open by sea but not by air (or the other way): the way goes
    // with the number, and the server keeps it in its own line.
    test('a missing way goes with the number; anything else does not', () {
      const form = WaitlistForm(phone: '+19175177935', consent: true);
      expect(
        waitlistPayload('guinea', form, 'en', way: 'air')['shipMode'],
        'air',
      );
      expect(
        waitlistPayload('guinea', form, 'en', way: 'sea')['shipMode'],
        'sea',
      );
      expect(
        waitlistPayload(
          'guinea',
          form,
          'en',
          way: 'boat',
        ).containsKey('shipMode'),
        isFalse,
      );
    });

    test('the waiting list keeps the catalog id, not an old spelling', () {
      final options = _served([
        ('sierra_leone', 'Sierra Leone'),
        ('guinea', 'Guinea'),
      ]);
      expect(waitlistCountryId(options, 'sierra_leone'), 'sierra-leone');
      expect(waitlistCountryId(options, 'guinea'), 'guinea');
      expect(waitlistCountryId(options, 'atlantis'), 'atlantis');
    });

    test('what is still wrong is named', () {
      expect(waitlistProblems(const WaitlistForm()), [
        'phone_invalid',
        'consent_required',
      ]);
      expect(
        waitlistProblems(const WaitlistForm(phone: '+223 ', consent: true)),
        ['phone_invalid'],
      );
      expect(
        waitlistProblems(
          WaitlistForm(name: 'x' * 81, phone: '+19175177935', consent: true),
        ),
        ['text_too_long'],
      );
    });
  });

  group('refusals', () {
    FirebaseFunctionsException fail(String code, [String? reason]) =>
        FirebaseFunctionsException(
          message: 'x',
          code: code,
          details: reason == null ? null : {'reason': reason},
        );

    test('a known reason is kept', () {
      for (final r in [
        'country_invalid',
        'name_required',
        'phone_invalid',
        'item_kind_invalid',
        'consent_required',
        'text_too_long',
      ]) {
        expect(waitlistReasonOf(fail('invalid-argument', r)), r);
      }
      expect(
        waitlistReasonOf(fail('failed-precondition', 'country_served')),
        'country_served',
      );
    });

    test('too many tries, with or without a reason', () {
      expect(waitlistReasonOf(fail('resource-exhausted')), 'rate_limited');
      expect(
        waitlistReasonOf(fail('resource-exhausted', 'rate_limited')),
        'rate_limited',
      );
    });

    test('anything else is generic', () {
      expect(waitlistReasonOf(fail('internal')), 'generic');
      expect(waitlistReasonOf(fail('internal', 'surprise')), 'generic');
      expect(waitlistReasonOf(StateError('x')), 'generic');
    });
  });
}
