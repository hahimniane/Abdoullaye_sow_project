"use strict";

/**
 * The call log for Laawol's super admins (docs/LAAWOL_HANDLES.md Part B):
 * who called whom, how long they talked, and who needs a follow-up.
 *
 * Pure: every row is derived from a stored `laawolCalls` record (old ones
 * too) or a `businessContactTaps` row; no Firestore, no clock but `nowMs`.
 * laawol_calls.js reads, then builds the answer with these functions.
 * test/call-log.test.js pins every rule.
 */

const clock = require("./business_clock");

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const TO_CUSTOMER = "to_customer";
const TO_BUSINESS = "to_business";
// A customer's call to Laawol about a request Laawol handles
// (docs/LAAWOL_HANDLES.md §16): listed as "Customer called", to Laawol.
const TO_LAAWOL = "to_laawol";
const LAAWOL_NAME = "Laawol";
const MISSED_OUTCOMES = Object.freeze(["missed", "busy", "failed"]);
const FOLLOW_UP = Object.freeze({
  MIN_AGE_MS: 24 * HOUR_MS,
  MAX_AGE_MS: 14 * DAY_MS,
  REQUEST_WINDOW_MS: 24 * HOUR_MS,
  NOTE_MAX: 300,
});
const RANGE = Object.freeze({MAX_DAYS: 31, DEFAULT_DAYS: 7, MAX_ROWS: 1000});
const OUTCOMES = Object.freeze(["answered", "fallback_answered", "busy",
  "failed", "missed", "ringing"]);
const ANSWERED = Object.freeze(["answered", "fallback_answered"]);
const FOLLOWUPS = "laawolCallFollowups";
const TAP_PREFIX = "tap_";

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);

/**
 * @param {*} value A number of ms, a Timestamp or nothing.
 * @return {number} Ms, 0 when missing.
 */
function msOf(value) {
  if (!value) return 0;
  if (typeof value === "number") return value;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  if (typeof value._seconds === "number") return value._seconds * 1000;
  return 0;
}

/**
 * @param {object} call A stored call.
 * @return {boolean} Whether the company leg has ended.
 */
function ended(call) {
  const status = text(call?.status, 20);
  return status === "answered" || status === "missed" ||
    Boolean(text(call?.dialCallStatus, 40)) || msOf(call?.endedAtMs ||
      call?.endedAt) > 0;
}

/**
 * @param {object} call A stored laawolCalls record.
 * @return {string} answered | fallback_answered | busy | failed | missed |
 *   ringing (no end yet).
 */
function outcomeOf(call) {
  if (!call || typeof call !== "object") return "ringing";
  if (call.fallback?.outcome === "answered") return "fallback_answered";
  if (!ended(call)) return "ringing";
  const dial = text(call.dialCallStatus, 40).toLowerCase();
  const seconds = Number(call.seconds) || 0;
  if (dial === "busy") return "busy";
  if (dial === "failed") return "failed";
  if ((dial === "completed" || dial === "answered") && seconds > 0) {
    return "answered";
  }
  if (!dial && text(call.status, 20) === "answered" && seconds > 0) {
    return "answered";
  }
  return "missed";
}

/**
 * The times of a call. Twilio's Dial action reports the talk length only,
 * so the ring time is derived.
 *
 * @param {object} call A stored call.
 * @return {{ringingAtMs: ?number, answeredAtMs: ?number,
 *   endedAtMs: ?number, ringSeconds: ?number, talkSeconds: ?number}}
 */
function timesOf(call) {
  const outcome = outcomeOf(call);
  const ringingAtMs = Number(call?.ringingAtMs) || msOf(call?.ringingAt) ||
    null;
  const endedAtMs = Number(call?.endedAtMs) || msOf(call?.endedAt) || null;
  if (outcome === "ringing") {
    return {ringingAtMs, answeredAtMs: null, endedAtMs: null,
      ringSeconds: null, talkSeconds: null};
  }
  const legSeconds = outcome === "answered" ?
    Math.max(0, Math.floor(Number(call.seconds) || 0)) : 0;
  const fallbackSeconds = outcome === "fallback_answered" ?
    Math.max(0, Math.floor(Number(call.fallback?.seconds) || 0)) : 0;
  const talkSeconds = legSeconds + fallbackSeconds;
  const ringSeconds = ringingAtMs && endedAtMs ?
    Math.max(0, Math.round((endedAtMs - ringingAtMs) / 1000 - legSeconds)) :
    null;
  let answeredAtMs = null;
  if (outcome === "answered" && endedAtMs) {
    answeredAtMs = endedAtMs - legSeconds * 1000;
  } else if (outcome === "fallback_answered") {
    const fbEnd = Number(call.fallback?.endedAtMs) || 0;
    answeredAtMs = fbEnd ? fbEnd - fallbackSeconds * 1000 : null;
  }
  return {ringingAtMs, answeredAtMs, endedAtMs, ringSeconds, talkSeconds};
}

/**
 * The end fields the status webhook stores with a call (so the log reads
 * them without deriving).
 *
 * @param {object} call The call as it will be after the write.
 * @return {{outcome: string, talkSeconds: ?number, ringSeconds: ?number,
 *   answeredAtMs: ?number}}
 */
function endFields(call) {
  const times = timesOf(call);
  return {outcome: outcomeOf(call), talkSeconds: times.talkSeconds,
    ringSeconds: times.ringSeconds, answeredAtMs: times.answeredAtMs};
}

/**
 * @param {string} name A full name.
 * @return {string} "Mariama D." (first name + last initial).
 */
function shortName(name) {
  const words = text(name, 120).split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length === 1) return words[0];
  return `${words[0]} ${words[words.length - 1][0].toUpperCase()}.`;
}

const firstName = (name) => text(name, 120).split(/\s+/)[0] || "";

/**
 * @param {*} followUp A stored laawolCallFollowups doc.
 * @return {?{byName: string, note: string, atMs: number}} What the row
 *   shows.
 */
function followUpOf(followUp) {
  if (!followUp || typeof followUp !== "object") return null;
  const atMs = Number(followUp.atMs) || msOf(followUp.createdAt);
  if (!atMs) return null;
  return {byName: text(followUp.byName, 120),
    note: text(followUp.note, FOLLOW_UP.NOTE_MAX), atMs};
}

/**
 * A call as a log row (old records derive every field from the old ones).
 *
 * @param {object} call `{id, ...laawolCalls doc}`.
 * @param {object} [opts] {followUp, requestAfter, nowMs, askToken}.
 * @return {object} The row of §12.
 */
function callLogRow(call, opts = {}) {
  const c = call || {};
  const direction = c.direction === TO_CUSTOMER ? TO_CUSTOMER : TO_BUSINESS;
  const toLaawol = c.direction === TO_LAAWOL || c.callee?.kind === "laawol";
  const outcome = outcomeOf(c);
  const times = timesOf(c);
  const customerName = text(c.customerName ||
    (c.caller?.kind === "customer" ? c.caller.name : ""), 120);
  const businessName = text(c.businessName || c.businessId, 120);
  const businessId = text(c.businessId, 128);
  const customer = {uid: text(c.customerUid, 128),
    name: customerName,
    phoneE164: text(c.customerPhoneE164 ||
      (c.callee?.kind === "customer" ? c.callee.phoneE164 : ""), 20)};
  const staffName = text(c.callerName || c.placedByName, 120);
  const business = toLaawol ?
    {kind: "laawol", name: text(c.callee?.name, 120) || LAAWOL_NAME,
      businessId: ""} :
    {kind: "business", name: businessName, businessId};
  const person = {kind: "customer", name: shortName(customerName)};
  const row = {
    rowId: text(c.id, 128),
    kind: "call",
    atMs: Number(c.createdAtMs) || msOf(c.createdAt),
    direction,
    from: direction === TO_CUSTOMER ?
      {...business, staffName: firstName(staffName)} : person,
    to: direction === TO_CUSTOMER ? person : business,
    customer,
    businessId,
    businessName,
    outcome,
    tapKind: "",
    talkSeconds: times.talkSeconds,
    ringSeconds: times.ringSeconds,
    requestId: text(c.requestId, 128),
    requestCode: text(c.requestCode, 20),
    askToken: text(opts.askToken, 80),
    voiceMessage: Boolean(c.voiceMessagePath),
    requestAfter: opts.requestAfter === true,
    followUp: followUpOf(opts.followUp),
    test: c.test === true,
    needsFollowUp: false,
  };
  row.needsFollowUp = needsFollowUp(row, Number(opts.nowMs) || 0);
  return row;
}

/**
 * A contact tap (WhatsApp, the number, a phone call outside Laawol) as a
 * row, without a duration.
 *
 * @param {object} tap `{id, ...businessContactTaps doc}`.
 * @param {object} [opts] {user: {name, phoneE164}, businessName, followUp,
 *   requestAfter, nowMs, askToken}.
 * @return {object} The row.
 */
function tapLogRow(tap, opts = {}) {
  const t = tap || {};
  const user = opts.user || {};
  const name = text(user.name, 120);
  const businessId = text(t.businessId, 128);
  const businessName = text(opts.businessName || businessId, 120);
  const row = {
    rowId: `${TAP_PREFIX}${text(t.id, 120)}`,
    kind: "tap",
    atMs: Number(t.atMs) || msOf(t.at),
    direction: TO_BUSINESS,
    from: {kind: "customer", name: shortName(name)},
    to: {kind: "business", name: businessName, businessId},
    customer: {uid: text(t.uid, 128), name,
      phoneE164: text(user.phoneE164, 20)},
    businessId,
    businessName,
    outcome: "",
    tapKind: ["number", "whatsapp", "tel"].includes(t.kind) ? t.kind : "",
    talkSeconds: null,
    ringSeconds: null,
    requestId: "",
    requestCode: "",
    askToken: text(opts.askToken, 80),
    voiceMessage: false,
    requestAfter: opts.requestAfter === true,
    followUp: followUpOf(opts.followUp),
    test: false,
    needsFollowUp: false,
  };
  row.needsFollowUp = needsFollowUp(row, Number(opts.nowMs) || 0);
  return row;
}

/**
 * @param {object} row A log row.
 * @param {"en"|"fr"} [language] For a missing name.
 * @return {string} "Mariama D. → Keren" | "Keren (Yao) → Mariama D.".
 */
function whoText(row, language = "en") {
  const nobody = language === "fr" ? "Client" : "Customer";
  const side = (part) => {
    const name = text(part?.name, 120) ||
      (part?.kind === "customer" ? nobody : "");
    return part?.staffName ? `${name} (${part.staffName})` : name;
  };
  return `${side(row?.from)} → ${side(row?.to)}`;
}

/**
 * "Needs follow-up": a customer -> company call or tap, not a test, 24 h to
 * 14 days old, with no request to that company within 24 h, not followed up.
 * A customer's call to Laawol that nobody answered needs one at once (up
 * to 14 days): they already have a request, they wanted Laawol.
 *
 * @param {object} row A log row (requestAfter already known).
 * @param {number} nowMs Now.
 * @return {boolean}
 */
function needsFollowUp(row, nowMs) {
  if (!row || row.direction === TO_CUSTOMER || row.test === true) return false;
  if (row.kind === "call" && row.outcome === "ringing") return false;
  if (row.followUp) return false;
  if (row.requestAfter === true && row.to?.kind !== "laawol") return false;
  if (!row.customer?.uid) return false;
  const age = nowMs - (Number(row.atMs) || 0);
  if (row.to?.kind === "laawol") {
    return row.kind === "call" && MISSED_OUTCOMES.includes(row.outcome) &&
      age >= 0 && age <= FOLLOW_UP.MAX_AGE_MS;
  }
  return age >= FOLLOW_UP.MIN_AGE_MS && age <= FOLLOW_UP.MAX_AGE_MS;
}

/**
 * Whether one of the requests is the "request after" of a row.
 *
 * @param {object} row A log row.
 * @param {object[]} requests `{businessId, createdAtMs, submittedByUid,
 *   sender: {uid}}`.
 * @return {boolean}
 */
function requestAfterOf(row, requests) {
  const uid = row?.customer?.uid;
  if (!uid || !row.businessId) return false;
  const from = Number(row.atMs) || 0;
  const to = from + FOLLOW_UP.REQUEST_WINDOW_MS;
  return (requests || []).some((r) => r &&
    String(r.businessId) === row.businessId &&
    (String(r.submittedByUid || "") === uid ||
      String(r.sender?.uid || "") === uid) &&
    Number(r.createdAtMs) >= from && Number(r.createdAtMs) <= to);
}

/**
 * The filters of the list.
 *
 * @param {object[]} rows The rows.
 * @param {object} [opts] {businessId, direction, outcome: "answered" |
 *   "missed", needsFollowUp, showTests, fromMs, toMs}.
 * @return {object[]} The rows kept, newest first.
 */
function filterRows(rows, opts = {}) {
  const businessId = text(opts.businessId, 128);
  const direction = [TO_BUSINESS, TO_CUSTOMER].includes(opts.direction) ?
    opts.direction : "";
  const outcome = ["answered", "missed"].includes(opts.outcome) ?
    opts.outcome : "";
  const fromMs = Number(opts.fromMs) || 0;
  const toMs = Number(opts.toMs) || 0;
  return (rows || []).filter((row) => {
    if (!row) return false;
    if (row.test && opts.showTests !== true) return false;
    if (businessId && row.businessId !== businessId) return false;
    if (direction && row.direction !== direction) return false;
    if (outcome === "answered" && !ANSWERED.includes(row.outcome)) {
      return false;
    }
    if (outcome === "missed" && !["missed", "busy", "failed"]
        .includes(row.outcome)) {
      return false;
    }
    if (opts.needsFollowUp === true && !row.needsFollowUp) return false;
    if (fromMs && row.atMs < fromMs) return false;
    if (toMs && row.atMs > toMs) return false;
    return true;
  }).sort((a, b) => b.atMs - a.atMs || a.rowId.localeCompare(b.rowId));
}

/**
 * @param {number} nowMs Now.
 * @return {{todayMs: number, weekMs: number}} New York midnight today and
 *   on this week's Monday.
 */
function periodStarts(nowMs) {
  const today = clock.dateKeyOf(nowMs);
  const [y, m, d] = today.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const back = (weekday + 6) % 7;
  return {todayMs: clock.midnightOf(today),
    weekMs: clock.midnightOf(clock.addDays(today, -back))};
}

/**
 * The numbers at the top: calls only (taps and tests out), this NY day and
 * this Monday-Sunday week; answered share and talk time over the week.
 *
 * @param {object[]} rows The rows (at least this week's).
 * @param {number} nowMs Now.
 * @return {{today: number, week: number, answeredPercent: ?number,
 *   talkMinutes: number}}
 */
function totalsOf(rows, nowMs) {
  const {todayMs, weekMs} = periodStarts(nowMs);
  const calls = (rows || []).filter((row) => row?.kind === "call" &&
    row.test !== true && row.atMs <= nowMs);
  const week = calls.filter((row) => row.atMs >= weekMs);
  const done = week.filter((row) => row.outcome && row.outcome !== "ringing");
  const answered = done.filter((row) => ANSWERED.includes(row.outcome));
  const talk = week.reduce((sum, row) => sum + (Number(row.talkSeconds) || 0),
      0);
  return {
    today: calls.filter((row) => row.atMs >= todayMs).length,
    week: week.length,
    answeredPercent: done.length ?
      Math.round(answered.length * 100 / done.length) : null,
    talkMinutes: Math.round(talk / 60),
  };
}

/**
 * The date range of a list: at most 31 days, default the last 7 NY days;
 * "needs follow-up" looks at the last 14 days.
 *
 * @param {object} data {fromMs, toMs, needsFollowUp}.
 * @param {number} nowMs Now.
 * @return {{fromMs: number, toMs: number, error: string}}
 */
function rangeOf(data, nowMs) {
  if (data?.needsFollowUp === true) {
    return {fromMs: nowMs - FOLLOW_UP.MAX_AGE_MS, toMs: nowMs, error: ""};
  }
  const today = clock.dateKeyOf(nowMs);
  const defFrom = clock.midnightOf(clock.addDays(today,
      -(RANGE.DEFAULT_DAYS - 1)));
  const from = Number(data?.fromMs);
  const to = Number(data?.toMs);
  const fromMs = Number.isFinite(from) && from > 0 ? from : defFrom;
  const toMs = Number.isFinite(to) && to > 0 ? to : nowMs;
  if (toMs < fromMs || toMs - fromMs > RANGE.MAX_DAYS * DAY_MS + HOUR_MS) {
    return {fromMs, toMs, error: "range_invalid"};
  }
  return {fromMs, toMs, error: ""};
}

/**
 * @param {*} value The typed note.
 * @return {{note: string, error: string}} error "note_too_long".
 */
function cleanFollowUpNote(value) {
  if (value === undefined || value === null) return {note: "", error: ""};
  if (typeof value !== "string") return {note: "", error: "note_too_long"};
  const note = value.trim().replace(/\s+\n/g, "\n");
  if (note.length > FOLLOW_UP.NOTE_MAX) {
    return {note: "", error: "note_too_long"};
  }
  return {note, error: ""};
}

/**
 * @param {string} rowId A row id.
 * @return {?{kind: string, id: string}} What it points at: kind "call" or
 *   "tap".
 */
function parseRowId(rowId) {
  const id = text(rowId, 160);
  if (!id || id.includes("/")) return null;
  if (id.startsWith(TAP_PREFIX)) {
    const tapId = id.slice(TAP_PREFIX.length);
    return tapId ? {kind: "tap", id: tapId} : null;
  }
  return {kind: "call", id};
}

module.exports = {
  FOLLOW_UP,
  FOLLOWUPS,
  OUTCOMES,
  RANGE,
  TAP_PREFIX,
  msOf,
  outcomeOf,
  timesOf,
  endFields,
  callLogRow,
  tapLogRow,
  shortName,
  whoText,
  needsFollowUp,
  requestAfterOf,
  filterRows,
  periodStarts,
  totalsOf,
  rangeOf,
  cleanFollowUpNote,
  parseRowId,
};
