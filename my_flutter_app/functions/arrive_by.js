"use strict";

// "When do you need it?" + "Arrives in about" (docs/ARRIVE_BY.md): the pure
// rules. The customer's optional `neededBy`, the company's `transit` range and
// `canMeet` answer, the math that suggests the answer, the holiday table and
// the arrival range shown to the customer. Nothing here reads Firestore.
// Never show or say the day a container leaves: only arrival estimates.

const ZONE = "America/New_York";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AHEAD_DAYS = 365;
const MAX_TRANSIT_DAYS = 120;
const REASONS = ["date", "new_year", "korite", "tabaski"];
const CAN_MEET = ["yes", "maybe", "no"];
const SEA_SHORT_DAYS = 42;
const AIR_SHORT_DAYS = 5;

// One table for the holidays (marked "about" on screen: the moon decides).
const HOLIDAYS = {
  korite: ["2027-03-09", "2028-02-26"],
  tabaski: ["2027-05-16", "2028-05-05"],
};

// The drop-down choices of the price form, in days (sea weeks are x7).
const TRANSIT_CHOICES = {
  air: [[3, 5], [5, 7], [7, 10], [10, 14], [14, 21]],
  sea: [[21, 28], [28, 42], [42, 56], [56, 70], [70, 84]],
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @param {number} ms A time.
 * @return {string} The date in New York, "YYYY-MM-DD".
 */
function todayKey(ms) {
  return new Intl.DateTimeFormat("en-CA", {timeZone: ZONE, year: "numeric",
    month: "2-digit", day: "2-digit"}).format(new Date(ms));
}

/**
 * @param {*} key A value.
 * @return {boolean} Whether it is a real calendar date "YYYY-MM-DD".
 */
function keyValid(key) {
  if (typeof key !== "string" || !DATE_KEY.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d;
}

/**
 * @param {string} key A date key.
 * @param {number} days Days to add (may be negative).
 * @return {string} The date key.
 */
function addDays(key, days) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS)
      .toISOString().slice(0, 10);
}

/**
 * @param {string} from A date key.
 * @param {string} to A date key.
 * @return {number} Whole days from `from` to `to` (negative when earlier).
 */
function daysBetween(from, to) {
  const at = (key) => {
    const [y, m, d] = key.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((at(to) - at(from)) / DAY_MS);
}

/**
 * The customer's optional "needed by". Anything wrong is dropped (never
 * fails the request; old apps never send it).
 *
 * @param {*} raw {date, reason?}.
 * @param {number} nowMs Now.
 * @return {?{date: string, reason: string}} Clean value or null.
 */
function cleanNeededBy(raw, nowMs) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const date = typeof raw.date === "string" ? raw.date.trim() : "";
  if (!keyValid(date)) return null;
  const today = todayKey(nowMs);
  const away = daysBetween(today, date);
  if (away < 0 || away > MAX_AHEAD_DAYS) return null;
  const given = typeof raw.reason === "string" ? raw.reason.trim() : "";
  const reason = given === "" ? "date" : given;
  if (!REASONS.includes(reason)) return null;
  return {date, reason};
}

/**
 * The quick chips under "By a date": a past holiday is never offered.
 *
 * @param {number} nowMs Now.
 * @return {Array<{reason: string, date: string}>} In date order.
 */
function holidayChips(nowMs) {
  const today = todayKey(nowMs);
  const year = Number(today.slice(0, 4));
  let newYear = `${year}-12-31`;
  if (newYear < today) newYear = `${year + 1}-12-31`;
  const chips = [{reason: "new_year", date: newYear}];
  for (const reason of ["korite", "tabaski"]) {
    const date = HOLIDAYS[reason].find((key) => key >= today &&
      daysBetween(today, key) <= MAX_AHEAD_DAYS);
    if (date) chips.push({reason, date});
  }
  return chips.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The "too soon" warning (shown, never blocks).
 *
 * @param {{mode: string, date: string, nowMs: number}} args The mode, the
 *   needed date and now.
 * @return {?string} "sea_short", "air_short" or null.
 */
function tooSoon({mode, date, nowMs}) {
  if (!keyValid(date)) return null;
  const away = daysBetween(todayKey(nowMs), date);
  if (mode === "air") return away < AIR_SHORT_DAYS ? "air_short" : null;
  return away < SEA_SHORT_DAYS ? "sea_short" : null;
}

/**
 * The company's "Arrives in about" range.
 *
 * @param {*} raw {minDays, maxDays}.
 * @return {{transit: ?{minDays: number, maxDays: number}, ok: boolean}} `ok`
 *   false when something was given and it is wrong; nothing given is ok.
 */
function cleanTransit(raw) {
  if (raw === undefined || raw === null) return {transit: null, ok: true};
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return {transit: null, ok: false};
  }
  const {minDays, maxDays} = raw;
  const whole = (n) => Number.isInteger(n);
  if (!whole(minDays) || !whole(maxDays) || minDays < 1 ||
      maxDays < minDays || maxDays > MAX_TRANSIT_DAYS) {
    return {transit: null, ok: false};
  }
  return {transit: {minDays, maxDays}, ok: true};
}

/**
 * @param {*} raw A "can it arrive by" answer.
 * @return {{canMeet: ?string, ok: boolean}} Nothing given is ok.
 */
function cleanCanMeet(raw) {
  if (raw === undefined || raw === null || raw === "") {
    return {canMeet: null, ok: true};
  }
  if (typeof raw !== "string" || !CAN_MEET.includes(raw)) {
    return {canMeet: null, ok: false};
  }
  return {canMeet: raw, ok: true};
}

/**
 * The answer the price form preselects.
 *
 * @param {{startKey: string, transit: object, neededKey: string}} args The
 *   start (planned drop-off day, else today), the range and the needed day.
 * @return {?string} "yes", "maybe", "no", or null without both inputs.
 */
function canMeetFor({startKey, transit, neededKey}) {
  if (!keyValid(startKey) || !keyValid(neededKey) || !transit) return null;
  const left = daysBetween(startKey, neededKey);
  if (transit.maxDays <= left) return "yes";
  if (transit.minDays <= left) return "maybe";
  return "no";
}

/**
 * The dates the customer is shown: the start plus the range.
 *
 * @param {string} startKey Planned drop-off day, else today.
 * @param {?object} transit {minDays, maxDays}.
 * @return {?{from: string, to: string}} Date keys, or null without a range.
 */
function arrivalRange(startKey, transit) {
  if (!transit || !keyValid(startKey)) return null;
  return {from: addDays(startKey, transit.minDays),
    to: addDays(startKey, transit.maxDays)};
}

/**
 * The start of the count: the planned drop-off day when known, else today.
 *
 * @param {object} request A stored request.
 * @param {number} nowMs Now.
 * @return {string} A date key.
 */
function startKeyOf(request, nowMs) {
  const planned = String(request?.plannedDate || "");
  const today = todayKey(nowMs);
  return keyValid(planned) && planned >= today ? planned : today;
}

/**
 * "12/28" or "12/28/2027" (month first; the year only when it differs from
 * this year).
 *
 * @param {string} key A date key.
 * @param {string} today Today's date key.
 * @return {string} US text.
 */
function shortDate(key, today) {
  const [y, m, d] = key.split("-");
  return y === today.slice(0, 4) ? `${m}/${d}` : `${m}/${d}/${y}`;
}

/**
 * @param {?{from: string, to: string}} range From arrivalRange.
 * @param {number} nowMs Now.
 * @return {string} "12/28 - 01/02", or "" without a range.
 */
function arrivalText(range, nowMs) {
  if (!range) return "";
  const today = todayKey(nowMs);
  return `${shortDate(range.from, today)} - ${shortDate(range.to, today)}`;
}

/**
 * The company's strong line: how many days are left.
 *
 * @param {?object} neededBy The stored value.
 * @param {number} nowMs Now.
 * @return {?{days: number, state: string}} state: "late", "today", "day"
 *   (1 day) or "days".
 */
function neededState(neededBy, nowMs) {
  if (!neededBy || !keyValid(neededBy.date)) return null;
  const days = daysBetween(todayKey(nowMs), neededBy.date);
  const state = days < 0 ? "late" : days === 0 ? "today" :
    days === 1 ? "day" : "days";
  return {days, state};
}

/**
 * What a new-request push adds when the customer gave a date.
 *
 * @param {?object} neededBy The stored value.
 * @param {string} language "fr" or anything else (English).
 * @return {string} " · needs it by 12/31", or "".
 */
function pushSuffix(neededBy, language) {
  if (!neededBy || !keyValid(neededBy.date)) return "";
  const [, m, d] = neededBy.date.split("-");
  return language === "fr" ? ` · en besoin avant le ${m}/${d}` :
    ` · needs it by ${m}/${d}`;
}

/**
 * @param {string} countryId The destination country (ISO2, e.g. "GN").
 * @param {string} mode "air" or "sea".
 * @return {string} The key inside `transitDefaults`.
 */
function defaultKey(countryId, mode) {
  return `${String(countryId || "").trim().toUpperCase()}_${
    mode === "air" ? "air" : "sea"}`;
}

/**
 * The Firestore patch that saves a sent range as the business's default.
 *
 * @param {string} countryId The destination country.
 * @param {string} mode "air" or "sea".
 * @param {object} transit {minDays, maxDays}.
 * @return {?object} A dotted-path patch, or null when there is no country.
 */
function defaultPatch(countryId, mode, transit) {
  if (!transit || !String(countryId || "").trim()) return null;
  return {[`transitDefaults.${defaultKey(countryId, mode)}`]: {
    minDays: transit.minDays, maxDays: transit.maxDays}};
}

/**
 * The saved default of a business for a country and mode.
 *
 * @param {object} business The business document.
 * @param {string} countryId The destination country.
 * @param {string} mode "air" or "sea".
 * @return {?{minDays: number, maxDays: number}} The saved range, or null.
 */
function defaultOf(business, countryId, mode) {
  const saved = business?.transitDefaults?.[defaultKey(countryId, mode)];
  const {transit} = cleanTransit(saved ? {minDays: saved.minDays,
    maxDays: saved.maxDays} : null);
  return transit;
}

/**
 * What the customer's page carries for one price.
 *
 * @param {object} request A stored request (neededBy, plannedDate).
 * @param {?object} estimate Its last estimate (transit, canMeet).
 * @param {number} nowMs Now.
 * @return {{transit: ?object, canMeet: ?string, arrival: ?object}} Fields
 *   for the offer: `arrival` {from, to, text} (date keys) or null.
 */
function offerFields(request, estimate, nowMs) {
  const {transit} = cleanTransit(estimate?.transit);
  if (!transit) return {transit: null, canMeet: null, arrival: null};
  const range = arrivalRange(startKeyOf(request, nowMs), transit);
  const {canMeet} = cleanCanMeet(estimate?.canMeet);
  return {
    transit,
    canMeet: request?.neededBy ? canMeet : null,
    arrival: range ? {...range, text: arrivalText(range, nowMs)} : null,
  };
}

module.exports = {
  ZONE,
  MAX_AHEAD_DAYS,
  MAX_TRANSIT_DAYS,
  REASONS,
  CAN_MEET,
  HOLIDAYS,
  TRANSIT_CHOICES,
  SEA_SHORT_DAYS,
  AIR_SHORT_DAYS,
  todayKey,
  keyValid,
  addDays,
  daysBetween,
  cleanNeededBy,
  holidayChips,
  tooSoon,
  cleanTransit,
  cleanCanMeet,
  canMeetFor,
  arrivalRange,
  startKeyOf,
  shortDate,
  arrivalText,
  neededState,
  pushSuffix,
  defaultKey,
  defaultPatch,
  defaultOf,
  offerFields,
};
