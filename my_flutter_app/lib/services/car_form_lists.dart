/// The make / model / year lists on the customer's request form. The car
/// catalog itself (`assets/data/car_models_flutter.json`, read by `CarCatalog`)
/// is shared with other features and is NOT edited here: this file only filters
/// what this form offers, adds the common makes the catalog lacks, and gives
/// every list a way out ("Other (type it)") so no customer is stuck. Mirrors
/// `admin_web/src/lib/car-form-lists.ts`.
library;

/// The value of the "Other (type it)" option (never a make or model name).
const String carOtherValue = '__other__';

/// The longest make or model the server accepts (`LIMIT.CAR_TEXT` in
/// `package_requests.js`).
const int carTextMax = 40;

/// The oldest year this form offers (the server accepts back to 1950).
const int formOldestCarYear = 1960;

/// Makes nobody ships to West Africa from here; hidden on this form only.
const hiddenCarMakes = <String>[
  'Wolseley',
  'Zil',
  'Packard',
  'Moskvitch',
  'Iran Khodro',
  'Hima (Huawei/Changan)',
];

/// Models of the catalog that are not cars a customer sends (1930s-40s
/// codes), per make.
const hiddenCarModels = <String, List<String>>{
  'Toyota': ['AA', 'AB', 'AC'],
};

/// Common makes the catalog lacks; their models are typed ("Other").
const extraCarMakes = <String>[
  'Peugeot',
  'Tata',
  'Mahindra',
  'Daihatsu',
  'Hino',
  'Scion',
];

List<String> _sorted(Iterable<String> names) {
  final seen = <String>{};
  final out = [
    for (final n in names)
      if (seen.add(n)) n,
  ];
  out.sort((a, b) => a.toLowerCase().compareTo(b.toLowerCase()));
  return out;
}

/// The makes the form offers: the catalog's without the hidden ones, plus the
/// common ones it lacks.
List<String> formCarMakes(List<String> catalogMakes) {
  final hidden = {for (final m in hiddenCarMakes) m.toLowerCase()};
  final kept = [
    for (final m in catalogMakes)
      if (!hidden.contains(m.toLowerCase())) m,
  ];
  final lower = {for (final m in kept) m.toLowerCase()};
  return _sorted([
    ...kept,
    for (final m in extraCarMakes)
      if (!lower.contains(m.toLowerCase())) m,
  ]);
}

/// The models of [make] the form offers (the catalog's without the hidden).
List<String> formCarModels(String make, List<String> catalogModels) {
  final hidden = {
    for (final m in hiddenCarModels[make] ?? const <String>[]) m.toLowerCase(),
  };
  return [
    for (final m in catalogModels)
      if (!hidden.contains(m.toLowerCase())) m,
  ];
}

/// Every year from next year back to [formOldestCarYear] (a model's catalog
/// range is a hint, never a wall).
List<String> formCarYears(int nowYear) => [
  for (var y = nowYear + 1; y >= formOldestCarYear; y--) '$y',
];

/// What a typed make or model is stored as: trimmed, one space between
/// words, at most [carTextMax] characters.
String cleanCarText(String value) {
  final text = value.replaceAll(RegExp(r'\s+'), ' ').trim();
  return text.length > carTextMax ? text.substring(0, carTextMax) : text;
}

/// A typed value as the person is typing it (spaces kept inside, capped).
String typingCarText(String value) {
  final text = value.replaceAll(RegExp(r'\s{2,}'), ' ').trimLeft();
  return text.length > carTextMax ? text.substring(0, carTextMax) : text;
}

/// Whether a stored make / model is one the lists offer (else the field
/// shows as "Other (type it)").
bool carNameListed(String value, Iterable<String> offered) {
  final target = value.trim().toLowerCase();
  return target.isNotEmpty && offered.any((n) => n.toLowerCase() == target);
}

/// The spelling the list uses for [value], or '' when it is not listed.
String canonicalListed(String value, Iterable<String> offered) {
  final target = value.trim().toLowerCase();
  if (target.isEmpty) return '';
  for (final name in offered) {
    if (name.toLowerCase() == target) return name;
  }
  return '';
}

/// Which of a car's three fields are empty, for the red outline and the
/// message of that field.
({bool make, bool model, bool year}) emptyCarFields({
  required String make,
  required String model,
  required String year,
}) => (
  make: cleanCarText(make).isEmpty,
  model: cleanCarText(model).isEmpty,
  year: year.trim().isEmpty,
);
