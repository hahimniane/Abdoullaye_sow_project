"use strict";

// Shipping a container (docs/CONTAINER_SHIP_DAY.md): the day it really
// sailed, and the mattresses packed around the cars. Pure: no Firestore, no
// clock - the caller passes today's day key.
//
// Mirrored in admin_web/src/lib/container-ship.ts and
// my_flutter_app/lib/services/container_ship.dart; the three read the shared
// cases in test/fixtures/container-ship-cases.json.

/** Mattresses are the business's own packing: a count per size. */
const MATTRESS_SIZES = Object.freeze(["king", "queen"]);
/** More than this in one box is a typing mistake. */
const MAX_MATTRESSES = 999;
/** How far back a sailing day may be put (a box entered late). */
const MAX_DAYS_BACK = 366;
/** The time of day a sailing day picked by hand is stored at (16:00 UTC is
 * the same calendar day all across the Americas and West Africa). */
const PICKED_DAY_UTC_HOUR = 16;

/** The refusals, in English (each client words them in its own language). */
const SHIP_MESSAGES = Object.freeze({
  ship_day_invalid: "Pick the day it was shipped.",
  ship_day_future: "The shipped date cannot be after today.",
  ship_day_too_early: "The shipped date cannot be more than a year ago.",
  ship_day_not_shipped:
    "Mark it shipped first; the shipped date can be changed after that.",
  mattress_count_invalid:
    "Enter the king and queen mattresses as whole numbers from 0 to 999.",
});

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {*} value A day key as typed.
 * @return {number|null} Its UTC day number, or null when it is not a real
 *   calendar day.
 */
function dayNumberOf(value) {
  const match = DAY_KEY.exec(String(value ?? "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const ms = Date.UTC(year, month, day);
  const date = new Date(ms);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month ||
    date.getUTCDate() !== day) {
    return null;
  }
  return Math.floor(ms / DAY_MS);
}

/**
 * A whole count, 0 when blank, refused when it is not one.
 *
 * @param {*} value As sent.
 * @return {number|null} 0..MAX_MATTRESSES, or null when invalid.
 */
function mattressCount(value) {
  if (value === undefined || value === null || value === "") return 0;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > MAX_MATTRESSES) return null;
  return n;
}

/**
 * The mattresses as stored: {king, queen}, every size present.
 *
 * @param {*} raw The stored or sent mattresses.
 * @return {{king: number, queen: number}} Invalid counts become 0.
 */
function normalizeMattresses(raw) {
  const m = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const size of MATTRESS_SIZES) out[size] = mattressCount(m[size]) ?? 0;
  return out;
}

/**
 * @param {*} raw Stored mattresses.
 * @return {number} How many mattresses in all.
 */
function mattressTotal(raw) {
  const m = normalizeMattresses(raw);
  return MATTRESS_SIZES.reduce((sum, size) => sum + m[size], 0);
}

/**
 * What a "mark shipped" or "correct the sailing" request carries.
 *
 * - `shippedOn` blank: today (apps from before this send nothing).
 * - A day after today, or more than a year back, or not a real day: refused.
 * - Mattresses: whole numbers 0..999 per size; a flight carries none.
 *
 * @param {object} raw {shippedOn, mattresses} as sent.
 * @param {object} ctx {todayKey, air}.
 * @return {object} {ok: true, dayKey, isToday, mattresses} |
 *   {ok: false, reason}.
 */
function shipRequest(raw, ctx) {
  const r = raw && typeof raw === "object" ? raw : {};
  const today = dayNumberOf(ctx.todayKey);
  if (today === null) return {ok: false, reason: "ship_day_invalid"};
  const asked = String(r.shippedOn ?? "").trim();
  const day = asked ? dayNumberOf(asked) : today;
  if (day === null) return {ok: false, reason: "ship_day_invalid"};
  if (day > today) return {ok: false, reason: "ship_day_future"};
  if (today - day > MAX_DAYS_BACK) {
    return {ok: false, reason: "ship_day_too_early"};
  }
  const sent = r.mattresses && typeof r.mattresses === "object" ?
    r.mattresses : {};
  const mattresses = {};
  for (const size of MATTRESS_SIZES) {
    const n = ctx.air ? 0 : mattressCount(sent[size]);
    if (n === null) return {ok: false, reason: "mattress_count_invalid"};
    mattresses[size] = n;
  }
  const dayKey = new Date(day * DAY_MS).toISOString().slice(0, 10);
  return {ok: true, dayKey, isToday: day === today, mattresses};
}

/**
 * The moment stored for a sailing day picked by hand.
 *
 * @param {string} dayKey A valid day key.
 * @return {Date} 16:00 UTC that day.
 */
function pickedDayMoment(dayKey) {
  const day = dayNumberOf(dayKey);
  return new Date(day * DAY_MS + PICKED_DAY_UTC_HOUR * 60 * 60 * 1000);
}

/**
 * The order a container's list is shown and printed in: cars first, then
 * everything else, each keeping the order it came in.
 *
 * @param {Array<object>} lines Container lines.
 * @return {Array<object>} A new array.
 */
function shipListOrder(lines) {
  const rows = Array.isArray(lines) ? lines : [];
  const isCar = (line) => String(line?.kind ?? "").trim() === "car";
  return [...rows.filter(isCar), ...rows.filter((line) => !isCar(line))];
}

module.exports = {
  MATTRESS_SIZES,
  MAX_DAYS_BACK,
  MAX_MATTRESSES,
  SHIP_MESSAGES,
  dayNumberOf,
  mattressCount,
  mattressTotal,
  normalizeMattresses,
  pickedDayMoment,
  shipListOrder,
  shipRequest,
};
