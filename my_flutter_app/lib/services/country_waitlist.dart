import 'dart:async';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';

import '../data/country_catalog.dart';
import '../models/destination_country.dart';
import 'package_requests.dart';
import 'waiting_package_service.dart' show callContainerCallable;

// "Tell me when you ship to my country" (the website's country-waitlist.ts):
// the destination picker offers every country; one nobody ships to opens a
// screen of its own instead of the normal flow. Pure logic: the widget only
// draws it.

const waitlistDefaultFrom = 'United States';
const waitlistMaxText = 80;

/// How long Send waits before the form gives up and lets the person retry.
const waitlistTimeout = Duration(seconds: 20);

/// The id the catalog (and the server) gives a country name: lower case,
/// every run of other characters becomes one dash. The same rule that made
/// the catalog's ids (`Côte d'Ivoire` -> `c-te-d-ivoire`).
String countrySlug(String name) => name
    .toLowerCase()
    .replaceAll(RegExp(r'[^a-z0-9]+'), '-')
    .replaceAll(RegExp(r'^-+|-+$'), '');

/// The catalog ids somebody ships to: an option's country id, or the id its
/// name stands for (an old spelling still counts).
Set<String> servedCountryIds(RequestOptions options) => {
  for (final option in options.options) ...{
    option.countryId,
    countrySlug(option.countryName),
  },
};

/// True when a country is picked and no business ships there (any mode).
bool needsWaitlist(RequestOptions options, String countryId) {
  if (countryId.isEmpty) return false;
  return !servedCountryIds(options).contains(countryId);
}

/// The catalog countries nobody ships to, A to Z by [nameOf] (the catalog's
/// own name when null: the app has no French country names).
List<DestinationCountry> otherCountries(
  RequestOptions options, {
  String Function(DestinationCountry country)? nameOf,
}) {
  final served = servedCountryIds(options);
  final label = nameOf ?? (c) => c.name;
  return [
    for (final c in CountryCatalog.all)
      if (!served.contains(c.id)) c,
  ]..sort((a, b) => label(a).toLowerCase().compareTo(label(b).toLowerCase()));
}

/// The catalog country with this id, else null.
DestinationCountry? catalogCountryById(String id) {
  for (final c in CountryCatalog.all) {
    if (c.id == id) return c;
  }
  return null;
}

class WaitlistForm {
  const WaitlistForm({
    this.name = '',
    this.phone = '',
    this.fromText = waitlistDefaultFrom,
    this.itemKind = '',
    this.consent = false,
  });

  final String name;
  final String phone;
  final String fromText;
  final String itemKind;
  final bool consent;
}

/// The refusal codes the form would get from the server, found on the phone
/// first. Only the number is asked (owner 12/19); a name already known goes
/// along, and what they send is optional.
List<String> waitlistProblems(WaitlistForm form) => [
  if (!isRequestPhone(form.phone)) 'phone_invalid',
  if (!form.consent) 'consent_required',
  if (form.name.trim().length > waitlistMaxText ||
      form.fromText.trim().length > waitlistMaxText)
    'text_too_long',
];

/// The catalog id the waiting list keeps for a picked country: an option
/// may carry an old spelling ("sierra_leone"); its name still says which.
String waitlistCountryId(RequestOptions options, String countryId) {
  if (catalogCountryById(countryId) != null) return countryId;
  for (final option in options.options) {
    if (option.countryId != countryId) continue;
    final slug = countrySlug(option.countryName);
    if (catalogCountryById(slug) != null) return slug;
  }
  return countryId;
}

/// What `joinCountryWaitlist` is sent. [way] (`air` / `sea`): only that way
/// is missing, the country is open the other way (12/21); it waits in its
/// own line on the server.
Map<String, Object?> waitlistPayload(
  String countryId,
  WaitlistForm form,
  String lang, {
  String way = '',
}) => {
  'countryId': countryId,
  'name': form.name.trim(),
  'phone': form.phone.trim(),
  'fromText': form.fromText.trim().isEmpty
      ? waitlistDefaultFrom
      : form.fromText.trim(),
  'itemKind': form.itemKind,
  if (way == 'air' || way == 'sea') 'shipMode': way,
  'consent': form.consent,
  'lang': lang == 'fr' ? 'fr' : 'en',
  'source': 'app',
};

class WaitlistJoined {
  const WaitlistJoined({this.created = true});

  final bool created;
}

/// The call, behind a function so a widget test needs no Firebase.
typedef WaitlistJoiner =
    Future<WaitlistJoined> Function(Map<String, Object?> payload);

/// A refusal, as a reason code (`country_served`, `rate_limited`, ... or
/// `generic`).
class WaitlistFailure implements Exception {
  const WaitlistFailure(this.reason);

  final String reason;

  @override
  String toString() => 'WaitlistFailure($reason)';
}

const _knownReasons = {
  'country_invalid',
  'name_required',
  'phone_invalid',
  'item_kind_invalid',
  'consent_required',
  'text_too_long',
  'country_served',
  'rate_limited',
};

/// What an error from the call means: a reason code the screen has words
/// for, or `generic`.
String waitlistReasonOf(Object error) {
  if (error is WaitlistFailure) return error.reason;
  if (error is FirebaseFunctionsException) {
    final details = error.details;
    final reason = details is Map ? details['reason'] : null;
    if (reason is String && _knownReasons.contains(reason)) return reason;
    if (error.code == 'resource-exhausted') return 'rate_limited';
  }
  return 'generic';
}

/// The real call. A signed-out phone gets a guest session first, as Send does.
Future<WaitlistJoined> joinCountryWaitlist(
  Map<String, Object?> payload, {
  FirebaseAuth? auth,
  Future<Object?> Function(String name, Map<String, Object?> payload)? caller,
}) async {
  try {
    final a = auth ?? FirebaseAuth.instance;
    if (a.currentUser == null) await a.signInAnonymously();
    final data = await (caller ?? callContainerCallable)(
      'joinCountryWaitlist',
      payload,
    );
    final m = data is Map ? data : const {};
    if (m['success'] == false) throw const WaitlistFailure('generic');
    return WaitlistJoined(created: m['created'] != false);
  } on WaitlistFailure {
    rethrow;
  } catch (error) {
    throw WaitlistFailure(waitlistReasonOf(error));
  }
}
