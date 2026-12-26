// "Sea or Air?" is always asked, and a mode nobody offers to that country says
// so and offers a way out (docs/SHIP_MODE_CHOICE.md). Pure rules, mirroring
// admin_web/src/lib/ship-mode-choice.ts; the form only draws them.

import 'package_request_compare.dart' show offeredForMode, shipsByMode;
import 'package_requests.dart' show RequestOption;

/// Land neighbours, by catalog id. A CURATED list (West Africa, where Laawol's
/// businesses ship): it only decides which nearby country is suggested, and a
/// suggestion is shown only when a business really ships there by that mode.
const nearbyCountries = <String, List<String>>{
  'benin': ['togo', 'nigeria', 'burkina-faso', 'niger'],
  'burkina-faso': ['mali', 'niger', 'benin', 'togo', 'ghana', 'c-te-d-ivoire'],
  'c-te-d-ivoire': ['liberia', 'guinea', 'mali', 'burkina-faso', 'ghana'],
  'gambia': ['senegal'],
  'ghana': ['c-te-d-ivoire', 'burkina-faso', 'togo'],
  'guinea': [
    'sierra-leone',
    'liberia',
    'guinea-bissau',
    'senegal',
    'mali',
    'c-te-d-ivoire',
  ],
  'guinea-bissau': ['senegal', 'guinea'],
  'liberia': ['sierra-leone', 'guinea', 'c-te-d-ivoire'],
  'mali': [
    'senegal',
    'guinea',
    'c-te-d-ivoire',
    'burkina-faso',
    'niger',
    'mauritania',
  ],
  'mauritania': ['senegal', 'mali'],
  'niger': ['nigeria', 'benin', 'burkina-faso', 'mali'],
  'nigeria': ['benin', 'niger'],
  'senegal': ['gambia', 'guinea-bissau', 'guinea', 'mali', 'mauritania'],
  'sierra-leone': ['guinea', 'liberia'],
  'togo': ['ghana', 'benin', 'burkina-faso'],
};

/// At most this many nearby countries are suggested.
const nearbyLimit = 2;

/// A nearby country a business ships to by the wanted mode.
class NearbyCountry {
  const NearbyCountry({required this.id, required this.name});

  final String id;

  /// The English catalog name; the screen localizes it.
  final String name;
}

/// What to say when the customer's mode is not offered to their country.
class ModeGap {
  const ModeGap({
    required this.mode,
    required this.otherMode,
    required this.nearby,
  });

  /// The mode the customer asked for, which nobody offers to this country.
  final String mode;

  /// The other mode, when a business offers it to this country; else ''.
  final String otherMode;

  /// Nearby countries a business ships to by [mode], nearest first.
  final List<NearbyCountry> nearby;
}

/// The gap for [wanted] to [countryId], or null when it is offered (or
/// nothing is chosen yet). [options] is every business x country the
/// customer may send to.
ModeGap? modeGap(
  Iterable<RequestOption> options,
  String countryId,
  String wanted,
) {
  if (countryId.isEmpty || wanted.isEmpty) return null;
  if (_offeredTo(options, countryId, wanted)) return null;
  final other = wanted == 'air' ? 'sea' : 'air';
  final neighbours = nearbyCountries[countryId] ?? const <String>[];
  final found = <String, ({NearbyCountry country, int rank})>{};
  for (final option in options) {
    if (!shipsByMode(option, wanted)) continue;
    final rank = neighbours.indexOf(option.countryId);
    if (rank < 0 || option.countryId == countryId) continue;
    found.putIfAbsent(
      option.countryId,
      () => (
        country: NearbyCountry(
          id: option.countryId,
          name: option.countryName.isEmpty
              ? option.countryId
              : option.countryName,
        ),
        rank: rank,
      ),
    );
  }
  final sorted = found.values.toList()
    ..sort((a, b) => a.rank.compareTo(b.rank));
  return ModeGap(
    mode: wanted,
    otherMode: _offeredTo(options, countryId, other) ? other : '',
    nearby: [for (final f in sorted.take(nearbyLimit)) f.country],
  );
}

bool _offeredTo(Iterable<RequestOption> options, String countryId, String mode) =>
    offeredForMode(
      options.where((o) => o.countryId == countryId),
      mode,
    ).isNotEmpty;

/// Whether the form asks "How should it travel?" for this country: always,
/// except on a business's own link that offers one mode only.
bool modeIsAsked({
  required String countryId,
  required bool waiting,
  required bool viaBusiness,
  required bool airOffered,
  required bool seaOffered,
}) {
  if (countryId.isEmpty || waiting) return false;
  return viaBusiness ? airOffered && seaOffered : airOffered || seaOffered;
}

/// What a tap on the Sea or Air photo button does: `go` when a business
/// offers that mode there (the answer is kept and the form moves on), `gap`
/// when none does (the way out is shown and the customer stays).
String modeTap(
  Iterable<RequestOption> options,
  String countryId,
  String mode,
) => countryId.isNotEmpty && _offeredTo(options, countryId, mode)
    ? 'go'
    : 'gap';
