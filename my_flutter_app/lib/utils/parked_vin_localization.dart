import '../l10n/app_localizations.dart';
import '../services/parked_vin.dart';
import 'date_display.dart';

/// "This car is already parked: PK-XZHX99 (Abdoulaye Sow, since Dec 4,
/// 2026). Open that record instead of parking it again." in the reader's
/// language.
String parkedVinRefusalText(
  AppLocalizations l10n,
  ParkedVinRefusal refusal,
  String locale,
) {
  final code = refusal.trackingCode.isEmpty
      ? l10n.parkedVinNoCode
      : refusal.trackingCode;
  final parts = [
    if (refusal.customerName.isNotEmpty) refusal.customerName,
    if (refusal.parkingDate.isNotEmpty)
      l10n.parkedVinSince(displayDay(refusal.parkingDate, locale)),
  ];
  final about = parts.isEmpty ? '' : ' (${parts.join(', ')})';
  return l10n.parkedVinAlreadyParked('$code$about');
}
