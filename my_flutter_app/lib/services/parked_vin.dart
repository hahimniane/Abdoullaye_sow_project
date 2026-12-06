import '../utils/callable_data.dart';

/// One car, one stay at a time (owner 2026-12-06, docs/PARKED_VIN_GUARD.md).
/// The rule lives on the server (`functions/parked_vin.js`): a VIN already
/// parked at the business is refused a second, overlapping stay with
/// `details.reason == 'vin_already_parked'`. This only reads that refusal;
/// the words are in `utils/parked_vin_localization.dart`.
class ParkedVinRefusal {
  const ParkedVinRefusal({
    required this.entryId,
    required this.trackingCode,
    required this.parkingDate,
    required this.customerName,
  });

  final String entryId;
  final String trackingCode;

  /// "YYYY-MM-DD", or '' when the record has no day.
  final String parkingDate;
  final String customerName;
}

/// The refusal in a callable error's `details`, or null for any other error.
/// Reads the `reason` the server sets, never the message.
ParkedVinRefusal? parkedVinRefusalFrom(Object? details) {
  final map = callableMap(details);
  if (map['reason'] != 'vin_already_parked') return null;
  String read(String key) => (map[key] ?? '').toString().trim();
  return ParkedVinRefusal(
    entryId: read('existingEntryId'),
    trackingCode: read('existingTrackingCode'),
    parkingDate: read('existingParkingDate'),
    customerName: read('existingCustomerName'),
  );
}
