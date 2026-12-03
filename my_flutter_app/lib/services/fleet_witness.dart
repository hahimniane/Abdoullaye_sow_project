// A driver's witness (docs/FLEET.md section 19): the person who comes with a
// new driver and vouches for them. Pure: no Firestore, no widgets.
//
// Mirrors functions/fleet_witness.js and admin_web/src/lib/fleet-witness.ts;
// the three read functions/test/fixtures/fleet-witness-cases.json.

const fleetWitnessRelations = ['family', 'friend', 'coworker', 'other'];
const fleetWitnessIdTypes = [
  'driver_license',
  'state_id',
  'passport',
  'tlc_license',
  'other',
];

String _text(Object? value, int max) {
  final t = (value ?? '').toString().trim();
  return t.length > max ? t.substring(0, max) : t;
}

Map<String, dynamic> _map(Object? value) =>
    value is Map ? Map<String, dynamic>.from(value) : const {};

/// A phone as the Fleet stores it (E.164, US by default).
String fleetWitnessPhone(Object? raw) {
  final digits = (raw ?? '').toString().replaceAll(RegExp(r'[^0-9]'), '');
  if (digits.isEmpty) return '';
  if (digits.length == 10) return '+1$digits';
  return '+$digits';
}

/// The witness as typed, trimmed and cut to size. Unknown pick-list values
/// become ''.
class FleetWitness {
  const FleetWitness({
    this.name = '',
    this.phone = '',
    this.relation = '',
    this.line1 = '',
    this.city = '',
    this.state = '',
    this.zip = '',
    this.idType = '',
    this.idNumber = '',
  });

  factory FleetWitness.fromRaw(Object? raw) {
    final w = _map(raw);
    final a = _map(w['address']);
    final relation = _text(w['relation'], 20);
    final idType = _text(w['idType'], 20);
    return FleetWitness(
      name: _text(w['name'], 120),
      phone: fleetWitnessPhone(w['phone']),
      relation: fleetWitnessRelations.contains(relation) ? relation : '',
      line1: _text(a['line1'], 160),
      city: _text(a['city'], 80),
      state: _text(a['state'], 40),
      zip: _text(a['zip'], 12),
      idType: fleetWitnessIdTypes.contains(idType) ? idType : '',
      idNumber: _text(w['idNumber'], 40),
    );
  }

  final String name, phone, relation, line1, city, state, zip;
  final String idType, idNumber;

  /// True when nothing at all was filled in.
  bool get isBlank =>
      name.isEmpty &&
      phone.isEmpty &&
      relation.isEmpty &&
      idType.isEmpty &&
      idNumber.isEmpty &&
      line1.isEmpty &&
      city.isEmpty &&
      state.isEmpty &&
      zip.isEmpty;

  /// The required parts still missing, in form order: name, phone, relation,
  /// address, idType, idNumber. The ZIP is optional.
  List<String> get missing => [
    if (name.isEmpty) 'name',
    if (phone.replaceAll(RegExp(r'[^0-9]'), '').length < 8) 'phone',
    if (relation.isEmpty) 'relation',
    if (line1.isEmpty || city.isEmpty || state.isEmpty) 'address',
    if (idType.isEmpty) 'idType',
    if (idNumber.isEmpty) 'idNumber',
  ];

  String get addressLine =>
      [line1, city, state, zip].where((p) => p.isNotEmpty).join(', ');

  /// The shape `driver_save` takes and `fleetDrivers.witness` keeps.
  Map<String, Object?> toMap() => {
    'name': name,
    'phone': phone,
    'relation': relation,
    'address': {'line1': line1, 'city': city, 'state': state, 'zip': zip},
    'idType': idType,
    'idNumber': idNumber,
  };
}

/// What saving a driver does with the witness: `keep`, `save` or `refuse`.
class FleetWitnessDecision {
  const FleetWitnessDecision.keep()
    : action = 'keep',
      witness = null,
      reason = '',
      missing = const [];
  const FleetWitnessDecision.save(FleetWitness this.witness)
    : action = 'save',
      reason = '',
      missing = const [];
  const FleetWitnessDecision.required(this.missing)
    : action = 'refuse',
      witness = null,
      reason = 'fleet_witness_required';
  const FleetWitnessDecision.same()
    : action = 'refuse',
      witness = null,
      reason = 'fleet_witness_same',
      missing = const [];

  final String action;
  final FleetWitness? witness;

  /// `fleet_witness_required` or `fleet_witness_same` when refused.
  final String reason;
  final List<String> missing;

  bool get refused => action == 'refuse';

  /// The shape of the shared cases' `expect`.
  Map<String, Object?> toJson() => {
    'action': action,
    if (action == 'save') 'witness': witness!.toMap(),
    if (refused) 'reason': reason,
    if (reason == 'fleet_witness_required') 'missing': missing,
  };
}

/// The server decides the same way (`witnessDecision`):
/// - [sent] false: an app from before witnesses; nothing changes.
/// - Adding a driver: the witness must be complete.
/// - Editing: a complete witness is saved; a blank one is accepted only when
///   the driver has none yet; a witness on file is never emptied.
/// - The witness is never the driver (same phone number).
FleetWitnessDecision fleetWitnessDecision(
  Object? raw, {
  bool sent = true,
  required bool adding,
  required String driverPhone,
  required bool hasWitness,
}) {
  if (!sent || raw == null) return const FleetWitnessDecision.keep();
  final witness = FleetWitness.fromRaw(raw);
  if (witness.isBlank) {
    if (!adding && !hasWitness) return const FleetWitnessDecision.keep();
    return FleetWitnessDecision.required(witness.missing);
  }
  final missing = witness.missing;
  if (missing.isNotEmpty) return FleetWitnessDecision.required(missing);
  if (driverPhone.isNotEmpty && witness.phone == driverPhone) {
    return const FleetWitnessDecision.same();
  }
  return FleetWitnessDecision.save(witness);
}
