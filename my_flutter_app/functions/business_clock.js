"use strict";

/**
 * The business clock of "Laawol gets my best price"
 * (docs/LAAWOL_HANDLES.md §5): New York time, whole calendar days closed
 * (Saturdays, Sundays and the observed day of each US federal holiday).
 * Night hours on an open day count (owner's rule). The holidays are worked
 * out per year, so there is no table to keep.
 *
 * Pure: no Firestore, no clock but the instants the caller passes.
 * test/business-clock.test.js pins every case of the contract.
 */

const ZONE = "America/New_York";
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, "0");
const keyOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

/**
 * @param {number} ms An instant.
 * @return {number} New York's local time minus UTC at that instant, in ms.
 */
function offsetMs(ms) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "numeric",
    day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(new Date(ms));
  const pick = (type) => Number(parts.find((p) => p.type === type).value);
  const asUtc = Date.UTC(pick("year"), pick("month") - 1, pick("day"),
      pick("hour") % 24, pick("minute"), pick("second"));
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * @param {number} ms An instant.
 * @return {string} Its New York date, "YYYY-MM-DD".
 */
function dateKeyOf(ms) {
  return new Date(ms + offsetMs(ms)).toISOString().slice(0, 10);
}

/**
 * @param {string} key "YYYY-MM-DD".
 * @param {number} days Days to add (may be negative).
 * @return {string} The other date.
 */
function addDays(key, days) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * @param {string} key "YYYY-MM-DD".
 * @return {number} 0 (Sunday) .. 6 (Saturday).
 */
function weekdayOf(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * @param {string} key "YYYY-MM-DD".
 * @return {number} The instant of 00:00 New York time that day (midnight
 *   always exists there: the clocks change at 2 AM).
 */
function midnightOf(key) {
  const [y, m, d] = key.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d);
  let guess = utc - offsetMs(utc);
  guess = utc - offsetMs(guess);
  return guess;
}

/**
 * @param {number} year A year.
 * @param {number} month 1..12.
 * @param {number} weekday 0 (Sun) .. 6 (Sat).
 * @param {number} n 1..5, or -1 for the last.
 * @return {string} The date of the nth weekday of the month.
 */
function nthWeekday(year, month, weekday, n) {
  if (n > 0) {
    const first = weekdayOf(keyOf(year, month, 1));
    const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
    return keyOf(year, month, day);
  }
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastDay = weekdayOf(keyOf(year, month, last));
  return keyOf(year, month, last - ((lastDay - weekday + 7) % 7));
}

/**
 * A fixed-date holiday on a Saturday is kept the Friday before, on a Sunday
 * the Monday after.
 *
 * @param {string} key The holiday's own date.
 * @return {string} The day it is observed.
 */
function observedOf(key) {
  const weekday = weekdayOf(key);
  if (weekday === 6) return addDays(key, -1);
  if (weekday === 0) return addDays(key, 1);
  return key;
}

const holidayCache = new Map();

/**
 * The eleven US federal holidays of a year.
 *
 * @param {number} year The year.
 * @return {Array<{name: string, date: string, observed: string}>} In
 *   calendar order. New Year's observed day may fall in the year before
 *   (Jan 1 2028 is a Saturday: observed Dec 31 2027).
 */
function federalHolidays(year) {
  const y = Math.trunc(Number(year));
  if (holidayCache.has(y)) return holidayCache.get(y);
  const fixed = (name, month, day) => {
    const date = keyOf(y, month, day);
    return {name, date, observed: observedOf(date)};
  };
  const moving = (name, date) => ({name, date, observed: date});
  const list = Object.freeze([
    fixed("New Year's Day", 1, 1),
    moving("Martin Luther King Jr. Day", nthWeekday(y, 1, 1, 3)),
    moving("Presidents' Day", nthWeekday(y, 2, 1, 3)),
    moving("Memorial Day", nthWeekday(y, 5, 1, -1)),
    fixed("Juneteenth", 6, 19),
    fixed("Independence Day", 7, 4),
    moving("Labor Day", nthWeekday(y, 9, 1, 1)),
    moving("Columbus Day", nthWeekday(y, 10, 1, 2)),
    fixed("Veterans Day", 11, 11),
    moving("Thanksgiving Day", nthWeekday(y, 11, 4, 4)),
    fixed("Christmas Day", 12, 25),
  ].map((row) => Object.freeze(row)));
  holidayCache.set(y, list);
  return list;
}

/**
 * @param {number} year A year.
 * @return {string[]} Every observed holiday that falls in that calendar
 *   year, sorted (the next year's New Year included when it is observed on
 *   Dec 31).
 */
function observedDays(year) {
  const y = Math.trunc(Number(year));
  return [...federalHolidays(y), ...federalHolidays(y + 1)]
      .map((row) => row.observed)
      .filter((key) => key.startsWith(`${y}-`))
      .sort();
}

/**
 * @param {string} key "YYYY-MM-DD" (a New York date).
 * @return {""|"weekend"|"holiday"} Why the clock is paused that day.
 */
function closedKind(key) {
  const weekday = weekdayOf(key);
  if (weekday === 0 || weekday === 6) return "weekend";
  const year = Number(key.slice(0, 4));
  return observedDays(year).includes(key) ? "holiday" : "";
}

/**
 * @param {number} ms An instant.
 * @return {boolean} Whether the business clock is paused then.
 */
function isClockPaused(ms) {
  return closedKind(dateKeyOf(ms)) !== "";
}

/**
 * @param {number} ms An instant.
 * @return {number} It, when the clock runs then; else New York midnight of
 *   the next open day.
 */
function nextOpenTime(ms) {
  let key = dateKeyOf(ms);
  if (!closedKind(key)) return ms;
  for (let i = 0; i < 40 && closedKind(key); i++) key = addDays(key, 1);
  return midnightOf(key);
}

/**
 * Adds open hours: the clock stops at the start of a closed day and starts
 * again at midnight of the next open one.
 *
 * @param {number} startMs Where the count starts.
 * @param {number} hours Hours to add (fractions allowed).
 * @return {number} The instant.
 */
function addBusinessHours(startMs, hours) {
  let left = Math.max(0, Number(hours) || 0) * HOUR_MS;
  let at = nextOpenTime(Number(startMs) || 0);
  for (let i = 0; i < 400; i++) {
    const end = midnightOf(addDays(dateKeyOf(at), 1));
    const room = end - at;
    if (left <= room) return at + left;
    left -= room;
    at = nextOpenTime(end);
  }
  return at + left;
}

/**
 * Where a window that starts on a closed day ends (owner 2027-01-02): the
 * next open day at 6:00 PM New York for the 24 h window, at 12:00 PM for
 * Fastest (6 h). A longer window adds its extra open hours after that.
 *
 * @param {boolean} fast Fastest.
 * @param {number} hours The window.
 * @return {{anchorHours: number, extra: number}} The hour of the open day
 *   and the open hours still to add.
 */
function closedStartParts(fast, hours) {
  const anchorHours = fast ? 12 : 18;
  const base = fast ? 6 : 24;
  return {anchorHours, extra: Math.max(0, (Number(hours) || 0) - base)};
}

/**
 * The deadline of a window. One that starts on an open day keeps
 * addBusinessHours (the clock pauses over the closed days it runs into);
 * one that starts on a closed day ends the next open day at 6:00 PM
 * (Fastest: 12:00 PM).
 *
 * @param {number} startMs Where the window starts.
 * @param {number} hours The window's length.
 * @param {boolean} fast Fastest.
 * @return {number} The deadline.
 */
function windowDeadline(startMs, hours, fast) {
  const start = Number(startMs) || 0;
  if (!isClockPaused(start)) return addBusinessHours(start, hours);
  const {anchorHours, extra} = closedStartParts(fast === true, hours);
  const anchor = nextOpenTime(start) + anchorHours * HOUR_MS;
  return extra > 0 ? addBusinessHours(anchor, extra) : anchor;
}

/**
 * Halfway through a window (the "Call <Company>" rows): half its open
 * hours, counted from where the clock first runs.
 *
 * @param {number} startMs Where the window starts.
 * @param {number} hours The window's length.
 * @param {boolean} fast Fastest.
 * @return {number} The instant.
 */
function windowHalfway(startMs, hours, fast) {
  const start = Number(startMs) || 0;
  if (!isClockPaused(start)) return addBusinessHours(start, hours / 2);
  const {anchorHours, extra} = closedStartParts(fast === true, hours);
  return addBusinessHours(nextOpenTime(start), (anchorHours + extra) / 2);
}

/**
 * @param {number} fromMs Start (first day counted).
 * @param {number} toMs End (its day counted when the end is after that
 *   day's midnight).
 * @return {string[]} The New York dates from one to the other.
 */
function daysBetween(fromMs, toMs) {
  const first = dateKeyOf(Number(fromMs) || 0);
  const end = Number(toMs) || 0;
  if (end <= fromMs) return [first];
  const last = dateKeyOf(end - 1);
  const out = [];
  for (let key = first; key <= last && out.length < 400;
    key = addDays(key, 1)) {
    out.push(key);
  }
  return out;
}

/**
 * Whether a window crosses a closed day, for the "Weekend: your price by
 * ..." line.
 *
 * @param {number} startMs The window's start.
 * @param {number} endMs Its end.
 * @return {""|"weekend"|"holiday"} "holiday" only when no weekend day is
 *   crossed.
 */
function pausedKindBetween(startMs, endMs) {
  const kinds = daysBetween(startMs, endMs).map(closedKind);
  if (kinds.includes("weekend")) return "weekend";
  if (kinds.includes("holiday")) return "holiday";
  return "";
}

/**
 * The closed days the clients add hours across (they never compute
 * holidays themselves).
 *
 * @param {number} fromMs The first day.
 * @param {number} days How many days.
 * @return {string[]} "YYYY-MM-DD" New York dates.
 */
function closedDays(fromMs, days) {
  const out = [];
  let key = dateKeyOf(Number(fromMs) || 0);
  const count = Math.max(0, Math.min(400, Math.trunc(Number(days) || 0)));
  for (let i = 0; i < count; i++) {
    if (closedKind(key)) out.push(key);
    key = addDays(key, 1);
  }
  return out;
}

module.exports = {
  ZONE,
  DAY_MS,
  dateKeyOf,
  addDays,
  midnightOf,
  federalHolidays,
  observedDays,
  closedKind,
  isClockPaused,
  nextOpenTime,
  addBusinessHours,
  windowDeadline,
  windowHalfway,
  pausedKindBetween,
  closedDays,
};
