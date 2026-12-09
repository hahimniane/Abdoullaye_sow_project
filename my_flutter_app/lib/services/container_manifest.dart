/// Containers, app side: what a business loaded into a shipping box, recorded
/// by the business itself rather than assembled from customer requests.
///
/// Mirrors `functions/container_manifest.js` rule for rule - the validation,
/// the state machine, the counts, the VIN conflict - so the phone refuses the
/// same things the server refuses, before the round trip, with the same code.
/// Pure Dart, tested without Firebase. The records the screen reads and the
/// joins it shows (search, the "in MSKU1234567" cross-link) live here too, so
/// they are tested the same way.
library;

import 'container_ship.dart';
import 'line_pieces.dart';
import 'lot_ledger.dart' show lotDateOf;
import 'package_proof.dart';
import 'phone_accounts.dart'
    show RecordPhoneFlags, recordPhoneFieldList, recordPhoneFlags;

// ---------------------------------------------------------------------------
// Sea or air (docs/AIR_PACKAGES.md §1).
// ---------------------------------------------------------------------------

/// A flight is a container marked air: the same list, labels, statuses and
/// messages, named by an air waybill instead of a container number. "sea" is
/// what every container was before the field.
const containerShipModeSea = 'sea';
const containerShipModeAir = 'air';
const containerShipModes = <String>[containerShipModeSea, containerShipModeAir];

/// An air waybill as stored: letters, digits and dashes, 6-20 of them, upper
/// case ("176-12345678"). Mirrors `AIR_WAYBILL`.
final RegExp airWaybillPattern = RegExp(r'^[A-Z0-9-]{6,20}$');
const containerMaxAirline = 60;

/// "air", or "sea" for anything else. Mirrors `shipModeOf`.
String containerShipModeOf(Object? value) =>
    (value ?? '').toString().trim().toLowerCase() == containerShipModeAir
        ? containerShipModeAir
        : containerShipModeSea;

/// An air waybill as the server stores it: upper case, spaces dropped.
/// Mirrors `airWaybillOf`.
String airWaybillOf(Object? value) {
  final s = (value ?? '').toString().trim();
  final cut = s.length > 40 ? s.substring(0, 40) : s;
  return cut.toUpperCase().replaceAll(RegExp(r'\s+'), '');
}

// ---------------------------------------------------------------------------
// Vocabulary shared with the server.
// ---------------------------------------------------------------------------

const containerStatusLoading = 'loading';
const containerStatusShipped = 'shipped';
const containerStatusArrived = 'arrived';

const containerStatuses = <String>[
  containerStatusLoading,
  containerStatusShipped,
  containerStatusArrived,
];

/// Where a package stands while no container has it yet: dropped off at the
/// counter, `containerId: ""`, `containerStatus: "waiting"`. A line's stage,
/// never a container's state - it is deliberately not in [containerStatuses],
/// which are the three a container itself can be in.
const containerLineStatusWaiting = 'waiting';

/// The holder `openContainerHoldingVin` names when the car that already holds
/// its VIN is a package waiting for a container (there is no container id to
/// give). Mirrors the server's `WAITING_HOLDER`.
const containerWaitingHolder = 'waiting';

/// Longest side a package can have, in inches (the server's cap): a 40 ft
/// container is 480 in long, so anything over this is a typo.
const containerMaxDimensionIn = 600.0;

/// Most packages one `assignContainerLines` call takes.
const containerMaxAssignLines = 100;

/// Largest price or payment, in cents (the invoice ledger's `MAX_CENTS`).
const containerMaxCents = 100000000;

const containerLineKindCar = 'car';
const containerLineKindBarrels = 'barrels';
const containerLineKindOther = 'other';

const containerLineKinds = <String>[
  containerLineKindCar,
  containerLineKindBarrels,
  containerLineKindOther,
];

const containerOwnerCustomer = 'customer';
const containerOwnerStock = 'stock';

const containerOwnerKinds = <String>[
  containerOwnerCustomer,
  containerOwnerStock,
];

/// ISO 6346: four letters (owner code) and seven digits. Booking numbers and
/// bills of lading have no universal shape, so they live in their own field
/// and are never mistaken for a container number.
final RegExp isoContainerNumber = RegExp(r'^[A-Z]{4}\d{7}$');

const containerMaxText = 200;
const containerMaxLabel = 120;
const containerMaxNote = 500;
const containerMaxVin = 17;
const containerMinVin = 6;
const containerMaxQuantity = 999;

/// Every refusal the server can answer with. The screen maps each to its
/// own copy; anything outside this list is shown as the server sent it.
const containerRefusalCodes = <String>[
  'container_label_required',
  'container_number_invalid',
  // When it is planned to leave (docs/PACKAGE_PRICE_LIST.md §3).
  'planned_departure_invalid',
  'container_status_invalid',
  'container_transition_invalid',
  'destination_required',
  'container_empty',
  'container_locked',
  'container_has_lines',
  // A box shipped by mistake goes back to loading (owner only).
  'container_undo_not_shipped',
  'container_undo_has_cars',
  'container_undo_owner_only',
  'container_not_found',
  'line_not_found',
  'line_kind_invalid',
  'vin_required',
  'quantity_required',
  'description_required',
  'owner_kind_invalid',
  'customer_name_required',
  'receiver_name_required',
  'customer_phone_invalid',
  'receiver_phone_invalid',
  'vin_already_loaded',
  'vin_already_waiting',
  'move_target_not_loading',
  // Waiting packages (docs/WAITING_PACKAGES.md).
  'package_destination_required',
  'destination_mismatch',
  'container_destination_required',
  'size_invalid',
  'line_not_waiting',
  'line_is_waiting',
  'line_not_in_container',
  'line_ids_invalid',
  'line_has_payments',
  'price_invalid',
  'price_below_paid',
  // A collected request's line: the price may not go below its own pickup
  // fee, and the fee must be whole cents (docs/PACKAGE_REQUESTS.md §8.6).
  'price_below_pickup_fee',
  'pickup_fee_invalid',
  'price_required',
  'amount_required',
  'amount_too_large',
  'payment_method_invalid',
  'received_by_required',
  // The receiver named is not a person of this business (addWaitingPackage's
  // `payment`, recordContainerLinePayment).
  'received_by_invalid',
  'payment_exceeds_balance',
  'payment_not_found',
  'payment_already_reverted',
  // A shipping line outside lib/data/ocean_carrier_catalog.dart.
  'carrier_invalid',
  // An air waybill that is not 6-20 letters, digits or dashes
  // (docs/AIR_PACKAGES.md §2).
  'air_waybill_invalid',
  // "Ships by" (docs/AIR_PACKAGES.md §7): a package marked sea on a flight
  // (`ship_mode_mismatch`), or marked air on a sea container (the server
  // sends `ship_mode_mismatch` with `shipMode: "air"`; read as
  // `ship_mode_mismatch_air` by [parseContainerRefusal]); Ships by changed
  // on a package already on a container; a mode that is neither.
  'ship_mode_mismatch',
  'ship_mode_mismatch_air',
  'ship_mode_locked',
  'ship_mode_invalid',
  // Loading a package whose sender said "Something's wrong": a warning the
  // caller confirms with acknowledgeProblems (docs/AIR_PACKAGES.md §4.8).
  'sender_problem',
  // Pieces on lines (docs/WAITING_PACKAGES.md "Pieces", "Split across
  // containers"); the rules are lib/services/line_pieces.dart.
  'pieces_required',
  'pieces_too_many',
  'piece_kind_invalid',
  'piece_description_required',
  'piece_description_too_long',
  'piece_size_invalid',
  'piece_price_invalid',
  // Every customer package carries its price (docs/PACKAGE_PRICE_REQUIRED.md).
  'piece_price_required',
  'package_price_required',
  'piece_count_invalid',
  'line_has_parts',
  // Scan to load (docs/WAITING_PACKAGES.md "Scan to load"); the loading
  // screen's own words are in container_loading_screen.dart.
  'load_action_invalid',
  'scan_code_invalid',
  'scan_id_invalid',
  'scan_line_not_found',
  'line_delivered',
  'line_in_other_container',
];

String _text(Object? value, [int max = containerMaxText]) {
  final t = (value ?? '').toString().trim();
  return t.length > max ? t.substring(0, max) : t;
}

// ---------------------------------------------------------------------------
// Phones.
// ---------------------------------------------------------------------------

/// Formatting a person typed is theirs to type and ours to drop.
final RegExp _phoneFormatting = RegExp(r'[\s().-]');

/// 7-15 digits, the plus optional: the shape a stored phone may have.
final RegExp _storablePhone = RegExp(r'^\+?\d{7,15}$');

/// The full international form, `+<country code><number>`. WhatsApp can only
/// reach a number written this way; a local "622 11 22 33" is a number for a
/// person to dial, not one a message can be sent to. Mirrors
/// `INTERNATIONAL_PHONE`.
final RegExp internationalPhonePattern = RegExp(r'^\+[1-9]\d{7,14}$');

/// A phone as stored: formatting dropped, the leading plus kept. Anything
/// that is not 7-15 digits is returned as typed so the validator can name
/// it. Mirrors the server's `phone`.
String containerPhone(Object? value) {
  final raw = _text(value, 40);
  final compact = raw.replaceAll(_phoneFormatting, '');
  return _storablePhone.hasMatch(compact) ? compact : raw;
}

/// Whether [value] is a reachable international number. Mirrors
/// `isInternationalPhone`.
bool isInternationalPhone(Object? value) =>
    internationalPhonePattern.hasMatch(containerPhone(value));

/// Empty is fine (nobody to reach); anything else must look like a phone.
/// Local numbers are still accepted - older app versions send them - but
/// only an international one can be messaged. Mirrors `phoneAcceptable`.
bool containerPhoneAcceptable(Object? value) {
  final stored = containerPhone(value);
  if (stored.isEmpty) return true;
  return _storablePhone.hasMatch(stored);
}

/// A number the server will store but WhatsApp cannot reach: it looks like a
/// phone and is missing its country code. Empty and malformed numbers are
/// not this - the first has nobody to reach, the second is refused.
bool containerPhoneLacksCountryCode(Object? value) {
  final stored = containerPhone(value);
  return stored.isNotEmpty &&
      containerPhoneAcceptable(stored) &&
      !isInternationalPhone(stored);
}

/// A switch that is on unless it was explicitly turned off. Mirrors
/// `onUnlessOff`.
bool _onUnlessOff(Object? value) => value != false && value != 'false';

/// A stored price: whole cents above zero, else null ("no price yet").
/// Mirrors `priceCentsOf`.
int? _priceCents(Object? value) {
  if (value == null || (value is String && value.trim().isEmpty)) return null;
  final n = value is num ? value : num.tryParse(value.toString().trim());
  if (n == null || n is double && (n.isNaN || n.isInfinite)) return null;
  final cents = n.round();
  if (cents != n || cents <= 0 || cents > containerMaxCents) return null;
  return cents;
}

/// A stored paid amount: whole non-negative cents. Mirrors `paidCentsOf`.
int _paidCents(Object? value) {
  final n = value is num ? value : num.tryParse((value ?? '').toString());
  if (n == null || n is double && (n.isNaN || n.isInfinite)) return 0;
  final cents = n.round();
  return cents > 0 ? (cents > containerMaxCents ? containerMaxCents : cents) : 0;
}

/// Whole numbers above 0 from a stored list; anything else is dropped.
List<int> _intList(Object? raw) => [
      if (raw is Iterable)
        for (final v in raw)
          if (_positiveInt(v) > 0) _positiveInt(v),
    ];

int _positiveInt(Object? value) {
  final n = value is num
      ? value.toDouble()
      : double.tryParse((value ?? '').toString().trim());
  if (n == null || n.isNaN || n.isInfinite || n <= 0) return 0;
  return n.round();
}

// ---------------------------------------------------------------------------
// The container.
// ---------------------------------------------------------------------------

/// What staff typed for a container, before it is checked.
class ContainerDraft {
  const ContainerDraft({
    this.label = '',
    this.containerNumber = '',
    this.bookingReference = '',
    this.destinationCountryId = '',
    this.destinationCountryName = '',
    this.notes = '',
    this.shipMode = containerShipModeSea,
    this.airWaybill = '',
    this.airline = '',
    this.plannedDepartureDate = '',
  });

  final String label;
  final String containerNumber;
  final String bookingReference;
  final String destinationCountryId;
  final String destinationCountryName;
  final String notes;

  /// "YYYY-MM-DD" when it is planned to leave, else '' (optional).
  final String plannedDepartureDate;

  /// Sea or air; a flight carries its waybill and airline and no container
  /// number, a box the other way round.
  final String shipMode;
  final String airWaybill;
  final String airline;

  bool get isAir => containerShipModeOf(shipMode) == containerShipModeAir;
}

/// Error codes, every problem at once. Mirrors `validateContainer`.
List<String> validateContainer(ContainerDraft input) {
  final errors = <String>[];
  final air = input.isAir;
  // A flight has no container number: the box is the plane's.
  final number = air ? '' : _text(input.containerNumber, 20).toUpperCase();
  final waybill = air ? airWaybillOf(input.airWaybill) : '';
  // The working name is for the box that has no number yet; a container or
  // booking number (or the airline's waybill) is a name enough.
  if (_text(input.label, containerMaxLabel).isEmpty &&
      number.isEmpty &&
      waybill.isEmpty &&
      _text(input.bookingReference, 60).isEmpty) {
    errors.add('container_label_required');
  }
  if (number.isNotEmpty && !isoContainerNumber.hasMatch(number)) {
    errors.add('container_number_invalid');
  }
  if (waybill.isNotEmpty && !airWaybillPattern.hasMatch(waybill)) {
    errors.add('air_waybill_invalid');
  }
  // Optional; customers comparing businesses see it as the next departure.
  final planned = _text(input.plannedDepartureDate, 10);
  if (planned.isNotEmpty && !containerDayKeyValid(planned)) {
    errors.add('planned_departure_invalid');
  }
  return errors;
}

final _containerDayKey = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$');

/// Whether [key] is a real "YYYY-MM-DD" calendar day. Mirrors the server's
/// `plannedDateValid`.
bool containerDayKeyValid(String key) {
  final m = _containerDayKey.firstMatch(key);
  if (m == null) return false;
  final y = int.parse(m[1]!), mo = int.parse(m[2]!), d = int.parse(m[3]!);
  final date = DateTime.utc(y, mo, d);
  return date.year == y && date.month == mo && date.day == d;
}

/// The fields a business may set on a container, normalised the way the
/// server will store them. Mirrors `containerRecord`.
Map<String, String> containerRecord(ContainerDraft input) {
  final air = input.isAir;
  return {
    'label': _text(input.label, containerMaxLabel),
    'shipMode': air ? containerShipModeAir : containerShipModeSea,
    'containerNumber':
        air ? '' : _text(input.containerNumber, 20).toUpperCase(),
    'airWaybill': air ? airWaybillOf(input.airWaybill) : '',
    'airline': air ? _text(input.airline, containerMaxAirline) : '',
    'bookingReference': _text(input.bookingReference, 60).toUpperCase(),
    'destinationCountryId': _text(input.destinationCountryId, 60),
    'destinationCountryName':
        _text(input.destinationCountryName, containerMaxLabel),
    'notes': _text(input.notes, containerMaxNote),
    'plannedDepartureDate': _text(input.plannedDepartureDate, 10),
  };
}

/// A stored `containers/{id}` document, as the screen reads it.
class ShippingContainer {
  const ShippingContainer({
    required this.id,
    required this.businessId,
    required this.label,
    required this.containerNumber,
    required this.bookingReference,
    required this.destinationCountryId,
    required this.destinationCountryName,
    required this.status,
    required this.notes,
    required this.lineCount,
    this.deliveredCount = 0,
    required this.carCount,
    required this.barrelCount,
    required this.otherCount,
    required this.sailedAt,
    required this.arrivedAt,
    required this.createdByStaffId,
    required this.shippedByStaffId,
    required this.arrivedByStaffId,
    required this.createdAt,
    required this.updatedAt,
    this.carrierScac = '',
    this.carrierTrackingError = '',
    this.carrierTrackingFailedFor = '',
    this.trackingProvider = '',
    this.trackedContainerNumber = '',
    this.shipMode = containerShipModeSea,
    this.airWaybill = '',
    this.airline = '',
    this.plannedDepartureDate = '',
    this.mattresses = Mattresses.none,
    this.sailedOnDayKey = '',
  });

  final String id;
  final String businessId;
  final String label;
  final String containerNumber;
  final String bookingReference;
  final String destinationCountryId;
  final String destinationCountryName;
  final String status;
  final String notes;

  /// Sea or air (docs/AIR_PACKAGES.md §2): a flight is named by its air
  /// waybill and airline, never tracked on the ocean carrier feed, and
  /// called a "Shipment" on every screen.
  final String shipMode;
  final String airWaybill;
  final String airline;

  /// "YYYY-MM-DD" when staff planned its departure, else ''.
  final String plannedDepartureDate;

  /// The king and queen mattresses packed around the cars
  /// (docs/CONTAINER_SHIP_DAY.md). A flight carries none.
  final Mattresses mattresses;

  /// The day it sailed as staff gave it ("YYYY-MM-DD"), '' before it did or
  /// for a box shipped before the day was asked; see [sailedOn].
  final String sailedOnDayKey;

  /// The day it sailed: the stored day, else the New York day of [sailedAt].
  String get sailedOn => sailedDayKey(sailedOnDayKey, sailedAt);

  bool get isAir => shipMode == containerShipModeAir;

  /// The shipping line's SCAC: chosen by staff, or filled in by carrier
  /// tracking once it found the box. "" when neither.
  final String carrierScac;

  /// Why carrier tracking last failed for [carrierTrackingFailedFor]
  /// ("carrier_unknown" when it could not tell the line from the number).
  final String carrierTrackingError;
  final String carrierTrackingFailedFor;

  /// 'carrier_api' once the carrier feed follows [trackedContainerNumber].
  final String trackingProvider;
  final String trackedContainerNumber;
  final int lineCount;

  /// How many of its lines are marked delivered at the destination: kept by
  /// the delivery transaction beside [lineCount] and repaired by every
  /// recount (functions `containerLineDelivery`). Absent reads as 0.
  final int deliveredCount;
  final int carCount;
  final int barrelCount;
  final int otherCount;
  final DateTime? sailedAt;
  final DateTime? arrivedAt;
  final String createdByStaffId;
  final String shippedByStaffId;
  final String arrivedByStaffId;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  factory ShippingContainer.fromMap(String id, Map<String, dynamic> d) {
    final status = _text(d['status'], 20);
    return ShippingContainer(
      id: id,
      businessId: _text(d['businessId'], containerMaxLabel),
      label: _text(d['label'], containerMaxLabel),
      containerNumber: _text(d['containerNumber'], 20).toUpperCase(),
      bookingReference: _text(d['bookingReference'], 60),
      destinationCountryId: _text(d['destinationCountryId'], 60),
      destinationCountryName:
          _text(d['destinationCountryName'], containerMaxLabel),
      status: containerStatuses.contains(status)
          ? status
          : containerStatusLoading,
      notes: _text(d['notes'], containerMaxNote),
      lineCount: _positiveInt(d['lineCount']),
      deliveredCount: _positiveInt(d['deliveredCount']),
      carCount: _positiveInt(d['carCount']),
      barrelCount: _positiveInt(d['barrelCount']),
      otherCount: _positiveInt(d['otherCount']),
      sailedAt: lotDateOf(d['sailedAt']),
      arrivedAt: lotDateOf(d['arrivedAt']),
      createdByStaffId: _text(d['createdByStaffId'], containerMaxLabel),
      shippedByStaffId: _text(d['shippedByStaffId'], containerMaxLabel),
      arrivedByStaffId: _text(d['arrivedByStaffId'], containerMaxLabel),
      createdAt: lotDateOf(d['createdAt']),
      updatedAt: lotDateOf(d['updatedAt']),
      carrierScac: containerCarrierScac(d['carrierScac']),
      carrierTrackingError: _text(d['carrierTrackingError'], 300),
      carrierTrackingFailedFor: _text(d['carrierTrackingFailedFor'], 20),
      trackingProvider: _text(d['trackingProvider'], 40),
      trackedContainerNumber: _text(d['trackedContainerNumber'], 20),
      shipMode: containerShipModeOf(d['shipMode']),
      airWaybill: containerShipModeOf(d['shipMode']) == containerShipModeAir
          ? airWaybillOf(d['airWaybill'])
          : '',
      airline: containerShipModeOf(d['shipMode']) == containerShipModeAir
          ? _text(d['airline'], containerMaxAirline)
          : '',
      plannedDepartureDate: containerDayKeyValid(_text(d['plannedDepartureDate'], 10))
          ? _text(d['plannedDepartureDate'], 10)
          : '',
      mattresses: containerShipModeOf(d['shipMode']) == containerShipModeAir
          ? Mattresses.none
          : Mattresses.fromRaw(d['mattresses']),
      sailedOnDayKey: shipDayNumberOf(d['sailedOnDayKey']) != null
          ? _text(d['sailedOnDayKey'], 10)
          : '',
    );
  }

  bool get isLoading => status == containerStatusLoading;
  bool get isShipped => status == containerStatusShipped;
  bool get isArrived => status == containerStatusArrived;

  /// The number once the line has sent it (a flight: its waybill), the
  /// working name until then. "MSKU1234567" is what a tracking site wants;
  /// "Sailing 3 Oct, box 2" is what the yard calls it.
  String get displayName => isAir
      ? (airWaybill.isNotEmpty
          ? airWaybill
          : (label.isNotEmpty ? label : bookingReference))
      : containerNumber.isNotEmpty
          ? containerNumber
          : (label.isNotEmpty ? label : bookingReference);

  /// The identity a flight or a box carries beside its working name: the
  /// waybill or the container number, once there is one.
  String get reference => isAir ? airWaybill : containerNumber;

  bool get isEmpty => lineCount <= 0;
}

/// A SCAC as the server stores it. Mirrors `containerCarrierScac`.
String containerCarrierScac(Object? value) {
  final code =
      _text(value, 40).toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');
  return code.length > 10 ? code.substring(0, 10) : code;
}

/// Whether carrier tracking gave up on [container] because it could not tell
/// the shipping line from the number (a leasing prefix such as TCKU) and
/// nobody has chosen one since. Choosing it starts tracking: the server's
/// `shouldStartCarrierTracking` retries when the chosen line changed.
/// Mirrors the console's `containerCarrierNeedsChoice`.
bool containerCarrierNeedsChoice(ShippingContainer? container) {
  if (container == null) return false;
  // A flight is never on the ocean carrier feed (docs/AIR_PACKAGES.md §2).
  if (container.isAir) return false;
  final number = container.containerNumber;
  if (number.isEmpty || container.isArrived) return false;
  if (container.trackingProvider == 'carrier_api' &&
      container.trackedContainerNumber == number) {
    return false;
  }
  return container.carrierTrackingError == 'carrier_unknown' &&
      container.carrierTrackingFailedFor == number &&
      container.carrierScac.isEmpty;
}

/// Whether the container may move from its current state to the next one.
/// Forward only: a shipped box does not come back to the yard, and an arrived
/// one is closed. Shipping needs a destination and something on board.
/// Mirrors `containerTransitionRefusal`.
String? containerTransitionRefusal(
  ShippingContainer? current,
  String nextStatus,
  int lineCount,
) {
  final from = current?.status ?? containerStatusLoading;
  final to = _text(nextStatus, 20);
  if (!containerStatuses.contains(to)) return 'container_status_invalid';
  if (from == containerStatusLoading && to == containerStatusShipped) {
    if (_text(current?.destinationCountryId, 60).isEmpty) {
      return 'destination_required';
    }
    if (lineCount <= 0) return 'container_empty';
    return null;
  }
  if (from == containerStatusShipped && to == containerStatusArrived) {
    return null;
  }
  return 'container_transition_invalid';
}

/// True while structural fields may still change. Once shipped, the list and
/// its identity are the record of what was declared; only the notes stay
/// open. Mirrors `containerIsOpen`.
bool containerIsOpen(ShippingContainer? current) =>
    (current?.status ?? containerStatusLoading) == containerStatusLoading;

/// Why it cannot be deleted, or null. Mirrors `containerDeleteRefusal`.
String? containerDeleteRefusal(ShippingContainer? current, int lineCount) {
  if (!containerIsOpen(current)) return 'container_locked';
  if (lineCount > 0) return 'container_has_lines';
  return null;
}

/// Why a shipped container cannot go back to loading, or null. Mirrors
/// `containerUndoShipRefusal`: a loading one has nothing to undo, and an
/// arrived one with cars on it is closed (its cars are already out).
String? containerUndoShipRefusal(
  ShippingContainer? current,
  Iterable<ContainerLine> lines,
) {
  if (containerIsOpen(current)) return 'container_undo_not_shipped';
  final hasCars = lines.any((l) => l.kind == containerLineKindCar);
  if ((current?.status ?? '') == containerStatusArrived && hasCars) {
    return 'container_undo_has_cars';
  }
  return null;
}

/// Who may put a shipped container back to loading: the owner (a full-access
/// staff member counts as one) and Laawol's admins, never ordinary staff.
/// Mirrors `mayUndoShipped`.
bool mayUndoShipped({required bool isOwner, required bool isAdmin}) =>
    isOwner || isAdmin;

// ---------------------------------------------------------------------------
// A line on the list.
// ---------------------------------------------------------------------------

/// What staff typed for a line, before it is checked.
class ContainerLineDraft {
  const ContainerLineDraft({
    this.kind = '',
    this.vinNumber = '',
    this.carMake = '',
    this.carModel = '',
    this.carYear = '',
    this.quantity = 0,
    this.description = '',
    this.ownerKind = '',
    this.customerName = '',
    this.customerPhone = '',
    this.receiverName = '',
    this.receiverPhone = '',
    this.customerPhone2 = '',
    this.receiverPhone2 = '',
    this.notifyCustomer = true,
    this.notifyReceiver = true,
    this.senderIsReceiver = false,
    this.destinationCountryId = '',
    this.destinationCountryName = '',
    this.lengthIn = '',
    this.widthIn = '',
    this.heightIn = '',
    this.priceCents,
    this.payOnArrival = false,
    this.pieces,
    this.pickupFeeCents,
    this.pickupFeeInvalid = false,
    this.proof,
    this.shipMode,
  });

  /// Proof on the package (docs/AIR_PACKAGES.md §2): photos, what is
  /// inside, weight and declared value. Null leaves the fields out of the
  /// request (an older form, a contacts-only edit).
  final PackageProofDraft? proof;

  /// "Ships by" (docs/AIR_PACKAGES.md §7) of a waiting package: "sea" or
  /// "air", sent with the package's own fields. Null sends none: a line
  /// on a container goes the way its container goes.
  final String? shipMode;

  final String kind;
  final String vinNumber;
  final String carMake;
  final String carModel;
  final String carYear;
  final int quantity;
  final String description;
  final String ownerKind;
  final String customerName;
  final String customerPhone;

  /// Who collects it at the other end - the name written on the barrel.
  final String receiverName;
  final String receiverPhone;

  /// Each person's other number (optional): saved and shown to staff only,
  /// never messaged.
  final String customerPhone2;
  final String receiverPhone2;

  /// Whether each person hears about the shipment on WhatsApp. On unless
  /// staff switch it off; there is nobody to tell without a number, so the
  /// record turns it off when the phone is empty.
  final bool notifyCustomer;
  final bool notifyReceiver;

  /// "Sender is the receiver" (owner, 2026-10-21; off by default): the
  /// sender fields are hidden and the server stores the receiver as the
  /// sender too.
  final bool senderIsReceiver;

  /// Where the package is going. Only a waiting package must name one (it is
  /// what decides which containers may take it); on a container's own line it
  /// is left empty and the container's is used.
  final String destinationCountryId;
  final String destinationCountryName;

  /// Inches as typed: all three or none.
  final String lengthIn;
  final String widthIn;
  final String heightIn;

  /// US dollars in whole cents; null is "no price yet". Unused when the line
  /// is described by [pieces]: its price is then the sum of theirs.
  final int? priceCents;
  final bool payOnArrival;

  /// What a line that is not a car holds, piece by piece, as the form typed
  /// it: `{id, kind, description, sizeIn: {l, w, h}, priceCents}` (a price
  /// that could not be read stays the text typed, so [validateContainerLine]
  /// names it). Null for a car, and for the old kind/quantity form.
  final List<Map<String, Object?>>? pieces;

  /// A collected request's pickup fee in whole cents, for a line that has
  /// one ([ContainerLine.hasPickupFee]); null for every other line, which
  /// sends none. Its own amount beside the pieces, inside the total (owner
  /// decision 2026-10-18).
  final int? pickupFeeCents;

  /// The fee field holds something that is not money (refused, never
  /// guessed).
  final bool pickupFeeInvalid;

  /// The line is described by its pieces. Mirrors `linesInPiecesMode`.
  bool get usesPieces =>
      _text(kind, 20) != containerLineKindCar && pieces != null;

  /// What the customer owes for it: the priced pieces plus the line's own
  /// pickup fee (`lineTotalCents`), or the typed price of a car or an
  /// old-form line.
  int? get totalCents => usesPieces
      ? lineTotalCents(normalizePieces(pieces), pickupFeeCents ?? 0)
      : priceCents;
}

/// Error codes. Mirrors `validateContainerLine`: a line with pieces is
/// judged by them (`pieceErrors`, 1-60) and its price is their sum.
///
/// [current] is the stored line when the form edits one: a line saved before
/// the receiver's name was required is only asked for it when its people
/// change ([lineContactsEdited]), as on the server.
List<String> validateContainerLine(
  ContainerLineDraft input, {
  ContainerLine? current,
}) {
  final errors = <String>[];
  final kind = _text(input.kind, 20);
  final pieced = input.usesPieces;
  if (!pieced && !containerLineKinds.contains(kind)) {
    errors.add('line_kind_invalid');
  }

  if (pieced) {
    errors.addAll(pieceErrors(input.pieces));
    if (input.pickupFeeInvalid) errors.add('pickup_fee_invalid');
  } else if (kind == containerLineKindCar) {
    final vin = _text(input.vinNumber, containerMaxVin).toUpperCase();
    if (vin.length < containerMinVin) errors.add('vin_required');
  } else if (kind == containerLineKindBarrels) {
    if (_positiveInt(input.quantity) <= 0) errors.add('quantity_required');
  } else if (kind == containerLineKindOther) {
    if (_text(input.description, containerMaxLabel).isEmpty) {
      errors.add('description_required');
    }
    if (_positiveInt(input.quantity) <= 0) errors.add('quantity_required');
  }

  final owner = _text(input.ownerKind, 20);
  if (!containerOwnerKinds.contains(owner)) errors.add('owner_kind_invalid');
  // A customer's line names who collects it; the sender is optional (owner,
  // 2026-10-21) and the business's own stock names nobody it does not want to.
  if (owner == containerOwnerCustomer &&
      _text(input.receiverName, containerMaxLabel).isEmpty &&
      (current == null ||
          lineContactsEdited(current, _draftContacts(input), owner))) {
    errors.add('receiver_name_required');
  }
  errors.addAll(
    _contactPhoneErrors(
      input.customerPhone,
      input.receiverPhone,
      owner,
      senderIsReceiver: input.senderIsReceiver,
      customerPhone2: input.customerPhone2,
      receiverPhone2: input.receiverPhone2,
    ),
  );
  if (pieced) {
    // Sizes are each piece's own; the price is the sum of the pieces plus
    // the line's own pickup fee.
    errors.addAll(packagePriceErrors(input.totalCents));
  } else {
    errors.addAll(packageSizeErrors(
      input.lengthIn,
      input.widthIn,
      input.heightIn,
    ));
    errors.addAll(packagePriceErrors(input.priceCents));
  }
  // Every customer package carries its price (docs/PACKAGE_PRICE_REQUIRED.md);
  // a car is priced elsewhere and the business's own stock sells nothing.
  // Mirrors the server's check right after the price errors.
  if (owner == containerOwnerCustomer && kind != containerLineKindCar) {
    if (pieced) {
      // A price typed wrong already has its own error.
      if (!errors.contains('piece_price_invalid')) {
        errors.addAll(piecePriceRequiredErrors(input.pieces));
      }
    } else if (input.priceCents == null) {
      errors.add('package_price_required');
    }
  }
  // Proof on the package (docs/AIR_PACKAGES.md §2): one code for the first
  // problem, as the server's validateContainerLine pushes it.
  if (input.proof != null) {
    final proof = validateProofFields(input.proof!).error;
    if (proof.isNotEmpty) errors.add(proof);
  }
  return errors;
}

/// One side of a package in inches to two decimals, or null when empty or not
/// a usable length (the validator names that case). A decimal comma reads as
/// a point. Mirrors `dimensionOf`.
double? containerDimension(Object? value) {
  final raw = _text(value, 20).replaceAll(',', '.');
  if (raw.isEmpty) return null;
  final n = value is num ? value.toDouble() : double.tryParse(raw);
  if (n == null || n.isNaN || n.isInfinite) return null;
  if (n <= 0 || n > containerMaxDimensionIn) return null;
  return (n * 100).round() / 100;
}

/// Size is length x width x height or nothing: two sides of a box make no
/// volume and print on no label. Mirrors `sizeErrors`.
List<String> packageSizeErrors(Object? length, Object? width, Object? height) {
  final sides = [length, width, height];
  if (!sides.any((side) => _text(side, 20).isNotEmpty)) return const [];
  return sides.every((side) => containerDimension(side) != null)
      ? const []
      : const ['size_invalid'];
}

/// A price must be whole cents above zero and within what a package can
/// plausibly cost; absent is fine ("no price yet"). Taking a price away or
/// lowering it below what was paid is the server's call to refuse, since only
/// it holds `paidCents`. Mirrors `priceErrors` for a line that has none paid.
List<String> packagePriceErrors(int? priceCents, [int paidCents = 0]) {
  if (priceCents == null) return paidCents > 0 ? const ['price_below_paid'] : const [];
  if (priceCents <= 0 || priceCents > containerMaxCents) {
    return const ['price_invalid'];
  }
  if (priceCents < paidCents) return const ['price_below_paid'];
  return const [];
}

/// Mirrors `contactPhoneErrors`: a customer's phone is only checked on a
/// customer's line, the receiver's on any line.
List<String> _contactPhoneErrors(
  String customerPhone,
  String receiverPhone,
  String owner, {
  bool senderIsReceiver = false,
  String customerPhone2 = '',
  String receiverPhone2 = '',
}) {
  return [
    // A sender who is the receiver has the receiver's phone, checked below.
    if (owner == containerOwnerCustomer &&
        !senderIsReceiver &&
        !containerPhoneAcceptable(customerPhone))
      'customer_phone_invalid',
    if (!containerPhoneAcceptable(receiverPhone)) 'receiver_phone_invalid',
    // The other numbers are optional and checked like the main ones. A sender
    // who is the receiver has no other number of their own.
    if (owner == containerOwnerCustomer &&
        !senderIsReceiver &&
        !containerPhoneAcceptable(customerPhone2))
      'customer_phone2_invalid',
    if (!containerPhoneAcceptable(receiverPhone2)) 'receiver_phone2_invalid',
  ];
}

/// The contact half of a line - who it belongs to, who collects it, and
/// whether each of them hears about it - as the server stores it. Shared by
/// adding a line and by correcting its contacts. Mirrors
/// `containerLineContacts`.
Map<String, dynamic> _containerLineContacts({
  required String owner,
  required String customerName,
  required String customerPhone,
  required String receiverName,
  required String receiverPhone,
  required Object? notifyCustomer,
  required Object? notifyReceiver,
  bool senderIsReceiver = false,
  String customerPhone2 = '',
  String receiverPhone2 = '',
}) {
  final customer = owner == containerOwnerCustomer;
  // "Sender is the receiver": one person, written on both sides.
  final same = customer && senderIsReceiver;
  final storedReceiverName = _text(receiverName, containerMaxLabel);
  final storedReceiverPhone = containerPhone(receiverPhone);
  final storedCustomerPhone = !customer
      ? ''
      : (same ? storedReceiverPhone : containerPhone(customerPhone));
  final storedReceiverPhone2 = containerPhone(receiverPhone2);
  final receiverOn =
      storedReceiverPhone.isNotEmpty && _onUnlessOff(notifyReceiver);
  return {
    'customerName': !customer
        ? ''
        : (same ? storedReceiverName : _text(customerName, containerMaxLabel)),
    'customerPhone': storedCustomerPhone,
    // Either owner kind may name a receiver: stock goes to the business's
    // own agent at the port.
    'receiverName': storedReceiverName,
    'receiverPhone': storedReceiverPhone,
    // Other numbers: stored for staff, never messaged. Stock has no sender,
    // so it sends no `customerPhone2`.
    if (customer)
      'customerPhone2':
          same ? storedReceiverPhone2 : containerPhone(customerPhone2),
    'receiverPhone2': storedReceiverPhone2,
    // One person on both sides has one switch: the receiver's.
    'notifyCustomer': same
        ? receiverOn
        : storedCustomerPhone.isNotEmpty && _onUnlessOff(notifyCustomer),
    'notifyReceiver': receiverOn,
    'senderIsReceiver': same,
  };
}

/// The contact fields of a line form, before they are stored.
ContainerLineContactsDraft _draftContacts(ContainerLineDraft input) =>
    ContainerLineContactsDraft(
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      receiverName: input.receiverName,
      receiverPhone: input.receiverPhone,
      customerPhone2: input.customerPhone2,
      receiverPhone2: input.receiverPhone2,
      notifyCustomer: input.notifyCustomer,
      notifyReceiver: input.notifyReceiver,
      senderIsReceiver: input.senderIsReceiver,
    );

/// Whether a form changes who a stored line is from or to, or whose it is
/// ([owner], the form's; the line's own when null). Mirrors
/// `lineContactsEdited`, compared as both would be stored.
bool lineContactsEdited(
  ContainerLine current,
  ContainerLineContactsDraft next, [
  String? owner,
]) {
  final after = owner ?? current.ownerKind;
  if (after != current.ownerKind) return true;
  final a = _containerLineContacts(
    owner: current.ownerKind,
    customerName: current.customerName,
    customerPhone: current.customerPhone,
    receiverName: current.receiverName,
    receiverPhone: current.receiverPhone,
    customerPhone2: current.customerPhone2,
    receiverPhone2: current.receiverPhone2,
    notifyCustomer: current.notifyCustomer,
    notifyReceiver: current.notifyReceiver,
    senderIsReceiver: current.senderIsReceiver,
  );
  final b = _containerLineContacts(
    owner: after,
    customerName: next.customerName,
    customerPhone: next.customerPhone,
    receiverName: next.receiverName,
    receiverPhone: next.receiverPhone,
    customerPhone2: next.customerPhone2,
    receiverPhone2: next.receiverPhone2,
    notifyCustomer: next.notifyCustomer,
    notifyReceiver: next.notifyReceiver,
    senderIsReceiver: next.senderIsReceiver,
  );
  return a.keys.any((key) => '${a[key]}' != '${b[key]}');
}

/// Who the customer of a line is: the sender when any sender detail was
/// given, else the receiver - a line with no sender belongs to whoever
/// collects it. Name and phone always come from the same person; stock has
/// none. Mirrors `lineCustomer`.
({String name, String phone}) lineCustomer(ContainerLine line) {
  if (line.isStock) return (name: '', phone: '');
  if (line.customerName.isNotEmpty || line.customerPhone.isNotEmpty) {
    return (name: line.customerName, phone: line.customerPhone);
  }
  return (name: line.receiverName, phone: line.receiverPhone);
}

/// A number with its other number after it ("+1 646... · +1 718..."), or just
/// the one that is there. Staff-only display.
String joinPhones(String phone, String phone2) =>
    [phone, phone2].where((p) => p.isNotEmpty).join(' · ');

/// The customer's other number, from the same person as [lineCustomerPhone].
String lineCustomerPhone2(ContainerLine line) {
  if (line.isStock) return '';
  if (line.customerName.isNotEmpty || line.customerPhone.isNotEmpty) {
    return line.customerPhone2;
  }
  return line.receiverPhone2;
}

/// The customer's name ([lineCustomer]). Mirrors `lineCustomerName`.
String lineCustomerName(ContainerLine line) => lineCustomer(line).name;

/// The customer's phone ([lineCustomer]). Mirrors `lineCustomerPhone`.
String lineCustomerPhone(ContainerLine line) => lineCustomer(line).phone;

/// The line body the callable is sent, shaped the way the server stores it:
/// a car carries no quantity, stock carries no customer. Mirrors
/// `containerLineRecord` minus the server-only fields.
///
/// A line with pieces sends them (`pieces`, ids kept on an edit) with the
/// summary older app versions read - `kind`, `quantity` and `description`
/// from `piecesSummaryFields`; the server recomputes those, the counts, the
/// size and the price from the pieces themselves.
Map<String, dynamic> containerLineRecord(ContainerLineDraft input) {
  final owner = _text(input.ownerKind, 20);
  // The proof fields ride every line body (docs/AIR_PACKAGES.md §4.2), as
  // the validator normalised them; a draft without them sends none, so an
  // edit from an older form leaves what the line has.
  final proof = input.proof == null
      ? const <String, Object?>{}
      : validateProofFields(input.proof!).fields.toPayload();
  if (input.usesPieces) {
    final pieces = normalizePieces(input.pieces);
    final summary = piecesSummaryFields(pieces);
    return {
      ...proof,
      'kind': summary.kind,
      'vinNumber': '',
      'carMake': '',
      'carModel': '',
      'carYear': '',
      'quantity': summary.quantity,
      'description': summary.description,
      'pieces': [for (final p in pieces) p.toMap()],
      if (input.pickupFeeCents != null)
        'pickupFeeCents': pickupFeeOf(input.pickupFeeCents),
      'ownerKind': owner,
      ..._containerLineContacts(
        owner: owner,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        receiverName: input.receiverName,
        receiverPhone: input.receiverPhone,
        customerPhone2: input.customerPhone2,
        receiverPhone2: input.receiverPhone2,
        notifyCustomer: input.notifyCustomer,
        notifyReceiver: input.notifyReceiver,
        senderIsReceiver: input.senderIsReceiver,
      ),
    };
  }
  final kind = _text(input.kind, 20);
  final isCar = kind == containerLineKindCar;
  final quantity = _positiveInt(input.quantity);
  return {
    ...proof,
    'kind': kind,
    'vinNumber':
        isCar ? _text(input.vinNumber, containerMaxVin).toUpperCase() : '',
    'carMake': isCar ? _text(input.carMake, 80) : '',
    'carModel': isCar ? _text(input.carModel, 80) : '',
    'carYear': isCar ? _text(input.carYear, 8) : '',
    'quantity': isCar
        ? 1
        : (quantity > containerMaxQuantity ? containerMaxQuantity : quantity),
    'description': kind == containerLineKindOther
        ? _text(input.description, containerMaxLabel)
        : '',
    'ownerKind': owner,
    ..._containerLineContacts(
      owner: owner,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      receiverName: input.receiverName,
      receiverPhone: input.receiverPhone,
      customerPhone2: input.customerPhone2,
      receiverPhone2: input.receiverPhone2,
      notifyCustomer: input.notifyCustomer,
      notifyReceiver: input.notifyReceiver,
      senderIsReceiver: input.senderIsReceiver,
    ),
  };
}

// ---------------------------------------------------------------------------
// Correcting a line's contacts - allowed in every container state.
// ---------------------------------------------------------------------------

/// What staff typed when correcting who a line belongs to and who collects
/// it. The server allows this after the box has sailed too: a wrong number
/// is the one mistake that matters most once it has.
class ContainerLineContactsDraft {
  const ContainerLineContactsDraft({
    this.customerName = '',
    this.customerPhone = '',
    this.receiverName = '',
    this.receiverPhone = '',
    this.customerPhone2 = '',
    this.receiverPhone2 = '',
    this.notifyCustomer = true,
    this.notifyReceiver = true,
    this.senderIsReceiver = false,
  });

  /// The line's contacts as they stand, to start a correction from. With
  /// "Sender is the receiver" the sender fields are the receiver's copies:
  /// hidden, and blank again if the box is unticked.
  factory ContainerLineContactsDraft.fromLine(ContainerLine line) =>
      ContainerLineContactsDraft(
        customerName: line.senderIsReceiver ? '' : line.customerName,
        customerPhone: line.senderIsReceiver ? '' : line.customerPhone,
        receiverName: line.receiverName,
        receiverPhone: line.receiverPhone,
        customerPhone2: line.senderIsReceiver ? '' : line.customerPhone2,
        receiverPhone2: line.receiverPhone2,
        notifyCustomer: line.senderIsReceiver || line.notifyCustomer,
        notifyReceiver: line.notifyReceiver,
        senderIsReceiver: line.senderIsReceiver,
      );

  final String customerName;
  final String customerPhone;
  final String receiverName;
  final String receiverPhone;
  final String customerPhone2;
  final String receiverPhone2;
  final bool notifyCustomer;
  final bool notifyReceiver;
  final bool senderIsReceiver;
}

/// Checks a contact correction against the line it changes: the sender is
/// optional, a customer's line whose people change names its receiver, and
/// every phone must look like one. Mirrors `validateContainerLineContacts`.
List<String> validateContainerLineContacts(
  ContainerLineContactsDraft input,
  ContainerLine current,
) {
  final owner = current.ownerKind;
  final errors = <String>[];
  if (owner == containerOwnerCustomer &&
      _text(input.receiverName, containerMaxLabel).isEmpty &&
      lineContactsEdited(current, input)) {
    errors.add('receiver_name_required');
  }
  errors.addAll(
    _contactPhoneErrors(
      input.customerPhone,
      input.receiverPhone,
      owner,
      senderIsReceiver: input.senderIsReceiver,
      customerPhone2: input.customerPhone2,
      receiverPhone2: input.receiverPhone2,
    ),
  );
  return errors;
}

/// The `contacts` payload for `updateContainerLineContacts`, shaped the way
/// the server will store it: stock keeps no customer, a switch follows its
/// phone. Mirrors `containerLineContactsUpdate`.
Map<String, dynamic> containerLineContactsUpdate(
  ContainerLineContactsDraft input,
  ContainerLine current,
) {
  return _containerLineContacts(
    owner: current.ownerKind,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    receiverName: input.receiverName,
    receiverPhone: input.receiverPhone,
    customerPhone2: input.customerPhone2,
    receiverPhone2: input.receiverPhone2,
    notifyCustomer: input.notifyCustomer,
    notifyReceiver: input.notifyReceiver,
    senderIsReceiver: input.senderIsReceiver,
  );
}

/// A stored `containerLines/{id}` document.
class ContainerLine implements PackageWeight {
  const ContainerLine({
    required this.id,
    required this.businessId,
    required this.containerId,
    required this.containerStatus,
    required this.kind,
    required this.vinNumber,
    required this.carMake,
    required this.carModel,
    required this.carYear,
    required this.quantity,
    required this.description,
    required this.ownerKind,
    required this.customerName,
    required this.customerPhone,
    this.receiverName = '',
    this.receiverPhone = '',
    this.customerPhone2 = '',
    this.receiverPhone2 = '',
    this.trackingCode = '',
    this.notifyCustomer = false,
    this.notifyReceiver = false,
    this.senderIsReceiver = false,
    required this.addedByStaffId,
    required this.createdAt,
    required this.updatedAt,
    this.lastCustomerUpdate,
    this.destinationCountryId = '',
    this.destinationCountryName = '',
    this.lengthIn,
    this.widthIn,
    this.heightIn,
    this.priceCents,
    this.paidCents = 0,
    this.payOnArrival = false,
    this.pieces,
    this.pickupFeeCents = 0,
    this.hasPickupFee = false,
    this.allPieces = const [],
    this.counts = const PieceCounts(),
    this.source = 'counter',
    this.receivedAt,
    this.rootLineId = '',
    this.partIndex = 1,
    this.lastPartIndex = 0,
    this.phoneCountryCodeMissing = const [],
    this.phoneReportedNotMine = const [],
    this.deliveredAt,
    this.deliveredByStaffId = '',
    this.deliveredByName = '',
    this.collectedBy = '',
    this.deliveredBalanceCents = 0,
    this.deliveryUndoneAt,
    this.deliveryUndoneByStaffId = '',
    this.loadScannedPieces = 0,
    this.pieceNumbers = const [],
    this.pieceNumbersOf = 0,
    this.piecesStayedNumbers = const [],
    this.containerAssignedAt,
    this.containerAssignedByStaffId = '',
    this.containerAssignedVia = '',
    this.shipMode = containerShipModeSea,
    this.photoPaths = const [],
    this.contents = const [],
    this.weightLb,
    this.weightKg,
    this.declaredValueCents,
    this.senderConfirmation = SenderConfirmation.none,
    this.pickupCode = '',
    this.customerPhotoPaths = const [],
    this.deliveredWithoutCode = false,
    this.deliveredPhotoPath = '',
    this.collectedAtDeliveryCents = 0,
  });

  final String id;
  final String businessId;
  final String containerId;

  /// Proof on the package (docs/AIR_PACKAGES.md §2): drop-off photos
  /// (Storage paths; the server's `req/` and `wa/` folders included), what
  /// is inside, weight (lb, one decimal) and declared value (cents, never
  /// printed). Empty / null when nothing was recorded.
  final List<String> photoPaths;
  final List<PackageContent> contents;

  /// "Ships by" (docs/AIR_PACKAGES.md §7): "air" or "sea"; a line from
  /// before the choice is sea. A waiting package rides only a container of
  /// the same mode ([shipModeMismatch] in waiting_packages.dart).
  final String shipMode;

  /// Whether the package is marked to fly.
  bool get isAirPackage => shipMode == containerShipModeAir;

  /// Pounds, always (docs/SHIPPING_SIMPLE_HOME.md K3).
  @override
  final double? weightLb;

  /// What staff typed in kilos; null on a line weighed in pounds. Show the
  /// weight through `weightText(line)`: a line keeps the unit it was weighed
  /// in and is never converted.
  @override
  final double? weightKg;
  final int? declaredValueCents;

  /// The sender's WhatsApp answer to "is this right?".
  final SenderConfirmation senderConfirmation;

  /// Four digits the receiver gives at handover; minted when the business
  /// switch is on. Shown to staff with the containers permission only.
  final String pickupCode;

  /// Photos the customer sent on WhatsApp with the code (`customerPhotos[]
  /// .path`), and the handover record when the code was not given.
  final List<String> customerPhotoPaths;
  final bool deliveredWithoutCode;
  final String deliveredPhotoPath;
  final int collectedAtDeliveryCents;

  /// The three ticks (§1.11). Mirrors `proofTicks`.
  ProofTicks get proofTicks => ProofTicks(
        photo: photoPaths.isNotEmpty,
        senderOk: senderConfirmation.status,
        delivered: deliveredAt != null,
        deliveredWithoutCode: deliveredWithoutCode,
        air: isAirPackage,
      );

  /// The sender tapped "Something's wrong": a red flag on the package, and
  /// a warning (never a block) when it is loaded.
  bool get senderReportedProblem => senderConfirmation.isProblem;

  /// The proof fields as the edit form opens on them.
  PackageProofDraft get proofDraft => PackageProofDraft(
        photoPaths: photoPaths,
        contents: contents,
        // A line weighed in kilos opens on its kilos, any other on its
        // pounds: nothing is converted, so an edit that leaves the weight
        // alone leaves it as stored.
        weightLb: weightKg ?? weightLb,
        weightUnit: weightKg != null ? 'kg' : 'lb',
        declaredValueCents: declaredValueCents,
      );

  /// Loading lists (docs/WAITING_PACKAGES.md "Loading lists"): when, by
  /// whom and how the package went onto its current container
  /// (`containerAssignedVia`: `hand`, `scan` or `move`). Server-written and
  /// cleared when it leaves the container. Lines put on before these
  /// existed have none: '' / null ("added earlier").
  final DateTime? containerAssignedAt;
  final String containerAssignedByStaffId;
  final String containerAssignedVia;

  /// Scan to load (docs/WAITING_PACKAGES.md "Scan to load"): how many of
  /// its pieces were scanned onto its current container. Server-written,
  /// cleared when it leaves the container; absent reads as 0.
  final int loadScannedPieces;

  /// Boxes that stayed (docs/PIECES_STAYED.md): the label box number of
  /// each piece once the line was split by box ("1, 2, 4, 6, 7" of 7), and
  /// every box number that stayed at the shop. Empty / 0 on a line never
  /// split that way (its boxes are 1..n of n). Read through
  /// `services/pieces_stayed.dart`.
  final List<int> pieceNumbers;
  final int pieceNumbersOf;
  final List<int> piecesStayedNumbers;

  /// Handed over at the destination (functions `container_delivery.js`
  /// DELIVERY_FIELDS): when, by whom (uid and name), who collected it (the
  /// receiver unless someone collected for them) and what it still owed
  /// then. All absent until delivered; an undo deletes them and stamps
  /// [deliveryUndoneAt] / [deliveryUndoneByStaffId].
  final DateTime? deliveredAt;
  final String deliveredByStaffId;
  final String deliveredByName;
  final String collectedBy;
  final int deliveredBalanceCents;
  final DateTime? deliveryUndoneAt;
  final String deliveryUndoneByStaffId;

  /// Marked delivered. Mirrors `lineIsDelivered`.
  bool get isDelivered => deliveredAt != null;

  /// Server-written (docs/PHONE_ACCOUNTS.md §3): the raw phone fields
  /// (`customerPhone` / `receiverPhone`) staff must give a country code, and
  /// those someone signed in with that number said are not theirs. Empty
  /// when absent.
  final List<String> phoneCountryCodeMissing;
  final List<String> phoneReportedNotMine;

  /// What staff are told beside [field]'s number.
  RecordPhoneFlags phoneFlags(String field) => recordPhoneFlags(
    field: field,
    countryCodeMissing: phoneCountryCodeMissing,
    reportedNotMine: phoneReportedNotMine,
  );

  /// The latest WhatsApp update the server sent about this line, and who it
  /// reached. Null until the container's first update goes out.
  final ContainerLineUpdate? lastCustomerUpdate;

  /// Denormalised from the container so "is this car already on an open
  /// container" is one query on lines, not a read of every container.
  final String containerStatus;
  final String kind;
  final String vinNumber;
  final String carMake;
  final String carModel;
  final String carYear;
  final int quantity;
  final String description;
  final String ownerKind;
  final String customerName;
  final String customerPhone;

  /// The name on the barrel: whoever collects it at the port.
  final String receiverName;
  final String receiverPhone;

  /// Other numbers (optional), for staff only: never messaged.
  final String customerPhone2;
  final String receiverPhone2;

  /// "CL-XXXXXX": what the customer types to follow it and what the package
  /// label carries. Empty on lines added before codes existed, until their
  /// container next moves.
  final String trackingCode;

  /// Whether each person hears about the shipment. Read as the server would
  /// decide it: on unless switched off, and never without a phone.
  final bool notifyCustomer;
  final bool notifyReceiver;

  /// "Sender is the receiver": the receiver's name and phone are stored as
  /// the sender's too, and they hear once, as the receiver.
  final bool senderIsReceiver;
  final String addedByStaffId;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  /// Where the package is going. Older lines have none and ride any
  /// container; a waiting package always has one.
  final String destinationCountryId;
  final String destinationCountryName;

  /// Inches; all three or none.
  final double? lengthIn;
  final double? widthIn;
  final double? heightIn;

  /// US dollars in whole cents; null is "no price yet".
  final int? priceCents;

  /// What has been paid: the server's sum of the payments not reverted.
  final int paidCents;

  /// The team at the destination will record the money.
  final bool payOnArrival;

  /// The line's own pieces as stored; null for a car and for a line in the
  /// old kind/quantity form (see [allPieces]).
  final List<LinePiece>? pieces;

  /// A collected request's pickup fee: its own amount beside the pieces,
  /// inside [priceCents] (never spread into the piece prices). 0 for none.
  final int pickupFeeCents;

  /// The line has its own pickup fee field (`lineHasPickupFee`): a line
  /// received from a collected request. The edit form offers the fee only
  /// then.
  final bool hasPickupFee;

  /// Every piece, old lines included, the way every reader sees them
  /// (`linePieces`): a car is one car piece, `{barrels, 4}` four barrels.
  final List<LinePiece> allPieces;

  /// What it counts for: all pieces, barrels, packages (box + other), cars.
  final PieceCounts counts;

  /// counter, request or card_order.
  final String source;

  /// When the pieces were physically received; the creation time of a line
  /// written before the field existed.
  final DateTime? receivedAt;

  /// The first line of its group (its own id unless it was split from one)
  /// and its place in that group: the root is part 1. Payments live on the
  /// root.
  final String rootLineId;
  final int partIndex;

  /// On a root: the highest part number the group ever used.
  final int lastPartIndex;

  int get pieceCount => counts.pieceCount;
  int get barrelPieces => counts.barrelPieces;
  int get packagePieces => counts.packagePieces;
  int get carPieces => counts.carPieces;

  /// The line carries its own pieces (not a car, not an old-form line).
  bool get hasPieces => pieces != null;

  /// Split off another line: its money is the root's.
  bool get isPart => rootLineId.isNotEmpty && rootLineId != id;

  factory ContainerLine.fromMap(String id, Map<String, dynamic> d) {
    final customerPhone = _text(d['customerPhone'], 40);
    final receiverPhone = _text(d['receiverPhone'], 40);
    final all = linePieces(d);
    final createdAt = lotDateOf(d['createdAt']);
    return ContainerLine(
      id: id,
      businessId: _text(d['businessId'], containerMaxLabel),
      containerId: _text(d['containerId'], containerMaxLabel),
      containerStatus: _text(d['containerStatus'], 20),
      kind: _text(d['kind'], 20),
      vinNumber: _text(d['vinNumber'], containerMaxVin).toUpperCase(),
      carMake: _text(d['carMake'], 80),
      carModel: _text(d['carModel'], 80),
      carYear: _text(d['carYear'], 8),
      quantity: _positiveInt(d['quantity']),
      description: _text(d['description'], containerMaxLabel),
      ownerKind: _text(d['ownerKind'], 20),
      customerName: _text(d['customerName'], containerMaxLabel),
      customerPhone: customerPhone,
      receiverName: _text(d['receiverName'], containerMaxLabel),
      receiverPhone: receiverPhone,
      customerPhone2: _text(d['customerPhone2'], 40),
      receiverPhone2: _text(d['receiverPhone2'], 40),
      trackingCode: _text(d['trackingCode'], 40).toUpperCase(),
      notifyCustomer:
          customerPhone.isNotEmpty && _onUnlessOff(d['notifyCustomer']),
      notifyReceiver:
          receiverPhone.isNotEmpty && _onUnlessOff(d['notifyReceiver']),
      senderIsReceiver: _text(d['ownerKind'], 20) == containerOwnerCustomer &&
          d['senderIsReceiver'] == true,
      addedByStaffId: _text(d['addedByStaffId'], containerMaxLabel),
      createdAt: createdAt,
      updatedAt: lotDateOf(d['updatedAt']),
      lastCustomerUpdate: ContainerLineUpdate.fromMap(d['lastCustomerUpdate']),
      destinationCountryId: _text(d['destinationCountryId'], 60),
      destinationCountryName:
          _text(d['destinationCountryName'], containerMaxLabel),
      lengthIn: containerDimension(d['lengthIn']),
      widthIn: containerDimension(d['widthIn']),
      heightIn: containerDimension(d['heightIn']),
      priceCents: _priceCents(d['priceCents']),
      paidCents: _paidCents(d['paidCents']),
      payOnArrival: d['payOnArrival'] == true,
      pieces: lineHasPieces(d) ? all : null,
      pickupFeeCents: linePickupFeeCents(d),
      hasPickupFee: lineHasPickupFee(d),
      allPieces: all,
      counts: pieceCounts(all),
      source: lineSourceOf(d['source']),
      receivedAt: lotDateOf(d['receivedAt']) ?? createdAt,
      rootLineId: groupRootId(d, id),
      partIndex: partIndexOf(d),
      lastPartIndex: _positiveInt(d['lastPartIndex']),
      phoneCountryCodeMissing: recordPhoneFieldList(
        d['phoneCountryCodeMissing'],
      ),
      phoneReportedNotMine: recordPhoneFieldList(d['phoneReportedNotMine']),
      deliveredAt: lotDateOf(d['deliveredAt']),
      deliveredByStaffId: _text(d['deliveredByStaffId'], 128),
      deliveredByName: _text(d['deliveredByName'], containerMaxLabel),
      collectedBy: _text(d['collectedBy'], containerMaxLabel),
      deliveredBalanceCents: _paidCents(d['deliveredBalanceCents']),
      deliveryUndoneAt: lotDateOf(d['deliveryUndoneAt']),
      deliveryUndoneByStaffId: _text(d['deliveryUndoneByStaffId'], 128),
      loadScannedPieces: _positiveInt(d['loadScannedPieces']),
      pieceNumbers: _intList(d['pieceNumbers']),
      pieceNumbersOf: _positiveInt(d['pieceNumbersOf']),
      piecesStayedNumbers: _intList(d['piecesStayedNumbers']),
      containerAssignedAt: lotDateOf(d['containerAssignedAt']),
      containerAssignedByStaffId: _text(d['containerAssignedByStaffId'], 128),
      containerAssignedVia: _text(d['containerAssignedVia'], 20),
      shipMode: containerShipModeOf(d['shipMode']),
      photoPaths: _photoPathList(d['photoPaths']),
      contents: packageContentsOf(d['contents']),
      weightLb: normalizeWeightLb(d['weightLb']).value,
      weightKg: normalizeWeightKg(d['weightKg']).value,
      declaredValueCents: normalizeDeclaredValueCents(d['declaredValueCents']).value,
      senderConfirmation: senderConfirmationOf(d),
      pickupCode: _text(d['pickupCode'], 8),
      customerPhotoPaths: _photoPathList([
        if (d['customerPhotos'] is Iterable)
          for (final p in d['customerPhotos'] as Iterable)
            if (p is Map) p['path'],
      ]),
      deliveredWithoutCode: d['deliveredWithoutCode'] == true,
      deliveredPhotoPath: photoPathParts(d['deliveredPhotoPath']) == null
          ? ''
          : d['deliveredPhotoPath'].toString(),
      collectedAtDeliveryCents: _paidCents(d['collectedAtDeliveryCents']),
    );
  }

  /// Stored photo paths, read leniently: anything that is not one of our
  /// paths is dropped, nothing is refused.
  static List<String> _photoPathList(Object? raw) => [
        if (raw is Iterable)
          for (final p in raw)
            if (photoPathParts(p) != null) p.toString(),
      ];

  /// The fields `lineGroupSummary` reads, as the server would hold them.
  Map<String, Object?> get groupFields => {
        'kind': kind,
        'quantity': quantity,
        'pieces': pieces == null ? null : [for (final p in pieces!) p.toMap()],
        if (hasPickupFee) 'pickupFeeCents': pickupFeeCents,
        'rootLineId': rootLineId,
        'partIndex': partIndex,
        'trackingCode': trackingCode,
        'priceCents': priceCents,
        'paidCents': paidCents,
        'payOnArrival': payOnArrival,
        'containerId': containerId,
        'containerStatus': containerStatus,
      };

  /// Dropped off and not on any container yet. Mirrors `lineIsWaiting`.
  bool get isWaiting =>
      containerStatus == containerLineStatusWaiting && containerId.isEmpty;

  bool get isCar => kind == containerLineKindCar;
  bool get isBarrels => kind == containerLineKindBarrels;
  bool get isOther => kind == containerLineKindOther;
  bool get isStock => ownerKind == containerOwnerStock;

  /// The customer will hear about the shipment on WhatsApp: switched on and
  /// written in full international form. The same decision the server's
  /// `recipientsForLine` makes before it sends.
  bool get updatesCustomer =>
      _hasOwnSender && notifyCustomer && isInternationalPhone(customerPhone);

  /// The receiver will hear about the shipment on WhatsApp.
  bool get updatesReceiver =>
      notifyReceiver && isInternationalPhone(receiverPhone);

  /// Switched on, but the number has no country code, so no message can
  /// reach it. The tile says so; editing the contacts fixes it.
  bool get customerPhoneLacksCountryCode =>
      _hasOwnSender &&
      notifyCustomer &&
      containerPhoneLacksCountryCode(customerPhone);

  bool get _isCustomerLine => ownerKind == containerOwnerCustomer;

  /// A customer's line whose sender is someone other than the receiver (a
  /// sender who is the receiver hears once, as the receiver).
  bool get _hasOwnSender => _isCustomerLine && !senderIsReceiver;

  /// A customer's line with no sender of its own - none given, or "Sender
  /// is the receiver" - so its receiver is shown as its customer.
  bool get customerIsReceiver =>
      _isCustomerLine &&
      (senderIsReceiver || (customerName.isEmpty && customerPhone.isEmpty));
  bool get receiverPhoneLacksCountryCode =>
      notifyReceiver && containerPhoneLacksCountryCode(receiverPhone);

  /// "2019 Toyota Camry" when the car is known, else the VIN.
  String get vehicleLabel {
    final name =
        [carYear, carMake, carModel].where((p) => p.isNotEmpty).join(' ');
    return name.isNotEmpty ? name : vinNumber;
  }
}

// The update moments and per-person outcomes the server writes to
// `lastCustomerUpdate` (functions/index.js sendContainerCustomerUpdates and
// queuePackageReceived). The carrier's "at the port" now sends the arrival's
// message, so `at_port` only appears on lines summarised before that.
const containerUpdateReceived = 'received';
const containerUpdateShipped = 'shipped';
const containerUpdateAtPort = 'at_port';
const containerUpdateArrived = 'arrived';
// Handed over at the destination (functions container_delivery.js): the
// sender and the receiver each hear once.
const containerUpdateDelivered = 'delivered';
const containerUpdateRoleSender = 'sender';
const containerUpdateRoleReceiver = 'receiver';
const containerUpdateSent = 'sent';
const containerUpdateFailed = 'failed';
const containerUpdateSkipped = 'skipped';
const containerUpdateWaiting = 'waiting_for_whatsapp';
// Meta is still reviewing the message's template; it sends on its own once
// the template is approved.
const containerUpdateWaitingTemplate = 'waiting_for_template';

// The send queue's in-between states (docs/WHATSAPP_CONTAINER_UPDATES.md):
// waiting for the sender, claimed by one, or retrying after a network or
// 5xx failure.
const containerUpdateQueued = 'queued';
const containerUpdateSending = 'sending';
const containerUpdateRetrying = 'retrying';

/// Why `sendContainerCurrentStatus` refused (`details.reason`).
const containerStatusRefusalNotConfigured = 'whatsapp_not_configured';
const containerStatusRefusalNoUpdate = 'no_customer_update';

/// The `reason` a refusal of `sendContainerCurrentStatus` carries in its
/// details, or '' when it carries none.
String containerStatusRefusalReason(Object? details) =>
    details is Map ? _text(details['reason'], 60) : '';

/// What `sendContainerCurrentStatus` answered:
/// `{update, queued, alreadySent, inFlight, skipped, waiting}`.
class ContainerCurrentStatusResult {
  const ContainerCurrentStatusResult({
    required this.update,
    this.queued = 0,
    this.alreadySent = 0,
    this.inFlight = 0,
    this.skipped = 0,
    this.waiting = 0,
  });

  /// The moment everyone was brought up to: shipped, at_port or arrived.
  final String update;

  /// People a message was queued for just now.
  final int queued;

  /// People who already had this update; nobody hears it twice.
  final int alreadySent;

  /// People whose message was already on its way.
  final int inFlight;

  /// People who cannot be reached: no phone, switched off, or no country
  /// code.
  final int skipped;
  final int waiting;

  factory ContainerCurrentStatusResult.fromCallable(Object? data) {
    final map = data is Map ? data : const {};
    int count(String key) {
      final v = map[key];
      return v is num && v.isFinite && v > 0 ? v.round() : 0;
    }

    return ContainerCurrentStatusResult(
      update: _text(map['update'], 40),
      queued: count('queued'),
      alreadySent: count('alreadySent'),
      inFlight: count('inFlight'),
      skipped: count('skipped'),
      waiting: count('waiting'),
    );
  }
}

/// What happened for one person on one WhatsApp update.
class ContainerLineUpdateResult {
  const ContainerLineUpdateResult({
    required this.role,
    required this.status,
    this.reason = '',
    this.delivery = '',
  });

  /// [containerUpdateRoleSender] (the customer) or
  /// [containerUpdateRoleReceiver].
  final String role;

  /// sent, failed, skipped or waiting_for_whatsapp.
  final String status;

  /// Why a skipped person was skipped: no_phone, switched_off or
  /// needs_country_code. On a failure, Meta's reason.
  final String reason;

  /// What WhatsApp reported after it was sent: delivered, read or failed
  /// ('' until it reports; docs/WHATSAPP_CONVERSATIONS.md decision 15).
  final String delivery;
}

/// `containerLines/{id}.lastCustomerUpdate`: `{update, results, atMs}`.
class ContainerLineUpdate {
  const ContainerLineUpdate({
    required this.update,
    required this.results,
    required this.at,
  });

  final String update;
  final List<ContainerLineUpdateResult> results;
  final DateTime? at;

  /// Null for anything that is not a recorded update, so a malformed field
  /// reads as "no update yet" rather than breaking the line.
  static ContainerLineUpdate? fromMap(Object? value) {
    if (value is! Map) return null;
    final update = _text(value['update'], 40);
    if (update.isEmpty) return null;
    final results = <ContainerLineUpdateResult>[];
    final raw = value['results'];
    if (raw is Iterable) {
      for (final item in raw) {
        if (item is! Map) continue;
        final role = _text(item['role'], 20);
        final status = _text(item['status'], 40);
        if (role.isEmpty || status.isEmpty) continue;
        results.add(ContainerLineUpdateResult(
          role: role,
          status: status,
          reason: _text(item['reason'], 120),
          delivery: _text(item['delivery'], 20),
        ));
      }
    }
    final atMs = value['atMs'];
    final at = atMs is num && atMs > 0
        ? DateTime.fromMillisecondsSinceEpoch(atMs.round())
        : lotDateOf(value['at']);
    return ContainerLineUpdate(update: update, results: results, at: at);
  }
}

/// The open container already holding this VIN, if any. A car on two loading
/// lists is a mistake every time. [lines] are the business's lines with this
/// VIN, as on the server; [ignoreContainerId] is the container being added
/// to (a move from it is fine). Mirrors `openContainerHoldingVin`.
String openContainerHoldingVin(
  Iterable<ContainerLine> lines, {
  String ignoreContainerId = '',
}) {
  final ignore = _text(ignoreContainerId, containerMaxLabel);
  for (final line in lines) {
    if (!line.isCar) continue;
    if (line.containerStatus == containerStatusArrived) continue;
    if (line.containerId.isEmpty && line.isWaiting) {
      return containerWaitingHolder;
    }
    if (line.containerId.isNotEmpty && line.containerId != ignore) {
      return line.containerId;
    }
  }
  return '';
}

/// The lines of the whole business that carry [vin] - the phone holds every
/// line, where the server queried for these. Pair with
/// [openContainerHoldingVin] to refuse before the round trip.
List<ContainerLine> containerLinesForVin(
  Iterable<ContainerLine> lines,
  String vin,
) {
  final needle = _text(vin, containerMaxVin).toUpperCase();
  if (needle.length < containerMinVin) return const [];
  return [
    for (final line in lines)
      if (line.isCar && line.vinNumber == needle) line,
  ];
}

/// The summary a container carries so a list of them can be scanned without
/// loading every line. Pieces are counted by kind - a split part counts only
/// its own, a legacy line by its quantity: barrels as barrels, boxes and
/// other things as "other", cars as cars. Mirrors `containerCounts`.
class ContainerCounts {
  const ContainerCounts({
    this.lineCount = 0,
    this.carCount = 0,
    this.barrelCount = 0,
    this.otherCount = 0,
  });

  final int lineCount;
  final int carCount;
  final int barrelCount;
  final int otherCount;
}

ContainerCounts containerCounts(Iterable<ContainerLine> lines) {
  var lineCount = 0, carCount = 0, barrelCount = 0, otherCount = 0;
  for (final line in lines) {
    lineCount += 1;
    carCount += line.carPieces;
    barrelCount += line.barrelPieces;
    otherCount += line.packagePieces;
  }
  return ContainerCounts(
    lineCount: lineCount,
    carCount: carCount,
    barrelCount: barrelCount,
    otherCount: otherCount,
  );
}

// ---------------------------------------------------------------------------
// What the screen shows: order, filter, search, and the cross-link.
// ---------------------------------------------------------------------------

int _statusRank(String status) => switch (status) {
      containerStatusLoading => 0,
      containerStatusShipped => 1,
      _ => 2,
    };

int _newestFirst(DateTime? a, DateTime? b) {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return b.compareTo(a);
}

/// Loading boxes first (they are the ones being worked), then shipped, then
/// arrived; newest first within each. Sorted here because the query carries
/// no `orderBy`, so it needs no composite index.
List<ShippingContainer> sortContainers(Iterable<ShippingContainer> list) {
  final out = list.toList();
  out.sort((a, b) {
    final byStatus = _statusRank(a.status).compareTo(_statusRank(b.status));
    if (byStatus != 0) return byStatus;
    return _newestFirst(a.updatedAt ?? a.createdAt, b.updatedAt ?? b.createdAt);
  });
  return out;
}

/// The containers in one state and, when [destinationCountryId] is given,
/// going to one destination. An unknown state shows every state; an empty
/// destination shows every destination. Mirrors the console's
/// `filterContainers({status, destinationCountryId})`.
List<ShippingContainer> filterContainers(
  Iterable<ShippingContainer> list,
  String status, {
  String destinationCountryId = '',
}) {
  final destination = destinationCountryId.trim();
  Iterable<ShippingContainer> kept = list;
  if (containerStatuses.contains(status)) {
    kept = kept.where((c) => c.status == status);
  }
  if (destination.isNotEmpty) {
    kept = kept.where((c) => c.destinationCountryId == destination);
  }
  return sortContainers(kept);
}

/// One choice of the destination filter.
class ContainerDestinationOption {
  const ContainerDestinationOption({required this.id, required this.label});

  final String id;
  final String label;
}

/// The destinations the filter offers: only ones a container actually has,
/// so it stays a handful of choices rather than every country, by name.
/// [labels] maps a destination id to its name (the business's destination
/// list); a destination missing there falls back to the name stored on its
/// container, then to the id. Mirrors `destinationFilterOptions`.
List<ContainerDestinationOption> containerDestinationOptions(
  Iterable<ShippingContainer> containers,
  Map<String, String> labels,
) {
  final byId = <String, String>{};
  for (final c in containers) {
    final id = c.destinationCountryId.trim();
    if (id.isEmpty || byId.containsKey(id)) continue;
    final known = (labels[id] ?? '').trim();
    final stored = c.destinationCountryName.trim();
    byId[id] = known.isNotEmpty ? known : (stored.isNotEmpty ? stored : id);
  }
  final out = [
    for (final e in byId.entries)
      ContainerDestinationOption(id: e.key, label: e.value),
  ];
  out.sort((a, b) => a.label.toLowerCase().compareTo(b.label.toLowerCase()));
  return out;
}

/// In the order they were loaded, oldest first: the list reads top to bottom
/// the way the box was filled.
List<ContainerLine> sortContainerLines(Iterable<ContainerLine> list) {
  final out = list.toList();
  out.sort((a, b) {
    final x = a.createdAt, y = b.createdAt;
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return x.compareTo(y);
  });
  return out;
}

List<ContainerLine> linesOfContainer(
  Iterable<ContainerLine> lines,
  String containerId,
) =>
    sortContainerLines(lines.where((l) => l.containerId == containerId));

String _digits(String v) => v.replaceAll(RegExp(r'\D+'), '');

/// One line found by search, with the container it sits on.
class ContainerSearchHit {
  const ContainerSearchHit({required this.line, required this.container});

  final ContainerLine line;

  /// Null when the line's container is not in the rows the screen holds - a
  /// deleted box, or one still arriving - so the hit still names the line.
  /// Also null for a package still waiting for a container: [isWaiting].
  final ShippingContainer? container;

  /// A package that has no container yet; the hit says "waiting" where it
  /// would name the box.
  bool get isWaiting => container == null && line.isWaiting;

  /// Where the line is: [containerLineStatusWaiting], or its container's state
  /// (its own recorded state when the container is not in the rows held).
  String get stage => isWaiting
      ? containerLineStatusWaiting
      : (container?.status ??
          (containerStatuses.contains(line.containerStatus)
              ? line.containerStatus
              : containerStatusArrived));
}

/// Lines matching a VIN, a customer name or a phone number, best first:
/// exact VIN, then anything containing the text. A phone matches on digits
/// so "(917) 555" finds "9175551234". Under two characters nothing matches,
/// the same floor the customer picker uses.
List<ContainerSearchHit> searchContainerLines(
  Iterable<ContainerLine> lines,
  Map<String, ShippingContainer> containersById,
  String query,
) {
  final q = query.trim().toLowerCase();
  if (q.length < 2) return const [];
  final qUpper = q.toUpperCase();
  final qDigits = _digits(q);
  final scored = <(ContainerSearchHit, int)>[];
  for (final line in lines) {
    var score = 0;
    if (line.vinNumber.isNotEmpty) {
      if (line.vinNumber == qUpper) {
        score = 5;
      } else if (line.vinNumber.contains(qUpper)) {
        score = 4;
      }
    }
    // With no sender, the receiver is the customer (lineCustomer).
    final name = lineCustomerName(line).toLowerCase();
    if (name.isNotEmpty) {
      if (name.startsWith(q)) {
        score = score < 4 ? 4 : score;
      } else if (name.contains(q)) {
        score = score < 3 ? 3 : score;
      }
    }
    if (qDigits.length >= 3 && _digits(line.customerPhone).contains(qDigits)) {
      score = score < 3 ? 3 : score;
    }
    // "Is there anything for Mariama Bah?" is the port's question; the
    // receiver answers it even on a stock line that names no customer.
    final receiver = line.receiverName.toLowerCase();
    if (receiver.isNotEmpty && receiver.contains(q)) {
      score = score < 3 ? 3 : score;
    }
    if (qDigits.length >= 3 && _digits(line.receiverPhone).contains(qDigits)) {
      score = score < 3 ? 3 : score;
    }
    if (score > 0) {
      scored.add((
        ContainerSearchHit(
          line: line,
          container: containersById[line.containerId],
        ),
        score,
      ));
    }
  }
  scored.sort((a, b) {
    final byScore = b.$2.compareTo(a.$2);
    if (byScore != 0) return byScore;
    // A package waiting for a container is work to do, so it ranks with the
    // boxes still loading rather than with the ones that are gone.
    int rank(ContainerSearchHit hit) => hit.isWaiting
        ? _statusRank(containerStatusLoading)
        : _statusRank(hit.container?.status ?? containerStatusArrived);
    final byStatus = rank(a.$1).compareTo(rank(b.$1));
    if (byStatus != 0) return byStatus;
    DateTime? when(ContainerSearchHit hit) => hit.isWaiting
        ? hit.line.createdAt
        : (hit.container?.sailedAt ?? hit.container?.updatedAt);
    return _newestFirst(when(a.$1), when(b.$1));
  });
  return [for (final s in scored) s.$1];
}

/// Where a car is right now, as far as the containers know: on a box still
/// loading, or on one that has sailed. An arrived box says nothing about the
/// car any more, so it makes no link.
class ContainerVinLink {
  const ContainerVinLink({
    required this.containerId,
    required this.containerName,
    required this.status,
    required this.sailedAt,
  });

  final String containerId;

  /// The number when the box has one, the working name otherwise.
  final String containerName;
  final String status;
  final DateTime? sailedAt;

  bool get isShipped => status == containerStatusShipped;
}

/// VIN → link, for the rows a screen already holds. One pass over the lines,
/// so a parked-car list of five hundred rows costs one map lookup each and
/// no query. A VIN can only be on one open box, so first wins.
Map<String, ContainerVinLink> containerVinLinks(
  Iterable<ContainerLine> lines,
  Iterable<ShippingContainer> containers,
) {
  final byId = {for (final c in containers) c.id: c};
  final out = <String, ContainerVinLink>{};
  for (final line in lines) {
    if (!line.isCar || line.vinNumber.isEmpty) continue;
    final container = byId[line.containerId];
    if (container == null || container.isArrived) continue;
    out.putIfAbsent(
      line.vinNumber,
      () => ContainerVinLink(
        containerId: container.id,
        containerName: container.displayName,
        status: container.status,
        sailedAt: container.sailedAt,
      ),
    );
  }
  return out;
}

// ---------------------------------------------------------------------------
// Reading a refusal the server sent back.
// ---------------------------------------------------------------------------

/// What a callable refused with: the codes, and the container a VIN clash
/// names. Codes come from `details` when the server attached them, and from
/// the message when it only spoke the code. A refusal with no known code
/// keeps [message] so the screen can still say what the server said.
class ContainerRefusal {
  const ContainerRefusal({
    required this.codes,
    required this.conflictContainerId,
    required this.message,
    this.lineIds = const [],
    this.conflictWaiting = false,
  });

  final List<String> codes;
  final String conflictContainerId;
  final String message;

  /// The packages a refusal is about (every one that does not fit a
  /// container, say), so a list can mark each row.
  final List<String> lineIds;

  /// The car that already holds the VIN is a package waiting for a container:
  /// there is no container to name or open.
  final bool conflictWaiting;

  bool get isEmpty => codes.isEmpty;
}

ContainerRefusal parseContainerRefusal(Object? details, String? message) {
  final codes = <String>{};
  final lineIds = <String>[];
  var conflict = '';
  var conflictWaiting = false;
  void addCode(Object? value) {
    final code = _text(value, 60);
    if (containerRefusalCodes.contains(code)) codes.add(code);
  }

  if (details is Map) {
    addCode(details['code']);
    addCode(details['reason']);
    // `reasons` is what validation failures carry (docs/WAITING_PACKAGES.md).
    for (final key in ['codes', 'errors', 'reasons']) {
      final list = details[key];
      if (list is Iterable) list.forEach(addCode);
    }
    conflict = _text(details['conflictContainerId'], containerMaxLabel);
    final rawIds = details['lineIds'];
    if (rawIds is Iterable) {
      for (final id in rawIds) {
        final clean = _text(id, containerMaxLabel);
        if (clean.isNotEmpty) lineIds.add(clean);
      }
    }
    // A waiting holder is named "waiting" (no container id): say so, and
    // offer no jump to a container.
    conflictWaiting =
        conflict == containerWaitingHolder || details['conflictWaiting'] == true;
    if (conflictWaiting) conflict = '';
  }
  // A message made only of codes ("vin_required customer_name_required") is
  // the server speaking in codes; read them. Prose stays prose.
  final text = _text(message, 600);
  if (text.isNotEmpty) {
    for (final word in text.split(RegExp(r'\s+'))) {
      addCode(word.replaceAll(RegExp(r'[^a-z_]'), ''));
    }
  }
  // A wrong-way package names its own mode: an air one on a sea container
  // has its own sentence.
  if (codes.contains('ship_mode_mismatch') &&
      details is Map &&
      containerShipModeOf(details['shipMode']) == containerShipModeAir) {
    codes
      ..remove('ship_mode_mismatch')
      ..add('ship_mode_mismatch_air');
  }
  return ContainerRefusal(
    codes: codes.toList(),
    conflictContainerId: conflict,
    message: text,
    lineIds: lineIds,
    conflictWaiting: conflictWaiting,
  );
}
