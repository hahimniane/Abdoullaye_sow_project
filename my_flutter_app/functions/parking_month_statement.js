"use strict";

/**
 * Month-end parking bills. A parked car carries one running balance from
 * the day it arrived; settling the books means cutting that balance into
 * months, so each month closes with its own bill:
 *
 *   this month's days x the rate, plus anything still unpaid from before,
 *   minus what has been paid - payments applied to the oldest month first.
 *
 * Always worked out live from the car: payments are recorded on the car as
 * they always were, and a later fix to a rate or a date changes the bill
 * (the car's change history says who and when). Nothing here is stored.
 *
 * Mirrored by `admin_web/src/lib/parking-month-statement.ts` and
 * `lib/services/parking_month_statement.dart`; tests pin the three to the
 * same numbers.
 */

const {lotActivityPaidCents} = require("./lot_ledger");
const {itemsAfterCredit} = require("./staff_expense_credit");

const DAY_MS = 24 * 60 * 60 * 1000;

const MONTH_NAMES = Object.freeze([
  "January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December",
]);

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value.toDate === "function") return value.toDate();
  if (typeof value.seconds === "number") return new Date(value.seconds * 1000);
  if (typeof value._seconds === "number") {
    return new Date(value._seconds * 1000);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * The UTC calendar day a moment falls on, as a day number - the same day
 * the parking list counts with.
 *
 * @param {*} value A Date, Timestamp or string.
 * @return {number|null} Days since the epoch, or null.
 */
function dayNumber(value) {
  const date = toDate(value);
  if (!date) return null;
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(),
      date.getUTCDate()) / DAY_MS);
}

function dayKeyOf(day) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/**
 * How a day reads to a person, US style: month first.
 *
 * @param {string} key "YYYY-MM-DD".
 * @return {string} "Sep 1, 2026" (the key itself when it is not a day).
 */
function dayLabel(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(key, 10));
  const name = match && MONTH_NAMES[Number(match[2]) - 1];
  if (!name) return text(key, 10);
  return `${name.slice(0, 3)} ${Number(match[3])}, ${match[1]}`;
}

/**
 * @param {string} monthKey "YYYY-MM".
 * @return {{first: number, last: number}|null} Its first and last day.
 */
function monthDays(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(text(monthKey, 7));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  if (month < 0 || month > 11) return null;
  return {
    first: Math.floor(Date.UTC(year, month, 1) / DAY_MS),
    last: Math.floor(Date.UTC(year, month + 1, 1) / DAY_MS) - 1,
  };
}

/**
 * @param {Date} [now] The moment.
 * @return {string} "YYYY-MM" of the month before it.
 */
function previousMonthKey(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}

/**
 * @param {string} monthKey "YYYY-MM".
 * @return {string} "September 2026".
 */
function monthLabel(monthKey) {
  const match = /^(\d{4})-(\d{2})$/.exec(text(monthKey, 7));
  if (!match) return text(monthKey, 7);
  return `${MONTH_NAMES[Number(match[2]) - 1] || ""} ${match[1]}`.trim();
}

function centsOf(row, centsKeys, dollarKeys) {
  for (const key of centsKeys) {
    const n = Number(row?.[key]);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  for (const key of dollarKeys) {
    const n = Number(row?.[key]);
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100);
  }
  return 0;
}

/**
 * The car's rate changes (docs/PARKING_RATE_CHANGE.md): valid entries only,
 * oldest first, each with its day number.
 *
 * @param {object} row A parkedCars document.
 * @return {Array<{day: number, cents: number}>} The live changes.
 */
function rateChangeList(row) {
  const list = Array.isArray(row?.rateChanges) ? row.rateChanges : [];
  const out = [];
  for (const c of list) {
    if (!c || typeof c !== "object") continue;
    const day = dayNumber(c.fromDayKey);
    const cents = Math.round(Number(c.dailyRateCents));
    if (day === null || !Number.isFinite(cents) || cents <= 0) continue;
    out.push({day, cents});
  }
  return out.sort((a, b) => a.day - b.day);
}

function baseRateCents(row) {
  const dollars = Number(row?.dailyRate);
  return Number.isFinite(dollars) && dollars > 0 ?
    Math.round(dollars * 100) :
    Math.max(0, Math.round(Number(row?.dailyRateCents) || 0));
}

/**
 * The daily rate on one day, in cents: the last rate change dated on or
 * before it, else the car's base rate.
 *
 * @param {object} row A parkedCars document.
 * @param {number} day The day number.
 * @return {number} Cents.
 */
function rateOnDayCents(row, day) {
  let cents = baseRateCents(row);
  for (const c of rateChangeList(row)) {
    if (c.day <= day) cents = c.cents;
  }
  return cents;
}

/**
 * Consecutive days at the same rate, merged, in order.
 *
 * @param {object} row A parkedCars document.
 * @param {number} fromDay First day number.
 * @param {number} toDay Last day number.
 * @return {Array<{fromDayKey: string, toDayKey: string, days: number,
 *   rateCents: number, cents: number}>} The segments.
 */
function rateSegments(row, fromDay, toDay) {
  if (!Number.isFinite(fromDay) || !Number.isFinite(toDay) ||
    toDay < fromDay) return [];
  const starts = [fromDay];
  for (const c of rateChangeList(row)) {
    if (c.day > fromDay && c.day <= toDay && !starts.includes(c.day)) {
      starts.push(c.day);
    }
  }
  const out = [];
  starts.forEach((first, i) => {
    const last = i + 1 < starts.length ? starts[i + 1] - 1 : toDay;
    const rateCents = rateOnDayCents(row, first);
    const prev = out[out.length - 1];
    if (prev && prev.rateCents === rateCents) {
      prev.toDayKey = dayKeyOf(last);
      prev.days += last - first + 1;
      prev.cents = prev.days * rateCents;
      return;
    }
    const days = last - first + 1;
    out.push({fromDayKey: dayKeyOf(first), toDayKey: dayKeyOf(last), days,
      rateCents, cents: days * rateCents});
  });
  return out;
}

/**
 * What a stay costs by the rule: every day at its day's rate; a stay
 * shorter than its minimum is charged the missing days at the rate of the
 * last day.
 *
 * @param {object} row A parkedCars document.
 * @param {number} startDay First day number.
 * @param {number} endDay Last day number.
 * @return {number} Cents.
 */
function stayTotalCents(row, startDay, endDay) {
  if (!Number.isFinite(startDay) || !Number.isFinite(endDay) ||
    endDay < startDay) return 0;
  const sum = rateSegments(row, startDay, endDay)
      .reduce((s, seg) => s + seg.cents, 0);
  const minimumDays = Math.max(1, Math.floor(Number(row?.minimumDays) || 1));
  const days = endDay - startDay + 1;
  return days >= minimumDays ? sum :
    sum + (minimumDays - days) * rateOnDayCents(row, endDay);
}

/**
 * The segments of a stretch, scaled so they add up to what was really
 * charged for it (a closed stay priced as a whole). Exact segments come
 * back untouched.
 *
 * @param {object} row A parkedCars document.
 * @param {number} fromDay First day number.
 * @param {number} toDay Last day number.
 * @param {number} targetCents What the stretch cost.
 * @return {object[]} Segments.
 */
function rateLinesFor(row, fromDay, toDay, targetCents) {
  const days = toDay - fromDay + 1;
  if (days <= 0) return [];
  if (rateChangeList(row).length === 0) {
    return [{fromDayKey: dayKeyOf(fromDay), toDayKey: dayKeyOf(toDay), days,
      rateCents: Math.round(targetCents / days), cents: targetCents}];
  }
  const segs = rateSegments(row, fromDay, toDay);
  const raw = segs.reduce((s, x) => s + x.cents, 0);
  if (raw === targetCents || raw <= 0) return segs;
  let left = targetCents;
  return segs.map((seg, i) => {
    const cents = i === segs.length - 1 ? left :
      Math.round(seg.cents * targetCents / raw);
    left -= cents;
    return {...seg, cents};
  });
}

/**
 * What the stay has run up by the end of a given day, in cents. An
 * open-ended stay runs at its daily rate; a stay with a leave date was
 * priced as a whole and is spread evenly over its days.
 *
 * @param {object} row A parkedCars document.
 * @param {number} day The day number to count through.
 * @param {number} today Today's day number (an open stay stops here).
 * @return {number} Cents.
 */
function accruedThroughCents(row, day, today) {
  const start = dayNumber(row?.parkingDate);
  if (start === null || day < start) return 0;
  const leave = dayNumber(row?.parkingEndDate);
  const end = leave === null ? today : leave;
  if (end < start) return 0;
  const through = Math.min(day, end);
  const days = through - start + 1;
  const changed = rateChangeList(row).length > 0;
  if (leave === null) {
    if (changed) {
      return rateSegments(row, start, through)
          .reduce((s, seg) => s + seg.cents, 0);
    }
    const daily = Math.round((Number(row?.dailyRate) || 0) * 100);
    return daily > 0 ? days * daily : 0;
  }
  const stayDays = end - start + 1;
  let total = centsOf(row, ["amountDueCents", "totalCostCents"],
      ["amountDue", "totalCost"]);
  // Older direct stays could be closed while their open-ended $0 placeholder
  // was left in amountDueCents. Rebuild only those business-entered daily-rate
  // stays; otherwise the paid parking vanishes from month end entirely.
  const legacyDirectStay = total <= 0 &&
    text(row?.paymentMethod, 40) === "direct" &&
    (text(row?.source, 40) === "business" ||
      row?.enteredByBusiness === true);
  if (legacyDirectStay) {
    const daily = Math.round((Number(row?.dailyRate) || 0) * 100);
    const minimumDays = Math.max(1,
        Math.floor(Number(row?.minimumDays) || 1));
    if (changed) total = stayTotalCents(row, start, end);
    else if (daily > 0) total = Math.max(stayDays, minimumDays) * daily;
  }
  if (changed) {
    // Spread by what each day costs, so the days before a rate change
    // keep their own rate.
    const rawAll = rateSegments(row, start, end)
        .reduce((s, seg) => s + seg.cents, 0);
    const rawThrough = rateSegments(row, start, through)
        .reduce((s, seg) => s + seg.cents, 0);
    return rawAll > 0 ? Math.round(total * rawThrough / rawAll) : 0;
  }
  return stayDays > 0 ? Math.round(total * days / stayDays) : 0;
}

/**
 * The live discount on a car, in cents (docs/PARKING_DISCOUNT.md): what the
 * lot agreed to take off. Never money in - it comes off what is owed, not
 * on top of what was paid.
 *
 * @param {object} row A parkedCars document.
 * @return {number} Cents, never negative.
 */
function discountCentsOf(row) {
  const cents = Math.round(Number(row?.parkingDiscountCents));
  return Number.isFinite(cents) && cents > 0 ? cents : 0;
}

/**
 * The live discounts on a car as bill lines: amount and the reason given.
 *
 * @param {object} row A parkedCars document.
 * @return {Array<{amountCents: number, reason: string}>} Oldest first.
 */
function liveDiscountLines(row) {
  const list = Array.isArray(row?.parkingDiscounts) ?
    row.parkingDiscounts : [];
  const out = [];
  for (const d of list) {
    if (!d || typeof d !== "object" || d.undone === true) continue;
    const amountCents = Math.round(Number(d.amountCents));
    if (!Number.isFinite(amountCents) || amountCents <= 0) continue;
    out.push({amountCents, reason: text(d.reason, 200)});
  }
  return out;
}

/**
 * What has been paid on the car, in cents - recorded payments, or the
 * whole of it (less any discount) when the record is marked paid without
 * amounts.
 *
 * @param {object} row A parkedCars document.
 * @param {number} today Today's day number.
 * @return {number} Cents.
 */
function paidCents(row, today) {
  const recorded = Math.round(Number(row?.amountPaidCents) || 0);
  if (recorded > 0) return recorded;
  const status = text(row?.paymentStatus, 40);
  if (status === "succeeded" || status === "paid") {
    return Math.max(0,
        accruedThroughCents(row, today, today) - discountCentsOf(row));
  }
  return 0;
}

/**
 * What a payment entry on a car is worth, in cents.
 *
 * @param {*} payment One `parkingPayments` entry.
 * @return {number} Whole cents, 0 when it holds no amount.
 */
function paymentCents(payment) {
  const cents = Math.round(Number(payment?.amountCents));
  if (Number.isFinite(cents) && cents > 0) return cents;
  const dollars = Number(payment?.amount);
  return Number.isFinite(dollars) && dollars > 0 ?
    Math.round(dollars * 100) : 0;
}

/**
 * A timestamp in milliseconds (Firestore Timestamp, {seconds}, Date, number
 * or text), or 0.
 *
 * @param {*} value The value.
 * @return {number} Milliseconds.
 */
function stampMs(value) {
  if (!value) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 0 : value.getTime();
  }
  if (typeof value.toMillis === "function") return value.toMillis();
  const seconds = Number(value.seconds ?? value._seconds);
  if (Number.isFinite(seconds)) return seconds * 1000;
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Before 2026-10-30 undoing a car's payment reset the record (amountPaid,
 * status, `paymentRevertedAt`) but left the payment in `parkingPayments`,
 * so a car paid again afterwards listed the money twice and Staff balances
 * counted the undone payment as cash someone still held. The record is the
 * authority: while the live list adds up to more than `amountPaidCents`,
 * the payments recorded at or before the last undo are marked `reverted`
 * (oldest first), exactly as today's undo leaves them. Anything else is
 * returned unchanged (the same object).
 *
 * @param {object} row A parkedCars document.
 * @return {object} The row, or a copy with the leftovers marked.
 */
function markLegacyUndonePayments(row) {
  if (!row || typeof row !== "object") return row;
  const undoneMs = stampMs(row.paymentRevertedAt);
  const list = Array.isArray(row.parkingPayments) ? row.parkingPayments : [];
  if (!undoneMs || list.length === 0) return row;
  const stored = Math.round(Number(row.amountPaidCents) || 0);
  let live = list.reduce((sum, p) => sum +
    (p && typeof p === "object" && p.reverted !== true ? paymentCents(p) : 0),
  0);
  if (live <= stored) return row;
  let changed = false;
  const marked = list.map((p) => {
    if (live <= stored || !p || typeof p !== "object" || p.reverted === true) {
      return p;
    }
    const at = stampMs(p.at);
    if (!at || at > undoneMs) return p;
    live -= paymentCents(p);
    changed = true;
    return {...p, reverted: true, revertedAt: row.paymentRevertedAt,
      revertedByUid: row.paymentRevertedByStaffId || ""};
  });
  return changed ? {...row, parkingPayments: marked} : row;
}

/**
 * What has been paid on the car NOW, for the balance a customer sees. The
 * recorded payments that were not reverted, or what the record says was
 * paid (paidCents) when that is more - a part-paid car later marked paid in
 * full carries the whole amount on the record while its list still holds
 * only the instalments. A list that marks a payment `reverted` is the
 * authority on its own: the record's total may still include that payment.
 *
 * @param {object} row A parkedCars document.
 * @param {number} today Today's day number.
 * @return {number} Cents.
 */
function paidNowCents(row, today) {
  const list = Array.isArray(row?.parkingPayments) ?
    row.parkingPayments.filter((p) => p && typeof p === "object") : [];
  const live = list.filter((p) => p.reverted !== true);
  const liveCents = live.reduce((sum, p) => sum + paymentCents(p), 0);
  if (live.length < list.length) return liveCents;
  return Math.max(liveCents, paidCents(row, today));
}

/**
 * The money on a parked car today: what the stay has run up so far, what
 * was paid, and what is still owed. The one rule behind the parked-car
 * Track page and the WhatsApp receipt; the console and the app mirror it
 * and `test/fixtures/parking-balance-cases.json` pins the three.
 *
 * An open stay runs at its daily rate through today; a stay with a leave
 * date is its total once that day has passed (before it, the days so far).
 * Overpaying never shows a negative balance.
 *
 * @param {object} car A parkedCars document.
 * @param {Date} [now] The moment.
 * @return {?{dailyRateCents: number, sinceDayKey: string,
 *   leftDayKey: ?string, days: number, accruedCents: number,
 *   paidCents: number, discountCents: number, balanceCents: number,
 *   paidInFull: boolean,
 *   stillParked: boolean}} null for a voided or cancelled car, or one with
 *   no arrival day.
 */
function parkingBalanceNow(car, now = new Date()) {
  const r = car && typeof car === "object" ? car : {};
  if (r.voided === true || text(r.status, 40) === "cancelled") return null;
  const start = dayNumber(r.parkingDate);
  const today = dayNumber(now);
  if (start === null || today === null) return null;
  const leave = dayNumber(r.parkingEndDate);
  const through = leave === null ? today : Math.min(today, leave);
  const accruedCents = accruedThroughCents(r, today, today);
  const paid = paidNowCents(r, today);
  const discountCents = discountCentsOf(r);
  const changed = rateChangeList(r).length > 0;
  const dailyRateCents = changed ? rateOnDayCents(r, through) :
    baseRateCents(r);
  return {
    dailyRateCents,
    sinceDayKey: dayKeyOf(start),
    leftDayKey: leave === null ? null : dayKeyOf(leave),
    days: Math.max(0, through - start + 1),
    accruedCents,
    paidCents: paid,
    discountCents,
    balanceCents: Math.max(0, accruedCents - paid - discountCents),
    paidInFull: accruedCents > 0 && paid + discountCents >= accruedCents,
    stillParked: leave === null || leave >= today,
    // Only a car with rate changes carries lines (one per rate), so a car
    // without them reads exactly as before.
    ...(changed && through >= start ?
      {rateLines: rateLinesFor(r, start, through, accruedCents)} : {}),
  };
}

/**
 * How money came in on a car, as method codes: each recorded payment's
 * `receivedVia`, else the method that settled it, else "card_link" for a
 * payment-link car and "online" for one booked and paid online. Codes, not
 * words - each client names them in its own language.
 *
 * @param {object} row A parkedCars document.
 * @return {string[]} Method codes, first seen first.
 */
function parkingPaidVia(row) {
  const r = row && typeof row === "object" ? row : {};
  const via = [];
  const add = (v) => {
    const code = text(v, 40).toLowerCase();
    if (code && !via.includes(code)) via.push(code);
  };
  const payments = Array.isArray(r.parkingPayments) ? r.parkingPayments : [];
  for (const p of payments) add(p?.receivedVia);
  if (via.length === 0) add(r.directPaymentMethod);
  if (via.length > 0) return via;
  const method = text(r.paymentMethod, 40);
  if (method === "payment_link") return ["card_link"];
  return method === "direct" ? [] : ["online"];
}

/**
 * How an activity's money came in: its `receivedVia`, else "card_link"
 * when it went out as a payment link.
 *
 * @param {object} row A lotActivities document.
 * @return {string[]} Method codes.
 */
function activityPaidVia(row) {
  const via = text(row?.receivedVia, 40).toLowerCase();
  if (via) return [via];
  return text(row?.paymentMethod, 40) === "payment_link" ? ["card_link"] : [];
}

/**
 * "Paid" at month end: billed something for the month and nothing left
 * owing - not for the month and not carried in from before. A customer with
 * nothing billed that month is neither paid nor owing. The one definition;
 * the console and the app mirror it.
 *
 * @param {{monthCents: number, dueCents: number}} customer The customer.
 * @return {boolean} Whether they have paid for the month.
 */
function parkingMonthCustomerPaid(customer) {
  return Number(customer?.monthCents) > 0 && Number(customer?.dueCents) <= 0;
}

/**
 * One car's bill for one month, or null when the car was not on the lot
 * that month (or has nothing to collect at all).
 *
 * @param {object} row A parkedCars document (with its `id`).
 * @param {string} monthKey "YYYY-MM".
 * @param {Date} [now] The moment the bill is worked out.
 * @return {object|null} The bill.
 */
function parkingMonthStatement(row, monthKey, now = new Date()) {
  const r = row && typeof row === "object" ? row : {};
  if (text(r.status, 40) === "cancelled" || r.voided === true) return null;
  // "not_required" is not skipped: open stays were saved that way by
  // mistake while still running up days, and the parking list counts them as
  // owing - so must the bill. A truly free stay runs up $0 and drops out below.
  const month = monthDays(monthKey);
  const start = dayNumber(r.parkingDate);
  const today = dayNumber(now);
  if (!month || start === null || today === null) return null;
  const leave = dayNumber(r.parkingEndDate);
  const lastDay = leave === null ? today : leave;
  const from = Math.max(start, month.first);
  const to = Math.min(lastDay, month.last);
  if (to < from) return null;

  const priorCents = accruedThroughCents(r, month.first - 1, today);
  const throughCents = accruedThroughCents(r, to, today);
  const monthCents = Math.max(0, throughCents - priorCents);
  if (monthCents <= 0) return null;

  // Oldest first: money pays off what came before this month, then this
  // month. Whatever is left over belongs to later months. A discount covers
  // the same way, after the money (docs/PARKING_DISCOUNT.md).
  const paid = paidCents(r, today);
  const covered = paid + discountCentsOf(r);
  const priorUnpaidCents = Math.max(0, priorCents - covered);
  const monthPaidCents = Math.min(monthCents, Math.max(0, paid - priorCents));
  const monthCoveredCents =
    Math.min(monthCents, Math.max(0, covered - priorCents));
  const monthDiscountCents = monthCoveredCents - monthPaidCents;
  const monthUnpaidCents = monthCents - monthCoveredCents;
  const days = to - from + 1;
  // The part of the discount that covered days before this month, so the
  // bill can show "unpaid from before" as it was, then the discount.
  const priorDiscountCents = Math.min(priorCents, covered) -
    Math.min(priorCents, paid);

  return {
    id: text(r.id),
    monthKey,
    periodFrom: dayKeyOf(from),
    periodTo: dayKeyOf(to),
    days,
    // What one day cost this month - for the "30 x $15" line.
    dayRateCents: Math.round(monthCents / days),
    // One line per rate the month ran at (docs/PARKING_RATE_CHANGE.md).
    rateLines: rateLinesFor(r, from, to, monthCents),
    monthCents,
    monthPaidCents,
    monthDiscountCents,
    monthUnpaidCents,
    priorUnpaidCents,
    priorDiscountCents,
    discounts: liveDiscountLines(r),
    dueCents: priorUnpaidCents + monthUnpaidCents,
    owes: monthUnpaidCents > 0,
    stillParked: leave === null || lastDay > month.last,
    // The month is not over yet when its last day is still ahead.
    partialMonth: month.last > today,
    customerName: text(r.customerName) || text(r.ownerName),
    customerPhone: text(r.customerPhone, 40),
    customerEmail: text(r.customerEmail, 180),
    vehicle: [r.carYear, r.carMake, r.carModel].map((v) => text(v, 80))
        .filter(Boolean).join(" "),
    vinNumber: text(r.vinNumber, 17).toUpperCase(),
    trackingCode: text(r.trackingCode, 40),
    forStaffId: text(r.forStaffId, 128),
    paymentMethod: text(r.paymentMethod, 40),
    // How what was paid toward this month came in; empty when nothing was.
    paidVia: monthPaidCents > 0 ? parkingPaidVia(r) : [],
    // A payment can be recorded by hand only on a car the business entered
    // and is paid directly (cash, Zelle...); anything else is Stripe's.
    recordable: text(r.paymentMethod, 40) === "direct" &&
      (text(r.source, 40) === "business" || r.enteredByBusiness === true),
  };
}

/**
 * A car that left the lot BEFORE the month and still owes: it comes along on
 * the month's bill as "unpaid from before", like an older unpaid activity
 * (docs/PARKING_CARRYOVER.md). Null when the car was on the lot during the
 * month (parkingMonthStatement carries its earlier days), has not left, left
 * paid up, or was voided or cancelled.
 *
 * @param {object} row A parkedCars document (with its `id`).
 * @param {string} monthKey "YYYY-MM".
 * @param {Date} [now] The moment the bill is worked out.
 * @return {object|null} The item.
 */
function carriedCarItem(row, monthKey, now = new Date()) {
  const r = row && typeof row === "object" ? row : {};
  if (text(r.status, 40) === "cancelled" || r.voided === true) return null;
  const month = monthDays(monthKey);
  const start = dayNumber(r.parkingDate);
  const leave = dayNumber(r.parkingEndDate);
  const today = dayNumber(now);
  if (!month || start === null || leave === null || today === null) {
    return null;
  }
  if (leave >= month.first || leave < start) return null;
  const accrued = accruedThroughCents(r, leave, today);
  const dueCents =
    Math.max(0, accrued - paidCents(r, today) - discountCentsOf(r));
  if (dueCents <= 0) return null;
  return {
    id: text(r.id),
    kind: "parking",
    monthKey,
    periodFrom: dayKeyOf(start),
    periodTo: dayKeyOf(leave),
    days: leave - start + 1,
    accruedCents: accrued,
    dueCents,
    // The live discount already taken off dueCents (always fully applied
    // here, since something is still owed): bills show the amount before it
    // and then one line per discount (docs/PARKING_RATE_CHANGE.md).
    discountCents: discountCentsOf(r),
    discounts: liveDiscountLines(r),
    prior: true,
    customerName: text(r.customerName) || text(r.ownerName),
    customerPhone: text(r.customerPhone, 40),
    customerEmail: text(r.customerEmail, 180),
    vehicle: [r.carYear, r.carMake, r.carModel].map((v) => text(v, 80))
        .filter(Boolean).join(" "),
    vinNumber: text(r.vinNumber, 17).toUpperCase(),
    trackingCode: text(r.trackingCode, 40),
    forStaffId: text(r.forStaffId, 128),
    paymentMethod: text(r.paymentMethod, 40),
    recordable: text(r.paymentMethod, 40) === "direct" &&
      (text(r.source, 40) === "business" || r.enteredByBusiness === true),
  };
}

/**
 * One ledger activity on a month's bill: what it was, the day it was done,
 * its fee, and what has been paid toward it - or null when it does not
 * belong on this month's bill. An activity dated in the month is that
 * month's; an older one still unpaid comes along as "unpaid from before".
 * Voided and free activities never appear.
 *
 * @param {object} row A lotActivities document (with its `id`).
 * @param {string} monthKey "YYYY-MM".
 * @return {object|null} The item.
 */
function activityMonthItem(row, monthKey) {
  const r = row && typeof row === "object" ? row : {};
  if (r.voided === true) return null;
  const feeCents = Math.max(0, Math.round(Number(r.feeCents) || 0));
  if (feeCents <= 0) return null;
  const month = monthDays(monthKey);
  const day = dayNumber(r.activityDate) ?? dayNumber(r.createdAt);
  if (!month || day === null || day > month.last) return null;
  const paidCents = Math.min(feeCents, lotActivityPaidCents(r));
  const dueCents = Math.max(0, feeCents - paidCents);
  const prior = day < month.first;
  if (prior && dueCents <= 0) return null;
  const label = text(r.customLabel) || text(r.activityTypeLabel) || "Activity";
  return {
    id: text(r.id),
    kind: "activity",
    monthKey,
    date: dayKeyOf(day),
    label: label.charAt(0).toUpperCase() + label.slice(1),
    feeCents,
    paidCents,
    dueCents,
    prior,
    customerName: text(r.customerName),
    customerPhone: text(r.customerPhone, 40),
    customerEmail: text(r.customerEmail, 180),
    vehicle: [r.carYear, r.carMake, r.carModel].map((v) => text(v, 80))
        .filter(Boolean).join(" "),
    vinNumber: text(r.vinNumber, 17).toUpperCase(),
    trackingCode: text(r.trackingCode, 40),
    // A team member's own job joins their bill (PARKING_TEAM_CARS.md).
    forStaffId: text(r.forStaffId, 128),
    paidVia: paidCents > 0 ? activityPaidVia(r) : [],
  };
}

/**
 * The business's month: every car on the lot that month and every ledger
 * activity done in it (plus older activities still unpaid), what they ran
 * up, what came in, and who still owes - one customer per phone, biggest
 * first.
 *
 * @param {object[]} rows The business's parkedCars documents.
 * @param {string} monthKey "YYYY-MM".
 * @param {Date} [now] The moment.
 * @param {object[]} [activityRows] The business's lotActivities documents.
 * @return {object} The summary and the bills.
 */
function parkingMonthSummary(rows, monthKey, now = new Date(),
    activityRows = []) {
  const bills = (Array.isArray(rows) ? rows : [])
      .map((row) => parkingMonthStatement(row, monthKey, now))
      .filter(Boolean);
  const activities = (Array.isArray(activityRows) ? activityRows : [])
      .map((row) => activityMonthItem(row, monthKey))
      .filter(Boolean);
  // Cars that left before the month still owing (PARKING_CARRYOVER.md).
  const carried = (Array.isArray(rows) ? rows : [])
      .map((row) => carriedCarItem(row, monthKey, now))
      .filter(Boolean);
  const owing = bills.filter((b) => b.owes)
      .sort((a, b) => b.dueCents - a.dueCents ||
        a.customerName.localeCompare(b.customerName));
  const sum = (list, key) => list.reduce((s, b) => s + b[key], 0);
  const inMonth = activities.filter((a) => !a.prior);
  const customers = parkingMonthCustomers(bills, activities, carried);
  const customersOwing = customers.filter((c) => c.owes);
  return {
    monthKey,
    carsOnLot: bills.length,
    carsOwing: owing.length,
    activitiesInMonth: inMonth.length,
    customers,
    customersOwing,
    // Billed for the month and fully paid, nothing carried in either.
    customersPaid: customers.filter((c) => c.paid),
    billedCents: sum(bills, "monthCents") + sum(inMonth, "feeCents"),
    collectedCents: sum(bills, "monthPaidCents") + sum(inMonth, "paidCents"),
    // Taken off, not collected (docs/PARKING_DISCOUNT.md).
    discountCents: sum(bills, "monthDiscountCents"),
    owedCents: sum(bills, "monthUnpaidCents") + sum(inMonth, "dueCents"),
    olderOwedCents: sum(customersOwing, "priorUnpaidCents"),
    dueCents: sum(customersOwing, "dueCents"),
    owing,
    bills,
    carried,
  };
}

/**
 * Who a bill goes to: the phone number, last ten digits. Names are typed a
 * dozen ways for the same person ("Abd Sow", "abdoulaye sow"); the phone is
 * what the WhatsApp reaches, and every parked car carries one.
 *
 * @param {object} bill From parkingMonthStatement.
 * @return {string} The grouping key.
 */
function parkingCustomerKey(bill) {
  // A team member's own car is theirs whatever number is on it
  // (docs/PARKING_TEAM_CARS.md).
  const staffId = text(bill?.forStaffId, 128);
  if (staffId) return `staff:${staffId}`;
  const digits = text(bill?.customerPhone, 40).replace(/\D+/g, "").slice(-10);
  if (digits.length >= 7) return `phone:${digits}`;
  return `name:${text(bill?.customerName).toLowerCase().replace(/\s+/g, " ")}`;
}

const normName = (v) => text(v).toLowerCase().replace(/\s+/g, " ");

/**
 * The name a customer goes by: the spelling used most often (capitals and
 * spacing ignored), the longest on a tie, shown in its capitalised form when
 * one was typed.
 *
 * @param {string[]} names The names on the customer's cars.
 * @return {string} The name to print.
 */
function mostUsedName(names) {
  const groups = new Map();
  for (const raw of names) {
    const name = text(raw).replace(/\s+/g, " ");
    if (!name) continue;
    const key = normName(name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(name);
  }
  const best = [...groups.entries()].sort((a, b) =>
    b[1].length - a[1].length || b[0].length - a[0].length ||
    a[0].localeCompare(b[0]))[0];
  if (!best) return "";
  const capitalised = (n) => n.split(" ").filter((w) => /^[A-ZÀ-Ý]/.test(w))
      .length;
  return [...best[1]].sort((a, b) => capitalised(b) - capitalised(a))[0];
}

/**
 * The month's bills grouped by customer - one bill per phone, listing each
 * car with the dates it covers and each activity with its date. The name
 * shown is the spelling used most often on that phone; a car or activity
 * registered under a different name says so on its own line.
 *
 * @param {object[]} bills From parkingMonthStatement.
 * @param {object[]} [activities] From activityMonthItem.
 * @param {object[]} [carried] From carriedCarItem: cars that left before
 *   the month still owing, listed as `olderCars` under "unpaid from before".
 * @return {object[]} Customers, most owed first.
 */
function parkingMonthCustomers(bills, activities = [], carried = []) {
  const groups = new Map();
  const add = (item, field) => {
    const key = parkingCustomerKey(item);
    if (!groups.has(key)) {
      groups.set(key, {cars: [], activities: [], olderCars: []});
    }
    groups.get(key)[field].push(item);
  };
  for (const b of Array.isArray(bills) ? bills : []) add(b, "cars");
  for (const a of Array.isArray(activities) ? activities : []) {
    add(a, "activities");
  }
  for (const c of Array.isArray(carried) ? carried : []) add(c, "olderCars");
  const customers = [];
  for (const [key, group] of groups) {
    const all = [...group.cars, ...group.activities, ...group.olderCars];
    const customerName = mostUsedName(all.map((x) => x.customerName));
    // Every line says whose name it was registered under - also when that
    // is the name at the top of the bill - so a line never looks unnamed.
    const tag = (x) => ({...x, registeredTo:
      text(x.customerName).replace(/\s+/g, " ")});
    const cars = [...group.cars].sort((a, b) =>
      a.periodFrom.localeCompare(b.periodFrom) ||
      a.vehicle.localeCompare(b.vehicle)).map(tag);
    const acts = [...group.activities].sort((a, b) =>
      a.date.localeCompare(b.date) || a.label.localeCompare(b.label))
        .map(tag);
    const olderCars = [...group.olderCars].sort((a, b) =>
      a.periodFrom.localeCompare(b.periodFrom) ||
      a.vehicle.localeCompare(b.vehicle)).map(tag);
    const inMonth = acts.filter((a) => !a.prior);
    const older = acts.filter((a) => a.prior);
    const sum = (list, k) => list.reduce((s, x) => s + x[k], 0);
    const monthCents = sum(cars, "monthCents") + sum(inMonth, "feeCents");
    const monthPaidCents = sum(cars, "monthPaidCents") +
      sum(inMonth, "paidCents");
    const monthDiscountCents = sum(cars, "monthDiscountCents");
    // A carried car's discount was part of what it owed before, so it sits
    // with the cars' (display only: the totals below do not change).
    const priorDiscountCents = sum(cars, "priorDiscountCents") +
      sum(olderCars, "discountCents");
    const monthUnpaidCents = sum(cars, "monthUnpaidCents") +
      sum(inMonth, "dueCents");
    const priorUnpaidCents = sum(cars, "priorUnpaidCents") +
      sum(older, "dueCents") + sum(olderCars, "dueCents");
    const dueCents = monthUnpaidCents + priorUnpaidCents;
    const paidVia = [];
    for (const line of [...cars.filter((b) => b.monthPaidCents > 0),
      ...inMonth.filter((a) => a.paidCents > 0)]) {
      for (const code of line.paidVia || []) {
        if (!paidVia.includes(code)) paidVia.push(code);
      }
    }
    customers.push({
      key,
      monthKey: (cars[0] || acts[0] || olderCars[0]).monthKey,
      customerName,
      customerPhone: all.find((x) => x.customerPhone)?.customerPhone || "",
      customerEmail: all.find((x) => x.customerEmail)?.customerEmail || "",
      // The team member whose own cars these are, "" for a customer.
      forStaffId: key.startsWith("staff:") ? key.slice(6) : "",
      cars,
      activities: inMonth,
      olderActivities: older,
      olderCars,
      monthCents,
      monthPaidCents,
      monthDiscountCents,
      priorDiscountCents,
      monthUnpaidCents,
      priorUnpaidCents,
      dueCents,
      owes: dueCents > 0,
      paid: parkingMonthCustomerPaid({monthCents, dueCents}),
      paidVia,
      partialMonth: cars.some((b) => b.partialMonth),
    });
  }
  return customers.sort((a, b) => b.dueCents - a.dueCents ||
    a.customerName.localeCompare(b.customerName));
}

function moneyText(cents) {
  const n = Math.round(Number(cents) || 0);
  const whole = Math.trunc(Math.abs(n) / 100);
  const part = String(Math.abs(n) % 100).padStart(2, "0");
  return `${n < 0 ? "-" : ""}$${whole.toLocaleString("en-US")}.${part}`;
}

/**
 * The discount lines that reached one car's bill: each live discount with
 * its reason, oldest first, as much of it as this bill carries.
 *
 * @param {object} b A statement (parkingMonthStatement).
 * @return {Array<{amountCents: number, reason: string}>} Lines.
 */
function billDiscountLines(b) {
  let reached = (Number(b?.monthDiscountCents) || 0) +
    (Number(b?.priorDiscountCents) || 0);
  const out = [];
  for (const d of Array.isArray(b?.discounts) ? b.discounts : []) {
    if (reached <= 0) break;
    const cents = Math.min(reached, d.amountCents);
    reached -= cents;
    out.push({amountCents: cents, reason: text(d.reason, 200)});
  }
  if (reached > 0) out.push({amountCents: reached, reason: ""});
  return out;
}

/**
 * The discount lines of a car that left before the month: each live
 * discount with its reason, as much of it as came off what is owed.
 *
 * @param {object} b A carried car (carriedCarItem).
 * @return {Array<{amountCents: number, reason: string}>} Lines.
 */
function carriedDiscountLines(b) {
  return billDiscountLines({
    monthDiscountCents: Number(b?.discountCents) || 0,
    priorDiscountCents: 0,
    discounts: b?.discounts,
  });
}

function rateLineText(l) {
  return `${dayLabel(l.fromDayKey)} to ${dayLabel(l.toDayKey)}: ${l.days} ` +
    `day${l.days === 1 ? "" : "s"} × ${moneyText(l.rateCents)} — ` +
    `${moneyText(l.cents)}`;
}

/**
 * The lines of a bill for one car after the rates: unpaid from before (as
 * it was, before the discount), paid, then one discount line per discount
 * that reached this bill.
 *
 * @param {object} b A statement.
 * @param {string} indent Line prefix.
 * @return {string[]} Lines.
 */
function carMoneyLines(b, indent) {
  const lines = [];
  const before = (b.priorUnpaidCents || 0) + (b.priorDiscountCents || 0);
  if (before > 0) {
    lines.push(`${indent}Unpaid from before — ${moneyText(before)}`);
  }
  if (b.monthPaidCents > 0) {
    lines.push(`${indent}Paid — -${moneyText(b.monthPaidCents)}`);
  }
  for (const d of billDiscountLines(b)) {
    lines.push(`${indent}Discount${d.reason ? ` — ${d.reason}` : ""} — ` +
      `-${moneyText(d.amountCents)}`);
  }
  return lines;
}

function rateLinesOf(b) {
  if (Array.isArray(b.rateLines) && b.rateLines.length) return b.rateLines;
  return [{fromDayKey: b.periodFrom, toDayKey: b.periodTo, days: b.days,
    rateCents: b.dayRateCents, cents: b.monthCents}];
}

/**
 * The message pasted into WhatsApp beside the PDF.
 *
 * @param {object} bill From parkingMonthStatement.
 * @param {string} businessName The lot.
 * @return {string} Plain text.
 */
function parkingMonthBillText(bill, businessName) {
  const b = bill || {};
  const lines = [
    `${text(businessName) || "Parking"} — Parking bill, ` +
      `${monthLabel(b.monthKey)}`,
    `For: ${b.customerName || "—"}`,
  ];
  const car = [b.vehicle, b.vinNumber ? `VIN ${b.vinNumber}` : ""]
      .filter(Boolean).join(" · ");
  if (car) lines.push(car);
  lines.push("");
  for (const l of rateLinesOf(b)) {
    lines.push(rateLineText(l));
  }
  lines.push(...carMoneyLines(b, ""));
  lines.push(b.dueCents > 0 ?
    `BALANCE DUE: ${moneyText(b.dueCents)}` : "PAID IN FULL");
  return lines.join("\n");
}

/**
 * One customer's bill as WhatsApp text: every car with the dates it covers,
 * every activity with its date, what was paid toward each, and what is owed
 * in all.
 *
 * @param {object} customer From parkingMonthCustomers.
 * @param {string} businessName The lot.
 * @return {string} Plain text.
 */
function parkingMonthCustomerText(customer, businessName) {
  const c = customer || {};
  const month = MONTH_NAMES[Number(String(c.monthKey).slice(5, 7)) - 1] ||
    "the month";
  const lines = [
    `${text(businessName) || "Parking"} — Monthly bill, ` +
      `${monthLabel(c.monthKey)}`,
    `For: ${[c.customerName || "—", c.customerPhone].filter(Boolean)
        .join(" · ")}`,
  ];
  const named = (x) => x.registeredTo ? ` (registered to ${x.registeredTo})` :
    "";
  if ((c.cars || []).length) lines.push("", "Parking");
  for (const b of c.cars || []) {
    lines.push([b.vehicle || "Car", b.vinNumber ? `VIN ${b.vinNumber}` : ""]
        .filter(Boolean).join(" · ") + named(b));
    for (const l of rateLinesOf(b)) lines.push(`  ${rateLineText(l)}`);
    lines.push(...carMoneyLines(b, "  "));
  }
  if ((c.activities || []).length) lines.push("", "Activities");
  for (const a of c.activities || []) {
    lines.push(`${dayLabel(a.date)} · ${a.label}` +
      `${a.vehicle ? ` · ${a.vehicle}` : ""}${named(a)} — ` +
      `${moneyText(a.feeCents)}`);
    if (a.paidCents > 0) lines.push(`  Paid — -${moneyText(a.paidCents)}`);
  }
  if ((c.olderCars || []).length || (c.olderActivities || []).length) {
    lines.push("", "Unpaid from before");
    for (const b of c.olderCars || []) {
      lines.push(`${dayLabel(b.periodFrom)} to ${dayLabel(b.periodTo)} · ` +
        `Parking · ${b.vehicle || "Car"}${named(b)} — ` +
        `${moneyText(b.dueCents + (b.discountCents || 0))}`);
      for (const d of carriedDiscountLines(b)) {
        lines.push(`  Discount${d.reason ? ` — ${d.reason}` : ""} — ` +
          `-${moneyText(d.amountCents)}`);
      }
    }
    for (const a of c.olderActivities || []) {
      lines.push(`${dayLabel(a.date)} · ${a.label}` +
        `${a.vehicle ? ` · ${a.vehicle}` : ""}${named(a)} — ` +
        `${moneyText(a.dueCents)}`);
    }
  }
  // A linked staff member's lot expenses (docs/STAFF_EXPENSE_CREDIT.md):
  // this month's, then the earlier months' part of the credit, then what
  // came off the bill in all. Only on a netted customer
  // (expenseCreditCents > 0); every other bill reads as before.
  const credited = (Number(c.expenseCreditCents) || 0) > 0;
  const earlier = credited ? Number(c.earlierExpenseCents) || 0 : 0;
  if (credited && ((c.expenseLines || []).length || earlier > 0)) {
    lines.push("", "Expenses you paid for the lot");
    for (const l of c.expenseLines || []) {
      lines.push(`${[l.date ? dayLabel(l.date) : "", l.label || "Expense"]
          .filter(Boolean).join(" · ")} — -${moneyText(l.amountCents)}`);
    }
    if (earlier > 0) {
      lines.push(`Expenses from earlier months — -${moneyText(earlier)}`);
    }
  }
  lines.push("", `Total for ${month} — ${moneyText(c.monthCents)}`);
  const beforeAll = (c.priorUnpaidCents || 0) + (c.priorDiscountCents || 0);
  if (beforeAll > 0) {
    lines.push(`Unpaid from before — ${moneyText(beforeAll)}`);
  }
  if (c.monthPaidCents > 0) {
    lines.push(`Paid — -${moneyText(c.monthPaidCents)}`);
  }
  const discountAll = (c.monthDiscountCents || 0) +
    (c.priorDiscountCents || 0);
  if (discountAll > 0) {
    lines.push(`Discount — -${moneyText(discountAll)}`);
  }
  if (credited) {
    lines.push(`Less expenses — -${moneyText(c.expenseCreditCents)}`);
  }
  lines.push(c.dueCents > 0 ?
    `BALANCE DUE: ${moneyText(c.dueCents)}` : "PAID IN FULL");
  return lines.join("\n");
}

/**
 * "Mark all paid" on a customer's bill: what to record against each line,
 * through the same payment each line already takes - a part payment on a
 * car (what the bill shows due on it; a car still parked keeps running into
 * next month), an instalment on an activity (the rest of its fee). A car on
 * a payment link is skipped: that money is Stripe's to record. A linked
 * staff member's expense credit (`expenseCreditCents`) covers the first
 * items; only the rest is recorded (docs/STAFF_EXPENSE_CREDIT.md §3).
 *
 * @param {object} customer From parkingMonthCustomers.
 * @return {{items: object[], skipped: object[], totalCents: number}} Plan.
 */
function monthBillPaymentPlan(customer) {
  const c = customer || {};
  const items = [];
  const skipped = [];
  // A car that left before the month still owing pays off the same way
  // (docs/PARKING_CARRYOVER.md); it comes first - it is the oldest money.
  for (const b of [...(c.olderCars || []), ...(c.cars || [])]) {
    if (b.dueCents <= 0) continue;
    const entry = {kind: "car", id: b.id, label: b.vehicle || "Car",
      amountCents: b.dueCents};
    if (!b.recordable) {
      skipped.push({...entry, reason: b.paymentMethod === "payment_link" ?
        "payment_link" : "online"});
    } else {
      items.push(entry);
    }
  }
  for (const a of [...(c.activities || []), ...(c.olderActivities || [])]) {
    if (a.dueCents <= 0) continue;
    items.push({kind: "activity", id: a.id,
      label: `${a.label}${a.vehicle ? ` · ${a.vehicle}` : ""} ` +
        `(${dayLabel(a.date)})`,
      amountCents: a.dueCents});
  }
  const toPay = itemsAfterCredit(items, Number(c.expenseCreditCents) || 0);
  return {items: toPay, skipped,
    totalCents: toPay.reduce((s, x) => s + x.amountCents, 0)};
}

/**
 * The month as query bounds, in the UTC days the statement counts with:
 * a stay belongs to the month only if it ends on or after `startMs`, and an
 * activity is the month's when its date is in [startMs, endMs).
 *
 * @param {string} monthKey "YYYY-MM".
 * @return {{startMs: number, endMs: number}|null} endMs is exclusive.
 */
function monthBoundsMs(monthKey) {
  const month = monthDays(monthKey);
  if (!month) return null;
  return {startMs: month.first * DAY_MS, endMs: (month.last + 1) * DAY_MS};
}

/**
 * Rows from several narrow queries as one list, each document once (an
 * unpaid activity dated in the month comes back from both of its queries).
 *
 * @param {...Array<object>} lists Rows carrying an `id`.
 * @return {Array<object>} First copy of each id, in first-seen order.
 */
function mergeRowsById(...lists) {
  const seen = new Map();
  for (const list of lists) {
    for (const row of Array.isArray(list) ? list : []) {
      const id = text(row?.id);
      if (id && !seen.has(id)) seen.set(id, row);
    }
  }
  return [...seen.values()];
}

module.exports = {
  MONTH_NAMES,
  mergeRowsById,
  monthBoundsMs,
  monthBillPaymentPlan,
  activityMonthItem,
  activityPaidVia,
  carriedCarItem,
  parkingPaidVia,
  parkingMonthCustomerPaid,
  parkingCustomerKey,
  parkingMonthCustomers,
  parkingMonthCustomerText,
  dayKeyOf,
  dayLabel,
  dayNumber,
  mostUsedName,
  monthDays,
  previousMonthKey,
  monthLabel,
  accruedThroughCents,
  billDiscountLines,
  carriedDiscountLines,
  rateOnDayCents,
  rateSegments,
  stayTotalCents,
  discountCentsOf,
  paidCents,
  paidNowCents,
  paymentCents,
  markLegacyUndonePayments,
  parkingBalanceNow,
  parkingMonthStatement,
  parkingMonthSummary,
  parkingMonthBillText,
  moneyText,
};
