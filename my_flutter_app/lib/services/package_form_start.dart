/// The first parts of "Send a package", where most people stopped on the
/// website (PostHog, 12/2026): big country buttons, the chosen country
/// standing alone with "Change", one barrel already in the basket from the
/// barrel link, and one tap on "Bring it in" moving on. Pure rules only: no
/// Flutter widgets, no Firebase, no words (the screen turns these answers
/// into text through `AppLocalizations`). Mirrors the website's
/// `admin_web/src/lib/package-form-start.ts`. The fixed "Step x of y" total
/// lives with the rest of the progress rules in `package_form_clarity.dart`.
library;

import '../data/country_catalog.dart' show CountryCatalog, foldForSearch;
import '../models/destination_country.dart';
import 'package_requests.dart'
    show requestHandoffBringIn, requestHandoffCollect;

/// How many big country buttons at most; every country stays reachable
/// through "Another country" below them.
const quickCountryMax = 6;

/// A country as the start of the form draws it: its id, the name in the
/// reader's language, and its flag.
class StartCountry {
  const StartCountry({
    required this.id,
    required this.name,
    required this.flag,
  });

  final String id;
  final String name;

  /// The flag emoji, '' when the catalog does not know the country.
  final String flag;

  @override
  bool operator ==(Object other) =>
      other is StartCountry &&
      other.id == id &&
      other.name == name &&
      other.flag == flag;

  @override
  int get hashCode => Object.hash(id, name, flag);

  @override
  String toString() => 'StartCountry($id, $name)';
}

/// The catalog's flag for a country id (the request options use the
/// catalog's ids), else for its English name; '' when neither is known.
String startCountryFlag(String id, String englishName) {
  DestinationCountry? match;
  for (final c in CountryCatalog.all) {
    if (c.id == id) {
      match = c;
      break;
    }
  }
  if (match == null) {
    final name = englishName.trim().toLowerCase();
    for (final c in CountryCatalog.all) {
      if (c.name.toLowerCase() == name) {
        match = c;
        break;
      }
    }
  }
  if (match == null || match.displayCode.length != 2) return '';
  return match.flagEmoji;
}

/// Every country a business ships to right now, in the order the country
/// sheet lists them: A to Z by the name the reader sees, accents folded.
/// [nameOf] turns an id and its English name into that name.
List<StartCountry> servedStartCountries(
  List<({String id, String name})> countries, {
  required String Function(String id, String englishName) nameOf,
}) {
  final list = [
    for (final c in countries)
      StartCountry(
        id: c.id,
        name: nameOf(c.id, c.name),
        flag: startCountryFlag(c.id, c.name),
      ),
  ];
  list.sort((a, b) => foldForSearch(a.name).compareTo(foldForSearch(b.name)));
  return list;
}

/// The big buttons: the first [max] served countries, in the sheet's order.
/// Never a hardcoded list.
List<StartCountry> quickCountries(
  List<StartCountry> served, {
  int max = quickCountryMax,
}) => served.take(max < 0 ? 0 : max).toList();

/// The country already chosen, shown alone once picked (owner 12/19: the
/// other buttons under a chosen country made people think they still had to
/// choose). A served country first, then any country of the full catalog
/// (one nobody ships to yet opens the waiting list). null when none.
StartCountry? chosenStartCountry(
  String countryId,
  List<StartCountry> served, {
  required String Function(String id, String englishName) nameOf,
}) {
  if (countryId.isEmpty) return null;
  for (final c in served) {
    if (c.id == countryId) return c;
  }
  for (final c in CountryCatalog.all) {
    if (c.id == countryId) {
      return StartCountry(
        id: c.id,
        name: nameOf(c.id, c.name),
        flag: startCountryFlag(c.id, c.name),
      );
    }
  }
  return null;
}

/// Whether "Another country" shows under the buttons: always on the general
/// form (every other country of the catalog is there), on a business's own
/// link only when it ships to more countries than there are buttons.
bool showsAnotherCountry({
  required bool viaBusiness,
  required int servedCount,
  required int quickCount,
}) => !viaBusiness || servedCount > quickCount;

/// Whether the chosen country offers "Change": not on a business's own link
/// that ships to that one country only (there is nothing else to choose).
bool canChangeCountry({required bool viaBusiness, required int servedCount}) =>
    !viaBusiness || servedCount > 1;

/// What the barrel link does on the items part of the form.
enum StartingBarrel {
  /// Put one barrel in the basket.
  add,

  /// Barrels are not offered here (Air): keep the wish for a Sea basket.
  wait,

  /// Never (not from the barrel link, or the basket already has something).
  skip,
}

/// The starting barrel for someone who came from the barrel link: one barrel
/// in an empty basket where barrels are offered. The form asks once: after
/// [StartingBarrel.add] or [StartingBarrel.skip] it never adds one again, so
/// a removed barrel stays removed.
StartingBarrel startingBarrel({
  required bool fromBarrelLink,
  required bool barrelOffered,
  required bool basketEmpty,
}) {
  if (!fromBarrelLink || !basketEmpty) return StartingBarrel.skip;
  return barrelOffered ? StartingBarrel.add : StartingBarrel.wait;
}

/// What a tap on "Bring it in" / "Collect from me" does.
enum HandoffTap {
  /// Move on at once (the prices come into view), like the Sea / Air photo
  /// buttons.
  go,

  /// Stay: Collect still needs its pickup address on this part, or nothing
  /// is in the basket yet to price.
  stay,
}

/// "Bring it in" moves on at once; "Collect from me" moves on only once its
/// pickup address is in. Nothing moves on while the basket is empty.
HandoffTap handoffTap({
  required String handoff,
  required bool pickupAddressReady,
  required bool hasItems,
}) {
  if (!hasItems) return HandoffTap.stay;
  final ready =
      handoff == requestHandoffBringIn ||
      (handoff == requestHandoffCollect && pickupAddressReady);
  return ready ? HandoffTap.go : HandoffTap.stay;
}
