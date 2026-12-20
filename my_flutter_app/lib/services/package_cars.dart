/// One door (docs/ONE_DOOR.md): a car is a piece of a package request, not a
/// separate transport request. Pure logic, no Firebase and no widgets: the car
/// the customer is adding, its checks (the server's `car_invalid`), the VIN,
/// the piece the server takes, which businesses take cars, and the words a
/// summary is made of. Mirrors `admin_web/src/lib/package-cars.ts`.
///
/// Words that are shown come from the caller as [CarWords] (built from
/// `AppLocalizations`), so nothing here hardcodes copy.
library;

import 'car_form_lists.dart' show cleanCarText;

/// The single switch for the one door. `true`: "Send a package" is the only
/// way a customer starts a car transport (the old "Transport a car" row opens
/// it with a car added) and the form is titled "Send a package or a car".
/// `false`: the two doors as before. Existing transport requests, their
/// screens and routes never depend on this.
const bool kOneDoorCars = true;

/// The server's cap on cars in one request.
const int maxRequestCars = 3;

/// The oldest model year the form offers and accepts (the server takes back
/// to 1950; the list and the check agree on 1960).
const int oldestCarYear = 1960;

/// The most photos one car carries (the server's per-piece cap).
const int maxCarPhotos = 5;

/// The piece kind a car travels as.
const String requestPieceCar = 'car';

/// "open" / "enclosed", or '' for no preference.
const List<String> carTransportChoices = ['open', 'enclosed'];

/// A car the customer is adding, as typed: the picked make, model and year
/// (strings, as the drop-downs give them), whether it drives, an optional VIN
/// and an optional open / enclosed choice, and its photos: how many are on
/// the form ([photoCount], counted before they are uploaded) and the Storage
/// paths of the ones already uploaded ([photoPaths]).
class BasketCar {
  const BasketCar({
    this.make = '',
    this.model = '',
    this.year = '',
    this.runs = true,
    this.vin = '',
    this.transport = '',
    this.photoCount = 0,
    this.photoPaths = const [],
  });

  final String make;
  final String model;
  final String year;
  final bool runs;
  final String vin;
  final String transport;

  /// A car needs at least one photo (docs/ONE_DOOR.md, "A car needs a
  /// photo"): a made-up car makes real businesses do real work.
  final int photoCount;
  final List<String> photoPaths;

  BasketCar copyWith({
    String? make,
    String? model,
    String? year,
    bool? runs,
    String? vin,
    String? transport,
    int? photoCount,
    List<String>? photoPaths,
  }) => BasketCar(
    make: make ?? this.make,
    model: model ?? this.model,
    year: year ?? this.year,
    runs: runs ?? this.runs,
    vin: vin ?? this.vin,
    transport: transport ?? this.transport,
    photoCount: photoCount ?? this.photoCount,
    photoPaths: photoPaths ?? this.photoPaths,
  );

  /// "2015 Toyota Camry": what the server writes as the piece's description.
  String get description =>
      carDescription(year: year, make: make, model: model);

  /// Make, model and year are all picked and the year is one the server takes.
  bool complete({int? nowYear}) => carLineComplete(this, nowYear: nowYear);

  /// The car as the details a stored piece carries (for the summaries).
  CarDetails get details => CarDetails(
    year: int.tryParse(year.trim()) ?? 0,
    make: make.trim(),
    model: model.trim(),
    runs: runs,
    vin: vin.trim().toUpperCase(),
    transport: carTransportOf(transport),
  );
}

/// What a stored or public car piece carries (`piece.car`), read defensively.
class CarDetails {
  const CarDetails({
    required this.year,
    required this.make,
    required this.model,
    this.runs = true,
    this.vin = '',
    this.transport = '',
  });

  final int year;
  final String make;
  final String model;
  final bool runs;
  final String vin;

  /// `open`, `enclosed` or ''.
  final String transport;

  String get name =>
      carDescription(year: year > 0 ? year : '', make: make, model: model);
}

String _text(Object? value, [int max = 200]) {
  final text = value == null ? '' : value.toString().trim();
  return text.length > max ? text.substring(0, max) : text;
}

/// "open" / "enclosed", anything else ''.
String carTransportOf(Object? value) {
  final text = _text(value, 20);
  return carTransportChoices.contains(text) ? text : '';
}

/// A piece's `car` map read back; null when the piece carries none.
CarDetails? readCarDetails(Object? piece) {
  if (piece is! Map) return null;
  final car = piece['car'];
  if (car is! Map) return null;
  final year = car['year'];
  return CarDetails(
    year: year is num ? year.toInt() : int.tryParse(_text(year, 6)) ?? 0,
    make: _text(car['make'], 60),
    model: _text(car['model'], 80),
    runs: car['runs'] != false,
    vin: _text(car['vin'], 17).toUpperCase(),
    transport: carTransportOf(car['transport']),
  );
}

/// "2015 Toyota Camry", blanks left out.
String carDescription({
  Object? year = '',
  String make = '',
  String model = '',
}) => [
  _text(year, 6),
  _text(make, 60),
  _text(model, 80),
].where((part) => part.isNotEmpty).join(' ');

// ---------------------------------------------------------------------------
// The VIN.
// ---------------------------------------------------------------------------

final _vinChars = RegExp(r'[^A-Z0-9]');
final _vinFull = RegExp(r'^[A-HJ-NPR-Z0-9]{17}$');

/// A VIN as typed: letters and digits only, capitals, at most 17.
String cleanVin(String typed) {
  final upper = typed.toUpperCase().replaceAll(_vinChars, '');
  return upper.length > 17 ? upper.substring(0, 17) : upper;
}

/// A VIN is 17 letters and digits, never I, O or Q. Blank is fine: it is
/// optional.
bool vinProblem(String vin) {
  final value = vin.trim().toUpperCase();
  return value.isNotEmpty && !_vinFull.hasMatch(value);
}

// ---------------------------------------------------------------------------
// Checks, and the piece the server takes.
// ---------------------------------------------------------------------------

bool carLineComplete(BasketCar car, {int? nowYear}) {
  final year = int.tryParse(car.year.trim());
  final latest = (nowYear ?? DateTime.now().year) + 1;
  return car.make.trim().isNotEmpty &&
      car.model.trim().isNotEmpty &&
      year != null &&
      year >= oldestCarYear &&
      year <= latest;
}

/// What is wrong with one car: `car_invalid` and `car_photo_required` (the
/// server's codes), `too_many_photos`, and `car_vin_invalid` (the form's own).
List<String> carLineProblems(BasketCar car, {int? nowYear}) => [
  if (!carLineComplete(car, nowYear: nowYear)) 'car_invalid',
  if (vinProblem(car.vin)) 'car_vin_invalid',
  if (car.photoCount <= 0) 'car_photo_required',
  if (car.photoCount > maxCarPhotos) 'too_many_photos',
];

/// The cars of a request, checked together: each car's own problems and
/// `too_many_cars` past three. Each code once.
List<String> carsProblems(List<BasketCar> cars, {int? nowYear}) {
  final out = <String>[];
  void add(String code) {
    if (!out.contains(code)) out.add(code);
  }

  if (cars.length > maxRequestCars) add('too_many_cars');
  for (final car in cars) {
    carLineProblems(car, nowYear: nowYear).forEach(add);
  }
  return out;
}

/// The piece the server takes:
/// `{kind: "car", car: {year, make, model, runs, vin?, transport?},
/// photoPaths?}`. The VIN and the transport are left out unless given; the
/// photos are the uploaded paths.
Map<String, Object?> carPiecePayload(BasketCar car) {
  final vin = car.vin.trim().toUpperCase();
  final transport = carTransportOf(car.transport);
  final photos = [
    for (final path in car.photoPaths)
      if (path.trim().isNotEmpty) path.trim(),
  ];
  return {
    'kind': requestPieceCar,
    if (photos.isNotEmpty) 'photoPaths': photos.take(maxCarPhotos).toList(),
    'car': {
      'year': int.tryParse(car.year.trim()) ?? 0,
      // The server takes 1-40 characters of free text for each (a make or
      // model typed under "Other (type it)").
      'make': cleanCarText(car.make),
      'model': cleanCarText(car.model),
      'runs': car.runs,
      if (vin.isNotEmpty) 'vin': vin,
      if (transport.isNotEmpty) 'transport': transport,
    },
  };
}

// ---------------------------------------------------------------------------
// Which businesses take cars.
// ---------------------------------------------------------------------------

/// Whether to offer the Car group at all: at least one business here takes
/// cars (never a dead end). [takes] answers for one business, about the
/// country: a car never goes by air ([mode]), whoever ships it by sea.
bool carsOffered<T>(
  Iterable<T> options,
  bool Function(T) takes, {
  required String mode,
}) => mode != 'air' && options.any(takes);

/// A request to ONE business that does not take cars while a car is in the
/// basket: the customer must remove the car or pick another company (a car is
/// never dropped silently). The server's code for it is `car_not_offered`.
/// A request to ONE business that ships cars only while packages are in the
/// basket: `packages_not_offered`, or '' when nothing is left behind. Mirrors
/// `singleBusinessPackagesProblem` on the website.
String singleBusinessPackagesProblem({
  required bool carsOnly,
  required int nonCarPieces,
}) => carsOnly && nonCarPieces > 0 ? 'packages_not_offered' : '';

bool singleBusinessLacksCars({required bool takesCars, required int cars}) =>
    cars > 0 && !takesCars;

/// Businesses for the "The car goes only to X and Y" line: names in order.
String joinNames(List<String> names, String and) {
  if (names.length <= 1) return names.isEmpty ? '' : names.first;
  return '${names.sublist(0, names.length - 1).join(', ')} $and ${names.last}';
}

// ---------------------------------------------------------------------------
// Words.
// ---------------------------------------------------------------------------

/// The fixed words a car summary is made of (from `AppLocalizations`).
class CarWords {
  const CarWords({
    this.car = 'Car',
    this.runsYes = 'Runs: Yes',
    this.runsNo = 'Runs: No',
    this.vin = 'VIN {vin}',
    this.open = 'Open transport',
    this.enclosed = 'Enclosed transport',
  });

  final String car;
  final String runsYes;
  final String runsNo;

  /// With `{vin}` where the number goes.
  final String vin;
  final String open;
  final String enclosed;

  String transportText(String transport) => switch (transport) {
    'open' => open,
    'enclosed' => enclosed,
    _ => '',
  };
}

/// The details under a car's name: "Runs: Yes", "VIN ...", "Open transport".
/// Nothing is invented: only what the customer gave.
List<String> carDetailLines(CarDetails details, CarWords words) => [
  details.runs ? words.runsYes : words.runsNo,
  if (details.vin.isNotEmpty) words.vin.replaceAll('{vin}', details.vin),
  if (words.transportText(details.transport).isNotEmpty)
    words.transportText(details.transport),
];

/// "2015 Toyota Camry · Runs: Yes · VIN ... · Open transport".
String carSummaryLine(CarDetails details, CarWords words) => [
  details.name.isEmpty ? words.car : details.name,
  ...carDetailLines(details, words),
].join(' · ');

/// One line per car of a basket (for the form, the review and the sent
/// screen).
List<String> carSummaryLines(List<BasketCar> cars, CarWords words) => [
  for (final car in cars) carSummaryLine(car.details, words),
];
