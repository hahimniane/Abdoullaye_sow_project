# One car, one stay at a time (parked VIN guard)

Owner decision 2026-12-06 ("yes void it and build the guard").

## Why

Keren's 2013 Prius (VIN JTDKN3DU9D0353089) was parked by Yao on Dec 4 and
again by Abdoulaye on Dec 5, backdated to Dec 4. The car was billed twice.
PK-WQ8MTV was voided; PK-XZHX99 kept. Nothing stopped a second record.

## The rule

A VIN already parked at the business can't get a second stay that overlaps
the first one.

- Compared in capitals with no spaces. Keys shorter than 6 characters (a
  plate typed in the VIN box, "N/A") are not checked.
- A stay counts from its start day up to, but not including, its leave day.
  A car that left on a day can come back that same day. An open stay
  (no leave day) runs forever.
- Two stays that start on the same day always clash.
- Voided, cancelled and other inactive stays never count
  (`isActiveParkingRow`). Voiding the wrong record frees the car.
- Editing a record never clashes with itself. An edit that moves a record
  onto a parked VIN, or moves its days into another stay of the same car,
  is refused.

## Where

- Server: `my_flutter_app/functions/parked_vin.js` holds the pure rule.
  `refuseParkedVin` in `index.js` runs inside the transaction of
  `createBusinessParkingEntry` and the full edit of
  `updateBusinessParkingEntry`.
  - The refusal is `already-exists` with these details:
    `{reason: "vin_already_parked", existingEntryId, existingTrackingCode,
    existingParkingDate (YYYY-MM-DD), existingCustomerName}`.
  - The English message is a fallback only.
- Website: `admin_web/src/lib/parked-vin.ts` (`parkedVinRefusal`,
  `parkedVinNotice`) builds the message in English or French, used in the
  Parked cars create and edit forms of `operations-panels.tsx`.
- App: `lib/services/parked_vin.dart` and
  `lib/utils/parked_vin_localization.dart`, using the ARB keys
  `parkedVinAlreadyParked`, `parkedVinSince` and `parkedVinNoCode`. Used in
  `park_car_screen.dart` (create) and `parked_car_details_screen.dart`
  (edit).

## Not covered

Stays that customers book or request themselves (the customer booking flow)
are not checked. The guard is for staff-entered records, where the duplicate
happened.

## Tests

- `functions/test/parked-vin.test.js` (rule)
- `functions/test/parking-team-callables.test.js` ("the same car parked
  twice", emulator)
- `admin_web/src/lib/parked-vin.test.ts`
- `my_flutter_app/test/parked_vin_test.dart`
