import 'package:cloud_functions/cloud_functions.dart';

import 'business_assistant_service.dart' show deepCastCallableValue;
import 'parking_month_statement.dart'
    as prices
    show
        parkingDayNumber,
        parkingHasRateChanges,
        rateOnDayCents,
        stayTotalCents;

/// Business-entered parking, app side (docs/PLAN-2026-08-backlog.md item 5).
///
/// A deliberate mirror of the server's pure module,
/// `functions/business_parking_entry.js`, and of the console's
/// `admin_web/src/lib/business-parking-entry.ts`. The callable is still the
/// authority; this exists so the form can refuse a bad entry before it costs
/// a round trip, and so both clients enforce the same window.
///
/// Everything above [BusinessParkingService] is pure: no Firebase, no widgets,
/// so `test/business_parking_entry_test.dart` drives it directly.

/// How the platform is (or is not) involved in collecting the money.
enum BusinessParkingPaymentMethod {
  /// The customer pays the lot directly. We record the amount and never bill
  /// it, take no cut, and create no Stripe object.
  direct,

  /// We bill the customer through a hosted Stripe Checkout page.
  paymentLink,
}

extension BusinessParkingPaymentMethodWire on BusinessParkingPaymentMethod {
  String get wireValue => switch (this) {
    BusinessParkingPaymentMethod.direct => 'direct',
    BusinessParkingPaymentMethod.paymentLink => 'payment_link',
  };
}

/// Everything the form can object to, in the server's own vocabulary so the
/// two never drift.
enum BusinessParkingEntryError {
  businessRequired,
  customerNameRequired,
  customerPhoneRequired,
  customerEmailInvalid,
  paymentLinkContactRequired,
  carMakeRequired,
  carModelRequired,
  carYearRequired,
  carYearInvalid,
  startDateRequired,
  endDateRequired,
  endDateBeforeStartDate,
}

/// How a business says it received an off-platform payment. Free text would
/// give us "Zelle", "zelle " and "ZELLE" as three ways a lot was paid, so the
/// server normalizes anything unrecognised to `other` - these are the values
/// it recognises.
const List<String> businessParkingReceivedViaValues = <String>[
  'zelle',
  'cash',
  'cashapp',
  'venmo',
  'check',
  'card_in_person',
  'other',
];

/// What a staff member typed in for a walk-up car.
class BusinessParkingEntryDraft {
  const BusinessParkingEntryDraft({
    required this.businessId,
    required this.customerName,
    required this.customerPhone,
    this.customerEmail = '',
    required this.carMake,
    required this.carModel,
    required this.carYear,
    this.vinNumber = '',
    this.startDate,
    this.endDate,
    this.paymentMethod = BusinessParkingPaymentMethod.direct,
    this.parkingRateId = '',
    this.forStaffId = '',
    this.parkingLotId = '',
  });

  final String businessId;

  /// The team member whose own car this is (docs/PARKING_TEAM_CARS.md), or
  /// '' for someone else's car. With a member, the name and phone are not
  /// typed: the server fills them from the member.
  final String forStaffId;

  /// The lot the car stands in (docs/PARKING_LOTS.md): only sent by a
  /// business with two or more open lots; '' lets the server use the first.
  final String parkingLotId;
  final String customerName;
  final String customerPhone;
  final String customerEmail;
  final String carMake;
  final String carModel;
  final String carYear;
  final String vinNumber;

  /// Which of the lot's price cards this stay is quoted on. Empty means the
  /// lot's standard rate, which is what the server reads as "no card chosen".
  final String parkingRateId;
  final DateTime? startDate;
  final DateTime? endDate;
  final BusinessParkingPaymentMethod paymentMethod;
}

String _trimmed(Object? value, [int max = 200]) {
  final text = (value ?? '').toString().trim();
  return text.length <= max ? text : text.substring(0, max);
}

bool _isEmailish(String value) =>
    RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$').hasMatch(value);

DateTime _dayOnly(DateTime value) =>
    DateTime(value.year, value.month, value.day);

/// Every problem at once, not just the first - a form that reveals its
/// objections one save at a time is how a walk-up gets left standing there.
List<BusinessParkingEntryError> validateBusinessParkingEntry(
  BusinessParkingEntryDraft draft,
) {
  final errors = <BusinessParkingEntryError>[];

  if (_trimmed(draft.businessId, 180).isEmpty) {
    errors.add(BusinessParkingEntryError.businessRequired);
  }
  // A team member's own car needs neither: the server fills both from the
  // person.
  final teamCar = _trimmed(draft.forStaffId, 128).isNotEmpty;
  if (!teamCar && _trimmed(draft.customerName).isEmpty) {
    errors.add(BusinessParkingEntryError.customerNameRequired);
  }

  final phone = _trimmed(draft.customerPhone, 40);
  if (!teamCar && phone.isEmpty) {
    errors.add(BusinessParkingEntryError.customerPhoneRequired);
  }

  final email = _trimmed(draft.customerEmail, 180).toLowerCase();
  if (email.isNotEmpty && !_isEmailish(email)) {
    errors.add(BusinessParkingEntryError.customerEmailInvalid);
  }
  // Email is optional - until the money has to reach someone. A payment link
  // nobody receives is a charge that never happens and a space that never
  // frees up.
  if (draft.paymentMethod == BusinessParkingPaymentMethod.paymentLink &&
      phone.isEmpty &&
      email.isEmpty) {
    errors.add(BusinessParkingEntryError.paymentLinkContactRequired);
  }

  if (_trimmed(draft.carMake, 80).isEmpty) {
    errors.add(BusinessParkingEntryError.carMakeRequired);
  }
  if (_trimmed(draft.carModel, 80).isEmpty) {
    errors.add(BusinessParkingEntryError.carModelRequired);
  }
  final year = _trimmed(draft.carYear, 8);
  final yearValue = int.tryParse(year);
  if (year.isEmpty) {
    errors.add(BusinessParkingEntryError.carYearRequired);
  } else if (!RegExp(r'^\d{4}$').hasMatch(year) ||
      yearValue == null ||
      yearValue < 1900 ||
      yearValue > 2100) {
    errors.add(BusinessParkingEntryError.carYearInvalid);
  }

  final start = draft.startDate;
  final end = draft.endDate;
  if (start == null) errors.add(BusinessParkingEntryError.startDateRequired);
  // The leave date is optional: no end date is an OPEN-ENDED stay that is
  // billed day by day ("bill through today") until the business closes it.
  // Same rule as the console and the server. Only an end before the start
  // is still wrong.
  if (start != null && end != null && _dayOnly(end).isBefore(_dayOnly(start))) {
    errors.add(BusinessParkingEntryError.endDateBeforeStartDate);
  }

  return errors;
}

/// A calendar day plus a midday clock, the only date shape the parking
/// callables accept.
///
/// The clock is the point: the server parses with `new Date(...)` and charges
/// for the window it gets, so a bare `yyyy-mm-dd` read in a timezone west of
/// UTC would roll the parking back a day and price it wrong. Midday cannot be
/// moved off its own date by any real offset.
String businessParkingMiddayIso(DateTime? value) {
  if (value == null) return '';
  final day = _dayOnly(value);
  final month = day.month.toString().padLeft(2, '0');
  final date = day.day.toString().padLeft(2, '0');
  return '${day.year}-$month-${date}T12:00:00';
}

/// The exact payload `createBusinessParkingEntry` expects.
///
/// Dates go as a date plus a midday clock so a timezone west of UTC cannot
/// roll the parking window back a day on the server's `new Date(...)` - the
/// window is what the customer is charged for.
Map<String, dynamic> businessParkingEntryPayload(
  BusinessParkingEntryDraft draft,
) {
  return <String, dynamic>{
    'businessId': _trimmed(draft.businessId, 180),
    // Only sent for a team member's own car: an absent field is how the
    // server hears "someone else's car".
    if (_trimmed(draft.forStaffId, 128).isNotEmpty)
      'forStaffId': _trimmed(draft.forStaffId, 128),
    'customerName': _trimmed(draft.customerName),
    'customerPhone': _trimmed(draft.customerPhone, 40),
    'customerEmail': _trimmed(draft.customerEmail, 180).toLowerCase(),
    'carMake': _trimmed(draft.carMake, 80),
    'carModel': _trimmed(draft.carModel, 80),
    'carYear': _trimmed(draft.carYear, 8),
    'vinNumber': _trimmed(draft.vinNumber, 17).toUpperCase(),
    'startDate': businessParkingMiddayIso(draft.startDate),
    'endDate': businessParkingMiddayIso(draft.endDate),
    'paymentMethod': draft.paymentMethod.wireValue,
    // Only sent when a card was actually chosen: an absent field is exactly
    // how the server hears "the lot's standard rate".
    if (_trimmed(draft.parkingRateId, 60).isNotEmpty)
      'parkingRateId': _trimmed(draft.parkingRateId, 60),
    // Only when the business asked: an absent field is how the server hears
    // "no lot chosen" and puts the car in the first open lot.
    if (_trimmed(draft.parkingLotId, 200).isNotEmpty)
      'parkingLotId': _trimmed(draft.parkingLotId, 200),
  };
}

/// What an edit changes about whose car it is, in the callable's own field
/// name: `{forStaffId: uid}` to tie the car to a team member (or move it to
/// another), `{forStaffId: ''}` to untie it, `{}` when it stays as it is.
/// Only the difference is sent, like every other edited field.
Map<String, dynamic> businessParkingTeamChange({
  required String current,
  required String next,
}) {
  final was = _trimmed(current, 128);
  final now = _trimmed(next, 128);
  return was == now ? const <String, dynamic>{} : {'forStaffId': now};
}

/// What the callable answers with.
class BusinessParkingEntryResult {
  const BusinessParkingEntryResult({
    required this.entryId,
    required this.trackingCode,
    required this.paymentMethod,
    required this.amountDue,
    required this.amountDueCents,
    required this.platformFeeCents,
    required this.paymentStatus,
    required this.checkoutUrl,
    required this.checkoutSessionId,
  });

  /// Reads the response defensively: a missing checkoutUrl on the payment-link
  /// path must surface as "no link" in the UI, never as a null rendered into a
  /// copy button.
  factory BusinessParkingEntryResult.fromCallable(Object? data) {
    final row = data is Map ? data : const <Object?, Object?>{};
    Object? at(String key) => row[key];
    final cents = (num.tryParse(_trimmed(at('amountDueCents'), 20)) ?? 0)
        .round()
        .clamp(0, 1 << 40);
    final dollars = num.tryParse(_trimmed(at('amountDue'), 20));
    return BusinessParkingEntryResult(
      entryId: _trimmed(at('entryId') ?? at('reservationId'), 180),
      trackingCode: _trimmed(at('trackingCode'), 60),
      paymentMethod: _trimmed(at('paymentMethod'), 40),
      amountDue: (dollars ?? cents / 100).toDouble(),
      amountDueCents: cents,
      platformFeeCents:
          (num.tryParse(_trimmed(at('platformFeeCents'), 20)) ?? 0)
              .round()
              .clamp(0, 1 << 40),
      paymentStatus: _trimmed(at('paymentStatus'), 40),
      checkoutUrl: _trimmed(at('checkoutUrl'), 2048),
      checkoutSessionId: _trimmed(at('checkoutSessionId'), 180),
    );
  }

  final String entryId;
  final String trackingCode;
  final String paymentMethod;
  final double amountDue;
  final int amountDueCents;
  final int platformFeeCents;
  final String paymentStatus;
  final String checkoutUrl;
  final String checkoutSessionId;

  bool get isPaymentLink => paymentMethod == 'payment_link';
}

/// The outcome of marking a direct payment received. `alreadyPaid` is a
/// success, not a failure - calling twice must not double-record a payment.
class BusinessParkingPaidResult {
  const BusinessParkingPaidResult({
    required this.alreadyPaid,
    required this.amountPaid,
    required this.trackingCode,
  });

  factory BusinessParkingPaidResult.fromCallable(Object? data) {
    final row = data is Map ? data : const <Object?, Object?>{};
    final cents = (num.tryParse(_trimmed(row['amountPaidCents'], 20)) ?? 0)
        .round()
        .clamp(0, 1 << 40);
    final dollars = num.tryParse(_trimmed(row['amountPaid'], 20));
    return BusinessParkingPaidResult(
      alreadyPaid: row['alreadyPaid'] == true,
      amountPaid: (dollars ?? cents / 100).toDouble(),
      trackingCode: _trimmed(row['trackingCode'], 60),
    );
  }

  final bool alreadyPaid;
  final double amountPaid;
  final String trackingCode;
}

/// The outcome of cancelling a payment link. Like `alreadyPaid`,
/// `alreadyCancelled` is a success: two staff killing the same link at once
/// must not read as a failure.
class BusinessParkingCancelLinkResult {
  const BusinessParkingCancelLinkResult({
    required this.success,
    required this.alreadyCancelled,
  });

  factory BusinessParkingCancelLinkResult.fromCallable(Object? data) {
    final row = data is Map ? data : const <Object?, Object?>{};
    return BusinessParkingCancelLinkResult(
      success: row['success'] != false,
      alreadyCancelled: row['alreadyCancelled'] == true,
    );
  }

  final bool success;
  final bool alreadyCancelled;
}

/// Was this car voided (`updateBusinessParkingEntry` `action: "void"`)?
///
/// A voided car stays on the record, struck through, and reads everywhere
/// as though it had been removed: it holds no space, owes nothing, counts in
/// no total or month end, and takes no edit, payment or close - the server
/// refuses those with `car_voided`. Its status is left as it was, so this flag
/// is the only signal; mirrors the server's and the console's checks.
bool businessParkingVoided(Map<String, dynamic> row) => row['voided'] == true;

/// Cancelled or voided: either way the record no longer holds a space or
/// invites money.
bool _parkingRowGone(Map<String, dynamic> row) =>
    businessParkingVoided(row) || _trimmed(row['status'], 40) == 'cancelled';

/// Whether "Void" applies: any car not already voided. Never-deleted records
/// cannot be un-voided either - the lot records a new one instead.
bool canVoidBusinessParking(Map<String, dynamic> row) =>
    !businessParkingVoided(row);

/// The server's void-related refusal reasons (`details.reason`), as the keys
/// the screens translate. Anything else is shown as the server wrote it.
const businessParkingVoidRefusals = <String>{'car_voided', 'car_not_found'};

/// The refusal reason a callable error carries, when it is one of
/// [businessParkingVoidRefusals]; '' otherwise.
String businessParkingVoidRefusal(Object? details) {
  if (details is! Map) return '';
  final reason = '${details['reason'] ?? ''}'.trim();
  return businessParkingVoidRefusals.contains(reason) ? reason : '';
}

/// The customer's contact fields: the only ones `update_contact` changes
/// (docs/PARKING_LEFT_WHATSAPP.md §3). Amounts, dates and the rate never move
/// through it.
const businessParkingContactFields = <String>{
  'customerName',
  'customerPhone',
  'customerEmail',
};

/// The routing rule for a saved edit: an edit that moved only contact fields
/// goes to `update_contact` (it works on paid and left cars and never
/// reprices); anything else is the full edit.
bool businessParkingChangesAreContactOnly(Map<String, dynamic> changes) =>
    changes.isNotEmpty &&
    changes.keys.every(businessParkingContactFields.contains);

/// What a contact edit moved: each of [name], [phone] and [email] that differs
/// from the record [current], trimmed (the email lower-cased) the way the
/// server compares them.
Map<String, dynamic> businessParkingContactChanges({
  required Map<String, dynamic> current,
  required String name,
  required String phone,
  required String email,
}) {
  String was(Object? v) => '${v ?? ''}'.trim();
  final changes = <String, dynamic>{};
  final nextName = name.trim();
  if (nextName != was(current['customerName'] ?? current['ownerName'])) {
    changes['customerName'] = nextName;
  }
  final nextPhone = phone.trim();
  if (nextPhone != was(current['customerPhone'])) {
    changes['customerPhone'] = nextPhone;
  }
  final nextEmail = email.trim().toLowerCase();
  if (nextEmail != was(current['customerEmail']).toLowerCase()) {
    changes['customerEmail'] = nextEmail;
  }
  return changes;
}

/// The refusals `update_contact` gives (`details.reason`).
const businessParkingContactRefusals = <String>{
  'nothing_to_change',
  'customer_phone_required',
  'customer_name_required',
  'customer_email_invalid',
  'payment_link_contact_required',
  'team_car',
  'not_business_entered',
  'car_voided',
};

/// The refusal reason a callable error carries when it is one of
/// [businessParkingContactRefusals]; '' otherwise.
String businessParkingContactRefusal(Object? details) {
  if (details is! Map) return '';
  final reason = '${details['reason'] ?? ''}'.trim();
  return businessParkingContactRefusals.contains(reason) ? reason : '';
}

/// What `update_contact` answered: [changed] names the fields that moved.
class BusinessParkingContactResult {
  const BusinessParkingContactResult({
    required this.success,
    required this.entryId,
    required this.changed,
  });

  factory BusinessParkingContactResult.fromCallable(Object? data) {
    final decoded = deepCastCallableValue(data);
    final row = decoded is Map ? decoded : const <Object?, Object?>{};
    final changed = row['changed'];
    return BusinessParkingContactResult(
      success: row['success'] != false,
      entryId: _trimmed(row['entryId'], 180),
      changed: [
        if (changed is List)
          for (final field in changed)
            if (_trimmed(field, 40).isNotEmpty) _trimmed(field, 40),
      ],
    );
  }

  final bool success;
  final String entryId;
  final List<String> changed;

  bool get phoneChanged => changed.contains('customerPhone');
}

/// Is this a walk-up the lot entered itself, rather than a customer booking?
bool isBusinessEnteredParking(Map<String, dynamic> row) =>
    _trimmed(row['source'], 40) == 'business' ||
    row['enteredByBusiness'] == true;

/// Whether "Mark payment received" applies. Mirrors the server's refusals so
/// the button is absent rather than present-and-rejected: a payment_link entry
/// is Stripe's to settle, and a paid entry must not invite a second marking.
bool canMarkBusinessParkingPaid(Map<String, dynamic> row) {
  if (!isBusinessEnteredParking(row)) return false;
  if (_trimmed(row['paymentMethod'], 40) != 'direct') return false;
  if (_parkingRowGone(row)) return false;
  return _trimmed(row['paymentStatus'], 40) == 'awaiting_direct_payment';
}

/// Has the lot already nullified this payment link?
///
/// The server stamps `paymentLinkCancelledAt`; the field's presence is the
/// whole signal, so a timestamp, a string or a sentinel written by an
/// optimistic client all read the same.
bool isBusinessParkingPaymentLinkCancelled(Map<String, dynamic> row) =>
    row['paymentLinkCancelledAt'] != null;

/// How a business-entered row's payment should read at a glance.
///
/// Mirrors the console's `businessParkingPaymentTone`, which returns
/// "paid" | "awaiting" | "none".
enum BusinessParkingPaymentTone {
  /// The money is in. Show a green badge.
  paid,

  /// The lot is still owed. Show an amber badge.
  awaiting,

  /// Nothing to say: a customer's own booking, a cancelled record, or an
  /// entry with nothing to collect. Show no badge at all rather than an
  /// "unpaid" one that would send staff chasing money nobody owes.
  none,
}

/// Paid, still owed, or nothing to show - the whole badge decision, with no
/// widgets in it so `test/business_parking_payment_tone_test.dart` can drive
/// every branch directly.
///
/// A cancelled record is [BusinessParkingPaymentTone.none] whatever its
/// payment status: the space was released, so neither "paid" nor "not paid"
/// is an instruction to anyone.
BusinessParkingPaymentTone businessParkingPaymentTone(
  Map<String, dynamic> row,
) {
  if (!isBusinessEnteredParking(row)) return BusinessParkingPaymentTone.none;
  // A voided car has dropped out of everything, its money included: no badge
  // asks anyone to chase it or reads it as takings.
  if (businessParkingVoided(row)) return BusinessParkingPaymentTone.none;
  // Paid is checked BEFORE cancelled, matching the web console: money that
  // arrived is a fact the cancellation does not undo, and hiding the badge on
  // a cancelled-but-paid record made the two clients disagree about the same
  // car. Only an unpaid cancellation has nothing left to chase.
  final paymentStatus = _trimmed(row['paymentStatus'], 40).toLowerCase();
  if (paymentStatus == 'succeeded' || paymentStatus == 'paid') {
    return BusinessParkingPaymentTone.paid;
  }
  if (paymentStatus == 'not_required') return BusinessParkingPaymentTone.none;
  if (_trimmed(row['status'], 40).toLowerCase() == 'cancelled') {
    return BusinessParkingPaymentTone.none;
  }
  return BusinessParkingPaymentTone.awaiting;
}

/// What has actually been handed over so far, in dollars.
///
/// A stay paid in instalments carries a running `amountPaidCents`. A stay
/// settled in one go does not: `markBusinessParkingPaid` and
/// `recordParkingPaymentReceived` move `paymentStatus` to succeeded and never
/// write the amount. Reading only the field meant a car the lot had been paid
/// for reported nothing collected and its whole amount still owed - KEREN's
/// board read "Collected \$528 / Owed \$108" with the \$108 sitting on a row
/// badged PAID.
///
/// A settled record has been paid for everything it has run up: that is what
/// settled means. Reading it as accrued keeps Collected + Owed = Generated.
double businessParkingAmountPaid(Map<String, dynamic> row, {DateTime? now}) {
  final cents = num.tryParse('${row['amountPaidCents'] ?? ''}') ?? 0;
  if (cents.isFinite && cents > 0) return cents.round() / 100;
  if (_businessParkingSettled(row)) {
    final net =
        businessParkingAccrued(row, now: now) - businessParkingDiscount(row);
    return net > 0 ? (net * 100).round() / 100 : 0;
  }
  return 0;
}

/// The live agreed discount on a car, in dollars (docs/PARKING_DISCOUNT.md):
/// taken off what is owed, never counted as money in. Mirrors the console's
/// `businessParkingDiscount`.
double businessParkingDiscount(Map<String, dynamic> row) {
  final cents = num.tryParse('${row['parkingDiscountCents'] ?? ''}');
  return cents != null && cents.isFinite && cents > 0 ? cents.round() / 100 : 0;
}

/// Money is in but the record is not settled - a part payment against a
/// balance still owed. Tone stays [BusinessParkingPaymentTone.awaiting] for
/// this, so it is asked separately.
bool businessParkingIsPartlyPaid(Map<String, dynamic> row) {
  return businessParkingPaymentTone(row) ==
          BusinessParkingPaymentTone.awaiting &&
      businessParkingAmountPaid(row) > 0;
}

/// Whether "Cancel payment link" applies.
///
/// The owner's rule is that a parking payment link stays good until the
/// customer pays it or the lot kills it, so the lot needs the second half of
/// that rule in front of it - but only while it still means something.
/// Mirrors the server's `parkingPaymentLinkState` refusals so the action is
/// absent rather than present-and-rejected: a paid entry is settled money,
/// and an already-cancelled one has nothing left to cancel.
///
/// A stored `checkoutUrl` is what makes a record a payment link here, the
/// same signal the details card already branches on - a direct entry never
/// has one.
bool canCancelBusinessParkingPaymentLink(Map<String, dynamic> row) {
  if (!isBusinessEnteredParking(row)) return false;
  if (businessParkingVoided(row)) return false;
  if (_trimmed(row['checkoutUrl'], 2048).isEmpty) return false;
  if (isBusinessParkingPaymentLinkCancelled(row)) return false;
  if (businessParkingPaymentTone(row) == BusinessParkingPaymentTone.paid) {
    return false;
  }
  // The tone reads a cancelled *record* as "nothing to say" whatever its
  // payment status, so ask the payment status itself as well - the server
  // still calls a succeeded payment paid and would refuse.
  final paymentStatus = _trimmed(row['paymentStatus'], 40).toLowerCase();
  return paymentStatus != 'succeeded' && paymentStatus != 'paid';
}

/// Whether "Resend payment link" applies.
///
/// Exactly the cancel gate, and deliberately expressed as one: the server
/// refuses a resend for the same three reasons it refuses a cancellation -
/// the money is already in, the link was killed, or there is no link at all -
/// so two gates that could drift apart would only ever offer a button the
/// callable would reject. `resendBusinessParkingPaymentLink` additionally
/// refuses a record with no email and no phone on file; that one is the
/// server's to answer, and its `failed-precondition` message is shown as
/// written.
bool canResendBusinessParkingPaymentLink(Map<String, dynamic> row) =>
    canCancelBusinessParkingPaymentLink(row);

/// Whether "Check payment status" applies.
///
/// A Stripe webhook can arrive late, be misconfigured, or never arrive at all,
/// and a lot left staring at "Payment link sent" for a car the customer has
/// already paid for has no way to settle the question. This is the manual
/// fallback: `refreshBusinessParkingPayment` asks Stripe directly and reuses
/// the webhook's own completion path, so the action exists for exactly the
/// records Stripe could answer for.
///
/// Mirrors the console (`operations-panels.tsx`): the payment-link block is
/// shown for a business-entered record with a stored `checkoutUrl`, and the
/// check button inside it is hidden once the record is paid - there is nothing
/// left to ask.
///
/// Deliberately NOT gated on cancellation, and the console is not either: a
/// customer can pay a link in the minutes before the lot kills it, and that
/// payment is precisely the one nobody would otherwise find.
bool canCheckBusinessParkingPayment(Map<String, dynamic> row) {
  if (!isBusinessEnteredParking(row)) return false;
  if (_trimmed(row['paymentMethod'], 40) != 'payment_link') return false;
  if (_trimmed(row['checkoutUrl'], 2048).isEmpty) return false;
  if (businessParkingVoided(row)) return false;
  return businessParkingPaymentTone(row) != BusinessParkingPaymentTone.paid;
}

/// The three answers `refreshBusinessParkingPayment` can give, and the only
/// three - the console reports exactly these and no others.
enum BusinessParkingRefreshOutcome {
  /// Stripe had the money, and this call is what recorded it. The payout and
  /// the platform's cut went through the same path a webhook would have used.
  confirmedAndRecorded,

  /// The record already said paid. Nothing moved, and that is a success: a
  /// second check must not read as a failure.
  alreadyRecorded,

  /// Stripe has not been paid. The lot is still owed.
  notReceived,
}

/// What `refreshBusinessParkingPayment` answers with.
class BusinessParkingRefreshResult {
  const BusinessParkingRefreshResult({
    required this.paid,
    required this.alreadyRecorded,
    required this.paymentStatus,
    required this.sessionStatus,
  });

  /// Reads the response defensively: anything that is not an explicit `true`
  /// is "not paid", because telling a lot money has arrived when it has not is
  /// the one mistake this action must never make.
  factory BusinessParkingRefreshResult.fromCallable(Object? data) {
    final decoded = deepCastCallableValue(data);
    final row = decoded is Map ? decoded : const <Object?, Object?>{};
    return BusinessParkingRefreshResult(
      paid: row['paid'] == true,
      alreadyRecorded: row['alreadyRecorded'] == true,
      paymentStatus: _trimmed(row['paymentStatus'], 40),
      sessionStatus: _trimmed(row['sessionStatus'], 40),
    );
  }

  final bool paid;

  /// True when the record already said paid before the check ran.
  final bool alreadyRecorded;
  final String paymentStatus;
  final String sessionStatus;

  BusinessParkingRefreshOutcome get outcome =>
      businessParkingRefreshOutcome(this);
}

/// Which of the three sentences the staff member is shown.
///
/// A deliberate mirror of the console's `checkLinkPayment`: `paid` decides
/// first, and only then does `alreadyRecorded` separate "we just recorded it"
/// from "it was already recorded". `alreadyRecorded` on an unpaid answer is
/// meaningless and must not promote it to a payment.
BusinessParkingRefreshOutcome businessParkingRefreshOutcome(
  BusinessParkingRefreshResult result,
) {
  if (!result.paid) return BusinessParkingRefreshOutcome.notReceived;
  return result.alreadyRecorded
      ? BusinessParkingRefreshOutcome.alreadyRecorded
      : BusinessParkingRefreshOutcome.confirmedAndRecorded;
}

/// The parking statuses a business may set, in the console's own order.
///
/// Not `baseParkedCarStatusOptions`: that list carries `reserved` and no
/// `cancelled`, which is the customer-booking vocabulary. A lot closing out a
/// walk-up needs "completed", and a lot releasing a space needs "cancelled".
const List<String> businessParkingStatusOptions = <String>[
  'active',
  'completed',
  'cancelled',
];

/// The status choices to offer, with whatever the record already holds kept
/// in the list.
///
/// A record parked on a status the console never offers - `reserved`, or
/// anything a migration left behind - must not have that status silently
/// rewritten by opening a dropdown that cannot represent it.
List<String> businessParkingStatusOptionsFor(String currentStatus) {
  final normalized = currentStatus.trim();
  // A set literal is insertion-ordered, so the console's order survives the
  // de-duplication and an already-known status is not moved to the end.
  return <String>{
    ...businessParkingStatusOptions,
    if (normalized.isNotEmpty) normalized,
  }.toList(growable: false);
}

/// "Do not narrow." A filter value rather than a null, the same way
/// [BusinessParkingPaymentFilter.all] is.
const String businessParkingStatusFilterAll = 'all';

/// Whether a row survives the parking-status filter.
///
/// Mirrors the console's `text(row.status, "") === filter`: a record with no
/// status recorded matches no narrowing, only `all`.
bool businessParkingMatchesStatusFilter(
  Map<String, dynamic> row,
  String filter,
) {
  final wanted = filter.trim();
  if (wanted.isEmpty || wanted == businessParkingStatusFilterAll) return true;
  return _trimmed(row['status'], 40) == wanted;
}

/// The fields a parked-car search reads, in the console's own order.
///
/// The order matters: the console joins these values with spaces before
/// matching, so "toyota camry" finds a car whose make and model are two
/// separate fields. A different order would answer that query differently.
const List<String> businessParkingSearchFields = <String>[
  'trackingCode',
  'ownerName',
  'customerName',
  'carMake',
  'carModel',
  'carYear',
  'vinNumber',
  'status',
];

/// Whether a row matches a free-text search.
///
/// A deliberate mirror of the console's `filterRows`, down to the join: the
/// searchable fields are concatenated with a space and the needle is looked
/// for in the result, so a query can run across two adjacent fields. An empty
/// query narrows nothing.
bool businessParkingMatchesSearch(Map<String, dynamic> row, String query) {
  final needle = query.trim().toLowerCase();
  if (needle.isEmpty) return true;
  final haystack = businessParkingSearchFields
      .map((field) => (row[field] ?? '').toString().toLowerCase())
      .join(' ');
  return haystack.contains(needle);
}

/// Whether any parking narrowing is in force.
///
/// An empty list means two different things - "you have no parked cars" and
/// "none of them match what you asked for" - and only one of them is fixed by
/// clearing a filter. This is what lets the empty state say which.
bool businessParkingListIsNarrowed({
  String search = '',
  String statusFilter = businessParkingStatusFilterAll,
  BusinessParkingPaymentFilter paymentFilter = BusinessParkingPaymentFilter.all,
  DateTime? from,
  DateTime? to,
}) {
  if (search.trim().isNotEmpty) return true;
  final status = statusFilter.trim();
  if (status.isNotEmpty && status != businessParkingStatusFilterAll) {
    return true;
  }
  if (paymentFilter != BusinessParkingPaymentFilter.all) return true;
  return from != null || to != null;
}

/// "Ends" while the car is still due to sit there, "Ended" once the day has
/// passed.
enum BusinessParkingEndLabel { ends, ended }

/// Which of the two the end-date field is called.
///
/// A future date labelled "Ended" reads as though the parking is over while
/// the car is still in the lot. Whole days are compared, in UTC, the same way
/// the console's `businessParkingEndLabel` does - a parking that ends today
/// has not ended yet.
///
/// [now] is injected so the boundary is testable rather than a coin flip on
/// the day a test happens to run.
BusinessParkingEndLabel businessParkingEndLabel(
  Map<String, dynamic> row, {
  DateTime? now,
}) {
  final end = _toDateOrNull(row['parkingEndDate']);
  if (end == null) return BusinessParkingEndLabel.ends;
  final endUtc = end.toUtc();
  final todayUtc = (now ?? DateTime.now()).toUtc();
  final endDay = DateTime.utc(endUtc.year, endUtc.month, endUtc.day);
  final today = DateTime.utc(todayUtc.year, todayUtc.month, todayUtc.day);
  return endDay.isBefore(today)
      ? BusinessParkingEndLabel.ended
      : BusinessParkingEndLabel.ends;
}

/// Which document a business-entered row is entitled to.
///
/// Money in is a receipt - proof of something already settled. Money still
/// owed is an invoice, which carries a way to pay. The server decides the
/// same thing in `functions/parking_document.js`; this exists so the button
/// can be labelled before the callable answers, and so the label and the
/// document that opens agree.
enum BusinessParkingDocumentType { receipt, invoice }

/// Receipt when the money is in, invoice otherwise.
///
/// Keyed off [businessParkingPaymentTone] rather than the raw payment status
/// so the button never contradicts the badge sitting a few pixels above it. A
/// cancelled record is [BusinessParkingPaymentTone.none], so it reads as an
/// invoice here - the server may still call it a receipt, and the document it
/// serves is the authority on its own heading.
BusinessParkingDocumentType businessParkingDocumentType(
  Map<String, dynamic> row,
) {
  // Mirrors functions/parking_document.js parkingDocumentType: the document
  // follows the MONEY, not the badge. The badge tone reports `none` for a
  // cancelled record even when it was paid, so keying the label off the tone
  // would print "Invoice" on a card whose served document says "Receipt".
  final status = (row['paymentStatus'] ?? '').toString().trim();
  return status == 'succeeded' || status == 'paid'
      ? BusinessParkingDocumentType.receipt
      : BusinessParkingDocumentType.invoice;
}

/// What a list is being asked to show. `all` is not "everything that exists" -
/// it is "do not narrow", which is why it is a filter value rather than a null.
enum BusinessParkingPaymentFilter { all, paid, notPaid }

/// Whether a row survives the paid/not-paid filter.
///
/// A row with nothing to say - a customer's own booking, a cancelled record,
/// an entry with nothing to collect - is neither paid nor unpaid, so it is
/// hidden by either narrowing rather than being quietly counted as unpaid and
/// sending staff chasing money nobody owes. It is only ever shown under `all`.
bool businessParkingMatchesPaymentFilter(
  Map<String, dynamic> row,
  BusinessParkingPaymentFilter filter,
) {
  if (filter == BusinessParkingPaymentFilter.all) return true;
  final tone = businessParkingPaymentTone(row);
  return filter == BusinessParkingPaymentFilter.paid
      ? tone == BusinessParkingPaymentTone.paid
      : tone == BusinessParkingPaymentTone.awaiting;
}

/// Anything a parkedCars document might hold a date in, as a [DateTime].
///
/// Mirrors the console's `toDateOrNull`. A Firestore `Timestamp` is read by
/// duck typing rather than by importing `cloud_firestore`, so everything above
/// [BusinessParkingService] stays free of Firebase and the tests can drive it
/// with a plain fake.
/// Parked-car money by the month it actually arrived, in cents, one figure
/// per month in [months].
///
/// A deliberate mirror of `businessParkingCollectedByMonth` in the console's
/// `business-parking-entry.ts`. A stay accrues and is paid across months, so
/// it has no natural month - which is why parked-car money only ever showed
/// as a standing total and stayed off the month-by-month chart. What a stay
/// does have is payment dates: each instalment in `parkingPayments` carries
/// the day it was taken, and a stay settled in one go carries when
/// (`directPaymentReceivedAt` for cash, `paidAt` for a card, `updatedAt` for
/// records written before either was stamped). Money counts in the month it
/// came in, the rule the activity scoreboard already follows.
///
/// Money the record says arrived that no instalment explains is added once,
/// to the settlement month; a stay with both is never counted twice.
List<int> businessParkingCollectedByMonth(
  List<Map<String, dynamic>> rows,
  List<String> months, {
  DateTime? now,
}) {
  final index = <String, int>{
    for (var i = 0; i < months.length; i++) months[i]: i,
  };
  final out = List<int>.filled(months.length, 0);
  for (final row in rows) {
    if (businessParkingVoided(row)) continue;
    // What the record says was collected is the ceiling. Reverting a payment
    // zeroes the running total but leaves the instalment list in place, so
    // counting every listed instalment would put money on the chart that the
    // standing total - correctly - no longer shows. Instalments are counted
    // oldest first up to that ceiling; anything beyond it is history.
    final collected = (businessParkingAmountPaid(row, now: now) * 100).round();
    if (collected <= 0) continue;
    final raw = row['parkingPayments'];
    final payments =
        <({int cents, DateTime? at})>[
            for (final item in (raw is List ? raw : const []))
              if (item is Map)
                (
                  cents: _parkingPaymentCents(Map<String, dynamic>.from(item)),
                  at: _toDateOrNull(item['at']),
                ),
          ]
          ..removeWhere((p) => p.cents <= 0)
          ..sort(
            (a, b) => (a.at?.millisecondsSinceEpoch ?? 0).compareTo(
              b.at?.millisecondsSinceEpoch ?? 0,
            ),
          );
    var documented = 0;
    for (final entry in payments) {
      final cents = entry.cents < collected - documented
          ? entry.cents
          : collected - documented;
      if (cents <= 0) break;
      documented += cents;
      final slot = index[_parkingMonthKey(entry.at)];
      if (slot != null) out[slot] += cents;
    }
    final remainder = collected - documented;
    if (remainder <= 0) continue;
    final settledOn =
        _toDateOrNull(row['directPaymentReceivedAt']) ??
        _toDateOrNull(row['paidAt']) ??
        _toDateOrNull(row['updatedAt']) ??
        _toDateOrNull(row['createdAt']);
    final slot = index[_parkingMonthKey(settledOn)];
    if (slot != null) out[slot] += remainder;
  }
  return out;
}

int _parkingPaymentCents(Map<String, dynamic> entry) {
  final cents = num.tryParse('${entry['amountCents'] ?? ''}') ?? 0;
  if (cents.isFinite && cents > 0) return cents.round();
  final dollars = num.tryParse('${entry['amount'] ?? ''}') ?? 0;
  return dollars.isFinite && dollars > 0 ? (dollars * 100).round() : 0;
}

/// Local "yyyy-MM", the same key the ledger's month filter uses.
String _parkingMonthKey(DateTime? date) {
  if (date == null) return '';
  final local = date.toLocal();
  return '${local.year}-${local.month.toString().padLeft(2, '0')}';
}

DateTime? _toDateOrNull(Object? value) {
  if (value == null) return null;
  try {
    final converted = (value as dynamic).toDate();
    if (converted is DateTime) return converted;
  } catch (_) {
    // Not a Timestamp; fall through to the shapes below.
  }
  if (value is DateTime) return value;
  try {
    final seconds = (value as dynamic).seconds;
    if (seconds is int) {
      return DateTime.fromMillisecondsSinceEpoch(seconds * 1000, isUtc: true);
    }
  } catch (_) {
    // Not a {seconds} shape either.
  }
  if (value is num) {
    return DateTime.fromMillisecondsSinceEpoch(value.round(), isUtc: true);
  }
  if (value is String) {
    final text = value.trim();
    if (text.isEmpty) return null;
    // A bare `yyyy-mm-dd` is a calendar day, not a local midnight: reading it
    // as local would move it a day west of UTC, which is the whole reason the
    // payload sends midday clocks.
    if (RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(text)) {
      return DateTime.tryParse('${text}T00:00:00Z');
    }
    return DateTime.tryParse(text);
  }
  return null;
}

/// The stored instant as a `yyyy-mm-dd` day, in UTC.
///
/// UTC, not local, because that is what the console's
/// `toISOString().slice(0, 10)` produces - a phone and a browser filtering the
/// same lot must not disagree about which day a car arrived.
String _utcDayString(DateTime? value) {
  if (value == null) return '';
  final day = value.toUtc();
  final month = day.month.toString().padLeft(2, '0');
  final date = day.day.toString().padLeft(2, '0');
  return '${day.year}-$month-$date';
}

/// A picked bound as a `yyyy-mm-dd` day.
///
/// Read literally rather than converted, because a date picker hands back the
/// calendar day the staff member tapped - the console's equivalent is the raw
/// string from an `<input type="date">`, which has no timezone at all.
String _boundDayString(DateTime? value) {
  if (value == null) return '';
  final month = value.month.toString().padLeft(2, '0');
  final date = value.day.toString().padLeft(2, '0');
  return '${value.year}-$month-$date';
}

/// Whether a parking OVERLAPS a date window.
///
/// "Cars parked between the 10th and the 15th" means every car sitting in the
/// lot during that window - including one that arrived on the 5th and leaves
/// on the 20th. Matching only parkings fully contained in the range would hide
/// exactly the long stays a lot most needs to see.
///
/// An open bound is "no bound on that side", so a business can ask for
/// "everything from the 10th onwards" by filling one field. A record with no
/// dates at all cannot be placed in time, so it matches nothing: excluding it
/// is the honest answer to "what was parked that week".
///
/// A deliberate mirror of the console's `businessParkingWithinRange` in
/// `admin_web/src/lib/business-parking-entry.ts`, down to the missing-end-date
/// rule - a car still parked is treated as open-ended rather than as having
/// left on its arrival day.
bool businessParkingWithinRange(
  Map<String, dynamic> row,
  DateTime? from,
  DateTime? to,
) {
  final fromDay = _boundDayString(from);
  final toDay = _boundDayString(to);
  if (fromDay.isEmpty && toDay.isEmpty) return true;

  final start = _utcDayString(_toDateOrNull(row['parkingDate']));
  final end = _utcDayString(_toDateOrNull(row['parkingEndDate']));
  if (start.isEmpty && end.isEmpty) return false;

  // A missing bound is genuinely unbounded on that side. No end recorded
  // means the car has not left, so it is still in the lot for every window
  // after it arrived - collapsing it onto its start day would hide exactly
  // the car a lot is most likely to be looking for.
  //
  // yyyy-mm-dd sorts chronologically as text, which is why the whole
  // comparison can stay in day strings and never touch a clock.
  if (toDay.isNotEmpty && start.isNotEmpty && start.compareTo(toDay) > 0) {
    return false;
  }
  if (fromDay.isNotEmpty && end.isNotEmpty && end.compareTo(fromDay) < 0) {
    return false;
  }
  return true;
}

/// What `updateBusinessParkingEntry` answers with.
///
/// The amount is reported, never sent: the server recomputes it from the
/// business's own parking rates, so a client that offered an amount field
/// would be offering to contradict the price the customer is charged.
class BusinessParkingUpdateResult {
  const BusinessParkingUpdateResult({
    required this.success,
    required this.entryId,
    required this.paymentMethod,
    required this.amountDueCents,
    required this.relinked,
    required this.paymentLinkUrl,
    required this.emailed,
    required this.texted,
  });

  /// Reads the response defensively: a missing paymentLinkUrl on a reissue
  /// must surface as "copy it yourself" in the UI, never as a null rendered
  /// into a copy button.
  factory BusinessParkingUpdateResult.fromCallable(Object? data) {
    final decoded = deepCastCallableValue(data);
    final row = decoded is Map ? decoded : const <Object?, Object?>{};
    return BusinessParkingUpdateResult(
      success: row['success'] != false,
      entryId: _trimmed(row['entryId'], 180),
      paymentMethod: _trimmed(row['paymentMethod'], 40),
      amountDueCents: (num.tryParse(_trimmed(row['amountDueCents'], 20)) ?? 0)
          .round()
          .clamp(0, 1 << 40),
      relinked: row['relinked'] == true,
      paymentLinkUrl: _trimmed(
        row['paymentLinkUrl'] ?? row['checkoutUrl'],
        2048,
      ),
      emailed: row['emailed'] == true,
      texted: row['texted'] == true,
    );
  }

  final bool success;
  final String entryId;
  final String paymentMethod;
  final int amountDueCents;

  /// True when the customer's payment link was reissued at a new amount and
  /// re-sent. The staff member has to be told: the URL they copied a minute
  /// ago is now dead.
  final bool relinked;
  final String paymentLinkUrl;
  final bool emailed;
  final bool texted;

  bool get isPaymentLink => paymentMethod == 'payment_link';

  /// Whether the reissued link actually left the building. Neither channel
  /// answering is not a success - the customer is holding a dead link and
  /// nobody has sent them the new one.
  bool get reachedCustomer => emailed || texted;
}

/// What `resendBusinessParkingPaymentLink` answers with.
class BusinessParkingResendLinkResult {
  const BusinessParkingResendLinkResult({
    required this.success,
    required this.emailed,
    required this.texted,
    required this.url,
  });

  factory BusinessParkingResendLinkResult.fromCallable(Object? data) {
    final decoded = deepCastCallableValue(data);
    final row = decoded is Map ? decoded : const <Object?, Object?>{};
    return BusinessParkingResendLinkResult(
      success: row['success'] != false,
      emailed: row['emailed'] == true,
      texted: row['texted'] == true,
      url: _trimmed(row['url'], 2048),
    );
  }

  final bool success;
  final bool emailed;
  final bool texted;
  final String url;

  /// Same rule as a reissue: a send that reached neither channel is something
  /// the staff member has to hear about, not a green snackbar.
  bool get reachedCustomer => emailed || texted;
}

/// The branded, print-optimised document the server serves for a parked car.
class BusinessParkingDocumentLink {
  const BusinessParkingDocumentLink({
    required this.documentType,
    required this.url,
  });

  /// Reads the response defensively: a missing url must surface as "could not
  /// be opened", never as a `launchUrl` against an empty string.
  factory BusinessParkingDocumentLink.fromCallable(Object? data) {
    final row = data is Map ? data : const <Object?, Object?>{};
    return BusinessParkingDocumentLink(
      documentType: _trimmed(row['documentType'], 40).toLowerCase() == 'receipt'
          ? BusinessParkingDocumentType.receipt
          : BusinessParkingDocumentType.invoice,
      url: _trimmed(row['url'], 2048),
    );
  }

  final BusinessParkingDocumentType documentType;
  final String url;

  bool get hasUrl => url.isNotEmpty;
}

/// What a business-entered row recorded, in dollars. A direct entry is
/// recorded and never billed, so this is what the lot is owed - not what the
/// platform collected.
double businessParkingAmountDue(Map<String, dynamic> row) {
  final cents = num.tryParse(
    _trimmed(row['amountDueCents'] ?? row['totalCostCents'], 20),
  );
  if (cents != null && cents > 0) return cents.round() / 100;
  final dollars = num.tryParse(
    _trimmed(row['amountDue'] ?? row['totalCost'], 20),
  );
  return (dollars ?? 0).toDouble();
}

/// How many days a stay spans, whole days, in UTC - the same arithmetic as
/// the console's `businessParkingStayDays`. A closed stay counts start to
/// leave date; an open-ended one counts start to [now]. Never below the
/// record's minimum (default one day), so a same-day walk-up is one day, not
/// zero.
int businessParkingStayDays(Map<String, dynamic> row, {DateTime? now}) {
  final start = _toDateOrNull(row['parkingDate']);
  if (start == null) return 0;
  final end = _toDateOrNull(row['parkingEndDate']) ?? (now ?? DateTime.now());
  final startUtc = start.toUtc();
  final endUtc = end.toUtc();
  final startDay = DateTime.utc(startUtc.year, startUtc.month, startUtc.day);
  final endDay = DateTime.utc(endUtc.year, endUtc.month, endUtc.day);
  // Inclusive: the arrival day and the leave day both count, the way the
  // lot's own sheet bills. Same-day in/out is one day; the 1st to the 5th is
  // five.
  final days = endDay.difference(startDay).inDays + 1;
  final minimumRaw = num.tryParse(_trimmed(row['minimumDays'], 20)) ?? 0;
  final minimum = minimumRaw > 0 ? minimumRaw.round() : 1;
  return days > minimum ? days : minimum;
}

/// What a stay has run up so far, in dollars. A stay with a leave date was
/// priced for its whole range when it was recorded, so its accrual is just
/// that recorded total. Only an open-ended stay grows day by day at its daily
/// rate. Mirrors the console's `businessParkingAccrued`.
double businessParkingAccrued(Map<String, dynamic> row, {DateTime? now}) {
  final openEnded = _toDateOrNull(row['parkingEndDate']) == null;
  if (!openEnded) return businessParkingAmountDue(row);
  // A rate changed from a date prices each day at its own rate
  // (docs/PARKING_RATE_CHANGE.md), like the month bills.
  if (prices.parkingHasRateChanges(row)) {
    final start = prices.parkingDayNumber(row['parkingDate']);
    final today = prices.parkingDayNumber(now ?? DateTime.now());
    if (start == null || today == null || today < start) return 0;
    return prices.stayTotalCents(row, start, today) / 100;
  }
  final daily = num.tryParse(_trimmed(row['dailyRate'], 20)) ?? 0;
  if (daily <= 0) return 0;
  return businessParkingStayDays(row, now: now) * daily.toDouble();
}

/// What the lot is still owed on a stay, floored at zero. Accrued minus what
/// has been paid (part payments included); a cancelled record owes nothing.
/// Mirrors the console's `businessParkingBalance`.
double businessParkingBalance(Map<String, dynamic> row, {DateTime? now}) {
  if (_parkingRowGone(row)) return 0;
  final owed =
      businessParkingAccrued(row, now: now) -
      businessParkingAmountPaid(row, now: now) -
      businessParkingDiscount(row);
  return owed > 0 ? (owed * 100).round() / 100 : 0;
}

/// What has piled up since the lot last billed this stay.
///
/// Deliberately NOT [businessParkingBalance]. The balance is everything still
/// owed; this is only the slice that has never been put on a payment link, so
/// billing twice cannot happen. It counts from `billedThroughDate` when there
/// is one and from the arrival otherwise, in whole elapsed days — exclusive,
/// because a day that has not finished has not been earned. Mirrors the
/// server's `billParkingThroughToday` arithmetic exactly; if the two ever
/// disagree the button would offer a figure the callable then refuses.
class BusinessParkingUnbilled {
  const BusinessParkingUnbilled({
    required this.openEnded,
    required this.billedThrough,
    required this.days,
    required this.amount,
  });

  /// Only an open-ended stay accrues. A stay with a leave date was priced for
  /// its whole range when it was recorded.
  final bool openEnded;

  /// When the lot last billed, or null if it never has.
  final DateTime? billedThrough;

  final int days;

  /// [days] at the car's own daily rate, in dollars.
  final double amount;

  bool get hasSomethingToBill => openEnded && amount > 0;
}

BusinessParkingUnbilled businessParkingUnbilled(
  Map<String, dynamic> row, {
  DateTime? now,
}) {
  final openEnded = _toDateOrNull(row['parkingEndDate']) == null;
  final billedThrough = _toDateOrNull(row['billedThroughDate']);
  if (!openEnded) {
    return BusinessParkingUnbilled(
      openEnded: false,
      billedThrough: billedThrough,
      days: 0,
      amount: 0,
    );
  }
  final from =
      billedThrough ??
      _toDateOrNull(row['parkingDate']) ??
      _toDateOrNull(row['createdAt']);
  if (from == null) {
    return BusinessParkingUnbilled(
      openEnded: true,
      billedThrough: billedThrough,
      days: 0,
      amount: 0,
    );
  }
  final elapsed = (now ?? DateTime.now()).difference(from).inDays;
  final days = elapsed > 0 ? elapsed : 0;
  // New days bill at today's rate (a rate changed from a date included).
  final today = prices.parkingDayNumber(now ?? DateTime.now());
  final daily = prices.parkingHasRateChanges(row) && today != null
      ? prices.rateOnDayCents(row, today) / 100
      : num.tryParse(_trimmed(row['dailyRate'], 20)) ?? 0;
  final amount = daily > 0 ? days * daily.toDouble() : 0.0;
  return BusinessParkingUnbilled(
    openEnded: true,
    billedThrough: billedThrough,
    days: days,
    amount: (amount * 100).round() / 100,
  );
}

/// Has this stay been settled — by Stripe or by hand?
bool _businessParkingSettled(Map<String, dynamic> row) {
  final status = _trimmed(row['paymentStatus'], 40);
  return status == 'succeeded' || status == 'paid';
}

/// "Bill through today" is offered only on an open-ended stay that has
/// actually run up days nobody has been asked to pay for.
bool canBillBusinessParkingThroughToday(
  Map<String, dynamic> row, {
  DateTime? now,
}) {
  if (_parkingRowGone(row)) return false;
  if (_businessParkingSettled(row)) return false;
  return businessParkingUnbilled(row, now: now).hasSomethingToBill;
}

/// "They paid it in person" settles a link the lot has already sent. Nothing
/// has been billed yet means there is no invoice to settle — bill it first.
bool canRecordBusinessParkingPaymentReceived(Map<String, dynamic> row) {
  if (_parkingRowGone(row)) return false;
  if (_businessParkingSettled(row)) return false;
  return _toDateOrNull(row['billedThroughDate']) != null;
}

/// "The car left today" closes an open-ended stay. A stay that already has a
/// leave date has nothing to close, and a cancelled record released its space
/// long ago. Closing never touches the money: an unpaid balance survives it.
bool canCloseBusinessParkingStay(Map<String, dynamic> row) {
  if (_parkingRowGone(row)) return false;
  return _toDateOrNull(row['parkingEndDate']) == null;
}

/// Whether a stay can take money against its balance at all: a walk-up the
/// business entered, paying the lot directly, neither settled nor cancelled.
bool canPartPayBusinessParking(Map<String, dynamic> row) {
  if (!isBusinessEnteredParking(row)) return false;
  if (_trimmed(row['paymentMethod'], 40) != 'direct') return false;
  if (_parkingRowGone(row)) return false;
  return !_businessParkingSettled(row);
}

/// "They have now paid it all" — settle the whole outstanding balance in one
/// move, through the same part-payment callable so Collected and Owed both
/// stay correct. An imported record marked "no payment required" has nothing
/// to settle, which is why the status is checked and not just the balance.
bool canSettleBusinessParkingBalance(
  Map<String, dynamic> row, {
  DateTime? now,
}) {
  if (!canPartPayBusinessParking(row)) return false;
  if (_trimmed(row['paymentStatus'], 40) != 'awaiting_direct_payment') {
    return false;
  }
  return businessParkingBalance(row, now: now) > 0;
}

/// The scoreboard over a set of parking rows - the live version of the totals
/// the lot's own spreadsheet kept in the margin, computed from the records
/// rather than from a formula that can rot. Mirrors the console's
/// `ParkingTotals` / `businessParkingTotals`.
class BusinessParkingTotals {
  const BusinessParkingTotals({
    required this.inLot,
    required this.reserved,
    required this.left,
    required this.collected,
    required this.owed,
    required this.spacesTotal,
    required this.spacesUsed,
  });

  /// Staff walk-ups standing in the lot now: not cancelled, not departed.
  final int inLot;

  /// Customer bookings holding a space whose car has not arrived.
  final int reserved;

  /// Cars whose leave date has passed.
  final int left;

  /// Money actually taken in, in dollars.
  final double collected;

  /// Money still owed across the rows, in dollars.
  final double owed;

  /// The lot's capacity, from the business record (0 when unknown).
  final int spacesTotal;

  /// Spaces in use - the same count as [inLot].
  final int spacesUsed;
}

/// Totals over [rows], re-computed from the records in view so a filter
/// re-totals to what the owner is looking at. [spacesTotal] comes from the
/// business record, not the rows.
BusinessParkingTotals businessParkingTotals(
  List<Map<String, dynamic>> rows, {
  int spacesTotal = 0,
  DateTime? now,
}) {
  var inLot = 0;
  var reserved = 0;
  var left = 0;
  var collected = 0.0;
  var owed = 0.0;
  for (final row in rows) {
    // A voided car is out of every figure, money it once took included.
    if (businessParkingVoided(row)) continue;
    final cancelled = _trimmed(row['status'], 40) == 'cancelled';
    final ended =
        businessParkingEndLabel(row, now: now) == BusinessParkingEndLabel.ended;
    // A staff walk-up stands in the yard the moment it is recorded; a customer
    // booking holds a space but the car has not arrived. Both use a space, but
    // only one is actually "in the lot".
    if (!cancelled && !ended) {
      if (isBusinessEnteredParking(row)) {
        inLot += 1;
      } else {
        reserved += 1;
      }
    }
    if (ended) left += 1;
    collected += businessParkingAmountPaid(row, now: now);
    owed += businessParkingBalance(row, now: now);
  }
  return BusinessParkingTotals(
    inLot: inLot,
    reserved: reserved,
    left: left,
    collected: (collected * 100).round() / 100,
    owed: (owed * 100).round() / 100,
    spacesTotal: spacesTotal > 0 ? spacesTotal : 0,
    spacesUsed: inLot + reserved,
  );
}

/// The lot's collection risk: cars past their end date that still owe money.
/// Mirrors the console's `ParkingOverdue` / `businessParkingOverdue`.
class BusinessParkingOverdue {
  const BusinessParkingOverdue({required this.count, required this.amount});

  /// How many cars are past their end date and still owe money.
  final int count;

  /// The balance still owed across those cars, in dollars.
  final double amount;
}

/// The cars whose deadline has passed but that have not settled - end date in
/// the past, still owing money, not cancelled. An open-ended stay has no
/// deadline to pass, so it is "still owed", not overdue. Mirrors the console's
/// `businessParkingOverdue`.
BusinessParkingOverdue businessParkingOverdue(
  List<Map<String, dynamic>> rows, {
  DateTime? now,
}) {
  var count = 0;
  var amount = 0.0;
  for (final row in rows) {
    if (_parkingRowGone(row)) continue;
    if (businessParkingEndLabel(row, now: now) !=
        BusinessParkingEndLabel.ended) {
      continue;
    }
    final balance = businessParkingBalance(row, now: now);
    if (balance > 0) {
      count += 1;
      amount += balance;
    }
  }
  return BusinessParkingOverdue(
    count: count,
    amount: (amount * 100).round() / 100,
  );
}

/// The one status kind a row belongs to. Mirrors the console's
/// `parkingRowKind`: cancelled or departed first (whatever it once was), then a
/// booking still in checkout, then the live split - a staff walk-up stands in
/// the lot, a customer booking is reserved.
enum ParkingKind { inLot, reserved, pending, left, cancelled, voided }

/// How a row sits on money. Mirrors the console's `parkingRowPayment`.
enum ParkingPaymentClass { paid, part, unpaid, none }

/// The facets a parking row can be filtered on - a status kind and a payment
/// class. Empty lists do not narrow.
class ParkingFacets {
  const ParkingFacets({this.kinds = const {}, this.payments = const {}});

  final Set<ParkingKind> kinds;
  final Set<ParkingPaymentClass> payments;

  bool get isEmpty => kinds.isEmpty && payments.isEmpty;

  ParkingFacets toggleKind(ParkingKind kind) => ParkingFacets(
    kinds: kinds.contains(kind) ? ({...kinds}..remove(kind)) : {...kinds, kind},
    payments: payments,
  );

  ParkingFacets togglePayment(ParkingPaymentClass payment) => ParkingFacets(
    kinds: kinds,
    payments: payments.contains(payment)
        ? ({...payments}..remove(payment))
        : {...payments, payment},
  );
}

/// Which status kind [row] is, in precedence order. Mirrors the console.
ParkingKind parkingRowKind(Map<String, dynamic> row, {DateTime? now}) {
  // Voided before anything else: whatever the car once was, it is out.
  if (businessParkingVoided(row)) return ParkingKind.voided;
  if (_trimmed(row['status'], 40) == 'cancelled') return ParkingKind.cancelled;
  if (businessParkingEndLabel(row, now: now) == BusinessParkingEndLabel.ended) {
    return ParkingKind.left;
  }
  if (_trimmed(row['status'], 40) == 'pending_payment') {
    return ParkingKind.pending;
  }
  return isBusinessEnteredParking(row)
      ? ParkingKind.inLot
      : ParkingKind.reserved;
}

/// How [row] sits on money. Mirrors the console's `parkingRowPayment`.
ParkingPaymentClass parkingRowPayment(Map<String, dynamic> row) {
  switch (businessParkingPaymentTone(row)) {
    case BusinessParkingPaymentTone.paid:
      return ParkingPaymentClass.paid;
    case BusinessParkingPaymentTone.awaiting:
      return businessParkingAmountPaid(row) > 0
          ? ParkingPaymentClass.part
          : ParkingPaymentClass.unpaid;
    case BusinessParkingPaymentTone.none:
      return ParkingPaymentClass.none;
  }
}

/// Whether [row] survives [facets]. Within a facet the choices are OR, across
/// facets they are AND, and an empty facet does not narrow - so "in the lot"
/// plus "not paid" keeps only unpaid walk-ups. Mirrors the console.
bool businessParkingMatchesFacets(
  Map<String, dynamic> row,
  ParkingFacets facets, {
  DateTime? now,
}) {
  final kindOk =
      facets.kinds.isEmpty ||
      facets.kinds.contains(parkingRowKind(row, now: now));
  final payOk =
      facets.payments.isEmpty ||
      facets.payments.contains(parkingRowPayment(row));
  return kindOk && payOk;
}

/// The callables, behind an injectable [FirebaseFunctions] so widget tests
/// can drive the screens without a network - the same shape
/// `FirebaseParkingService` already uses.
class BusinessParkingService {
  BusinessParkingService({FirebaseFunctions? functions})
    : _functions = functions ?? FirebaseFunctions.instance;

  final FirebaseFunctions _functions;

  Future<BusinessParkingEntryResult> createEntry(
    BusinessParkingEntryDraft draft,
  ) async {
    final response = await _functions
        .httpsCallable('createBusinessParkingEntry')
        .call<Object?>(businessParkingEntryPayload(draft));
    return BusinessParkingEntryResult.fromCallable(response.data);
  }

  Future<BusinessParkingPaidResult> markPaid({
    required String entryId,
    required String receivedVia,
    String receivedByStaffId = '',
  }) async {
    final response = await _functions
        .httpsCallable('markBusinessParkingPaid')
        .call<Object?>(<String, dynamic>{
          'entryId': entryId,
          'receivedVia': businessParkingReceivedViaValues.contains(receivedVia)
              ? receivedVia
              : 'other',
          if (receivedByStaffId.trim().isNotEmpty)
            'receivedByStaffId': receivedByStaffId.trim(),
        });
    return BusinessParkingPaidResult.fromCallable(response.data);
  }

  /// Undo a hand-marked direct payment: set a "paid" walk-up back to awaiting
  /// the payment. Logged in the car's change history.
  Future<void> revertPaid({required String entryId, String reason = ''}) async {
    await _functions.httpsCallable('revertBusinessParkingPaid').call<Object?>(
      <String, dynamic>{
        'entryId': entryId,
        if (reason.trim().isNotEmpty) 'reason': reason.trim(),
      },
    );
  }

  /// Records part of a stay's cost: either a number of days (priced from the
  /// car's own daily rate on the server) or a dollar amount, and who took it.
  Future<void> recordPartialPayment({
    required String entryId,
    required String receivedByStaffId,
    int? days,
    int? amountCents,
    String receivedVia = 'cash',
  }) async {
    await _functions
        .httpsCallable('recordBusinessParkingPartialPayment')
        .call<Object?>(<String, dynamic>{
          'entryId': entryId,
          'receivedByStaffId': receivedByStaffId,
          'receivedVia': receivedVia,
          'days': ?days,
          'amountCents': ?amountCents,
        });
  }

  /// Puts everything that has accrued since the last billing on a payment
  /// link and sends it. Only an open-ended stay accrues; the server refuses a
  /// stay with a leave date with `failed-precondition`, because its price
  /// already covers its whole range.
  Future<void> billThroughToday({required String parkedCarId}) async {
    await _functions.httpsCallable('billParkingThroughToday').call<Object?>(
      <String, dynamic>{'parkedCarId': parkedCarId},
    );
  }

  /// The customer handed the money over at the gate instead of using the link
  /// the lot sent. Settles the record and expires the Stripe session, so the
  /// link cannot also be paid. Needs to know who took it, for reconciliation.
  Future<void> recordPaymentReceived({
    required String parkedCarId,
    required String receivedByStaffId,
  }) async {
    await _functions
        .httpsCallable('recordParkingPaymentReceived')
        .call<Object?>(<String, dynamic>{
          'parkedCarId': parkedCarId,
          'receivedByStaffId': receivedByStaffId.trim(),
        });
  }

  /// The car left. Stamps the local leave day and stops the accrual. The
  /// server materializes the accrued total so an unpaid balance survives.
  Future<void> closeStay({
    required String parkedCarId,
    DateTime? endDate,
  }) async {
    await _functions
        .httpsCallable('closeParkingStay')
        .call<Object?>(<String, dynamic>{
          'parkedCarId': parkedCarId,
          if (endDate != null)
            'endDate':
                '${endDate.year.toString().padLeft(4, '0')}-'
                '${endDate.month.toString().padLeft(2, '0')}-'
                '${endDate.day.toString().padLeft(2, '0')}',
        });
  }

  /// Kills a payment link the customer has not used. The callable refuses a
  /// paid entry with `failed-precondition`, which the caller surfaces rather
  /// than swallows.
  Future<BusinessParkingCancelLinkResult> cancelPaymentLink({
    required String entryId,
  }) async {
    final response = await _functions
        .httpsCallable('cancelBusinessParkingPaymentLink')
        .call<Object?>(<String, dynamic>{'entryId': entryId});
    return BusinessParkingCancelLinkResult.fromCallable(response.data);
  }

  /// Corrects a walk-up the lot already recorded.
  ///
  /// [changes] carries only the fields the server lets a business rewrite:
  /// customerName, customerPhone, customerEmail, carMake, carModel, carYear,
  /// vinNumber, startDate, endDate, paymentMethod - dates as
  /// [businessParkingMiddayIso] strings. There is deliberately no amount: the
  /// callable reprices the window from the business's own rates, and a client
  /// that sent one would be proposing a charge the customer never agreed to.
  ///
  /// The callable refuses a paid record with `failed-precondition` ("This
  /// parking has been paid for and can no longer be edited"), which the caller
  /// surfaces rather than swallows.
  Future<BusinessParkingUpdateResult> updateEntry({
    required String entryId,
    required Map<String, dynamic> changes,
  }) async {
    final response = await _functions
        .httpsCallable('updateBusinessParkingEntry')
        .call<Object?>(<String, dynamic>{
          'entryId': entryId,
          'changes': changes,
        });
    return BusinessParkingUpdateResult.fromCallable(response.data);
  }

  /// Fixes the customer's phone, name or email on a car the business recorded,
  /// paid or left too (`action: "update_contact"`). Only the fields in
  /// [changes] that are contact fields are sent; refusals arrive as
  /// `FirebaseFunctionsException` with a [businessParkingContactRefusal].
  Future<BusinessParkingContactResult> updateContact({
    required String businessId,
    required String carId,
    required Map<String, dynamic> changes,
  }) async {
    final response = await _functions
        .httpsCallable('updateBusinessParkingEntry')
        .call<Object?>(<String, dynamic>{
          'action': 'update_contact',
          'businessId': businessId,
          'carId': carId,
          for (final entry in changes.entries)
            if (businessParkingContactFields.contains(entry.key))
              entry.key: entry.value,
        });
    return BusinessParkingContactResult.fromCallable(response.data);
  }

  /// Voids a car entered by mistake (a duplicate, the wrong customer, a
  /// test). The record stays, struck through, and drops out of every total;
  /// an unpaid payment link dies with it. Never deleted, never un-voided.
  ///
  /// The same callable as an edit, with `action: "void"`: refusals arrive as
  /// `FirebaseFunctionsException` with `details.reason` `car_voided` or
  /// `car_not_found` (see [businessParkingVoidRefusal]).
  Future<void> voidEntry({required String entryId, String reason = ''}) async {
    await _functions.httpsCallable('updateBusinessParkingEntry').call<Object?>(
      <String, dynamic>{
        'entryId': entryId,
        'action': 'void',
        'reason': reason.trim(),
      },
    );
  }

  /// Sends the customer their existing payment link again.
  ///
  /// The record's own durable URL, not a fresh one - two live links for one
  /// car is how a lot ends up chasing a payment that already happened. The
  /// callable refuses with `failed-precondition` when the parking is paid, the
  /// link was cancelled, or there is no email and no phone to send it to.
  Future<BusinessParkingResendLinkResult> resendPaymentLink({
    required String entryId,
  }) async {
    final response = await _functions
        .httpsCallable('resendBusinessParkingPaymentLink')
        .call<Object?>(<String, dynamic>{'entryId': entryId});
    return BusinessParkingResendLinkResult.fromCallable(response.data);
  }

  /// Asks Stripe, right now, whether a payment link was paid.
  ///
  /// The manual fallback for a webhook that never arrived. The callable reuses
  /// the same completion path the webhook would have taken - including the
  /// payout - so a record settled this way is indistinguishable from one
  /// settled automatically, and running it twice is harmless.
  ///
  /// It refuses a record that is not on the payment-link path, and one with no
  /// checkout session to ask about, with `failed-precondition`; those messages
  /// say something the caller's own copy cannot, so they are surfaced rather
  /// than swallowed.
  Future<BusinessParkingRefreshResult> refreshPayment({
    required String entryId,
  }) async {
    final response = await _functions
        .httpsCallable('refreshBusinessParkingPayment')
        .call<Object?>(<String, dynamic>{'entryId': entryId});
    return BusinessParkingRefreshResult.fromCallable(response.data);
  }

  /// Asks for the printable receipt or invoice for a record.
  ///
  /// The callable mints the durable token when the record predates it and
  /// enforces the parking permission itself, so a refusal comes back as a
  /// `FirebaseFunctionsException` the caller surfaces rather than swallows.
  Future<BusinessParkingDocumentLink> parkingDocumentUrl({
    required String entryId,
  }) async {
    final response = await _functions
        .httpsCallable('getParkingDocumentUrl')
        .call<Object?>(<String, dynamic>{'entryId': entryId});
    return BusinessParkingDocumentLink.fromCallable(response.data);
  }
}
