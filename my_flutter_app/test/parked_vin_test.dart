import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:my_flutter_app/l10n/app_localizations_en.dart';
import 'package:my_flutter_app/l10n/app_localizations_fr.dart';
import 'package:my_flutter_app/services/parked_vin.dart';
import 'package:my_flutter_app/utils/parked_vin_localization.dart';

// One car, one stay at a time (docs/PARKED_VIN_GUARD.md): the app reads the
// server's refusal and says it in the reader's language.
void main() {
  setUpAll(() async {
    await initializeDateFormatting('en');
    await initializeDateFormatting('fr');
  });

  final details = <String, dynamic>{
    'reason': 'vin_already_parked',
    'existingEntryId': 'abc',
    'existingTrackingCode': 'PK-XZHX99',
    'existingParkingDate': '2026-12-04',
    'existingCustomerName': 'Abdoulaye Sow',
  };

  test('reads the refusal and ignores everything else', () {
    final refusal = parkedVinRefusalFrom(details)!;
    expect(refusal.entryId, 'abc');
    expect(refusal.trackingCode, 'PK-XZHX99');
    expect(refusal.parkingDate, '2026-12-04');
    expect(refusal.customerName, 'Abdoulaye Sow');
    expect(parkedVinRefusalFrom({'reason': 'lot_full'}), isNull);
    expect(parkedVinRefusalFrom(null), isNull);
  });

  test('says it in English and French', () {
    final refusal = parkedVinRefusalFrom(details)!;
    expect(
      parkedVinRefusalText(AppLocalizationsEn(), refusal, 'en'),
      'This car is already parked: PK-XZHX99 (Abdoulaye Sow, since '
      'Dec 4, 2026). Open that record instead of parking it again.',
    );
    final fr = parkedVinRefusalText(AppLocalizationsFr(), refusal, 'fr');
    expect(fr, startsWith('Cette voiture est déjà garée : PK-XZHX99 '
        '(Abdoulaye Sow, depuis le 4 déc. 2026)'));
    expect(fr, endsWith('au lieu de la garer une deuxième fois.'));
  });

  test('leaves out what the record does not have', () {
    expect(
      parkedVinRefusalText(
        AppLocalizationsEn(),
        parkedVinRefusalFrom({'reason': 'vin_already_parked'})!,
        'en',
      ),
      'This car is already parked: no code. Open that record instead of '
      'parking it again.',
    );
  });
}
