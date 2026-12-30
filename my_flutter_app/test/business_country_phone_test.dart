import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/business_phone.dart';
import 'package:my_flutter_app/services/laawol_calls.dart';

/// One number per country (docs/BUSINESS_NUMBERS.md and docs/LAAWOL_CALLS.md
/// "One number per country"): the same matching as the server's
/// business_phone.js. Test numbers only (555 and made-up ones).

const _main = '+19145550100';
const _guinea = '+19145550101';
const _ivory = '+19145550102';

const _keren = <String, dynamic>{
  'phone': _main,
  'countryPhones': {'guinea': _guinea, 'c-te-d-ivoire': _ivory},
};

void main() {
  group('businessCountryIso', () {
    test('ids, names, French names and ISO codes are one country', () {
      for (final raw in ['guinea', 'Guinea', 'gn', 'GN', 'Guinée', 'guinee']) {
        expect(businessCountryIso(id: raw), 'GN', reason: raw);
      }
      for (final raw in [
        'c-te-d-ivoire',
        "Côte d'Ivoire",
        'Côte d’Ivoire',
        'Ivory Coast',
        'ci',
      ]) {
        expect(businessCountryIso(id: raw), 'CI', reason: raw);
      }
      expect(businessCountryIso(name: 'Guinea', code: 'GN'), 'GN');
    });

    test(
      'exact keys only: Equatorial Guinea and Guinea-Bissau are not Guinea',
      () {
        expect(businessCountryIso(id: 'equatorial-guinea'), 'GQ');
        expect(businessCountryIso(id: 'Guinea-Bissau'), 'GW');
        expect(businessCountryIso(id: 'papua-new-guinea'), 'PG');
        expect(businessCountryIso(id: 'nowhere'), '');
        expect(businessCountryIso(id: ''), '');
        expect(businessCountryIso(), '');
      },
    );
  });

  group('usableBusinessPhone', () {
    test('a +E.164 number or a US 10-digit one, as the server', () {
      expect(usableBusinessPhone('+224622000000'), isTrue);
      expect(usableBusinessPhone(_guinea), isTrue);
      expect(usableBusinessPhone('(914) 555-0101'), isTrue);
      expect(usableBusinessPhone('1 914 555 0101'), isTrue);
      expect(usableBusinessPhone('555-0101'), isFalse);
      expect(usableBusinessPhone('call me'), isFalse);
      expect(usableBusinessPhone(''), isFalse);
      expect(usableBusinessPhone(null), isFalse);
    });
  });

  group('phoneForCountry / countryPhoneEntry', () {
    test("Keren: Guinea and Côte d'Ivoire each get their own number", () {
      expect(phoneForCountry(_keren, id: 'guinea'), _guinea);
      expect(phoneForCountry(_keren, name: 'Guinée'), _guinea);
      expect(phoneForCountry(_keren, id: 'c-te-d-ivoire'), _ivory);
      expect(phoneForCountry(_keren, name: 'Ivory Coast'), _ivory);
      expect(phoneForCountry(_keren, code: 'CI'), _ivory);
    });

    test('another country, no country or no map: the main phone', () {
      expect(phoneForCountry(_keren, id: 'senegal'), _main);
      expect(phoneForCountry(_keren, id: 'equatorial-guinea'), _main);
      expect(phoneForCountry(_keren), _main);
      expect(phoneForCountry({'phone': _main}, id: 'guinea'), _main);
      expect(phoneForCountry(null, id: 'guinea'), '');
    });

    test('keys may be names or ISO codes; an unusable entry is skipped', () {
      expect(countryPhoneEntry({'GN': _guinea}, id: 'guinea'), _guinea);
      expect(
        countryPhoneEntry({"Côte d'Ivoire": ' $_ivory '}, id: 'c-te-d-ivoire'),
        _ivory,
      );
      expect(countryPhoneEntry({'guinea': 'soon'}, id: 'guinea'), '');
      expect(countryPhoneEntry({'guinea': 224}, id: 'guinea'), '');
      expect(countryPhoneEntry(['guinea'], id: 'guinea'), '');
      expect(
        phoneForCountry({
          'phone': _main,
          'countryPhones': {'guinea': 'soon'},
        }, id: 'guinea'),
        _main,
      );
    });
  });

  group('destinationRowPhone (Firestore fallback rows)', () {
    test("the business's country number before the row snapshot and phone", () {
      expect(
        destinationRowPhone('guinea', {
          'name': 'Guinea',
          'code': 'GN',
          'businessPhone': _main,
        }, _keren),
        _guinea,
      );
      expect(
        destinationRowPhone('c-te-d-ivoire', {
          'name': "Côte d'Ivoire",
          'businessPhone': _main,
        }, _keren),
        _ivory,
      );
    });

    test('no entry for the row: the snapshot, else the business phone', () {
      expect(
        destinationRowPhone('senegal', {
          'businessPhone': '+19145550199',
        }, _keren),
        '+19145550199',
      );
      expect(destinationRowPhone('senegal', const {}, _keren), _main);
      expect(destinationRowPhone('guinea', const {}, const {}), isNull);
    });
  });

  group('laawolCallPayload', () {
    test("a call before any request carries the row's country", () {
      expect(
        laawolCallPayload(
          businessId: 'keren',
          source: LaawolCallSource.compare,
          countryId: 'guinea',
        ),
        {'businessId': 'keren', 'source': 'compare', 'countryId': 'guinea'},
      );
      expect(
        laawolCallPayload(
          businessId: 'keren',
          source: LaawolCallSource.compare,
          countryId: ' c-te-d-ivoire ',
        ),
        {
          'businessId': 'keren',
          'source': 'compare',
          'countryId': 'c-te-d-ivoire',
        },
      );
    });

    test('no country: exactly as before (the main phone)', () {
      expect(laawolCallPayload(businessId: 'keren', source: 'company'), {
        'businessId': 'keren',
        'source': 'company',
      });
      expect(
        laawolCallPayload(
          businessId: 'keren',
          source: LaawolCallSource.offer,
          askToken: 'ask_tok',
          countryId: '  ',
        ),
        {'businessId': 'keren', 'source': 'offer', 'askToken': 'ask_tok'},
      );
    });
  });
}
