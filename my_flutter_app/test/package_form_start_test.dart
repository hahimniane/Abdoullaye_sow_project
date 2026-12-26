import 'package:flutter_test/flutter_test.dart';
import 'package:my_flutter_app/services/package_form_start.dart';
import 'package:my_flutter_app/services/package_requests.dart';

/// The start of "Send a package" (services/package_form_start.dart), the
/// app twin of the website's `package-form-start.ts`.
void main() {
  String english(String id, String name) => name;
  String french(String id, String name) => switch (id) {
    'guinea' => 'Guinée',
    'senegal' => 'Sénégal',
    'c-te-d-ivoire' => 'Côte d’Ivoire',
    'gambia' => 'Gambie',
    _ => name,
  };

  const served = [
    (id: 'senegal', name: 'Senegal'),
    (id: 'guinea', name: 'Guinea'),
    (id: 'sierra-leone', name: 'Sierra Leone'),
    (id: 'liberia', name: 'Liberia'),
    (id: 'mali', name: 'Mali'),
    (id: 'ghana', name: 'Ghana'),
    (id: 'gambia', name: 'Gambia'),
    (id: 'nigeria', name: 'Nigeria'),
  ];

  group('the country buttons', () {
    test('served countries in the sheet\'s order (A to Z), with flags', () {
      final list = servedStartCountries(served, nameOf: english);
      expect(
        [for (final c in list) c.id],
        [
          'gambia',
          'ghana',
          'guinea',
          'liberia',
          'mali',
          'nigeria',
          'senegal',
          'sierra-leone',
        ],
      );
      expect(list.firstWhere((c) => c.id == 'guinea').flag, '🇬🇳');
    });

    test('the order follows the names the reader sees, accents folded', () {
      final list = servedStartCountries(served, nameOf: french);
      final names = [for (final c in list) c.name];
      // "Gambie" before "Ghana", "Guinée" after; "Sénégal" by its folded name.
      expect(names.indexOf('Gambie'), lessThan(names.indexOf('Ghana')));
      expect(names.indexOf('Ghana'), lessThan(names.indexOf('Guinée')));
      expect(names.indexOf('Nigeria'), lessThan(names.indexOf('Sénégal')));
      expect(names.indexOf('Sénégal'), lessThan(names.indexOf('Sierra Leone')));
    });

    test('at most six buttons, the first six of the served list', () {
      final list = servedStartCountries(served, nameOf: english);
      final quick = quickCountries(list);
      expect(quickCountryMax, 6);
      expect(quick, hasLength(6));
      expect(quick, list.take(6).toList());
      expect(quickCountries(list.take(2).toList()), hasLength(2));
      expect(quickCountries(list, max: -1), isEmpty);
    });

    test('never a hardcoded list: no served country, no button', () {
      expect(
        quickCountries(servedStartCountries(const [], nameOf: english)),
        isEmpty,
      );
    });

    test('a country the catalog does not know has no flag, never a crash', () {
      final list = servedStartCountries(const [
        (id: 'atlantis', name: 'Atlantis'),
      ], nameOf: english);
      expect(list.single.flag, '');
      // An id that is not the catalog's still finds the flag by its name.
      expect(startCountryFlag('gn', 'Guinea'), '🇬🇳');
    });

    test('"Another country" shows on the general form, and on a business '
        'link only when it ships to more countries than buttons', () {
      expect(
        showsAnotherCountry(viaBusiness: false, servedCount: 2, quickCount: 2),
        isTrue,
      );
      expect(
        showsAnotherCountry(viaBusiness: true, servedCount: 2, quickCount: 2),
        isFalse,
      );
      expect(
        showsAnotherCountry(viaBusiness: true, servedCount: 8, quickCount: 6),
        isTrue,
      );
    });
  });

  group('the chosen country', () {
    final list = servedStartCountries(served, nameOf: english);

    test('none chosen: null', () {
      expect(chosenStartCountry('', list, nameOf: english), isNull);
    });

    test('a served country, as the buttons show it', () {
      expect(
        chosenStartCountry('guinea', list, nameOf: english),
        list.firstWhere((c) => c.id == 'guinea'),
      );
    });

    test('a country nobody ships to (the waiting list) still shows, from '
        'the full catalog, in the reader\'s language', () {
      final chosen = chosenStartCountry('c-te-d-ivoire', list, nameOf: french)!;
      expect(chosen.name, 'Côte d’Ivoire');
      expect(chosen.flag, '🇨🇮');
      final japan = chosenStartCountry('japan', list, nameOf: english)!;
      expect(japan.name, 'Japan');
      expect(japan.flag, '🇯🇵');
    });

    test('Change is offered unless a business link ships to that one '
        'country only', () {
      expect(canChangeCountry(viaBusiness: false, servedCount: 1), isTrue);
      expect(canChangeCountry(viaBusiness: true, servedCount: 2), isTrue);
      expect(canChangeCountry(viaBusiness: true, servedCount: 1), isFalse);
    });
  });

  group('the starting barrel', () {
    test('from the barrel link with an empty basket: add one', () {
      expect(
        startingBarrel(
          fromBarrelLink: true,
          barrelOffered: true,
          basketEmpty: true,
        ),
        StartingBarrel.add,
      );
    });

    test('by Air (no barrels): wait for a Sea basket', () {
      expect(
        startingBarrel(
          fromBarrelLink: true,
          barrelOffered: false,
          basketEmpty: true,
        ),
        StartingBarrel.wait,
      );
    });

    test('never over something already in the basket, never without the '
        'link', () {
      expect(
        startingBarrel(
          fromBarrelLink: true,
          barrelOffered: true,
          basketEmpty: false,
        ),
        StartingBarrel.skip,
      );
      expect(
        startingBarrel(
          fromBarrelLink: false,
          barrelOffered: true,
          basketEmpty: true,
        ),
        StartingBarrel.skip,
      );
    });
  });

  group('the hand-over tap', () {
    test('Bring it in moves on at once', () {
      expect(
        handoffTap(
          handoff: requestHandoffBringIn,
          pickupAddressReady: false,
          hasItems: true,
        ),
        HandoffTap.go,
      );
    });

    test('Collect from me stays until its address is in', () {
      expect(
        handoffTap(
          handoff: requestHandoffCollect,
          pickupAddressReady: false,
          hasItems: true,
        ),
        HandoffTap.stay,
      );
      expect(
        handoffTap(
          handoff: requestHandoffCollect,
          pickupAddressReady: true,
          hasItems: true,
        ),
        HandoffTap.go,
      );
    });

    test('nothing moves on while the basket is empty', () {
      expect(
        handoffTap(
          handoff: requestHandoffBringIn,
          pickupAddressReady: true,
          hasItems: false,
        ),
        HandoffTap.stay,
      );
    });
  });
}
