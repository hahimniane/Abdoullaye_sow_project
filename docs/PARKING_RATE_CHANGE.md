# Parking: change a car's daily rate from a date (+ discounts shown on bills)

Owner decision 12/10/2026. Today a parked car has ONE daily rate for its whole stay; staff cannot change it.
Customers get deals partway through a stay (Keren: team cars $10 from 11/01, Maitre Amadou $10 from 11/01), and
the only tool was a discount, which bills print as "9 × $12.00" with the discount hidden in "unpaid from before".

## What staff get

On a parked car (website Parked cars row actions + Edit parking area, app car screen): **Change rate**.

- **New daily rate**: pick one of the business's rate cards (`businesses.parkingRates`, shows label + $/day) or type a price.
- **Starting**: a date. Default = today (open stay) / the parking day (closed stay). Earliest = the parking day.
  Latest = the leave day for a closed stay, today + 31 days for an open stay.
- Preview before saving: "Sep 22 – Oct 31: 40 days × $12.00 · Nov 1 – Nov 9: 9 days × $10.00 · New total $570.00
  (was $588.00)". For an open stay: "From Nov 1: $10.00 a day".
- Confirm (in-page confirm, like discounts). Each change can be **undone** ("Undo rate change") from the car.
- Starting = the parking day means "whole stay": the car's base rate changes and earlier changes are cleared.

Who: anyone with the `parking` permission (same as Edit parking / Give a discount). Only cars the business entered
and paid directly (`source: business` / `enteredByBusiness`, `paymentMethod: direct`), not voided, and priced by the
day (`weeklyRate` and `monthlyRate` both 0) - otherwise refused with a clear reason.

## Data (parkedCars document)

- `dailyRate` (dollars, existing) stays the **base** rate: the rate before the first change.
- `rateChanges`: array, sorted by `fromDayKey`, each
  `{id, fromDayKey: "YYYY-MM-DD", dailyRateCents, parkingRateId, parkingRateLabel, previousDailyRateCents, byUid, atMs}`.
- `revertedRateChanges`: changes undone or superseded, kept for history (`{...change, revertedByUid, revertedAtMs, why: "undone"|"replaced"}`).
- Day keys are the same UTC calendar day numbers the month statement already uses (`dayNumber`).

**The rule (all three copies):** the rate on day *d* = the `dailyRateCents` of the last change whose `fromDayKey ≤ d`;
if none, the base `dailyRate × 100`. A change outside the stay simply never applies.

## Server: `updateBusinessParkingEntry` actions (no new export - CPU budget)

`action: "rate_change"`, `{entryId, fromDayKey, dailyRateCents, parkingRateId?}`
1. permission `parking`; refuse voided / not business-entered / not direct / weekly-or-monthly priced.
2. `dailyRateCents` integer 1..100000. `parkingRateId`, when given, must be one of the business's cards and its daily
   rate must equal `dailyRateCents` (label stored from the card).
3. `fromDayKey` valid; ≥ parking day; ≤ leave day (closed) or ≤ today+31 (open).
4. Whole stay (`fromDayKey` = parking day): `dailyRate` = new, `parkingRateId/Label` = card's (or cleared for a typed
   price), every live change moves to `revertedRateChanges` (why "replaced").
   Otherwise: live changes with `fromDayKey ≥ new fromDayKey` move to history (why "replaced"); the new one is added.
5. Refuse `rate_same` when nothing would change (same rate already applies from that day and no later change).
6. Closed stay: recompute the stored total with the rule (`stayTotalCents`, below) into `amountDueCents`,
   `totalCostCents`, `amountDue`, `totalCost`, plus `directPaymentPayoutFields(total)`. Then:
   paid + discount ≥ total → the settled "paid" shape (as `parkingPartPaymentUpdate` fullyCovered);
   was "paid" but now short → `awaiting_direct_payment`, `directPaymentReceived: false`.
   Refuse `rate_below_paid` when paid + live discount > new total (no credits).
7. Audit (`writeLotLedgerAudit`, action `rate_changed`): EN
   `Daily rate $12.00 → $10.00 from 11/01/2026` or `Daily rate $12.00 → $10.00 for the whole stay`
   (+ ` — total $588.00 → $570.00` for a closed stay). Needs French rules in web `audit-summaries.ts`, app
   `audit_summaries.dart` and a case in `functions/test/fixtures/audit-summary-cases.json`:
   `Tarif journalier 12,00 $ → 10,00 $ à partir du 01/11/2026` / `… pour tout le séjour` / ` — total 588,00 $ → 570,00 $`.

`action: "rate_change_undo"`, `{entryId, changeId}`: the change moves to history (why "undone"); same total
recompute + payment-status rules as above (refuse `rate_below_paid`); audit `rate_change_undone`:
`Rate change undone ($10.00 from 11/01/2026)` / FR `Changement de tarif annulé (10,00 $ à partir du 01/11/2026)`.
(Undo of a whole-stay change is not offered: it has no entry; change the rate again instead.)

## Pricing everywhere (one rule, three copies: functions JS, `admin_web/src/lib`, `my_flutter_app/lib/services`)

New pure helpers next to the month statement (`parking_month_statement.js` / `.ts` / `.dart`), exported:
- `rateOnDayCents(row, day)` - the rule above.
- `rateSegments(row, fromDay, toDay)` → `[{fromDayKey, toDayKey, days, rateCents, cents}]`, consecutive days with the
  same rate merged, in order.
- `stayTotalCents(row, startDay, endDay)` = sum of `rateSegments` cents; if the stay is shorter than `minimumDays`,
  the missing days are charged at the rate of the last day.

Change these to use them (no change at all for a car without `rateChanges`):
- `accruedThroughCents`: open stay = sum of segments start..through. Closed stay with changes =
  `round(storedTotal × raw(start..through) / raw(start..end))` where raw = segment sum (equals the exact segment sum
  when the stored total matches). Without changes: today's even spread, unchanged.
- `parkingMonthStatement`: add `rateLines` = `rateSegments(from, to)` for the month (scaled the same way for a closed
  stay if needed; usually exact). Keep `dayRateCents` (= the single rate when there is one line).
- `parkingBalanceNow`: `dailyRateCents` = the rate on the last counted day (today / leave day); add `rateLines` for the
  whole stay.
- Closing an open stay (`business_parking_entry.js` close plan, the `days × dailyRateCents` total) → `stayTotalCents`.
- Editing dates on a closed stay (`businessParkingOwnRateCents` path) → `stayTotalCents` when the car has changes.
- "Pay N days" part payments, `recordParkingPaymentReceived` days × rate, bill-payment day plans: price days at the
  rate on the **last** day of the stay so far (the current rate).
- Receipts (`parking_receipt_pdf.js`), WhatsApp invoice texts (`parking_whatsapp.js`), month bill text/PDF (server
  `parkingMonthBillText` / customer text, web PDF, app PDF), Track page balance: one line per rate segment
  (`Sep 22 – Oct 31: 40 days × $12.00 — $480.00`), and "Daily rate" shows `$12.00 → $10.00 from 11/01/2026` when it
  changed.

## Discounts shown on bills (option 1, same branch)

The month statement keeps applying money then discounts oldest-first (totals unchanged) but now also returns
`priorDiscountCents` (the part of the live discount that covered days before the month) and `discounts`
(`[{amountCents, reason}]`, live entries of `parkingDiscounts`). Bills (PDF, text, WhatsApp, app) show "Unpaid from
before" **before** the discount (`priorUnpaidCents + priorDiscountCents`), then a line
`Discount — <reason> −$18.00` per live discount that reached this bill, then the due. The due never changes.

## Tests

`functions/test/fixtures/parking-rate-change-cases.json` pins the three copies (JS test, `admin_web` test, Dart test
all read it). Plus server action tests (refusals, whole stay, supersede, undo, closed-stay total + status, audit text),
web + app UI checked in EN and FR.

## Not in scope

Weekly/monthly-priced cars (refused). Customer-booked (Stripe) stays (refused). Rate changes on activities.
