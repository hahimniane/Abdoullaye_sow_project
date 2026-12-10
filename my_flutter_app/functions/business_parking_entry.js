"use strict";

/**
 * Business-entered parking (docs/PLAN-2026-08-backlog.md item 5).
 *
 * Until now a parking record could only be created by a signed-in CUSTOMER,
 * whose card was charged on the spot. A lot also takes walk-ups, and the
 * owner settled how those are handled:
 *
 * - **No customer account is required.** The entry lives under the business
 *   with its tracking code and deliberately has no `customerUid` - a walk-up
 *   must not be blocked at the door by a sign-up.
 * - **direct** (Zelle, cash, ...): the platform RECORDS what is owed and
 *   never bills it. No Stripe object is created and the platform takes no
 *   cut; the business marks the money received itself.
 * - **payment_link**: the platform bills the customer through a hosted
 *   Stripe Checkout Session, and the platform's cut comes from the existing
 *   commission machinery (`parkingPlatformFeePct` resolved by
 *   `servicePlatformFeePctForBusiness` + `servicePayoutFields`). No new fee
 *   mechanism, no hardcoded percentage.
 *
 * This module is pure: it validates the business's input and decides which
 * statuses, amounts and payout fields each payment method produces, plus the
 * idempotent "mark a direct payment received" transition. Every Firestore,
 * Stripe and pricing call stays with the caller - the price itself is still
 * computed by `parkingEstimateCents` in index.js, exactly as the customer
 * path computes it, and arrives here as `totalCents`.
 */

const {
  dayKeyOf: monthDayKeyOf,
  dayNumber: monthDayNumber,
  rateOnDayCents,
  stayTotalCents,
} = require("./parking_month_statement");

const BUSINESS_PARKING_PAYMENT_METHODS = Object.freeze([
  "direct",
  "payment_link",
]);

/** Marks the record as entered by the lot rather than by a customer. */
const BUSINESS_PARKING_SOURCE = "business";

/**
 * Payment-method-neutral statuses.
 *
 * `status` must stay inside index.js' ACTIVE_PARKING_STATUSES, because that
 * set is what makes a record occupy a space. A status the availability check
 * does not recognise would let the lot resell the space the car is sitting
 * in, so "awaiting off-platform payment" is carried by `paymentStatus` (and
 * `paymentMethod`), not by dropping the record out of the active set.
 */
const BUSINESS_PARKING_STATUS = Object.freeze({
  RESERVED: "reserved",
  PENDING_PAYMENT: "pending_payment",
  CANCELLED: "cancelled",
});

const BUSINESS_PARKING_PAYMENT_STATUS = Object.freeze({
  AWAITING_DIRECT: "awaiting_direct_payment",
  PENDING: "pending",
  PAID: "paid",
  SUCCEEDED: "succeeded",
  NOT_REQUIRED: "not_required",
});

/** The Stripe metadata paymentType (and PAYMENT_ROUTES key) for the link. */
const BUSINESS_PARKING_PAYMENT_TYPE = "business_parking_entry";

/**
 * How the business says it received an off-platform payment. Free text here
 * would give us "Zelle", "zelle " and "ZELLE" as three ways a lot was paid,
 * the same dirty-data problem the shared catalogs exist to prevent, so an
 * unrecognised value is recorded as "other" rather than stored verbatim.
 */
const BUSINESS_PARKING_DIRECT_METHODS = Object.freeze([
  "zelle",
  "cash",
  "cashapp",
  "venmo",
  "check",
  "card_in_person",
  "other",
]);

const MAX_TEXT = 200;
const MAX_NOTE = 500;
const MAX_VIN = 17;

/**
 * Mirrors index.js dollarsFromCents so records carry both representations.
 *
 * @param {*} cents Integer cents.
 * @return {number} The same amount in dollars.
 */
const dollars = (cents) => Math.round(Number(cents) || 0) / 100;

const text = (value, max = MAX_TEXT) =>
  String(value === undefined || value === null ? "" : value)
      .trim()
      .slice(0, max);

/**
 * Parses a start/end date without inventing one. A missing or unparseable
 * date is an error, never "today" - a defaulted parking window silently
 * changes what the customer is charged.
 *
 * @param {*} value Raw client value (Date or date string).
 * @return {?Date} The date, or null when absent/invalid.
 */
function parseEntryDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const raw = text(value, 60);
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isEmailish(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
}

/**
 * Validates and normalizes what a business typed in for a walk-up car.
 *
 * Returns every problem it finds rather than the first, so the form can show
 * them all at once (same contract as pickup_plan's normalizers).
 *
 * @param {*} raw The callable payload.
 * @return {{input: ?Object, errors: !Array<string>}} Normalized input, or
 *   null plus every error code.
 */
function normalizeBusinessParkingEntry(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const errors = [];

  const businessId = text(source.businessId, 180);
  if (!businessId) errors.push("business_required");

  const paymentMethod = text(source.paymentMethod, 40);
  if (!BUSINESS_PARKING_PAYMENT_METHODS.includes(paymentMethod)) {
    errors.push("payment_method_invalid");
  }

  // A team member's own car (docs/PARKING_TEAM_CARS.md): the person is
  // picked, and the server fills the name and number from them.
  const forStaffId = text(source.forStaffId, 128);

  const customerName = text(source.customerName);
  if (!customerName && !forStaffId) errors.push("customer_name_required");

  const customerPhone = text(source.customerPhone, 40);
  if (!customerPhone && !forStaffId) errors.push("customer_phone_required");

  const customerEmail = text(source.customerEmail, 180).toLowerCase();
  if (customerEmail && !isEmailish(customerEmail)) {
    errors.push("customer_email_invalid");
  }
  // The link has to reach someone. Phone is always required, so this only
  // bites when a business clears it - but a payment link nobody receives is
  // a charge that never happens and a space that never frees up.
  if (paymentMethod === "payment_link" && !customerPhone && !customerEmail) {
    errors.push("payment_link_contact_required");
  }

  const carMake = text(source.carMake, 80);
  const carModel = text(source.carModel, 80);
  const carYear = text(source.carYear, 8);
  if (!carMake) errors.push("car_make_required");
  if (!carModel) errors.push("car_model_required");
  if (!carYear) {
    errors.push("car_year_required");
  } else if (!/^\d{4}$/.test(carYear) ||
      Number(carYear) < 1900 || Number(carYear) > 2100) {
    errors.push("car_year_invalid");
  }

  // Not validated beyond shape: the customer path does not validate VINs
  // either, and rejecting an odd one would block a car that is physically
  // already in the lot.
  const vinNumber = text(source.vinNumber, MAX_VIN).toUpperCase();

  // Optional: which of the lot's price cards this stay is quoted on. An
  // unknown id is refused later, where the business document is in hand.
  const parkingRateId = text(source.parkingRateId, 60);

  const startDate = parseEntryDate(source.startDate);
  const endDate = parseEntryDate(source.endDate);
  if (!startDate) errors.push("start_date_required");
  // The leave date is optional: a null end is an open-ended stay that keeps
  // accruing at the daily rate until billed or closed. Only an end before the
  // start is still wrong.
  if (startDate && endDate && endDate.getTime() < startDate.getTime()) {
    errors.push("end_date_before_start_date");
  }

  if (errors.length) return {input: null, errors};
  return {
    input: {
      businessId,
      paymentMethod,
      forStaffId,
      customerName,
      customerPhone,
      customerEmail,
      carMake,
      carModel,
      carYear,
      vinNumber,
      parkingRateId,
      startDate,
      endDate,
    },
    errors,
  };
}

/**
 * Decides what a payment method means: what is recorded, what is billed, and
 * whether the platform creates a Stripe object or takes a cut at all.
 *
 * @param {{paymentMethod: string, totalCents: number,
 *   simulatePayments: (boolean|undefined)}} params The validated method, the
 *   price from parkingEstimateCents, and whether the runtime is in payment
 *   simulation (development only).
 * @return {?Object} The plan, or null for an unknown method.
 */
function businessParkingPaymentPlan({
  paymentMethod,
  totalCents,
  simulatePayments = false,
  openEnded = false,
  dailyRateCents = 0,
}) {
  const method = text(paymentMethod, 40);
  if (!BUSINESS_PARKING_PAYMENT_METHODS.includes(method)) return null;

  const amountDueCents = Math.max(0, Math.round(Number(totalCents) || 0));
  const billedByPlatform = method === "payment_link";
  // An open stay has no total up front - it runs day by day at its rate -
  // so a $0 price here means "not priced yet", not "free". Marking it
  // not_required hid every open car from the month-end bills while the
  // parking list still counted it as owing.
  const accruesDaily = openEnded &&
    Math.round(Number(dailyRateCents) || 0) > 0;

  // Nothing to collect: neither path has a payment to wait for, so the entry
  // must not sit in a "pending payment" state forever.
  if (amountDueCents === 0 && !(accruesDaily && !billedByPlatform)) {
    return Object.freeze({
      paymentMethod: method,
      amountDueCents,
      amountDue: dollars(amountDueCents),
      billedByPlatform,
      createsStripeObject: false,
      takesPlatformCut: false,
      status: BUSINESS_PARKING_STATUS.RESERVED,
      paymentStatus: BUSINESS_PARKING_PAYMENT_STATUS.NOT_REQUIRED,
    });
  }

  if (!billedByPlatform) {
    // Direct/Zelle: recorded, never billed. No Stripe object exists, so
    // there is no charge for a platform fee to come out of.
    return Object.freeze({
      paymentMethod: method,
      amountDueCents,
      amountDue: dollars(amountDueCents),
      billedByPlatform: false,
      createsStripeObject: false,
      takesPlatformCut: false,
      status: BUSINESS_PARKING_STATUS.RESERVED,
      paymentStatus: BUSINESS_PARKING_PAYMENT_STATUS.AWAITING_DIRECT,
    });
  }

  return Object.freeze({
    paymentMethod: method,
    amountDueCents,
    amountDue: dollars(amountDueCents),
    billedByPlatform: true,
    // Simulation never touches Stripe, but the commission is still recorded
    // so a simulated run exercises the same payout arithmetic.
    createsStripeObject: !simulatePayments,
    takesPlatformCut: true,
    status: simulatePayments ?
      BUSINESS_PARKING_STATUS.RESERVED :
      BUSINESS_PARKING_STATUS.PENDING_PAYMENT,
    paymentStatus: simulatePayments ?
      BUSINESS_PARKING_PAYMENT_STATUS.SUCCEEDED :
      BUSINESS_PARKING_PAYMENT_STATUS.PENDING,
  });
}

/**
 * The payout fields a non-billed entry records.
 *
 * Deliberately shaped like servicePayoutFields' output so every reader of a
 * parkedCars document sees the same keys - but with a zero platform fee and
 * a payout status that says "the platform is not moving this money", because
 * it never held it.
 *
 * @param {number} amountDueCents What the customer owes the business.
 * @return {!Object} Payout fields for the direct path.
 */
function directPaymentPayoutFields(amountDueCents) {
  const owed = Math.max(0, Math.round(Number(amountDueCents) || 0));
  return {
    platformFeeCents: 0,
    businessPayoutCents: owed,
    payoutStatus: "not_applicable",
    stripeChargeType: "none",
    stripeConnectedAccountId: "",
  };
}

/**
 * The parkedCars document body for a business-entered car.
 *
 * Note what is NOT here: `customerUid`. A walk-up has no account, and
 * writing an empty string would make the record look like it belongs to a
 * user with an empty uid.
 *
 * @param {{trackingCode: string, input: !Object, plan: !Object,
 *   option: !Object, currency: string}} params The tracking code, normalized
 *   input, payment plan, the resolved parking option (business name, address
 *   and rates, from parkingOptionFromBusiness) and the currency.
 * @return {!Object} Document fields, minus timestamps and payout fields.
 */
function buildBusinessParkingEntryRecord({
  trackingCode,
  input,
  plan,
  option,
  currency,
}) {
  const record = {
    trackingCode: text(trackingCode, 60),
    source: BUSINESS_PARKING_SOURCE,
    enteredByBusiness: true,
    paymentMethod: plan.paymentMethod,
    platformBilled: plan.billedByPlatform,
    customerName: input.customerName,
    ownerName: input.customerName,
    customerPhone: input.customerPhone,
    // A team member's own car: tied to the person, not the number.
    ...(text(input.forStaffId, 128) ? {
      forStaffId: text(input.forStaffId, 128),
      forStaffName: text(input.forStaffName, 120),
    } : {}),
    customerEmail: input.customerEmail,
    carMake: input.carMake,
    carModel: input.carModel,
    carYear: input.carYear,
    vinNumber: input.vinNumber,
    businessId: input.businessId,
    businessName: text(option.businessName),
    parkingCity: text(option.city),
    parkingAddress: text(option.address),
    status: plan.status,
    paymentStatus: plan.paymentStatus,
    totalCost: plan.amountDue,
    totalCostCents: plan.amountDueCents,
    amountDue: plan.amountDue,
    amountDueCents: plan.amountDueCents,
    currency: text(currency, 10).toLowerCase(),
    pickupRequested: false,
    pickupFee: Number(option.pickupFee || 0),
    dailyRate: Number(option.dailyRate || 0),
    weeklyRate: Number(option.weeklyRate || 0),
    monthlyRate: Number(option.monthlyRate || 0),
    minimumDays: Math.max(1, Number(option.minimumDays || 1)),
    instructions: text(option.instructions, MAX_NOTE),
  };
  if (plan.createsStripeObject) {
    // Only a record Stripe actually bills carries a paymentType, so the
    // reconciliation match has something to check it against.
    record.paymentType = BUSINESS_PARKING_PAYMENT_TYPE;
  }
  return record;
}

/**
 * Normalizes how the business says it was paid off-platform.
 *
 * @param {*} value Raw client value.
 * @return {string} One of BUSINESS_PARKING_DIRECT_METHODS.
 */
function normalizeDirectPaymentMethod(value) {
  const normalized = text(value, 40).toLowerCase().replace(/[\s-]+/g, "");
  const match = BUSINESS_PARKING_DIRECT_METHODS.find(
      (name) => name.replace(/_/g, "") === normalized.replace(/_/g, ""),
  );
  return match || "other";
}

/**
 * The transition for "the business received the direct payment".
 *
 * Two things it refuses, both deliberately:
 * - a payment_link entry, because Stripe owns that record's payment status;
 *   letting a business hand-mark it paid would make the platform's books and
 *   Stripe's disagree with no way to tell which is right.
 * - anything already paid is a no-op, not a second application - calling
 *   this twice must not double-record a payment.
 *
 * @param {{entry: !Object, receivedVia: *, note: *, markedByUid: *}} params
 *   The stored record and what the business reported.
 * @return {{ok: boolean, alreadyPaid: boolean, update: ?Object,
 *   reason: (string|undefined), amountPaidCents: (number|undefined)}}
 *   The decision.
 */
function businessParkingPaidUpdate({
  entry,
  receivedVia,
  note,
  markedByUid,
}) {
  const data = entry && typeof entry === "object" ? entry : {};

  if (text(data.source, 40) !== BUSINESS_PARKING_SOURCE) {
    return {ok: false, alreadyPaid: false, update: null,
      reason: "not_a_business_entry"};
  }
  if (text(data.paymentMethod, 40) !== "direct") {
    return {ok: false, alreadyPaid: false, update: null,
      reason: "payment_link_is_stripe_owned"};
  }
  if (text(data.status, 40) === BUSINESS_PARKING_STATUS.CANCELLED) {
    return {ok: false, alreadyPaid: false, update: null,
      reason: "entry_cancelled"};
  }

  const paymentStatus = text(data.paymentStatus, 40);
  // Paid in full = the total less any agreed discount (PARKING_DISCOUNT.md):
  // the discount is never recorded as money in.
  const amountPaidCents = Math.max(
      0,
      Math.round(Number(data.amountDueCents ?? data.totalCostCents ?? 0) || 0) -
        discountCents(data),
  );

  if (paymentStatus === BUSINESS_PARKING_PAYMENT_STATUS.PAID) {
    return {ok: true, alreadyPaid: true, update: null, amountPaidCents};
  }
  if (paymentStatus !== BUSINESS_PARKING_PAYMENT_STATUS.AWAITING_DIRECT) {
    return {ok: false, alreadyPaid: false, update: null,
      reason: "not_awaiting_direct_payment"};
  }

  return {
    ok: true,
    alreadyPaid: false,
    amountPaidCents,
    update: {
      paymentStatus: BUSINESS_PARKING_PAYMENT_STATUS.PAID,
      status: BUSINESS_PARKING_STATUS.RESERVED,
      directPaymentReceived: true,
      directPaymentMethod: normalizeDirectPaymentMethod(receivedVia),
      directPaymentNote: text(note, MAX_NOTE),
      directPaymentMarkedByUid: text(markedByUid, 180),
      amountPaidCents,
      amountPaid: dollars(amountPaidCents),
      // Restated on the transition so a record that is settled off-platform
      // can never be read as owing the platform a cut.
      ...directPaymentPayoutFields(amountPaidCents),
    },
  };
}

/**
 * Undo a direct "marked paid": set a business-entered, direct-payment record
 * that was marked paid back to awaiting the payment. Only a hand-marked direct
 * entry can be undone — a Stripe payment-link settlement is Stripe's record,
 * not ours. Mirrors businessParkingPaidUpdate in reverse.
 *
 * @param {object} params { entry }.
 * @return {object} { ok, reason?, update? }.
 */
function businessParkingRevertPaidUpdate({entry}) {
  const data = entry && typeof entry === "object" ? entry : {};
  if (text(data.source, 40) !== BUSINESS_PARKING_SOURCE) {
    return {ok: false, update: null, reason: "not_a_business_entry"};
  }
  if (text(data.paymentMethod, 40) !== "direct") {
    return {ok: false, update: null, reason: "payment_link_is_stripe_owned"};
  }
  // Fully paid, or part paid: a wrong part payment has to be undoable too,
  // or a car once given $50 by mistake can never read "not paid" again.
  const paid =
    text(data.paymentStatus, 40) === BUSINESS_PARKING_PAYMENT_STATUS.PAID;
  const paidCents = Math.round(Number(data.amountPaidCents) || 0);
  if (!paid && paidCents <= 0) {
    return {ok: false, update: null, reason: "not_paid"};
  }
  // The instalments leave the live list - the chart and the month-end bills
  // read it - but are kept, so the history still shows what was recorded.
  const live = Array.isArray(data.parkingPayments) ? data.parkingPayments : [];
  const earlier = Array.isArray(data.revertedParkingPayments) ?
    data.revertedParkingPayments : [];
  return {
    ok: true,
    undoneCents: paidCents,
    update: {
      paymentStatus: BUSINESS_PARKING_PAYMENT_STATUS.AWAITING_DIRECT,
      directPaymentReceived: false,
      directPaymentMethod: "",
      directPaymentNote: "",
      directPaymentMarkedByUid: "",
      amountPaidCents: 0,
      amountPaid: 0,
      parkingPayments: [],
      revertedParkingPayments: [...earlier, ...live],
      ...directPaymentPayoutFields(0),
    },
  };
}

/**
 * A partial payment against a parking record.
 *
 * A customer parking for twenty days may hand over five or ten days' worth at
 * a time. Staff record it either as a number of days (priced from this car's
 * own daily rate) or as a dollar amount. Each payment is appended to the
 * record; the running total is amountPaidCents.
 *
 * A stay with a leave date has a fixed total (amountDueCents), so once the
 * payments reach it the record is fully paid. An open-ended stay has no fixed
 * total - it accrues day by day - so a partial payment there is money in
 * against a balance that keeps growing, and it is never "fully covered" by
 * this alone (closing or billing the stay settles it).
 *
 * @param {{entry: !Object, days: *, amountCents: *,
 *   dailyRateCents: number}} params The record, and one of days/amountCents.
 * @return {{ok: boolean, reason: (string|undefined), appliedCents: number,
 *   newPaidCents: number, fullyCovered: boolean, openEnded: boolean}}
 */
function businessParkingPartialPaymentPlan({entry, days, amountCents,
  dailyRateCents}) {
  const data = entry && typeof entry === "object" ? entry : {};
  if (text(data.source, 40) !== BUSINESS_PARKING_SOURCE &&
      data.enteredByBusiness !== true) {
    return partialRefusal("not_a_business_entry");
  }
  if (text(data.paymentMethod, 40) !== "direct") {
    return partialRefusal("payment_link_is_stripe_owned");
  }
  if (text(data.status, 40) === BUSINESS_PARKING_STATUS.CANCELLED) {
    return partialRefusal("entry_cancelled");
  }
  const paymentStatus = text(data.paymentStatus, 40);
  if (paymentStatus === BUSINESS_PARKING_PAYMENT_STATUS.PAID ||
      paymentStatus === BUSINESS_PARKING_PAYMENT_STATUS.SUCCEEDED) {
    return partialRefusal("already_paid");
  }

  const rateCents = Math.max(0, Math.round(Number(dailyRateCents) || 0));
  let applied = 0;
  const dayCount = Number(days);
  const centsGiven = Number(amountCents);
  if (Number.isFinite(dayCount) && dayCount > 0) {
    if (rateCents <= 0) return partialRefusal("no_daily_rate");
    applied = Math.round(dayCount) * rateCents;
  } else if (Number.isFinite(centsGiven) && centsGiven > 0) {
    applied = Math.round(centsGiven);
  } else {
    return partialRefusal("no_amount");
  }
  if (applied <= 0) return partialRefusal("no_amount");

  const alreadyPaid = Math.max(
      0, Math.round(Number(data.amountPaidCents) || 0));
  const openEnded = !data.parkingEndDate;
  // What money must cover: the total less any agreed discount.
  const dueCents = Math.max(0, Math.round(
      Number(data.amountDueCents ?? data.totalCostCents ?? 0) || 0) -
      discountCents(data));

  // On a fixed stay you cannot pay more than is owed: an overpayment is a
  // typo, not a tip. Clamp it to the balance rather than banking it.
  if (!openEnded && dueCents > 0) {
    const remaining = Math.max(0, dueCents - alreadyPaid);
    if (remaining <= 0) return partialRefusal("already_paid");
    applied = Math.min(applied, remaining);
  }

  const newPaidCents = alreadyPaid + applied;
  const fullyCovered = !openEnded && dueCents > 0 && newPaidCents >= dueCents;
  return {ok: true, appliedCents: applied, newPaidCents, fullyCovered,
    openEnded};
}

/**
 * Freezes an open stay at the calendar day the car left.
 *
 * Open stays deliberately carry a zero stored total while they accrue. When
 * they become fixed stays, every reader switches to that stored total, so the
 * close transition must materialize the inclusive days at the car's own rate.
 * Otherwise a part-paid stay keeps its payment but loses the bill behind it.
 *
 * @param {{entry: !Object, endDate: *}} params Current record and leave day.
 * @return {{ok: boolean, reason: string, days: number, amountDueCents: number,
 *   remainingCents: number, fullyCovered: boolean, update: ?Object}}
 */
function businessParkingClosePlan({entry, endDate}) {
  const data = entry && typeof entry === "object" ? entry : {};
  if (text(data.source, 40) !== BUSINESS_PARKING_SOURCE &&
      data.enteredByBusiness !== true) {
    return closeRefusal("not_a_business_entry");
  }
  if (text(data.paymentMethod, 40) !== "direct") {
    return closeRefusal("payment_method_not_direct");
  }
  if (data.parkingEndDate) {
    return closeRefusal("already_closed");
  }
  if (text(data.status, 40) === BUSINESS_PARKING_STATUS.CANCELLED) {
    return closeRefusal("entry_cancelled");
  }

  const storedDate = (value) => {
    if (value && typeof value.toDate === "function") {
      const converted = value.toDate();
      return converted instanceof Date && !Number.isNaN(converted.getTime()) ?
        converted : null;
    }
    return parseEntryDate(value);
  };
  const start = storedDate(data.parkingDate);
  const end = storedDate(endDate);
  if (!start) return closeRefusal("start_date_missing");
  if (!end) return closeRefusal("end_date_invalid");

  const dayMs = 24 * 60 * 60 * 1000;
  const dayNumber = (date) => Math.floor(Date.UTC(
      date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / dayMs);
  const calendarDays = dayNumber(end) - dayNumber(start) + 1;
  if (calendarDays <= 0) return closeRefusal("end_before_start");

  const minimumDays = Math.max(1, Math.floor(Number(data.minimumDays) || 1));
  const days = Math.max(minimumDays, calendarDays);
  const dailyRateCents = Math.max(0, Math.round(
      Number(data.dailyRateCents) || Number(data.dailyRate) * 100 || 0));
  if (dailyRateCents <= 0) return closeRefusal("daily_rate_missing");

  // A car whose rate changed prices each day at its day's rate.
  const hasRateChanges = Array.isArray(data.rateChanges) &&
    data.rateChanges.length > 0;
  const amountDueCents = hasRateChanges ?
    stayTotalCents(data, dayNumber(start), dayNumber(end)) :
    days * dailyRateCents;
  const amountPaidCents = Math.max(
      0, Math.round(Number(data.amountPaidCents) || 0));
  const remainingCents =
    Math.max(0, amountDueCents - amountPaidCents - discountCents(data));
  const fullyCovered = amountDueCents > 0 && remainingCents === 0;
  const update = {
    amountDueCents,
    amountDue: dollars(amountDueCents),
    totalCostCents: amountDueCents,
    totalCost: dollars(amountDueCents),
  };

  Object.assign(update, directPaymentPayoutFields(
      Math.max(0, amountDueCents - discountCents(data))), {
    paymentStatus: fullyCovered ?
      BUSINESS_PARKING_PAYMENT_STATUS.PAID :
      BUSINESS_PARKING_PAYMENT_STATUS.AWAITING_DIRECT,
  });
  if (fullyCovered) update.directPaymentReceived = true;

  return {
    ok: true,
    reason: "",
    days,
    amountDueCents,
    remainingCents,
    fullyCovered,
    update,
  };
}

/**
 * The live discount on a record, in cents (docs/PARKING_DISCOUNT.md).
 *
 * @param {object} data A parkedCars document.
 * @return {number} Cents, never negative.
 */
function discountCents(data) {
  const cents = Math.round(Number(data?.parkingDiscountCents));
  return Number.isFinite(cents) && cents > 0 ? cents : 0;
}

function closeRefusal(reason) {
  return {ok: false, reason, days: 0, amountDueCents: 0,
    remainingCents: 0, fullyCovered: false, update: null};
}

function partialRefusal(reason) {
  return {ok: false, reason, appliedCents: 0, newPaidCents: 0,
    fullyCovered: false, openEnded: false};
}

// A Stripe Checkout Session dies 24 hours after it is minted - that is the
// API maximum, not a setting we chose. The owner's rule is the opposite: a
// payment link stays good until the customer pays it or the lot cancels it.
// So the link the customer actually receives is ours, and it resolves to a
// fresh Stripe session on every visit. This decides what a visit should do.
const PARKING_LINK_STATES = Object.freeze({
  PAID: "paid",
  CANCELLED: "cancelled",
  PAYABLE: "payable",
  UNAVAILABLE: "unavailable",
});

/**
 * What a visit to a durable parking payment link should produce.
 * @param {Object} entry A parkedCars document.
 * @return {string} One of PARKING_LINK_STATES.
 */
function parkingPaymentLinkState(entry) {
  const record = entry && typeof entry === "object" ? entry : {};
  if (text(record.paymentMethod, 40) !== "payment_link") {
    return PARKING_LINK_STATES.UNAVAILABLE;
  }
  const paymentStatus = text(record.paymentStatus, 40);
  if (paymentStatus === "succeeded" || paymentStatus === "paid") {
    return PARKING_LINK_STATES.PAID;
  }
  if (record.paymentLinkCancelledAt) return PARKING_LINK_STATES.CANCELLED;
  // A voided car's link died with it (businessParkingVoidPlan).
  if (record.voided === true) return PARKING_LINK_STATES.CANCELLED;
  if (text(record.status, 40) === "cancelled") {
    return PARKING_LINK_STATES.CANCELLED;
  }
  const amountDueCents = Number(record.amountDueCents || 0);
  if (!Number.isFinite(amountDueCents) || amountDueCents <= 0) {
    return PARKING_LINK_STATES.UNAVAILABLE;
  }
  return PARKING_LINK_STATES.PAYABLE;
}

/**
 * Whether a stored Checkout Session can still be handed to the customer, or
 * whether the visit needs a freshly minted one.
 * @param {Object} args session fields plus the current time in ms.
 * @return {boolean} True when the stored session is still usable.
 */
function parkingCheckoutSessionReusable({session, nowMs}) {
  const record = session && typeof session === "object" ? session : {};
  if (String(record.status || "") !== "open") return false;
  if (String(record.payment_status || "") === "paid") return false;
  const expiresAt = Number(record.expires_at || 0);
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) return false;
  // One minute of headroom: a session that expires while the customer is
  // typing their card number is worse than minting a new one.
  return expiresAt * 1000 > Number(nowMs || 0) + 60000;
}


// What a business may change on an existing walk-up record, and when.
//
// The rules are money rules, not form rules:
//   * a PAID record is settled - the charge was taken, the platform cut split
//     and the payout sent - so nothing on it may be rewritten;
//   * customer and vehicle details are always safe to correct, because they
//     describe the car rather than the charge;
//   * dates change the price, and the price on a payment-link entry is
//     already baked into the Stripe session the customer is holding, so the
//     link has to be reissued rather than quietly diverge;
//   * switching payment method is really "cancel one arrangement, start
//     another", which the callable performs rather than the browser.
const BUSINESS_PARKING_EDITABLE_FIELDS = Object.freeze([
  // "" unties a team member's car; a uid ties it (PARKING_TEAM_CARS.md).
  "forStaffId",
  "customerName",
  "customerPhone",
  "customerEmail",
  "carMake",
  "carModel",
  "carYear",
  "vinNumber",
  "startDate",
  "endDate",
  "paymentMethod",
]);

const BUSINESS_PARKING_EDIT_REFUSALS = Object.freeze({
  paid: "This parking has been paid for and can no longer be edited",
  not_business_entered:
    "Only a parking the business recorded can be edited here",
  nothing_to_change: "Nothing was changed",
});

/**
 * The calendar day a stored or submitted parking date falls on, or "" for
 * none (an open-ended stay has no end day).
 * @param {*} value Timestamp, Date, or "YYYY-MM-DD..." string.
 * @return {string} "YYYY-MM-DD" or "".
 */
function parkingDayKey(value) {
  if (!value) return "";
  if (typeof value === "string") {
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
    if (match) return match[1];
  }
  const date = typeof value.toDate === "function" ? value.toDate() :
    new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

/**
 * What a stay with a leave date costs at the car's OWN rates - the ones it
 * was recorded with, or corrected to - rather than whatever the lot charges
 * today. Repricing an edit at the lot's current rate silently changed a
 * customer's price: a car corrected to $15/day was re-billed at $12 the
 * moment someone set its leave date, and a lot that raised its rate would
 * have re-billed every old car it edited.
 *
 * Same arithmetic as the lot's estimate: inclusive days, whole months at the
 * monthly rate, whole weeks at the weekly rate, the rest at the daily rate.
 *
 * @param {{record: object, start: *, end: *}} input The stored car and the
 *   stay's dates.
 * @return {number|null} Cents, or null when the car carries no rate of its
 *   own (or the stay is still open), so the lot's estimate stands.
 */
function businessParkingOwnRateCents({record, start, end}) {
  const r = record && typeof record === "object" ? record : {};
  const daily = Math.round((Number(r.dailyRate) || 0) * 100);
  const weekly = Math.round((Number(r.weeklyRate) || 0) * 100);
  const monthly = Math.round((Number(r.monthlyRate) || 0) * 100);
  if (daily <= 0 && weekly <= 0 && monthly <= 0) return null;
  const toDay = (v) => {
    const d = v && typeof v.toDate === "function" ? v.toDate() : new Date(v);
    return Number.isNaN(d.getTime()) ? null :
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  if (!end) return null;
  const from = toDay(start);
  const to = toDay(end);
  if (from === null || to === null || to < from) return null;
  if (daily > 0 && weekly <= 0 && monthly <= 0 &&
    Array.isArray(r.rateChanges) && r.rateChanges.length > 0) {
    return stayTotalCents(r, Math.round(from / 86400000),
        Math.round(to / 86400000));
  }
  let days = Math.round((to - from) / 86400000) + 1;
  let total = 0;
  if (monthly > 0) {
    const months = Math.floor(days / 30);
    total += months * monthly;
    days -= months * 30;
  }
  if (weekly > 0) {
    const weeks = Math.floor(days / 7);
    total += weeks * weekly;
    days -= weeks * 7;
  }
  total += days * daily;
  return Math.max(0, total);
}

const BUSINESS_PARKING_EDIT_LABELS = Object.freeze([
  ["forStaffName", "Team member"],
  ["customerName", "Owner"],
  ["customerPhone", "Phone"],
  ["customerEmail", "Email"],
  ["vinNumber", "VIN"],
  ["carYear", "Year"],
  ["carMake", "Make"],
  ["carModel", "Model"],
  ["parkingDate", "In date"],
  ["parkingEndDate", "Out date"],
  ["paymentMethod", "Payment method"],
  ["amountDueCents", "Total"],
]);

/**
 * What an edit changed on a parked car, field by field, in the words the
 * History shows - so "who changed this car's phone" always has an answer.
 * Dates compare as calendar days (an open stay reads "Open"), money as
 * dollars, text ignoring surrounding spaces.
 *
 * @param {object} before The stored car.
 * @param {object} after The values the edit wrote.
 * @return {{field: string, from: string, to: string}[]} The changes.
 */
function businessParkingEditChanges(before, after) {
  const b = before && typeof before === "object" ? before : {};
  const a = after && typeof after === "object" ? after : {};
  const day = (v) => {
    if (!v) return "Open";
    const d = typeof v.toDate === "function" ? v.toDate() : new Date(v);
    return Number.isNaN(d.getTime()) ? "Open" : d.toLocaleDateString(
        "en-US", {month: "short", day: "numeric", year: "numeric",
          timeZone: "UTC"});
  };
  const money = (v) => `$${(Math.round(Number(v) || 0) / 100).toFixed(2)}`;
  const shown = (key, v) => {
    if (key === "parkingDate" || key === "parkingEndDate") return day(v);
    if (key === "amountDueCents") return money(v);
    if (key === "paymentMethod") {
      return text(v, 40) === "payment_link" ? "Payment link" :
        text(v, 40) === "direct" ? "Direct (cash, Zelle...)" : text(v, 40);
    }
    return text(v, 200) || "—";
  };
  const changes = [];
  for (const [key, field] of BUSINESS_PARKING_EDIT_LABELS) {
    if (!Object.prototype.hasOwnProperty.call(a, key)) continue;
    const from = shown(key, key === "customerName" ?
      (b.customerName ?? b.ownerName) : b[key]);
    const to = shown(key, a[key]);
    const same = key === "vinNumber" ?
      from.toUpperCase() === to.toUpperCase() : from === to;
    if (!same) changes.push({field, from, to});
  }
  return changes;
}

/**
 * One History line for an edit: every change spelled out, since the History
 * shows the summary.
 *
 * @param {{field: string, from: string, to: string}[]} changes From
 *   businessParkingEditChanges.
 * @return {string} "Edited — Phone: A → B; Out date: Open → 2026-10-01".
 */
function businessParkingEditSummary(changes) {
  const list = Array.isArray(changes) ? changes : [];
  if (!list.length) return "Edited — nothing changed";
  return "Edited — " +
    list.map((c) => `${c.field}: ${c.from} → ${c.to}`).join("; ");
}

/**
 * Decides what an edit is allowed to do.
 * @param {Object} args entry plus the requested changes.
 * @return {Object} {ok, reason, changes, repricing, extending, relinking}.
 */
function businessParkingEditPlan({entry, changes}) {
  const record = entry && typeof entry === "object" ? entry : {};
  const wanted = changes && typeof changes === "object" ? changes : {};

  if (text(record.source, 40) !== BUSINESS_PARKING_SOURCE &&
      record.enteredByBusiness !== true) {
    return {ok: false, reason: "not_business_entered"};
  }
  const paymentStatus = text(record.paymentStatus, 40);
  if (paymentStatus === "succeeded" || paymentStatus === "paid") {
    return {ok: false, reason: "paid"};
  }

  const applied = {};
  for (const field of BUSINESS_PARKING_EDITABLE_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(wanted, field)) continue;
    const value = wanted[field];
    if (value === undefined || value === null) continue;
    applied[field] = value;
  }
  if (!Object.keys(applied).length) {
    return {ok: false, reason: "nothing_to_change"};
  }

  // Dates move the amount owed; the method decides how it is collected.
  // A form sends every field on every save, so a date being PRESENT says
  // nothing: only a date that lands on a different day than the stored one
  // moves the price. Treating presence as change made fixing a customer's
  // name re-run the capacity check (refusing the edit on a full lot, for a
  // car already standing on it) and reissue a payment link nobody repriced.
  const has = (field) => Object.prototype.hasOwnProperty.call(applied, field);
  const repricing =
    (has("startDate") &&
      parkingDayKey(applied.startDate) !== parkingDayKey(record.parkingDate)) ||
    (has("endDate") &&
      parkingDayKey(applied.endDate) !== parkingDayKey(record.parkingEndDate));
  // Only a stay that reaches into days it did not hold before needs a free
  // space. Closing an open stay, or shortening one, gives space back - and
  // refusing that because the lot is full keeps the lot full.
  const oldStart = parkingDayKey(record.parkingDate);
  const oldEnd = parkingDayKey(record.parkingEndDate);
  const newStart = has("startDate") ?
    parkingDayKey(applied.startDate) : oldStart;
  const newEnd = has("endDate") ? parkingDayKey(applied.endDate) : oldEnd;
  const extending = repricing && (
    (newStart && oldStart && newStart < oldStart) ||
    (oldEnd && (!newEnd || newEnd > oldEnd))
  );
  const currentMethod = text(record.paymentMethod, 40);
  const nextMethod = text(applied.paymentMethod, 40) || currentMethod;
  const methodChanged = nextMethod !== currentMethod;
  // A link already in a customer's hands must be replaced whenever the money
  // behind it moves, or they pay yesterday's price.
  const relinking = nextMethod === "payment_link" &&
    (methodChanged || repricing);

  return {
    ok: true,
    reason: "",
    changes: applied,
    currentMethod,
    nextMethod,
    methodChanged,
    repricing,
    extending: Boolean(extending),
    relinking,
    // Leaving the link path means the outstanding session must die.
    cancelling: currentMethod === "payment_link" &&
      nextMethod !== "payment_link",
  };
}


const BUSINESS_PARKING_CONTACT_REFUSALS = Object.freeze({
  not_business_entered:
    "Only a parking the business recorded can be edited here",
  team_car: "A team member's car takes the name and number of the team " +
    "member. Change them on the team member.",
  customer_name_required: "The customer's name is required",
  customer_phone_required: "The customer's phone number is required",
  customer_email_invalid: "That email address does not look right",
  payment_link_contact_required:
    "A payment link needs a phone number or an email address",
  nothing_to_change: "Nothing was changed",
});

/**
 * Decides a CONTACT-ONLY correction (docs/PARKING_LEFT_WHATSAPP.md §3): the
 * customer's phone, name and email describe the person, not the charge, so
 * they can be fixed on any car the business recorded - paid or left too -
 * while amounts, dates, rate and method stay as locked as ever. Anything in
 * `changes` besides those three fields is ignored.
 *
 * @param {{entry: object, changes: object}} args The car and the request.
 * @return {{ok: boolean, reason: string, update: object, changes: object}}
 *   `update` is what to write (`ownerName` follows `customerName`);
 *   `changes` the contact fields that really differ, for the History.
 */
function businessParkingContactPlan({entry, changes}) {
  const record = entry && typeof entry === "object" ? entry : {};
  const wanted = changes && typeof changes === "object" ? changes : {};
  const refuse = (reason) => ({ok: false, reason, update: {}, changes: {}});
  if (text(record.source, 40) !== BUSINESS_PARKING_SOURCE &&
      record.enteredByBusiness !== true) return refuse("not_business_entered");
  if (text(record.forStaffId, 128)) return refuse("team_car");
  const has = (field) => Object.prototype.hasOwnProperty.call(wanted, field) &&
    wanted[field] !== undefined && wanted[field] !== null;
  const next = {
    customerName: has("customerName") ? text(wanted.customerName) :
      text(record.customerName ?? record.ownerName),
    customerPhone: has("customerPhone") ? text(wanted.customerPhone, 40) :
      text(record.customerPhone, 40),
    customerEmail: has("customerEmail") ?
      text(wanted.customerEmail, 180).toLowerCase() :
      text(record.customerEmail, 180).toLowerCase(),
  };
  if (!next.customerName) return refuse("customer_name_required");
  if (!next.customerPhone) return refuse("customer_phone_required");
  if (next.customerEmail && !isEmailish(next.customerEmail)) {
    return refuse("customer_email_invalid");
  }
  if (text(record.paymentMethod, 40) === "payment_link" &&
      !next.customerPhone && !next.customerEmail) {
    return refuse("payment_link_contact_required");
  }
  const was = {
    customerName: text(record.customerName ?? record.ownerName),
    customerPhone: text(record.customerPhone, 40),
    customerEmail: text(record.customerEmail, 180).toLowerCase(),
  };
  const changed = {};
  for (const field of Object.keys(next)) {
    if (has(field) && next[field] !== was[field]) changed[field] = next[field];
  }
  if (!Object.keys(changed).length) return refuse("nothing_to_change");
  return {
    ok: true,
    reason: "",
    update: {
      ...changed,
      ...(changed.customerName ? {ownerName: changed.customerName} : {}),
    },
    changes: changed,
  };
}

/**
 * A lot can charge more than one price - a bigger space, a long-stay deal, a
 * rate for a dealer who brings six cars at once. Each is a named card of the
 * same four numbers the business already sets once.
 *
 * @param {*} raw The stored parkingRates array.
 * @return {!Array<!Object>} Clean cards, bad rows dropped.
 */
function normalizeParkingRates(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const id = text(entry.id, 60);
    const label = text(entry.label, 80);
    const daily = Number(entry.dailyRate);
    // A card with no name cannot be chosen, and one with no daily rate cannot
    // price the days a stay is actually billed in.
    if (!id || !label || !Number.isFinite(daily) || daily <= 0) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const positive = (value) => {
      const n = Number(value);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    const minimum = Math.floor(Number(entry.minimumDays));
    out.push({
      id,
      label,
      dailyRate: daily,
      weeklyRate: positive(entry.weeklyRate),
      monthlyRate: positive(entry.monthlyRate),
      minimumDays: Number.isFinite(minimum) && minimum > 0 ? minimum : 1,
    });
  }
  return out;
}

/**
 * The business as the pricing should see it for one stay.
 *
 * With no card chosen this is the business unchanged, so a customer booking
 * and every existing record price exactly as they did before. With a card
 * chosen, its four numbers stand in for the business's own.
 *
 * @param {!Object} business The businesses document.
 * @param {string} rateId The chosen card, or "".
 * @return {{business: !Object, rate: ?Object, missing: boolean}} missing is
 *   true when a card was asked for and the lot does not have it - which must
 *   refuse, never quietly fall back to a different price.
 */
function parkingRateSelection(business, rateId) {
  const source = business && typeof business === "object" ? business : {};
  const wanted = text(rateId, 60);
  if (!wanted) return {business: source, rate: null, missing: false};
  const rate = normalizeParkingRates(source.parkingRates)
      .find((card) => card.id === wanted) || null;
  if (!rate) return {business: source, rate: null, missing: true};
  return {
    business: {
      ...source,
      parkingDailyRate: rate.dailyRate,
      parkingWeeklyRate: rate.weeklyRate,
      parkingMonthlyRate: rate.monthlyRate,
      parkingMinimumDays: rate.minimumDays,
    },
    rate,
    missing: false,
  };
}

// Voiding a parked car (entered twice, wrong customer, a test): the record
// stays - records are never deleted - struck through, with who voided it and
// why, and it drops out of every total, bill and space count. Mirrors
// voidLotActivity: never un-voided ("record a new one"), an unpaid payment
// link dies with it, a payment already recorded stays on the record.

/** Refusal reasons a void (or any change to a voided car) answers with. */
const BUSINESS_PARKING_VOID_REFUSALS = Object.freeze({
  car_voided: "Already voided.",
  car_not_found: "Parking entry not found",
});

/** What every edit, payment, close or link action says to a voided car. */
const BUSINESS_PARKING_VOIDED_MESSAGE =
  "This car was voided and can no longer be changed.";

/** Longest void reason kept, as voidLotActivity. */
const BUSINESS_PARKING_VOID_REASON_MAX = 300;

/**
 * @param {*} entry A parkedCars document.
 * @return {boolean} True once the car was voided.
 */
function businessParkingVoided(entry) {
  return Boolean(entry && typeof entry === "object") && entry.voided === true;
}

/**
 * What voiding a parked car writes, or why it may not.
 *
 * @param {{entry: ?Object, reason: *, byStaffId: string}} params The stored
 *   car (null when missing), the optional reason and who voids it.
 * @return {{ok: boolean, reason: string, update: ?Object,
 *   cancelLink: boolean}} `update` lacks the server timestamps (voidedAt,
 *   updatedAt), which the caller adds; `cancelLink` says an unpaid payment
 *   link must be cancelled with it.
 */
function businessParkingVoidPlan({entry, reason, byStaffId}) {
  if (!entry || typeof entry !== "object") {
    return {ok: false, reason: "car_not_found", update: null,
      cancelLink: false};
  }
  if (businessParkingVoided(entry)) {
    return {ok: false, reason: "car_voided", update: null, cancelLink: false};
  }
  return {
    ok: true,
    reason: "",
    update: {
      voided: true,
      voidedByStaffId: text(byStaffId, 180),
      voidReason: text(reason, BUSINESS_PARKING_VOID_REASON_MAX),
    },
    cancelLink:
      parkingPaymentLinkState(entry) === PARKING_LINK_STATES.PAYABLE,
  };
}

/**
 * The fields that mark a durable parking payment link cancelled - one shape
 * for "Cancel link" and for a void, so the /p page answers the same way.
 *
 * @param {string} uid Who cancelled it.
 * @param {*} at The cancel time (a server timestamp sentinel).
 * @return {!Object} Fields to merge into the parkedCars document.
 */
function parkingLinkCancelledFields(uid, at) {
  return {
    paymentLinkCancelledAt: at,
    paymentLinkCancelledByUid: uid,
    checkoutStatus: "cancelled",
  };
}

// ---------------------------------------------------------------------------
// Changing a car's daily rate from a date (docs/PARKING_RATE_CHANGE.md).
// ---------------------------------------------------------------------------

/** What each rate-change refusal says (the reason code is the key). */
const BUSINESS_PARKING_RATE_CHANGE_REFUSALS = Object.freeze({
  car_voided: BUSINESS_PARKING_VOIDED_MESSAGE,
  not_a_business_entry:
    "Only a car this lot entered can have its rate changed.",
  payment_method_not_direct:
    "A car paid by payment link keeps its rate.",
  priced_by_week_or_month:
    "A car priced by the week or month cannot have its daily rate changed.",
  rate_bad_amount: "Enter a daily rate between $0.01 and $1,000.00.",
  rate_card_unknown: "That rate card is not on this lot.",
  rate_card_mismatch: "That rate card does not have this daily rate.",
  rate_bad_date: "Pick a valid starting date.",
  rate_date_before_start: "The rate cannot start before the car was parked.",
  rate_date_after_end: "The rate cannot start after the car left.",
  rate_date_too_far: "The rate cannot start more than 31 days from today.",
  rate_same: "The car already has that rate from that day.",
  rate_below_paid:
    "That rate would cost less than what was already paid and discounted.",
  rate_change_not_found: "That rate change was not found.",
  car_not_found: "Parking entry not found",
});

const RATE_CHANGE_MAX_CENTS = 100000;
const RATE_CHANGE_OPEN_DAYS_AHEAD = 31;

function rateChangeRefusal(reason) {
  return {ok: false, reason, update: null, oldTotalCents: 0,
    newTotalCents: 0, summary: ""};
}

function rateDollarsText(cents) {
  return "$" + (Math.round(Number(cents) || 0) / 100).toFixed(2);
}

/**
 * @param {string} key "2026-11-01".
 * @return {string} "11/01/2026", as a History line prints it.
 */
function rateDayText(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
  return m ? `${m[2]}/${m[3]}/${m[1]}` : String(key || "");
}

function rateChangeDayOf(value, today) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return monthDayNumber(value.trim());
  }
  return monthDayNumber(value ?? today);
}

function rateChangeEligible(data) {
  if (businessParkingVoided(data)) return "car_voided";
  if (text(data.source, 40) !== BUSINESS_PARKING_SOURCE &&
      data.enteredByBusiness !== true) return "not_a_business_entry";
  if (text(data.paymentMethod, 40) !== "direct") {
    return "payment_method_not_direct";
  }
  if ((Number(data.weeklyRate) || 0) > 0 ||
      (Number(data.monthlyRate) || 0) > 0) return "priced_by_week_or_month";
  return "";
}

function liveRateChanges(data) {
  return (Array.isArray(data.rateChanges) ? data.rateChanges : [])
      .filter((c) => c && typeof c === "object" && c.fromDayKey)
      .sort((a, b) => String(a.fromDayKey).localeCompare(
          String(b.fromDayKey)));
}

/**
 * What a new total does to the payment status of a stay with a leave date:
 * the money and the live discount against the new total.
 *
 * @param {object} data The car.
 * @param {number} newTotalCents The recomputed total.
 * @return {{ok: boolean, update: object}} ok false when the total would be
 *   below what was paid plus discounted (no credits).
 */
function rateChangeClosedUpdate(data, newTotalCents) {
  const paid = Math.max(0, Math.round(Number(data.amountPaidCents) || 0));
  const discount = discountCents(data);
  if (paid + discount > newTotalCents) return {ok: false, update: {}};
  const update = {
    amountDueCents: newTotalCents,
    amountDue: dollars(newTotalCents),
    totalCostCents: newTotalCents,
    totalCost: dollars(newTotalCents),
    ...directPaymentPayoutFields(Math.max(0, newTotalCents - discount)),
  };
  const status = text(data.paymentStatus, 40);
  const wasPaid = status === BUSINESS_PARKING_PAYMENT_STATUS.PAID ||
    status === BUSINESS_PARKING_PAYMENT_STATUS.SUCCEEDED;
  if (newTotalCents > 0 && paid + discount >= newTotalCents) {
    // Covered: the same settled shape a full payment leaves.
    Object.assign(update, {
      paymentStatus: BUSINESS_PARKING_PAYMENT_STATUS.PAID,
      status: "reserved",
      directPaymentReceived: true,
    });
  } else if (wasPaid) {
    Object.assign(update, {
      paymentStatus: BUSINESS_PARKING_PAYMENT_STATUS.AWAITING_DIRECT,
      directPaymentReceived: false,
    });
  }
  return {ok: true, update};
}

/**
 * Change a car's daily rate from a day.
 *
 * @param {{entry: object, fromDayKey: string, dailyRateCents: number,
 *   card: ?object, parkingRateId: ?string, today: (string|Date),
 *   uid: ?string, nowMs: ?number, changeId: ?string}} input `card` is the
 *   business's normalized rate card for `parkingRateId` (null when the id
 *   is not one of its cards); `today` a day key or a Date.
 * @return {{ok: boolean, reason: string, update: ?object,
 *   oldTotalCents: number, newTotalCents: number, summary: string,
 *   change: ?object}} The plan. Totals are 0 for an open stay.
 */
function businessParkingRateChangePlan({entry, fromDayKey, dailyRateCents,
  card, parkingRateId, today, uid, nowMs, changeId}) {
  const data = entry && typeof entry === "object" ? entry : null;
  if (!data) return rateChangeRefusal("car_not_found");
  const ineligible = rateChangeEligible(data);
  if (ineligible) return rateChangeRefusal(ineligible);

  const cents = Number(dailyRateCents);
  if (!Number.isInteger(cents) || cents < 1 || cents > RATE_CHANGE_MAX_CENTS) {
    return rateChangeRefusal("rate_bad_amount");
  }
  const cardId = text(parkingRateId, 60) || text(card?.id, 60);
  if (cardId && !card) return rateChangeRefusal("rate_card_unknown");
  if (card) {
    const cardCents = card.dailyRateCents !== undefined ?
      Math.round(Number(card.dailyRateCents)) :
      Math.round((Number(card.dailyRate) || 0) * 100);
    if (cardCents !== cents) return rateChangeRefusal("rate_card_mismatch");
  }

  const keyText = text(fromDayKey, 10);
  const fromDay = /^\d{4}-\d{2}-\d{2}$/.test(keyText) ?
    monthDayNumber(keyText) : null;
  const start = monthDayNumber(data.parkingDate);
  const leave = data.parkingEndDate ? monthDayNumber(data.parkingEndDate) :
    null;
  const todayDay = rateChangeDayOf(today);
  if (fromDay === null || monthDayKeyOf(fromDay) !== keyText ||
      start === null || todayDay === null) {
    return rateChangeRefusal("rate_bad_date");
  }
  if (fromDay < start) return rateChangeRefusal("rate_date_before_start");
  if (leave !== null) {
    if (fromDay > leave) return rateChangeRefusal("rate_date_after_end");
  } else if (fromDay > todayDay + RATE_CHANGE_OPEN_DAYS_AHEAD) {
    return rateChangeRefusal("rate_date_too_far");
  }

  const whole = fromDay === start;
  const live = liveRateChanges(data);
  const currentCents = rateOnDayCents(data, fromDay);
  const baseCents = rateOnDayCents({...data, rateChanges: []}, fromDay);
  const later = live.filter((c) => String(c.fromDayKey) > keyText);
  if (whole ? (live.length === 0 && baseCents === cents) :
    (currentCents === cents && later.length === 0)) {
    return rateChangeRefusal("rate_same");
  }

  const nowStamp = Number.isFinite(Number(nowMs)) ? Number(nowMs) : 0;
  const history = Array.isArray(data.revertedRateChanges) ?
    data.revertedRateChanges : [];
  const replaced = (whole ? live : live.filter(
      (c) => String(c.fromDayKey) >= keyText))
      .map((c) => ({...c, revertedByUid: text(uid, 180),
        revertedAtMs: nowStamp, why: "replaced"}));
  const kept = whole ? [] : live.filter(
      (c) => String(c.fromDayKey) < keyText);
  const cardLabel = card ? text(card.label, 80) : "";
  const change = {
    id: text(changeId, 80),
    fromDayKey: keyText,
    dailyRateCents: cents,
    parkingRateId: card ? text(card.id, 60) : "",
    parkingRateLabel: cardLabel,
    previousDailyRateCents: whole ? baseCents :
      rateOnDayCents({...data, rateChanges: kept}, fromDay),
    byUid: text(uid, 180),
    atMs: nowStamp,
  };
  const nextChanges = whole ? [] : [...kept, change];
  const next = {...data, rateChanges: nextChanges};
  if (whole) next.dailyRate = cents / 100;

  const update = {
    rateChanges: nextChanges,
    revertedRateChanges: [...history, ...replaced],
  };
  if (whole) {
    update.dailyRate = cents / 100;
    update.dailyRateCents = cents;
    update.parkingRateId = card ? text(card.id, 60) : "";
    update.parkingRateLabel = cardLabel;
  }

  const old = rateChangeTotals(data, data, start, leave);
  const total = rateChangeTotals(data, next, start, leave);
  if (total.closed) {
    const closed = rateChangeClosedUpdate(data, total.newTotalCents);
    if (!closed.ok) return rateChangeRefusal("rate_below_paid");
    Object.assign(update, closed.update);
  }
  const wasCents = whole ? baseCents : currentCents;
  const summary = `Daily rate ${rateDollarsText(wasCents)} → ` +
    `${rateDollarsText(cents)} ` +
    (whole ? "for the whole stay" : `from ${rateDayText(keyText)}`) +
    (total.closed ? ` — total ${rateDollarsText(old.newTotalCents)} → ` +
      `${rateDollarsText(total.newTotalCents)}` : "");
  return {ok: true, reason: "", update, change,
    oldTotalCents: old.newTotalCents, newTotalCents: total.newTotalCents,
    summary};
}

/**
 * The stay's total by the rule; closed stays only (open ones are 0).
 *
 * @param {object} original The car as stored.
 * @param {object} row The car as it would be (or the same object).
 * @param {number} start First day number.
 * @param {?number} leave Last day number, null for an open stay.
 * @return {{closed: boolean, newTotalCents: number}} The total.
 */
function rateChangeTotals(original, row, start, leave) {
  if (leave === null) return {closed: false, newTotalCents: 0};
  const stored = Math.max(0, Math.round(Number(
      original.amountDueCents ?? original.totalCostCents) || 0));
  // The "was" figure is what the car is billed today.
  if (row === original) return {closed: true, newTotalCents: stored};
  return {closed: true, newTotalCents: stayTotalCents(row, start, leave)};
}

/**
 * Undo one rate change. The change moves to history; the days it covered
 * fall back to the rate before it (or to the next earlier change).
 *
 * @param {{entry: object, changeId: string, today: (string|Date),
 *   uid: ?string, nowMs: ?number}} input The car and the change.
 * @return {{ok: boolean, reason: string, update: ?object,
 *   oldTotalCents: number, newTotalCents: number, summary: string}} The plan.
 */
function businessParkingRateChangeUndoPlan({entry, changeId, uid, nowMs}) {
  const data = entry && typeof entry === "object" ? entry : null;
  if (!data) return rateChangeRefusal("car_not_found");
  const ineligible = rateChangeEligible(data);
  if (ineligible) return rateChangeRefusal(ineligible);
  const id = text(changeId, 80);
  const live = liveRateChanges(data);
  const target = id ? live.find((c) => c.id === id) : null;
  if (!target) return rateChangeRefusal("rate_change_not_found");
  const nowStamp = Number.isFinite(Number(nowMs)) ? Number(nowMs) : 0;
  const remaining = live.filter((c) => c !== target);
  const history = Array.isArray(data.revertedRateChanges) ?
    data.revertedRateChanges : [];
  const update = {
    rateChanges: remaining,
    revertedRateChanges: [...history, {...target,
      revertedByUid: text(uid, 180), revertedAtMs: nowStamp, why: "undone"}],
  };
  const start = monthDayNumber(data.parkingDate);
  const leave = data.parkingEndDate ? monthDayNumber(data.parkingEndDate) :
    null;
  const next = {...data, rateChanges: remaining};
  const old = rateChangeTotals(data, data, start, leave);
  const total = rateChangeTotals(data, next, start, leave);
  if (total.closed) {
    const closed = rateChangeClosedUpdate(data, total.newTotalCents);
    if (!closed.ok) return rateChangeRefusal("rate_below_paid");
    Object.assign(update, closed.update);
  }
  const summary = `Rate change undone (${rateDollarsText(
      target.dailyRateCents)} from ${rateDayText(target.fromDayKey)})`;
  return {ok: true, reason: "", update,
    oldTotalCents: old.newTotalCents, newTotalCents: total.newTotalCents,
    summary};
}

module.exports = {
  BUSINESS_PARKING_VOID_REASON_MAX,
  BUSINESS_PARKING_VOID_REFUSALS,
  BUSINESS_PARKING_VOIDED_MESSAGE,
  businessParkingVoided,
  businessParkingVoidPlan,
  parkingLinkCancelledFields,
  businessParkingEditChanges,
  businessParkingEditSummary,
  businessParkingOwnRateCents,
  BUSINESS_PARKING_EDITABLE_FIELDS,
  BUSINESS_PARKING_EDIT_REFUSALS,
  businessParkingEditPlan,
  businessParkingContactPlan,
  BUSINESS_PARKING_CONTACT_REFUSALS,
  PARKING_LINK_STATES,
  parkingPaymentLinkState,
  parkingCheckoutSessionReusable,
  BUSINESS_PARKING_DIRECT_METHODS,
  BUSINESS_PARKING_PAYMENT_METHODS,
  BUSINESS_PARKING_PAYMENT_STATUS,
  BUSINESS_PARKING_PAYMENT_TYPE,
  BUSINESS_PARKING_SOURCE,
  BUSINESS_PARKING_STATUS,
  buildBusinessParkingEntryRecord,
  businessParkingPaidUpdate,
  businessParkingRevertPaidUpdate,
  businessParkingPaymentPlan,
  directPaymentPayoutFields,
  normalizeBusinessParkingEntry,
  normalizeDirectPaymentMethod,
  normalizeParkingRates,
  parkingRateSelection,
  businessParkingPartialPaymentPlan,
  businessParkingClosePlan,
  businessParkingRateChangePlan,
  businessParkingRateChangeUndoPlan,
  BUSINESS_PARKING_RATE_CHANGE_REFUSALS,
};
