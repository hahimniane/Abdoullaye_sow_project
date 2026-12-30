/// A company's phone number on the customer's screens of "Send a package"
/// (docs/BUSINESS_NUMBERS.md): the compare rows, the price cards and the
/// chosen company. Pure - the widgets are in
/// `widgets/business_phone_widgets.dart`.
///
/// The server decides who gets a number (a signed-in account, never a
/// guest) and sends it as saved (`businessPhone`) and as +E.164
/// (`businessPhoneE164`, '' when it is not a clear number). WhatsApp needs
/// the +E.164 one; Call works with either.
library;

import '../data/country_catalog.dart' show CountryCatalog, foldForSearch;
import 'business_card.dart' show cardPhoneDisplay;
import 'package_codes.dart' show packagePhoneCallUri, packageWhatsAppUri;

/// What the screens show and open for one company's number.
class BusinessPhone {
  const BusinessPhone({
    required this.display,
    required this.call,
    this.whatsApp,
  });

  /// "(914) 677-4969" for a US number, the number as saved otherwise.
  final String display;

  /// `tel:` - the +E.164 number when the server sent one.
  final Uri call;

  /// `https://wa.me/<digits>`, only from the +E.164 number; null without
  /// one, so a local number never opens a chat with a stranger abroad.
  final Uri? whatsApp;

  /// Null when there is nothing to dial: no number, or the server sent none
  /// (a guest, an older server).
  static BusinessPhone? of(String phone, {String e164 = ''}) {
    final saved = phone.trim();
    final full = e164.trim();
    final call = packagePhoneCallUri(full.isNotEmpty ? full : saved);
    if (call == null) return null;
    final display = cardPhoneDisplay(saved.isNotEmpty ? saved : full);
    return BusinessPhone(
      display: display.isEmpty ? (saved.isNotEmpty ? saved : full) : display,
      call: call,
      whatsApp: full.isEmpty ? null : packageWhatsAppUri(full),
    );
  }
}

// ---------------------------------------------------------------------------
// One number per country (docs/BUSINESS_NUMBERS.md "One number per country").
// The same matching as the server's business_phone.js `countryIso` /
// `phoneForCountry`: Keren answers Guinea customers on one phone and Côte
// d'Ivoire customers on another.
// ---------------------------------------------------------------------------

/// A country id or name as one key: lower case, no accents, words joined by
/// "-" ("Côte d'Ivoire" -> "cote-d-ivoire").
String businessCountryKey(Object? raw) => foldForSearch(
  (raw ?? '').toString(),
).replaceAll(RegExp(r'[^a-z0-9]+'), '-').replaceAll(RegExp(r'^-+|-+$'), '');

// Other ways the same countries are written (French names, the old slug).
const _countryAliases = <String, String>{
  'ivory-coast': 'CI',
  'cote-divoire': 'CI',
  'guinee': 'GN',
  'guinee-conakry': 'GN',
  'guinea-conakry': 'GN',
  'usa': 'US',
  'etats-unis': 'US',
};

// Every catalog country by its id and its name. Exact keys only: "Equatorial
// Guinea" and "Guinea-Bissau" are not Guinea.
final Map<String, String> _isoByKey = () {
  final map = Map<String, String>.of(_countryAliases);
  for (final country in CountryCatalog.all) {
    final code = country.code;
    if (code == null || code.isEmpty) continue;
    map[businessCountryKey(country.id)] = code;
    map[businessCountryKey(country.name)] = code;
  }
  return map;
}();

final Set<String> _isoCodes = {
  for (final country in CountryCatalog.all)
    if (country.code != null) country.code!.toUpperCase(),
};

/// The ISO alpha-2 code of a country given by any of its [id], [name] or
/// [code] (checked in the server's order: code, id, name); '' when none is
/// a country.
String businessCountryIso({String? id, String? name, String? code}) {
  for (final raw in [code, id, name]) {
    final key = businessCountryKey(raw);
    if (key.isEmpty) continue;
    if (RegExp(r'^[a-z]{2}$').hasMatch(key) &&
        _isoCodes.contains(key.toUpperCase())) {
      return key.toUpperCase();
    }
    final iso = _isoByKey[key];
    if (iso != null) return iso;
  }
  return '';
}

/// Whether a saved company number can be rung, as the server's
/// `businessPhoneE164`: a +E.164 number, or a US one of 10 digits (or 1 +
/// 10) in the NANP shape.
bool usableBusinessPhone(Object? raw) {
  final typed = (raw ?? '').toString().trim();
  if (typed.isEmpty) return false;
  if (typed.startsWith('+')) {
    return RegExp(r'^\+[1-9]\d{7,14}$').hasMatch(typed);
  }
  final digits = typed.replaceAll(RegExp(r'[\s().\-\u00a0]'), '');
  if (!RegExp(r'^\d+$').hasMatch(digits)) return false;
  final national = digits.length == 11 && digits.startsWith('1')
      ? digits.substring(1)
      : digits;
  if (national.length != 10) return false;
  return RegExp(r'^[2-9]\d{2}[2-9]\d{6}$').hasMatch(national);
}

/// The business's `countryPhones` entry for one country (keys may be ids,
/// names or ISO codes: "guinea", "gn", "c-te-d-ivoire", "ci") when it is a
/// usable number; '' otherwise, so the caller keeps its own fallback.
String countryPhoneEntry(
  Object? countryPhones, {
  String? id,
  String? name,
  String? code,
}) {
  final iso = businessCountryIso(id: id, name: name, code: code);
  if (iso.isEmpty || countryPhones is! Map) return '';
  for (final entry in countryPhones.entries) {
    final value = entry.value;
    if (value is! String) continue;
    if (businessCountryIso(id: entry.key?.toString()) == iso &&
        usableBusinessPhone(value)) {
      return value.trim();
    }
  }
  return '';
}

/// The number a customer of one country gets for a company: its
/// `countryPhones` entry for that country, else its `phone` (the server's
/// `phoneForCountry`).
String phoneForCountry(
  Map<String, dynamic>? business, {
  String? id,
  String? name,
  String? code,
}) {
  final entry = countryPhoneEntry(
    business?['countryPhones'],
    id: id,
    name: name,
    code: code,
  );
  if (entry.isNotEmpty) return entry;
  return (business?['phone'] ?? '').toString().trim();
}

/// A destination row read straight from Firestore (the app's fallback when
/// the options callable is unavailable, `BusinessDestinationOption
/// .fromFirestoreData`): the business's `countryPhones` entry for this
/// destination ([destinationId], the row's `name` / `code`), else the row's
/// `businessPhone` snapshot, else the business's `phone`.
String? destinationRowPhone(
  String destinationId,
  Map<String, dynamic> data,
  Map<String, dynamic> business,
) {
  final country = countryPhoneEntry(
    business['countryPhones'],
    id: destinationId,
    name: data['name'] as String?,
    code: data['code'] as String?,
  );
  if (country.isNotEmpty) return country;
  return data['businessPhone'] as String? ?? business['phone'] as String?;
}
