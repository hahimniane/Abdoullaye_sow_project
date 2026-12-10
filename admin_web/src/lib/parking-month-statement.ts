/**
 * Month-end parking bills. Mirrors
 * `my_flutter_app/functions/parking_month_statement.js` - the same numbers,
 * worked out live from the car: that month's days at the rate, anything
 * unpaid from before as its own line, payments applied oldest month first.
 */

import { BUSINESS_PARKING_RECEIVED_VIA_OPTIONS } from "./business-parking-entry.ts";
import { lotActivityPaidCents } from "./lot-ledger.ts";
import {
  earlierExpenseCents,
  expenseLineLabels,
  itemsAfterCredit,
  monthExpenseLines,
  netStaffExpenses,
  withStandingPayers,
  type BusinessOwesLine,
  type StaffParkingLinks,
} from "./staff-expense-credit.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

export const MONTH_NAMES_EN = [
  "January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December",
] as const;
export const MONTH_NAMES_FR = [
  "janvier", "février", "mars", "avril", "mai", "juin", "juillet",
  "août", "septembre", "octobre", "novembre", "décembre",
] as const;

type Row = Record<string, unknown>;

const text = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const v = value as { toDate?: () => Date; seconds?: number };
  if (typeof v.toDate === "function") return v.toDate();
  if (typeof v.seconds === "number") return new Date(v.seconds * 1000);
  const date = new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The UTC calendar day a moment falls on, as a day number. */
export function dayNumber(value: unknown): number | null {
  const date = toDate(value);
  if (!date) return null;
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / DAY_MS);
}

export function dayKeyOf(day: number) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** "Sep 1, 2026" — a day key, US style, for the English text. Mirrors the server's. */
export function dayLabel(key: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(key, 10));
  const name = match ? MONTH_NAMES_EN[Number(match[2]) - 1] : undefined;
  if (!match || !name) return text(key, 10);
  return `${name.slice(0, 3)} ${Number(match[3])}, ${match[1]}`;
}

export function monthDays(monthKey: string): { first: number; last: number } | null {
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
 * Whether a month can be seen as a whole-month estimate: it is the month
 * `now` falls in and it is not over yet (a past month is already whole).
 */
export function parkingMonthCanEstimate(monthKey: string, now: Date = new Date()): boolean {
  const month = monthDays(monthKey);
  const today = dayNumber(now);
  return Boolean(month) && today !== null && today >= month!.first && today < month!.last;
}

/**
 * The moment a month is counted up to. Normally now; for a whole-month
 * estimate of the current month, its last day (noon UTC), so cars still
 * parked run up to the end of the month. Nothing is saved: it only changes
 * what the report shows. Mirrors `parkingMonthAsOf` in the app.
 */
export function parkingMonthAsOf(monthKey: string, wholeMonth: boolean, now: Date = new Date()): Date {
  if (!wholeMonth || !parkingMonthCanEstimate(monthKey, now)) return now;
  const month = monthDays(monthKey)!;
  return new Date(month.last * DAY_MS + 12 * 60 * 60 * 1000);
}

/** "Oct 31, 2026": the last day a whole-month estimate counts to. */
export function parkingMonthLastDayLabel(monthKey: string): string {
  const month = monthDays(monthKey);
  return month ? dayLabel(dayKeyOf(month.last)) : "";
}

export function previousMonthKey(now: Date = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(text(monthKey, 7));
  if (!match) return monthKey;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1)).toISOString().slice(0, 7);
}

export function monthLabel(monthKey: string, language: "en" | "fr" = "en"): string {
  const match = /^(\d{4})-(\d{2})$/.exec(text(monthKey, 7));
  if (!match) return text(monthKey, 7);
  const names = language === "fr" ? MONTH_NAMES_FR : MONTH_NAMES_EN;
  return `${names[Number(match[2]) - 1] ?? ""} ${match[1]}`.trim();
}

function centsOf(row: Row, centsKeys: string[], dollarKeys: string[]) {
  for (const key of centsKeys) {
    const n = Number(row[key]);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  for (const key of dollarKeys) {
    const n = Number(row[key]);
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100);
  }
  return 0;
}

/** A rate change on a car (docs/PARKING_RATE_CHANGE.md): from this day on, this daily rate. */
export type RateChange = {
  id: string;
  fromDayKey: string;
  dailyRateCents: number;
  parkingRateId?: string;
  parkingRateLabel?: string;
  previousDailyRateCents?: number;
  byUid?: string;
  atMs?: number;
};

export type RateSegment = { fromDayKey: string; toDayKey: string; days: number; rateCents: number; cents: number };

/** A "YYYY-MM-DD" day key as a day number (the same UTC days as dayNumber). */
export function dayNumberOfKey(key: unknown): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(key, 10));
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(ms) ? null : Math.floor(ms / DAY_MS);
}

/** The car's live rate changes, sorted by day (a later one of the same day wins). */
export function rateChangesOf(row: Row): (RateChange & { day: number })[] {
  const list = Array.isArray(row?.rateChanges) ? (row.rateChanges as unknown[]) : [];
  const out: (RateChange & { day: number })[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Row;
    const day = dayNumberOfKey(e.fromDayKey);
    const cents = Math.round(Number(e.dailyRateCents));
    if (day === null || !Number.isFinite(cents) || cents <= 0) continue;
    out.push({
      id: text(e.id, 80),
      fromDayKey: text(e.fromDayKey, 10),
      dailyRateCents: cents,
      parkingRateId: text(e.parkingRateId, 80),
      parkingRateLabel: text(e.parkingRateLabel, 120),
      previousDailyRateCents: Math.max(0, Math.round(Number(e.previousDailyRateCents) || 0)),
      byUid: text(e.byUid, 128),
      atMs: Math.max(0, Number(e.atMs) || 0),
      day,
    });
  }
  return out.sort((a, b) => a.day - b.day);
}

/** The car's base daily rate in cents (the rate before its first change). */
export function baseRateCents(row: Row): number {
  const dollars = Number(row?.dailyRate);
  return Number.isFinite(dollars) && dollars > 0
    ? Math.round(dollars * 100)
    : Math.max(0, Math.round(Number(row?.dailyRateCents) || 0));
}

/** The rate on day `day`: the last change that started on or before it, else the base. */
export function rateOnDayCents(row: Row, day: number): number {
  let rate = baseRateCents(row);
  for (const change of rateChangesOf(row)) {
    if (change.day <= day) rate = change.dailyRateCents;
  }
  return rate;
}

/** Consecutive days at the same rate merged: [{fromDayKey, toDayKey, days, rateCents, cents}]. */
export function rateSegments(row: Row, fromDay: number, toDay: number): RateSegment[] {
  const out: RateSegment[] = [];
  if (!(toDay >= fromDay)) return out;
  const changes = rateChangesOf(row);
  let rate = baseRateCents(row);
  let i = 0;
  while (i < changes.length && changes[i].day <= fromDay) rate = changes[i++].dailyRateCents;
  let segFrom = fromDay;
  for (; i < changes.length && changes[i].day <= toDay; i++) {
    const c = changes[i];
    if (c.dailyRateCents === rate) continue;
    if (c.day > segFrom) {
      out.push({ fromDayKey: dayKeyOf(segFrom), toDayKey: dayKeyOf(c.day - 1), days: c.day - segFrom, rateCents: rate, cents: (c.day - segFrom) * rate });
      segFrom = c.day;
    }
    rate = c.dailyRateCents;
  }
  out.push({ fromDayKey: dayKeyOf(segFrom), toDayKey: dayKeyOf(toDay), days: toDay - segFrom + 1, rateCents: rate, cents: (toDay - segFrom + 1) * rate });
  return out;
}

const segmentsCents = (segments: RateSegment[]) => segments.reduce((sum, s) => sum + s.cents, 0);

/** What a whole stay costs by the rule; a stay under `minimumDays` charges the missing days at the last day's rate. */
export function stayTotalCents(row: Row, startDay: number, endDay: number): number {
  if (endDay < startDay) return 0;
  const total = segmentsCents(rateSegments(row, startDay, endDay));
  const minimumDays = Math.max(1, Math.floor(Number(row?.minimumDays) || 1));
  const stayDays = endDay - startDay + 1;
  return stayDays < minimumDays ? total + (minimumDays - stayDays) * rateOnDayCents(row, endDay) : total;
}

/** What the stay has run up by the end of a given day, in cents. */
export function accruedThroughCents(row: Row, day: number, today: number): number {
  const start = dayNumber(row.parkingDate);
  if (start === null || day < start) return 0;
  const leave = dayNumber(row.parkingEndDate);
  const end = leave === null ? today : leave;
  if (end < start) return 0;
  const through = Math.min(day, end);
  const days = through - start + 1;
  const changed = rateChangesOf(row).length > 0;
  if (leave === null) {
    if (changed) return segmentsCents(rateSegments(row, start, through));
    const daily = Math.round((Number(row.dailyRate) || 0) * 100);
    return daily > 0 ? days * daily : 0;
  }
  const stayDays = end - start + 1;
  let total = centsOf(row, ["amountDueCents", "totalCostCents"], ["amountDue", "totalCost"]);
  // Older direct stays could be closed while their open-ended $0 placeholder
  // was left in amountDueCents. Rebuild only those business-entered daily-rate
  // stays; otherwise the paid parking vanishes from month end entirely.
  const legacyDirectStay = total <= 0 && text(row.paymentMethod, 40) === "direct" &&
    (text(row.source, 40) === "business" || row.enteredByBusiness === true);
  if (legacyDirectStay) {
    const daily = Math.round((Number(row.dailyRate) || 0) * 100);
    const minimumDays = Math.max(1, Math.floor(Number(row.minimumDays) || 1));
    if (daily > 0) total = changed ? stayTotalCents(row, start, end) : Math.max(stayDays, minimumDays) * daily;
  }
  if (changed) {
    // The stored total spread by what each day costs under the rule.
    const rawAll = segmentsCents(rateSegments(row, start, end));
    if (rawAll > 0) return Math.round(total * segmentsCents(rateSegments(row, start, through)) / rawAll);
  }
  return stayDays > 0 ? Math.round(total * days / stayDays) : 0;
}

/**
 * The live discount on a car, in cents (docs/PARKING_DISCOUNT.md): taken off
 * what is owed, never money in. Mirrors the server's `discountCentsOf`.
 */
export function discountCentsOf(row: Row): number {
  const cents = Math.round(Number(row?.parkingDiscountCents));
  return Number.isFinite(cents) && cents > 0 ? cents : 0;
}

/** Recorded payments, or the stay less any discount when marked paid without amounts. */
export function paidCents(row: Row, today: number): number {
  const recorded = Math.round(Number(row.amountPaidCents) || 0);
  if (recorded > 0) return recorded;
  const status = text(row.paymentStatus, 40);
  if (status === "succeeded" || status === "paid") {
    return Math.max(0, accruedThroughCents(row, today, today) - discountCentsOf(row));
  }
  return 0;
}

/**
 * How money came in on a car, as method codes: each recorded payment's
 * `receivedVia`, else the method that settled it, else "card_link" for a
 * payment-link car and "online" for one booked and paid online. Codes, not
 * words - each client names them in its own language. Mirrors the server.
 */
export function parkingPaidVia(row: Row): string[] {
  const via: string[] = [];
  const add = (v: unknown) => {
    const code = text(v, 40).toLowerCase();
    if (code && !via.includes(code)) via.push(code);
  };
  const payments = Array.isArray(row.parkingPayments) ? row.parkingPayments : [];
  for (const p of payments) add((p as Row | null)?.receivedVia);
  if (via.length === 0) add(row.directPaymentMethod);
  if (via.length > 0) return via;
  const method = text(row.paymentMethod, 40);
  if (method === "payment_link") return ["card_link"];
  return method === "direct" ? [] : ["online"];
}

/**
 * Who received the money on a car (staff ids, or "business_account"): each
 * live recorded payment's receiver, else the car's own "received by" when it
 * was marked paid without a payment line. Console only, to name them on the
 * month-end card.
 */
export function parkingPaidBy(row: Row): string[] {
  const ids: string[] = [];
  const add = (v: unknown) => {
    const id = text(v, 128);
    if (id && !ids.includes(id)) ids.push(id);
  };
  const payments = Array.isArray(row.parkingPayments) ? row.parkingPayments : [];
  for (const p of payments) {
    if ((p as Row | null)?.reverted === true) continue;
    add((p as Row | null)?.receivedByStaffId);
  }
  if (ids.length === 0) add(row.receivedByStaffId);
  return ids;
}

/** Who received a lot job's money: its "received by", when set. */
export function activityPaidBy(row: Row): string[] {
  const id = text(row.receivedByStaffId, 128);
  return id ? [id] : [];
}

/** A `paidVia` code as the console shows it (English; french-dom.ts
 * translates it): the same words as "How it was paid" everywhere else. */
export function parkingPaidViaLabel(code: string): string {
  if (code === "card_link") return "Payment link";
  if (code === "online") return "Online";
  return BUSINESS_PARKING_RECEIVED_VIA_OPTIONS.find((o) => o.value === code)?.label ?? "Another method";
}

/** How an activity's money came in: its `receivedVia`, else "card_link"
 * when it went out as a payment link. Mirrors the server. */
export function activityPaidVia(row: Row): string[] {
  const via = text(row.receivedVia, 40).toLowerCase();
  if (via) return [via];
  return text(row.paymentMethod, 40) === "payment_link" ? ["card_link"] : [];
}

/**
 * "Paid" at month end: billed something for the month and nothing left
 * owing - not for the month and not carried in from before. A customer with
 * nothing billed that month is neither paid nor owing. The one definition;
 * mirrors the server and the app.
 */
export function parkingMonthCustomerPaid(c: { monthCents: number; dueCents: number }): boolean {
  return c.monthCents > 0 && c.dueCents <= 0;
}

/** A live discount shown on a bill, with the part that reached it. */
export type BillDiscount = { amountCents: number; reason: string };

export type ParkingMonthBill = {
  id: string;
  monthKey: string;
  periodFrom: string;
  periodTo: string;
  days: number;
  dayRateCents: number;
  /** One line per rate the month ran at (docs/PARKING_RATE_CHANGE.md); a car
   * that never changed rate has one line. */
  rateLines: RateSegment[];
  monthCents: number;
  monthPaidCents: number;
  /** Taken off this month by an agreed discount (docs/PARKING_DISCOUNT.md). */
  monthDiscountCents: number;
  monthUnpaidCents: number;
  priorUnpaidCents: number;
  /** The part of the live discount that covered days before the month. */
  priorDiscountCents: number;
  /** The live discounts that reached this bill: [{amountCents, reason}]. */
  discounts: BillDiscount[];
  dueCents: number;
  owes: boolean;
  stillParked: boolean;
  partialMonth: boolean;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  vehicle: string;
  vinNumber: string;
  trackingCode: string;
  /** The team member whose own car this is, "" for a customer's car. */
  forStaffId: string;
  paymentMethod: string;
  /** How what was paid toward this month came in (method codes); empty when
   * nothing was paid toward it. */
  paidVia: string[];
  /** Who received what was paid (staff ids / "business_account"). */
  paidBy?: string[];
  /** A payment can be recorded by hand: a direct car the business entered. */
  recordable: boolean;
};

/**
 * The month's price lines: one per rate segment, scaled to what the month
 * really cost when the stored total of a closed stay differs (the last line
 * takes the rounding). A car that never changed rate has one line.
 */
function monthRateLines(row: Row, from: number, to: number, days: number, dayRateCents: number, monthCents: number): RateSegment[] {
  if (rateChangesOf(row).length === 0) {
    return [{ fromDayKey: dayKeyOf(from), toDayKey: dayKeyOf(to), days, rateCents: dayRateCents, cents: monthCents }];
  }
  const lines = rateSegments(row, from, to);
  const raw = segmentsCents(lines);
  if (raw === monthCents || raw <= 0) return lines;
  let left = monthCents;
  return lines.map((l, i) => {
    const cents = i === lines.length - 1 ? left : Math.round(l.cents * monthCents / raw);
    left -= cents;
    return { ...l, cents };
  });
}

/** The live discounts on a car as bill lines, oldest first. */
function liveDiscountLines(row: Row): BillDiscount[] {
  const list = Array.isArray(row?.parkingDiscounts) ? (row.parkingDiscounts as unknown[]) : [];
  const out: BillDiscount[] = [];
  for (const d of list) {
    if (!d || typeof d !== "object" || (d as Row).undone === true) continue;
    const amountCents = Math.round(Number((d as Row).amountCents));
    if (!Number.isFinite(amountCents) || amountCents <= 0) continue;
    out.push({ amountCents, reason: text((d as Row).reason, 200) });
  }
  return out;
}

/**
 * The discount lines a bill shows: what reached it (this month's and earlier
 * months') spread over the live discounts in order; whatever no entry
 * explains is a line with no reason. Mirrors the server's billDiscountLines.
 */
export function billDiscountLines(b: { monthDiscountCents: number; priorDiscountCents: number; discounts: BillDiscount[] }): BillDiscount[] {
  let reached = (Number(b.monthDiscountCents) || 0) + (Number(b.priorDiscountCents) || 0);
  const out: BillDiscount[] = [];
  for (const d of b.discounts ?? []) {
    if (reached <= 0) break;
    const cents = Math.min(reached, d.amountCents);
    reached -= cents;
    out.push({ amountCents: cents, reason: d.reason });
  }
  if (reached > 0) out.push({ amountCents: reached, reason: "" });
  return out;
}

/** The discount lines of a car that left before the month (what came off what it owes). */
export function carriedDiscountLines(b: { discountCents: number; discounts: BillDiscount[] }): BillDiscount[] {
  return billDiscountLines({ monthDiscountCents: b.discountCents, priorDiscountCents: 0, discounts: b.discounts });
}

export function parkingMonthStatement(row: Row, monthKey: string, now: Date = new Date()): ParkingMonthBill | null {
  if (text(row.status, 40) === "cancelled" || row.voided === true) return null;
  // "not_required" is not skipped: open stays were saved that way by mistake
  // while still running up days. A truly free stay runs up $0 and drops out.
  const month = monthDays(monthKey);
  const start = dayNumber(row.parkingDate);
  const today = dayNumber(now);
  if (!month || start === null || today === null) return null;
  const leave = dayNumber(row.parkingEndDate);
  const lastDay = leave === null ? today : leave;
  const from = Math.max(start, month.first);
  const to = Math.min(lastDay, month.last);
  if (to < from) return null;

  const priorCents = accruedThroughCents(row, month.first - 1, today);
  const throughCents = accruedThroughCents(row, to, today);
  const monthCents = Math.max(0, throughCents - priorCents);
  if (monthCents <= 0) return null;

  // A discount covers like money, after it (docs/PARKING_DISCOUNT.md).
  const paid = paidCents(row, today);
  const covered = paid + discountCentsOf(row);
  const priorUnpaidCents = Math.max(0, priorCents - covered);
  const monthPaidCents = Math.min(monthCents, Math.max(0, paid - priorCents));
  const monthCoveredCents = Math.min(monthCents, Math.max(0, covered - priorCents));
  const monthDiscountCents = monthCoveredCents - monthPaidCents;
  const monthUnpaidCents = monthCents - monthCoveredCents;
  const days = to - from + 1;
  const priorDiscountCents = Math.min(priorCents, covered) - Math.min(priorCents, paid);
  const dayRateCents = Math.round(monthCents / days);

  return {
    id: text(row.id),
    monthKey,
    periodFrom: dayKeyOf(from),
    periodTo: dayKeyOf(to),
    days,
    dayRateCents,
    rateLines: monthRateLines(row, from, to, days, dayRateCents, monthCents),
    monthCents,
    monthPaidCents,
    monthDiscountCents,
    monthUnpaidCents,
    priorUnpaidCents,
    priorDiscountCents,
    discounts: liveDiscountLines(row),
    dueCents: priorUnpaidCents + monthUnpaidCents,
    owes: monthUnpaidCents > 0,
    stillParked: leave === null || lastDay > month.last,
    partialMonth: month.last > today,
    customerName: text(row.customerName) || text(row.ownerName),
    customerPhone: text(row.customerPhone, 40),
    customerEmail: text(row.customerEmail, 180),
    vehicle: [row.carYear, row.carMake, row.carModel].map((v) => text(v, 80)).filter(Boolean).join(" "),
    vinNumber: text(row.vinNumber, 17).toUpperCase(),
    trackingCode: text(row.trackingCode, 40),
    forStaffId: text(row.forStaffId, 128),
    paymentMethod: text(row.paymentMethod, 40),
    paidVia: monthPaidCents > 0 ? parkingPaidVia(row) : [],
    paidBy: monthPaidCents > 0 ? parkingPaidBy(row) : [],
    recordable: text(row.paymentMethod, 40) === "direct" && (text(row.source, 40) === "business" || row.enteredByBusiness === true),
  };
}

/**
 * A car that left the lot BEFORE the month and still owes: null when the car
 * was on the lot during the month (parkingMonthStatement carries its earlier
 * days), has not left, left paid up, or was voided or cancelled. Mirrors the
 * server's carriedCarItem (docs/PARKING_CARRYOVER.md).
 */
export function carriedCarItem(row: Row, monthKey: string, now: Date = new Date()): ParkingMonthCarriedCar | null {
  if (!row || typeof row !== "object") return null;
  if (text(row.status, 40) === "cancelled" || row.voided === true) return null;
  const month = monthDays(monthKey);
  const start = dayNumber(row.parkingDate);
  const leave = dayNumber(row.parkingEndDate);
  const today = dayNumber(now);
  if (!month || start === null || leave === null || today === null) return null;
  if (leave >= month.first || leave < start) return null;
  const accrued = accruedThroughCents(row, leave, today);
  const dueCents = Math.max(0, accrued - paidCents(row, today) - discountCentsOf(row));
  if (dueCents <= 0) return null;
  return {
    id: text(row.id),
    kind: "parking",
    monthKey,
    periodFrom: dayKeyOf(start),
    periodTo: dayKeyOf(leave),
    days: leave - start + 1,
    accruedCents: accrued,
    dueCents,
    // The live discount already taken off dueCents (always fully applied
    // here, since something is still owed); bills show the amount before it
    // and then one line per discount (docs/PARKING_RATE_CHANGE.md).
    discountCents: discountCentsOf(row),
    discounts: liveDiscountLines(row),
    prior: true,
    customerName: text(row.customerName) || text(row.ownerName),
    customerPhone: text(row.customerPhone, 40),
    customerEmail: text(row.customerEmail, 180),
    vehicle: [row.carYear, row.carMake, row.carModel].map((v) => text(v, 80)).filter(Boolean).join(" "),
    vinNumber: text(row.vinNumber, 17).toUpperCase(),
    trackingCode: text(row.trackingCode, 40),
    forStaffId: text(row.forStaffId, 128),
    paymentMethod: text(row.paymentMethod, 40),
    recordable: text(row.paymentMethod, 40) === "direct" && (text(row.source, 40) === "business" || row.enteredByBusiness === true),
  };
}

/**
 * A car that left the lot before the month and still owes: it comes along on
 * the month's bill as "unpaid from before" (docs/PARKING_CARRYOVER.md).
 * Mirrors the server's carriedCarItem.
 */
export type ParkingMonthCarriedCar = {
  id: string;
  kind: "parking";
  monthKey: string;
  periodFrom: string;
  periodTo: string;
  days: number;
  accruedCents: number;
  dueCents: number;
  /** The live discount already taken off dueCents. */
  discountCents: number;
  /** The live discount entries behind discountCents, oldest first. */
  discounts: BillDiscount[];
  prior: true;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  vehicle: string;
  vinNumber: string;
  trackingCode: string;
  /** The team member whose own car this is, "" for a customer's car. */
  forStaffId: string;
  paymentMethod: string;
  /** A payment can be recorded by hand: a direct car the business entered. */
  recordable: boolean;
};

/** One car on a customer's bill: its own bill plus the name it was
 * registered under when that differs from the customer's. */
export type ParkingMonthCar = ParkingMonthBill & { registeredTo: string };
export type ParkingMonthActivityLine = ParkingMonthActivity & { registeredTo: string };
export type ParkingMonthCarriedLine = ParkingMonthCarriedCar & { registeredTo: string };

export type ParkingMonthCustomer = {
  key: string;
  monthKey: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  /** The team member whose own cars these are (key `staff:{uid}`), "" for a customer. */
  forStaffId: string;
  cars: ParkingMonthCar[];
  activities: ParkingMonthActivityLine[];
  olderActivities: ParkingMonthActivityLine[];
  /** Cars that left before the month and still owe (sorted by periodFrom). */
  olderCars: ParkingMonthCarriedLine[];
  monthCents: number;
  monthPaidCents: number;
  /** Taken off this month by an agreed discount (docs/PARKING_DISCOUNT.md). */
  monthDiscountCents: number;
  monthUnpaidCents: number;
  priorUnpaidCents: number;
  /** The earlier-month part of the live discounts (see customerDiscountView). */
  priorDiscountCents?: number;
  dueCents: number;
  owes: boolean;
  /** Billed for the month and nothing left owing (parkingMonthCustomerPaid). */
  paid: boolean;
  /** How this month's payments came in, method codes in first-seen order. */
  paidVia: string[];
  /** Who received what was paid (staff ids / "business_account"). */
  paidBy?: string[];
  partialMonth: boolean;
  /** What was owed before the linked staff's lot expenses came off
   * (docs/STAFF_EXPENSE_CREDIT.md). Equal to dueCents when nothing is netted. */
  dueBeforeExpensesCents: number;
  /** The staff expenses taken off this bill; `dueCents` is after them. */
  expenseCreditCents: number;
  /** This month's expenses of the linked staff, oldest first. */
  expenseLines: ParkingMonthExpenseLine[];
  /** The part of `expenseCreditCents` beyond this month's lines - expenses
   * of earlier months ("Expenses from earlier months"); 0 when none. The
   * lines plus this add up to "Less expenses" whenever the credit covered
   * this month's lines. */
  earlierExpenseCents: number;
  /** The staff linked to this customer (their parking bill). */
  linkedStaffIds: string[];
  /** Only on a TEAM MEMBER's card once their statement is known
   * (staff-statement.ts): the cash they hold for the business at the end of
   * the month, and what they owe the business (negative: it owes them).
   * The card, the bill and the WhatsApp statement all show these. */
  cashHeldCents?: number;
  statementOwesCents?: number;
  /** The team member this card is for, when it carries their statement. */
  statementStaffId?: string;
  /** Set on a member's OTHER bills: the name of the statement they are in. */
  includedInStatementOf?: string;
};

/** One lot expense a linked staff member paid this month, on their bill. */
export type ParkingMonthExpenseLine = {
  id: string;
  /** "yyyy-mm-dd" (UTC day of spentAt), or "" when undated. */
  date: string;
  /** Its expense line's name, then its note ("grosseries · tissu, cups");
   * "" when neither (each place then says "Expense"). */
  label: string;
  /** The expense line's name (`lotExpenseLines.label`), "" when unknown. */
  lineLabel: string;
  note: string;
  amountCents: number;
  staffId: string;
  staffName: string;
};

/** What staff expenses are netted from (docs/STAFF_EXPENSE_CREDIT.md §3). */
export type ParkingMonthStaffCredit = {
  /** lotExpenseEntries rows: `paidByStaffId, amountCents, month, voided, note, spentAt`. */
  entries: readonly Row[];
  /** staffExpenseRepayments rows: `staffId, amountCents, month, voided`. */
  repayments: readonly Row[];
  /** lotExpenseLines rows (`id, label`): each expense reads as its line's
   * name, then its note. Optional - without them it reads as its note. */
  lines?: readonly Row[] | null;
  /** businesses/{id}.staffParkingLinks. */
  links?: StaffParkingLinks | null;
  /** `{[staffId]: name}`. */
  staffNames?: Record<string, string> | null;
};

/** Who a bill goes to: the team member for their own car, else the phone, last ten digits. Mirrors the server. */
export function parkingCustomerKey(bill: { customerPhone: string; customerName: string; forStaffId?: string }): string {
  // A team member's own car is theirs whatever number is on it
  // (docs/PARKING_TEAM_CARS.md).
  const staffId = text(bill.forStaffId, 128);
  if (staffId) return `staff:${staffId}`;
  const digits = text(bill.customerPhone, 40).replace(/\D+/g, "").slice(-10);
  if (digits.length >= 7) return `phone:${digits}`;
  return `name:${text(bill.customerName).toLowerCase().replace(/\s+/g, " ")}`;
}

const normName = (v: unknown) => text(v).toLowerCase().replace(/\s+/g, " ");

/** The spelling used most often (capitals ignored), capitalised when typed so. */
export function mostUsedName(names: readonly string[]): string {
  const groups = new Map<string, string[]>();
  for (const raw of names) {
    const name = text(raw).replace(/\s+/g, " ");
    if (!name) continue;
    const key = normName(name);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(name);
  }
  const best = [...groups.entries()].sort((a, b) =>
    b[1].length - a[1].length || b[0].length - a[0].length || a[0].localeCompare(b[0]))[0];
  if (!best) return "";
  const capitalised = (n: string) => n.split(" ").filter((w) => /^[A-ZÀ-Ý]/.test(w)).length;
  return [...best[1]].sort((a, b) => capitalised(b) - capitalised(a))[0];
}

/** One bill per phone: every car with its dates, every activity with its
 * date. Mirrors the server. */
export function parkingMonthCustomers(
  bills: readonly ParkingMonthBill[],
  activities: readonly ParkingMonthActivity[] = [],
  carried: readonly ParkingMonthCarriedCar[] = [],
): ParkingMonthCustomer[] {
  const groups = new Map<string, { cars: ParkingMonthBill[]; activities: ParkingMonthActivity[]; olderCars: ParkingMonthCarriedCar[] }>();
  const group = (key: string) => {
    if (!groups.has(key)) groups.set(key, { cars: [], activities: [], olderCars: [] });
    return groups.get(key)!;
  };
  for (const b of bills) group(parkingCustomerKey(b)).cars.push(b);
  for (const a of activities) group(parkingCustomerKey(a)).activities.push(a);
  for (const c of carried) group(parkingCustomerKey(c)).olderCars.push(c);
  const customers: ParkingMonthCustomer[] = [];
  for (const [key, g] of groups) {
    const all = [...g.cars, ...g.activities, ...g.olderCars];
    const customerName = mostUsedName(all.map((x) => x.customerName));
    // Every line says whose name it was registered under, also when it is
    // the name at the top of the bill, so a line never looks unnamed.
    const reg = (name: string) => text(name).replace(/\s+/g, " ");
    const cars: ParkingMonthCar[] = [...g.cars]
      .sort((a, b) => a.periodFrom.localeCompare(b.periodFrom) || a.vehicle.localeCompare(b.vehicle))
      .map((b) => ({ ...b, registeredTo: reg(b.customerName) }));
    const acts: ParkingMonthActivityLine[] = [...g.activities]
      .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label))
      .map((a) => ({ ...a, registeredTo: reg(a.customerName) }));
    const olderCars: ParkingMonthCarriedLine[] = [...g.olderCars]
      .sort((a, b) => a.periodFrom.localeCompare(b.periodFrom) || a.vehicle.localeCompare(b.vehicle))
      .map((c) => ({ ...c, registeredTo: reg(c.customerName) }));
    const inMonth = acts.filter((a) => !a.prior);
    const older = acts.filter((a) => a.prior);
    const sumCars = (k: "monthCents" | "monthPaidCents" | "monthDiscountCents" | "monthUnpaidCents" | "priorUnpaidCents") => cars.reduce((s, b) => s + b[k], 0);
    const sumActs = (list: ParkingMonthActivityLine[], k: "feeCents" | "paidCents" | "dueCents") => list.reduce((s, a) => s + a[k], 0);
    const monthCents = sumCars("monthCents") + sumActs(inMonth, "feeCents");
    const monthPaidCents = sumCars("monthPaidCents") + sumActs(inMonth, "paidCents");
    const monthDiscountCents = sumCars("monthDiscountCents");
    const monthUnpaidCents = sumCars("monthUnpaidCents") + sumActs(inMonth, "dueCents");
    const priorUnpaidCents = sumCars("priorUnpaidCents") + sumActs(older, "dueCents") + olderCars.reduce((s, c) => s + c.dueCents, 0);
    const dueCents = monthUnpaidCents + priorUnpaidCents;
    const paidVia: string[] = [];
    const paidBy: string[] = [];
    for (const line of [...cars.filter((b) => b.monthPaidCents > 0), ...inMonth.filter((a) => a.paidCents > 0)]) {
      for (const code of line.paidVia) if (!paidVia.includes(code)) paidVia.push(code);
      for (const id of line.paidBy ?? []) if (!paidBy.includes(id)) paidBy.push(id);
    }
    customers.push({
      key,
      monthKey: (cars[0] ?? acts[0] ?? olderCars[0]).monthKey,
      customerName,
      customerPhone: all.find((x) => x.customerPhone)?.customerPhone ?? "",
      customerEmail: all.find((x) => x.customerEmail)?.customerEmail ?? "",
      // The team member whose own cars these are, "" for a customer.
      forStaffId: key.startsWith("staff:") ? key.slice(6) : "",
      cars,
      activities: inMonth,
      olderActivities: older,
      olderCars,
      monthCents,
      monthPaidCents,
      monthDiscountCents,
      monthUnpaidCents,
      priorUnpaidCents,
      priorDiscountCents: cars.reduce((sum, b) => sum + b.priorDiscountCents, 0) + olderCars.reduce((sum, b) => sum + b.discountCents, 0),
      dueCents,
      owes: dueCents > 0,
      paid: parkingMonthCustomerPaid({ monthCents, dueCents }),
      paidVia,
      paidBy,
      partialMonth: cars.some((b) => b.partialMonth),
      dueBeforeExpensesCents: dueCents,
      expenseCreditCents: 0,
      expenseLines: [],
      earlierExpenseCents: 0,
      linkedStaffIds: [],
    });
  }
  return customers.sort((a, b) => b.dueCents - a.dueCents || a.customerName.localeCompare(b.customerName));
}

export type ParkingMonthSummary = {
  monthKey: string;
  carsOnLot: number;
  carsOwing: number;
  activitiesInMonth: number;
  customers: ParkingMonthCustomer[];
  customersOwing: ParkingMonthCustomer[];
  /** Billed for the month and fully paid, nothing carried in either. */
  customersPaid: ParkingMonthCustomer[];
  billedCents: number;
  collectedCents: number;
  /** Taken off by agreed discounts, never collected (docs/PARKING_DISCOUNT.md). */
  discountCents: number;
  owedCents: number;
  olderOwedCents: number;
  dueCents: number;
  owing: ParkingMonthBill[];
  bills: ParkingMonthBill[];
  /** Cars that left before the month still owing (docs/PARKING_CARRYOVER.md). */
  carried: ParkingMonthCarriedCar[];
  /** Staff expenses taken off the bills (sum of customers' expenseCreditCents). */
  expenseCreditCents: number;
  /** Staff the business still owes for lot expenses, most owed first. */
  businessOwes: BusinessOwesLine[];
  businessOwesCents: number;
};

/** One ledger activity on a month's bill. Mirrors the server. */
export type ParkingMonthActivity = {
  id: string;
  kind: "activity";
  monthKey: string;
  date: string;
  label: string;
  feeCents: number;
  paidCents: number;
  dueCents: number;
  prior: boolean;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  vehicle: string;
  vinNumber: string;
  trackingCode: string;
  /** The team member whose own job this is, "" for a customer. */
  forStaffId?: string;
  /** How what was paid came in (method codes); empty when nothing was. */
  paidVia: string[];
  /** Who received what was paid (staff ids / "business_account"). */
  paidBy?: string[];
};

/** An activity dated in the month is that month's; an older one still unpaid
 * comes along as "unpaid from before"; voided and free ones never appear. */
export function activityMonthItem(row: Row, monthKey: string): ParkingMonthActivity | null {
  if (row.voided === true) return null;
  const feeCents = Math.max(0, Math.round(Number(row.feeCents) || 0));
  if (feeCents <= 0) return null;
  const month = monthDays(monthKey);
  const day = dayNumber(row.activityDate) ?? dayNumber(row.createdAt);
  if (!month || day === null || day > month.last) return null;
  const paidCents = Math.min(feeCents, lotActivityPaidCents(row));
  const dueCents = Math.max(0, feeCents - paidCents);
  const prior = day < month.first;
  if (prior && dueCents <= 0) return null;
  const label = text(row.customLabel) || text(row.activityTypeLabel) || "Activity";
  return {
    id: text(row.id),
    kind: "activity",
    monthKey,
    date: dayKeyOf(day),
    label: label.charAt(0).toUpperCase() + label.slice(1),
    feeCents,
    paidCents,
    dueCents,
    prior,
    customerName: text(row.customerName),
    customerPhone: text(row.customerPhone, 40),
    customerEmail: text(row.customerEmail, 180),
    vehicle: [row.carYear, row.carMake, row.carModel].map((v) => text(v, 80)).filter(Boolean).join(" "),
    vinNumber: text(row.vinNumber, 17).toUpperCase(),
    trackingCode: text(row.trackingCode, 40),
    // A team member's own job joins their bill (PARKING_TEAM_CARS.md).
    forStaffId: text(row.forStaffId, 128),
    paidVia: paidCents > 0 ? activityPaidVia(row) : [],
    paidBy: paidCents > 0 ? activityPaidBy(row) : [],
  };
}

export function parkingMonthSummary(
  rows: readonly Row[],
  monthKey: string,
  now: Date = new Date(),
  activityRows: readonly Row[] = [],
  staffCredit?: ParkingMonthStaffCredit | null,
): ParkingMonthSummary {
  const bills = rows
    .map((row) => parkingMonthStatement(row, monthKey, now))
    .filter((b): b is ParkingMonthBill => b !== null);
  const activities = activityRows
    .map((row) => activityMonthItem(row, monthKey))
    .filter((a): a is ParkingMonthActivity => a !== null);
  const carried = rows
    .map((row) => carriedCarItem(row, monthKey, now))
    .filter((c): c is ParkingMonthCarriedCar => c !== null);
  const owing = bills
    .filter((b) => b.owes)
    .sort((a, b) => b.dueCents - a.dueCents || a.customerName.localeCompare(b.customerName));
  const inMonth = activities.filter((a) => !a.prior);
  const sumBills = (k: "monthCents" | "monthPaidCents" | "monthDiscountCents" | "monthUnpaidCents") => bills.reduce((s, b) => s + b[k], 0);
  const sumActs = (k: "feeCents" | "paidCents" | "dueCents") => inMonth.reduce((s, a) => s + a[k], 0);
  const net = withStaffExpenseCredit(parkingMonthCustomers(bills, activities, carried), monthKey, staffCredit);
  const customers = net.customers;
  const customersOwing = customers.filter((c) => c.owes);
  return {
    monthKey,
    carsOnLot: bills.length,
    carsOwing: owing.length,
    activitiesInMonth: inMonth.length,
    customers,
    customersOwing,
    customersPaid: customers.filter((c) => c.paid),
    billedCents: sumBills("monthCents") + sumActs("feeCents"),
    collectedCents: sumBills("monthPaidCents") + sumActs("paidCents"),
    discountCents: sumBills("monthDiscountCents"),
    owedCents: sumBills("monthUnpaidCents") + sumActs("dueCents"),
    // "from before" never reads bigger than what is still owed once a
    // staff member's expenses came off (identical when nothing is netted).
    olderOwedCents: customersOwing.reduce((s, c) => s + Math.min(c.priorUnpaidCents, c.dueCents), 0),
    dueCents: customersOwing.reduce((s, c) => s + c.dueCents, 0),
    owing,
    bills,
    carried,
    expenseCreditCents: net.expenseCreditCents,
    businessOwes: net.businessOwes,
    businessOwesCents: net.businessOwesCents,
  };
}

/**
 * The expense entries every netting reads: the real ones with their dates,
 * plus a monthly line's standing payer counted like a purchase logged for
 * each month (EXPENSE_PAID_BY.md §3), so "Rent" reads on the bill. A team
 * member's statement reads the same entries (staff-statement.ts).
 */
export function staffCreditEntries(credit: ParkingMonthStaffCredit, monthKey: string): Row[] {
  return withStandingPayers(
    (credit.entries ?? []).map((e) => ({ ...e, spentAtMs: toDate(e.spentAt)?.getTime() ?? 0 })),
    credit.lines ?? [],
    monthKey,
  );
}

/**
 * The month's customers with their linked staff's lot expenses taken off
 * (docs/STAFF_EXPENSE_CREDIT.md §3), and what the business still owes its
 * staff. Without `credit` the customers come back exactly as they were.
 * `owes`/`paid` follow the netted `dueCents`.
 */
export function withStaffExpenseCredit(
  customers: ParkingMonthCustomer[],
  monthKey: string,
  credit?: ParkingMonthStaffCredit | null,
): { customers: ParkingMonthCustomer[]; businessOwes: BusinessOwesLine[]; businessOwesCents: number; expenseCreditCents: number } {
  if (!credit) return { customers, businessOwes: [], businessOwesCents: 0, expenseCreditCents: 0 };
  const names = credit.staffNames ?? {};
  const entries = staffCreditEntries(credit, monthKey);
  const net = netStaffExpenses(customers, {
    entries,
    repayments: credit.repayments ?? [],
    links: credit.links ?? {},
    monthKey,
    staffNames: names,
  });
  const lineLabels = expenseLineLabels(credit.lines ?? []);
  const netted = net.customers.map((c) => {
    const expenseLines = monthExpenseLines(entries, monthKey, c.linkedStaffIds, lineLabels).map((l) => {
      const day = l.spentAtMs > 0 ? dayNumber(new Date(l.spentAtMs)) : null;
      return {
        id: l.id,
        date: day === null ? "" : dayKeyOf(day),
        label: l.label,
        lineLabel: l.lineLabel,
        note: l.note,
        amountCents: l.amountCents,
        staffId: l.staffId,
        staffName: text(names[l.staffId], 120),
      };
    });
    return {
      ...c,
      expenseLines,
      earlierExpenseCents: earlierExpenseCents(c.expenseCreditCents, expenseLines),
      owes: c.dueCents > 0,
      paid: parkingMonthCustomerPaid(c),
    };
  }).sort((a, b) => b.dueCents - a.dueCents || a.customerName.localeCompare(b.customerName));
  return {
    customers: netted,
    businessOwes: net.businessOwes,
    businessOwesCents: net.businessOwesCents,
    expenseCreditCents: net.expenseCreditCents,
  };
}

/**
 * [start, end) of a "yyyy-mm" month in UTC milliseconds, or null. Mirrors
 * `monthBoundsMs` in my_flutter_app/functions/parking_month_statement.js.
 */
export function parkingMonthBoundsMs(monthKey: string): { startMs: number; endMs: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ""));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { startMs: Date.UTC(year, month - 1, 1), endMs: Date.UTC(year, month, 1) };
}

/**
 * The narrow reads a month's bills need - the same five the month-end notice
 * makes on the server (notifyParkingMonthEndFor), never the lot's history:
 *  - stays that end on or after the month starts (`occupancyEndMs`; the
 *    statement drops the ones that start after it);
 *  - cars not yet paid (`paymentStatus` not paid/succeeded), merged by id
 *    with the first: a car that left in an earlier month still owing comes
 *    along as "unpaid from before" (docs/PARKING_CARRYOVER.md);
 *  - activities dated in the month;
 *  - older activities not yet settled (they come along as "unpaid from
 *    before"; a settled one never appears);
 *  - the rare undated activities the statement dates by createdAt.
 * Each is complete (no cap): the month bounds it. Pure, so the replay test
 * can prove the narrow reads give the whole-history summary.
 */
export function parkingMonthQueryPlan(monthKey: string): {
  cars: { where: [string, ">=", number][] };
  unpaidCars: { where: [string, "not-in", string[]][] };
  inMonth: { where: [string, ">=" | "<", Date][]; orderBy: "activityDate"; direction: "desc" };
  unsettled: { where: [string, "!=", string][] };
  undated: { where: [string, "==", null][] };
} | null {
  const bounds = parkingMonthBoundsMs(monthKey);
  if (!bounds) return null;
  return {
    cars: { where: [["occupancyEndMs", ">=", bounds.startMs]] },
    unpaidCars: { where: [["paymentStatus", "not-in", ["paid", "succeeded"]]] },
    inMonth: {
      where: [["activityDate", ">=", new Date(bounds.startMs)], ["activityDate", "<", new Date(bounds.endMs)]],
      orderBy: "activityDate",
      direction: "desc",
    },
    unsettled: { where: [["paymentStatus", "!=", "succeeded"]] },
    undated: { where: [["activityDate", "==", null]] },
  };
}

/**
 * How a bill shows discounts (docs/PARKING_RATE_CHANGE.md): "Unpaid from
 * before" counts what a discount covered of earlier months, then each live
 * discount is its own line with its reason; the due never changes. A car
 * with no discount list (old data) keeps the single "Discount" amount.
 */
export function customerDiscountView(c: Pick<ParkingMonthCustomer, "cars" | "priorUnpaidCents"> & { olderCars?: readonly { discountCents: number; discounts: BillDiscount[] }[] }): {
  priorShownCents: number;
  lines: BillDiscount[];
  totalCents: number;
} {
  const older = c.olderCars ?? [];
  const lines = [...c.cars.flatMap((b) => billDiscountLines(b)), ...older.flatMap((b) => carriedDiscountLines(b))];
  return {
    priorShownCents: c.priorUnpaidCents + c.cars.reduce((sum, b) => sum + b.priorDiscountCents, 0) + older.reduce((sum, b) => sum + (b.discountCents || 0), 0),
    lines,
    totalCents: lines.reduce((sum, d) => sum + d.amountCents, 0),
  };
}

/** "Sep 22 to Oct 31: 40 days × $12.00 — $480.00" - one per rate the month ran at. */
export function rateLineText(l: RateSegment): string {
  return `${dayLabel(l.fromDayKey)} to ${dayLabel(l.toDayKey)}: ${l.days} day${l.days === 1 ? "" : "s"} × ${moneyText(l.rateCents)} — ${moneyText(l.cents)}`;
}

export function moneyText(cents: number): string {
  const n = Math.round(Number(cents) || 0);
  const whole = Math.trunc(Math.abs(n) / 100);
  const part = String(Math.abs(n) % 100).padStart(2, "0");
  return `${n < 0 ? "-" : ""}$${whole.toLocaleString("en-US")}.${part}`;
}

/** One customer's bill as WhatsApp text. Mirrors the server's byte for byte. */
export function parkingMonthCustomerText(c: ParkingMonthCustomer, businessName: string): string {
  const month = MONTH_NAMES_EN[Number(c.monthKey.slice(5, 7)) - 1] ?? "the month";
  const lines = [
    `${text(businessName) || "Parking"} — ${c.statementOwesCents !== undefined ? "Statement" : "Monthly bill"}, ${monthLabel(c.monthKey)}`,
    `For: ${[c.customerName || "—", c.customerPhone].filter(Boolean).join(" · ")}`,
  ];
  const named = (x: { registeredTo: string }) => (x.registeredTo ? ` (registered to ${x.registeredTo})` : "");
  if (c.cars.length) lines.push("", "Parking");
  for (const b of c.cars) {
    lines.push([b.vehicle || "Car", b.vinNumber ? `VIN ${b.vinNumber}` : ""].filter(Boolean).join(" · ") + named(b));
    for (const l of b.rateLines) lines.push(`  ${rateLineText(l)}`);
    const before = b.priorUnpaidCents + b.priorDiscountCents;
    if (before > 0) lines.push(`  Unpaid from before — ${moneyText(before)}`);
    if (b.monthPaidCents > 0) lines.push(`  Paid — -${moneyText(b.monthPaidCents)}`);
    for (const d of billDiscountLines(b)) lines.push(`  Discount${d.reason ? ` — ${d.reason}` : ""} — -${moneyText(d.amountCents)}`);
  }
  if (c.activities.length) lines.push("", "Activities");
  for (const a of c.activities) {
    lines.push(`${dayLabel(a.date)} · ${a.label}${a.vehicle ? ` · ${a.vehicle}` : ""}${named(a)} — ${moneyText(a.feeCents)}`);
    if (a.paidCents > 0) lines.push(`  Paid — -${moneyText(a.paidCents)}`);
  }
  if (c.olderCars.length || c.olderActivities.length) {
    lines.push("", "Unpaid from before");
    for (const b of c.olderCars) {
      lines.push(`${dayLabel(b.periodFrom)} to ${dayLabel(b.periodTo)} · Parking · ${b.vehicle || "Car"}${named(b)} — ${moneyText(b.dueCents + (b.discountCents || 0))}`);
      for (const d of carriedDiscountLines(b)) lines.push(`  Discount${d.reason ? ` — ${d.reason}` : ""} — -${moneyText(d.amountCents)}`);
    }
    for (const a of c.olderActivities) {
      lines.push(`${dayLabel(a.date)} · ${a.label}${a.vehicle ? ` · ${a.vehicle}` : ""}${named(a)} — ${moneyText(a.dueCents)}`);
    }
  }
  // A linked staff member's lot expenses (docs/STAFF_EXPENSE_CREDIT.md):
  // this month's, then the earlier months' part of the credit, then what
  // came off the bill in all.
  const credited = (c.expenseCreditCents || 0) > 0;
  const earlier = credited ? c.earlierExpenseCents || 0 : 0;
  if (credited && ((c.expenseLines || []).length || earlier > 0)) {
    lines.push("", "Expenses you paid for the lot");
    for (const l of c.expenseLines || []) {
      lines.push(`${[l.date ? dayLabel(l.date) : "", l.label || "Expense"].filter(Boolean).join(" · ")} — -${moneyText(l.amountCents)}`);
    }
    if (earlier > 0) lines.push(`Expenses from earlier months — -${moneyText(earlier)}`);
  }
  lines.push("", `Total for ${month} — ${moneyText(c.monthCents)}`);
  const view = customerDiscountView(c);
  if (view.priorShownCents > 0) lines.push(`Unpaid from before — ${moneyText(view.priorShownCents)}`);
  if (c.monthPaidCents > 0) lines.push(`Paid — -${moneyText(c.monthPaidCents)}`);
  if (view.totalCents > 0) lines.push(`Discount — -${moneyText(view.totalCents)}`);
  if (credited) lines.push(`Less expenses — -${moneyText(c.expenseCreditCents)}`);
  // A team member's statement (staff-statement.ts): the cash they hold for
  // the business, then what they owe it - or what it owes them.
  const owes = c.statementOwesCents;
  if (owes !== undefined) {
    const cash = c.cashHeldCents || 0;
    if (cash !== 0) lines.push(`Cash you hold for the business — ${cash > 0 ? "+" : "-"}${moneyText(Math.abs(cash))}`);
    lines.push(owes > 0 ? `YOU OWE THE BUSINESS: ${moneyText(owes)}` : owes < 0 ? `THE BUSINESS OWES YOU: ${moneyText(-owes)}` : "SETTLED");
    return lines.join("\n");
  }
  lines.push(c.dueCents > 0 ? `BALANCE DUE: ${moneyText(c.dueCents)}` : "PAID IN FULL");
  return lines.join("\n");
}

/** The WhatsApp text. Mirrors the server's byte for byte. */
export function parkingMonthBillText(bill: ParkingMonthBill, businessName: string): string {
  const lines = [
    `${text(businessName) || "Parking"} — Parking bill, ${monthLabel(bill.monthKey)}`,
    `For: ${bill.customerName || "—"}`,
  ];
  const car = [bill.vehicle, bill.vinNumber ? `VIN ${bill.vinNumber}` : ""].filter(Boolean).join(" · ");
  if (car) lines.push(car);
  lines.push("");
  for (const l of bill.rateLines) lines.push(rateLineText(l));
  const before = bill.priorUnpaidCents + bill.priorDiscountCents;
  if (before > 0) lines.push(`Unpaid from before — ${moneyText(before)}`);
  if (bill.monthPaidCents > 0) lines.push(`Paid — -${moneyText(bill.monthPaidCents)}`);
  for (const d of billDiscountLines(bill)) lines.push(`Discount${d.reason ? ` — ${d.reason}` : ""} — -${moneyText(d.amountCents)}`);
  lines.push(bill.dueCents > 0 ? `BALANCE DUE: ${moneyText(bill.dueCents)}` : "PAID IN FULL");
  return lines.join("\n");
}

export type MonthBillPaymentItem = { kind: "car" | "activity"; id: string; label: string; amountCents: number };

/** "Mark all paid": what to record against each line, through the payment
 * each line already takes. Payment-link cars are Stripe's. A linked staff
 * member's expense credit covers the first items (itemsAfterCredit): only
 * the rest is recorded. Mirrors the server. */
export function monthBillPaymentPlan(c: ParkingMonthCustomer): {
  items: MonthBillPaymentItem[];
  skipped: (MonthBillPaymentItem & { reason: "payment_link" | "online" })[];
  totalCents: number;
} {
  const items: MonthBillPaymentItem[] = [];
  const skipped: (MonthBillPaymentItem & { reason: "payment_link" | "online" })[] = [];
  // A car that left before the month still owing pays off the same way; it
  // comes first, it is the oldest money (docs/PARKING_CARRYOVER.md).
  for (const b of [...c.olderCars, ...c.cars]) {
    if (b.dueCents <= 0) continue;
    const entry: MonthBillPaymentItem = { kind: "car", id: b.id, label: b.vehicle || "Car", amountCents: b.dueCents };
    if (!b.recordable) skipped.push({ ...entry, reason: b.paymentMethod === "payment_link" ? "payment_link" : "online" });
    else items.push(entry);
  }
  for (const a of [...c.activities, ...c.olderActivities]) {
    if (a.dueCents <= 0) continue;
    items.push({ kind: "activity", id: a.id, label: `${a.label}${a.vehicle ? ` · ${a.vehicle}` : ""} (${dayLabel(a.date)})`, amountCents: a.dueCents });
  }
  const toPay = itemsAfterCredit(items, c.expenseCreditCents || 0);
  return { items: toPay, skipped, totalCents: toPay.reduce((s, x) => s + x.amountCents, 0) };
}

