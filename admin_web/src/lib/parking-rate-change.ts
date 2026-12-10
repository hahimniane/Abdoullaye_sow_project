/**
 * Change a parked car's daily rate from a date (docs/PARKING_RATE_CHANGE.md).
 * The console's preview says exactly what the server will record, using the
 * same pricing helpers (parking-month-statement.ts). Pure: no React, no
 * clock of its own (the caller passes today's day key).
 */

import {
  dayKeyOf,
  dayNumber,
  dayNumberOfKey,
  discountCentsOf,
  paidCents,
  rateChangesOf,
  rateOnDayCents,
  rateSegments,
  stayTotalCents,
  type RateChange,
  type RateSegment,
} from "./parking-month-statement.ts";

type Row = Record<string, unknown>;
type Lang = "en" | "fr";

const text = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);
/** How far ahead a rate can start on an open stay. */
export const RATE_CHANGE_MAX_DAYS_AHEAD = 31;

/** The refusals, in words. Unknown codes fall back to the server's message. */
export const RATE_CHANGE_MESSAGES: Record<string, string> = {
  car_not_found: "That car was not found.",
  car_voided: "This car record was voided.",
  not_a_business_entry: "The rate can only be changed on a car the business entered. Customer-booked stays are priced in Stripe.",
  payment_method_not_direct: "The rate can only be changed on a car the business records payments for (cash, Zelle...). Online and payment-link cars are priced in Stripe.",
  priced_by_week_or_month: "This car is priced by the week or month, not by the day. Its rate cannot be changed here.",
  rate_bad_amount: "Enter a daily rate between $0.01 and $1,000.00.",
  rate_card_unknown: "That price card no longer exists. Pick another or type the price.",
  rate_card_mismatch: "That price card has a different rate. Pick it again.",
  rate_bad_date: "Pick a valid starting date.",
  rate_date_before_start: "The rate cannot start before the day the car was parked.",
  rate_date_after_end: "The rate cannot start after the day the car left.",
  rate_date_too_far: "The rate can start at most 31 days from today.",
  rate_same: "This rate already applies from that day. Nothing would change.",
  rate_below_paid: "The new total is less than what was paid and discounted on this car. Undo a discount or change the date first.",
  rate_change_not_found: "That rate change was not found. It may already be undone.",
};

/** The refusal in words: the server's reason code, else its message. */
export function rateChangeErrorText(error: unknown): string {
  const details = (error as { details?: { reason?: unknown } })?.details;
  const reason = typeof details?.reason === "string" ? details.reason : "";
  if (reason && RATE_CHANGE_MESSAGES[reason]) return RATE_CHANGE_MESSAGES[reason];
  const message = String((error as { message?: unknown })?.message || "");
  if (RATE_CHANGE_MESSAGES[message]) return RATE_CHANGE_MESSAGES[message];
  return message || "Something went wrong.";
}

/** A car whose rate staff may change: the business's own, paid directly, priced by the day. */
export function rateChangeableCar(car: Row): boolean {
  if (!car || car.voided === true || text(car.status, 40) === "cancelled") return false;
  const entered = text(car.source, 40) === "business" || car.enteredByBusiness === true;
  const direct = text(car.paymentMethod, 40) === "direct";
  const byTheDay = !(Number(car.weeklyRate) > 0) && !(Number(car.monthlyRate) > 0);
  return entered && direct && byTheDay && (Number(car.dailyRate) || 0) > 0;
}

/** The days a rate can start on: the parking day to the leave day (closed) or today + 31 (open). */
export function rateChangeDayRange(car: Row, todayKey: string): { min: string; max: string; defaultKey: string; closed: boolean } | null {
  const start = dayNumber(car.parkingDate);
  const today = dayNumberOfKey(todayKey);
  if (start === null || today === null) return null;
  const leave = dayNumber(car.parkingEndDate);
  const closed = leave !== null;
  const max = closed ? leave : today + RATE_CHANGE_MAX_DAYS_AHEAD;
  const defaultDay = closed ? start : Math.max(start, Math.min(today, max));
  return { min: dayKeyOf(start), max: dayKeyOf(Math.max(start, max)), defaultKey: dayKeyOf(defaultDay), closed };
}

/** "11/1/2026", month first. */
export function usDayLabel(key: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(key, 10));
  return match ? `${Number(match[2])}/${Number(match[3])}/${match[1]}` : text(key, 10);
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Sep 22" (English) or "9/22/2026" (French); the year is added when it is not this year's. */
function shortDay(key: string, lang: Lang, todayKey: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(key, 10));
  if (!match) return text(key, 10);
  if (lang === "fr") return usDayLabel(key);
  const label = `${SHORT_MONTHS[Number(match[2]) - 1]} ${Number(match[3])}`;
  return match[1] === todayKey.slice(0, 4) ? label : `${label}, ${match[1]}`;
}

export function dollars(cents: number): string {
  const n = Math.round(Number(cents) || 0);
  return `${n < 0 ? "-" : ""}$${(Math.abs(n) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** The car as the server will leave it after the change. */
export function applyRateChange(car: Row, fromDayKey: string, dailyRateCents: number): Row {
  const start = dayNumber(car.parkingDate);
  const from = dayNumberOfKey(fromDayKey);
  const wholeStay = start !== null && from !== null && from <= start;
  if (wholeStay) return { ...car, dailyRate: dailyRateCents / 100, rateChanges: [] };
  const kept = rateChangesOf(car).filter((c) => c.day < (from ?? 0));
  const added = { id: "preview", fromDayKey, dailyRateCents };
  return { ...car, rateChanges: [...kept, added] };
}

/** What the stored total of a closed stay is now. */
function currentTotalCents(car: Row, start: number, leave: number): number {
  const stored = Math.round(Number(car.amountDueCents ?? car.totalCostCents) || 0);
  if (stored > 0) return stored;
  const dollarsTotal = Number(car.amountDue ?? car.totalCost);
  return Number.isFinite(dollarsTotal) && dollarsTotal > 0 ? Math.round(dollarsTotal * 100) : stayTotalCents(car, start, leave);
}

export type RateChangePreview =
  | {
      ok: true;
      closed: boolean;
      wholeStay: boolean;
      fromDayKey: string;
      rateCents: number;
      /** A closed stay's days by rate, from the parking day to the leave day. */
      segments: RateSegment[];
      newTotalCents: number;
      oldTotalCents: number;
    }
  | { ok: false; reason: string; message: string };

function refusal(reason: string): RateChangePreview {
  return { ok: false, reason, message: RATE_CHANGE_MESSAGES[reason] || reason };
}

/** The preview, in the server's order of checks (docs/PARKING_RATE_CHANGE.md). */
export function rateChangePreview(car: Row, fromDayKey: string, dailyRateCents: number, todayKey: string): RateChangePreview {
  if (car?.voided === true) return refusal("car_voided");
  if (!rateChangeableCar(car)) {
    const byTheDay = !(Number(car?.weeklyRate) > 0) && !(Number(car?.monthlyRate) > 0);
    return refusal(byTheDay ? "payment_method_not_direct" : "priced_by_week_or_month");
  }
  const cents = Math.round(Number(dailyRateCents));
  if (!Number.isFinite(cents) || cents < 1 || cents > 100000) return refusal("rate_bad_amount");
  const range = rateChangeDayRange(car, todayKey);
  const from = dayNumberOfKey(fromDayKey);
  const start = dayNumber(car.parkingDate);
  const today = dayNumberOfKey(todayKey);
  if (!range || from === null || start === null || today === null) return refusal("rate_bad_date");
  if (from < start) return refusal("rate_date_before_start");
  if (from > (dayNumberOfKey(range.max) ?? from)) return refusal(range.closed ? "rate_date_after_end" : "rate_date_too_far");
  const wholeStay = from === start;
  // Nothing would change: this rate already applies from that day and no later change exists.
  const later = rateChangesOf(car).some((c) => c.day > from);
  if (rateOnDayCents(car, from) === cents && !later) return refusal("rate_same");
  const next = applyRateChange(car, fromDayKey, cents);
  const leave = dayNumber(car.parkingEndDate);
  if (leave === null) {
    return { ok: true, closed: false, wholeStay, fromDayKey, rateCents: cents, segments: [], newTotalCents: 0, oldTotalCents: 0 };
  }
  const newTotal = stayTotalCents(next, start, leave);
  const covered = paidCents(car, today) + discountCentsOf(car);
  if (covered > newTotal) return refusal("rate_below_paid");
  return {
    ok: true,
    closed: true,
    wholeStay,
    fromDayKey,
    rateCents: cents,
    segments: rateSegments(next, start, leave),
    newTotalCents: newTotal,
    oldTotalCents: currentTotalCents(car, start, leave),
  };
}

/** The preview sentence ("Sep 22 – Oct 31: 40 days × $12.00 · ... · New total $570.00 (was $588.00)"). */
export function rateChangePreviewText(preview: Extract<RateChangePreview, { ok: true }>, lang: Lang, todayKey: string): string {
  const fr = lang === "fr";
  if (!preview.closed) {
    return preview.wholeStay
      ? fr ? `Pour tout le séjour : ${dollars(preview.rateCents)} par jour` : `Whole stay: ${dollars(preview.rateCents)} a day`
      : fr ? `À partir du ${usDayLabel(preview.fromDayKey)} : ${dollars(preview.rateCents)} par jour` : `From ${usDayLabel(preview.fromDayKey)}: ${dollars(preview.rateCents)} a day`;
  }
  const parts = preview.segments.map((s) => {
    const days = fr ? `${s.days} jour${s.days === 1 ? "" : "s"}` : `${s.days} day${s.days === 1 ? "" : "s"}`;
    return `${shortDay(s.fromDayKey, lang, todayKey)} – ${shortDay(s.toDayKey, lang, todayKey)}: ${days} × ${dollars(s.rateCents)}`;
  });
  parts.push(fr
    ? `Nouveau total ${dollars(preview.newTotalCents)} (avant ${dollars(preview.oldTotalCents)})`
    : `New total ${dollars(preview.newTotalCents)} (was ${dollars(preview.oldTotalCents)})`);
  return parts.join(" · ");
}

/** "$12.00/day · $10.00/day from 11/1/2026": the car's rate history. Empty when it never changed. */
export function rateHistoryText(car: Row, lang: Lang): string {
  const changes = rateChangesOf(car);
  if (changes.length === 0) return "";
  const unit = lang === "fr" ? "/jour" : "/day";
  const from = lang === "fr" ? "à partir du" : "from";
  const base = `${dollars(Math.round((Number(car.dailyRate) || 0) * 100))}${unit}`;
  return [base, ...changes.map((c: RateChange) => `${dollars(c.dailyRateCents)}${unit} ${from} ${usDayLabel(c.fromDayKey)}`)].join(" · ");
}
