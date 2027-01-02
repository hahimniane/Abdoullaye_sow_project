"use strict";

/**
 * "Laawol gets my best price" (docs/LAAWOL_HANDLES.md, owner 2027-01-02):
 * the pure half. A handled ask is an ordinary "ask all" ask with a
 * `handling` block; the companies answer as today, their answers are held,
 * one price is chosen by `pickBestPrice` and sent to the customer when a
 * Laawol person presses Send (or by itself, behind a switch).
 *
 * Everything here is pure: no Firestore, no network, no clock but the
 * `nowMs` the caller passes. index.js reads, decides with these functions
 * and writes; test/laawol-handles.test.js pins every rule.
 *
 * package_requests.js requires this file at load time (for the refusal
 * sentences), so this file loads package_requests.js and package_asks.js
 * only inside its functions.
 */

const crypto = require("node:crypto");
const clock = require("./business_clock");
const packageBargain = require("./package_bargain");

const requests = () => require("./package_requests");
const asks = () => require("./package_asks");

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const HANDLES = Object.freeze({
  BY: "laawol",
  PRIORITIES: Object.freeze(["both", "price", "fast"]),
  DEFAULTS: Object.freeze({windowHours: 24, fastWindowHours: 6, bothDays: 7,
    bothPercent: 10}),
  HOLD_AFTER_SEND_MS: 48 * HOUR_MS,
  CODE_PREFIX: "L-",
  // The existing Laawol chat (admin_web package-photo-ask.ts,
  // package_form_clarity.dart).
  WHATSAPP_E164: "+13475596214",
  CLOSED_DAYS_AHEAD: 30,
  SETTINGS_DOC: "laawolHandles",
});

const STATE = Object.freeze({
  WAITING: "waiting",
  NEEDS_CALL: "needs_call",
  READY: "ready",
  SENT: "sent",
  CHOSEN: "chosen",
  CLOSED: "closed",
});

const OUTBOX = Object.freeze({
  LATER: "later",
  RESULT: "result",
  ADMIN_READY: "admin_ready",
  ADMIN_NEEDS_CALL: "admin_needs_call",
  ADMIN_HALFWAY: "admin_halfway",
});
const OUTBOX_ITEMS = Object.freeze(Object.values(OUTBOX));
const TOLD_FIELD = Object.freeze({
  later: "laterAtMs",
  result: "resultAtMs",
  admin_ready: "adminReadyAtMs",
  admin_needs_call: "adminNeedsCallAtMs",
  admin_halfway: "adminHalfwayAtMs",
});

// The same alphabet as the request codes (R-XXXXX).
const CODE_ALPHABET = "23456789BCDFGHJKMNPQRSTVWXYZ";

// What a refusal says, in English (merged into REQUEST_MESSAGES). Clients
// show their own copy per code.
const HANDLES_MESSAGES = Object.freeze({
  handling_off: "This is not available right now. Compare the prices " +
    "yourself.",
  handling_invalid: "Choose how you want your price.",
  handled_not_ready: "Your price is not ready yet.",
  bargain_laawol: "Laawol already asked for the best price.",
  best_price_not_asked: "There is no best-price question on this request.",
  best_price_answered: "You already sent your best price.",
  best_price_closed: "This request is closed.",
  best_price_not_lower: "Enter a lower price, or tap This is my best price.",
  best_price_too_low: "That is below your lowest price.",
  handled_price_final: "Your price is final for this request.",
  handled_not_found: "This request was not found.",
  handled_already_sent: "The price was already sent to the customer.",
  handled_settings_invalid: "Check the settings.",
});

const text = (value, max = 200) => String(value ?? "").trim().slice(0, max);
const iso = (ms) => Number(ms) > 0 ? new Date(Number(ms)).toISOString() : "";
const isInt = (value) => typeof value === "number" && Number.isInteger(value);
const E164 = /^\+[1-9]\d{7,14}$/;

// ---------------------------------------------------------------------------
// Settings (platformConfig/laawolHandles).
// ---------------------------------------------------------------------------

const INT_FIELDS = Object.freeze({
  bothDays: [1, 60, HANDLES.DEFAULTS.bothDays],
  bothPercent: [0, 50, HANDLES.DEFAULTS.bothPercent],
  windowHours: [1, 72, HANDLES.DEFAULTS.windowHours],
  fastWindowHours: [1, 24, HANDLES.DEFAULTS.fastWindowHours],
});
const BOOL_FIELDS = Object.freeze(["enabled", "autoSend", "whatsappOn"]);

/**
 * @param {*} raw The stored platformConfig/laawolHandles (or anything).
 * @return {object} Every setting, defaults for the missing ones, numbers
 *   clamped to their range; the fast window never longer than the normal
 *   one. Missing = off.
 */
function settingsOf(raw) {
  const v = raw && typeof raw === "object" ? raw : {};
  const int = (key) => {
    const [min, max, def] = INT_FIELDS[key];
    const value = v[key];
    return isInt(value) ? Math.min(max, Math.max(min, value)) : def;
  };
  const windowHours = int("windowHours");
  const phone = text(v.callPhoneE164, 20).replace(/[\s().-]/g, "");
  return {
    enabled: v.enabled === true,
    autoSend: v.autoSend === true,
    bothDays: int("bothDays"),
    bothPercent: int("bothPercent"),
    windowHours,
    fastWindowHours: Math.min(windowHours, int("fastWindowHours")),
    whatsappOn: v.whatsappOn === true,
    callPhoneE164: E164.test(phone) ? phone : "",
    updatedAtMs: Number(v.updatedAtMs) || 0,
    updatedByUid: text(v.updatedByUid, 128),
  };
}

/**
 * Validates what a super admin saves. Fields left out keep their current
 * value.
 *
 * @param {*} input {enabled?, autoSend?, bothDays?, bothPercent?,
 *   windowHours?, fastWindowHours?, whatsappOn?, callPhoneE164?}.
 * @param {*} [current] The stored settings.
 * @return {{settings: ?object, errors: string[]}} The settings to store
 *   (without the updated* fields), or the problems ("<field>_invalid",
 *   "fastWindowHours_too_long").
 */
function validateSettings(input, current = null) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {settings: null, errors: ["settings_invalid"]};
  }
  const base = settingsOf(current);
  const next = {enabled: base.enabled, autoSend: base.autoSend,
    bothDays: base.bothDays, bothPercent: base.bothPercent,
    windowHours: base.windowHours, fastWindowHours: base.fastWindowHours,
    whatsappOn: base.whatsappOn, callPhoneE164: base.callPhoneE164};
  const errors = [];
  for (const key of BOOL_FIELDS) {
    if (!(key in input)) continue;
    if (typeof input[key] !== "boolean") errors.push(`${key}_invalid`);
    else next[key] = input[key];
  }
  for (const [key, [min, max]] of Object.entries(INT_FIELDS)) {
    if (!(key in input)) continue;
    const value = input[key];
    if (!isInt(value) || value < min || value > max) {
      errors.push(`${key}_invalid`);
    } else {
      next[key] = value;
    }
  }
  if ("callPhoneE164" in input) {
    const raw = input.callPhoneE164;
    const phone = typeof raw === "string" ?
      raw.trim().replace(/[\s().-]/g, "") : null;
    if (phone === null || (phone !== "" && !E164.test(phone))) {
      errors.push("callPhoneE164_invalid");
    } else {
      next.callPhoneE164 = phone;
    }
  }
  if (!errors.length && next.fastWindowHours > next.windowHours) {
    errors.push("fastWindowHours_too_long");
  }
  return errors.length ? {settings: null, errors} : {settings: next, errors};
}

// ---------------------------------------------------------------------------
// The customer's choice and the handling block.
// ---------------------------------------------------------------------------

/**
 * @param {*} input What the form sent as `handling`.
 * @return {?{priority: string, ready: boolean}} The choice, or null when it
 *   is not one.
 */
function cleanHandling(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  if (!HANDLES.PRIORITIES.includes(input.priority)) return null;
  if (typeof input.ready !== "boolean") return null;
  return {priority: input.priority, ready: input.ready};
}

/**
 * The customer's request code: "L-" and 6 characters from a hash of the ask
 * id. Display and search only, never a look-up key (it can repeat).
 *
 * @param {string} askId The ask.
 * @return {string} "L-7K3QXA".
 */
function handlingCode(askId) {
  const bytes = crypto.createHash("sha256").update(String(askId || ""))
      .digest();
  let body = "";
  for (let i = 0; i < 6; i++) {
    body += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${HANDLES.CODE_PREFIX}${body}`;
}

/**
 * @param {*} doc An ask or a child.
 * @return {boolean} Whether Laawol handles it.
 */
function isHandled(doc) {
  return doc?.handledBy === HANDLES.BY || doc?.handling?.by === HANDLES.BY;
}

/**
 * The code the customer knows a request by: the ask's L- code on a request
 * Laawol handles (every child of the ask has it, worked out from `askId`),
 * else the request's own code.
 *
 * @param {object} request A child request (or any request).
 * @return {string} "L-7K3QXA" or "R-…".
 */
function customerCode(request) {
  if (isHandled(request) && text(request?.askId, 128)) {
    return handlingCode(text(request.askId, 128));
  }
  return text(request?.code, 20);
}

/**
 * The ask's `handling` block at submit. The windows are fixed here: a later
 * settings change never moves them.
 *
 * @param {object} args {priority, ready, nowMs, settings, askId}.
 * @return {object} The block of §3.
 */
function newHandling({priority, ready, nowMs, settings, askId}) {
  const s = settingsOf(settings);
  const windowHours = priority === "fast" ? s.fastWindowHours :
    s.windowHours;
  const fast = priority === "fast";
  // A window started on a closed day ends the next open day at 6:00 PM
  // (Fastest 12:00 PM): business_clock.windowDeadline.
  const deadlineMs = clock.windowDeadline(nowMs, windowHours, fast);
  return {
    by: HANDLES.BY,
    priority,
    ready: ready === true,
    code: handlingCode(askId),
    windowHours,
    firstDeadlineMs: deadlineMs,
    deadlineMs,
    halfwayAtMs: clock.windowHalfway(nowMs, windowHours, fast),
    extendedAtMs: 0,
    state: STATE.WAITING,
    readyAtMs: 0,
    needsCallAtMs: 0,
    sentAtMs: 0,
    result: null,
    sentBy: null,
    held: null,
    agreed: null,
    chosenVia: "",
    outbox: [],
    told: {laterAtMs: 0, resultAtMs: 0, result: null, adminReadyAtMs: 0,
      adminNeedsCallAtMs: 0, adminHalfwayAtMs: 0},
  };
}

/**
 * When the ten-minute sweep should look at a handled ask again.
 *
 * @param {object} ask The ask (handling, endsAtMs).
 * @param {number} nowMs Now.
 * @return {number} The instant, 0 when nothing is due.
 */
function dueAtOf(ask, nowMs) {
  const h = ask?.handling;
  if (!h) return 0;
  const state = h.state || STATE.WAITING;
  if (state === STATE.CLOSED || state === STATE.CHOSEN) {
    return (h.outbox || []).length ? nowMs : 0;
  }
  if ((h.outbox || []).length) return nowMs;
  const due = [];
  const halfway = Number(h.halfwayAtMs) || 0;
  if (state === STATE.WAITING && h.ready === true &&
      !(Number(h.told?.adminHalfwayAtMs) > 0) && halfway > nowMs) {
    due.push(halfway);
  }
  const deadline = Number(h.deadlineMs) || 0;
  if ((state === STATE.WAITING || state === STATE.NEEDS_CALL) &&
      deadline > nowMs) {
    due.push(deadline);
  }
  const ends = Number(ask.endsAtMs) || 0;
  if (ends > nowMs) due.push(ends);
  return due.length ? Math.min(...due) : 0;
}

/**
 * A child's `handling` block (what the company may know: never the
 * priority "price"/"both", the other companies or the result).
 *
 * @param {object} args {ready, priority}.
 * @return {object} The block.
 */
function childHandling({ready, priority}) {
  return {by: HANDLES.BY, ready: ready === true, fast: priority === "fast",
    bestPriceAsk: null, final: false, finalAtMs: 0};
}

/**
 * @param {object} child A stored child.
 * @return {boolean} Whether this company gets the one best-price ask when
 *   it prices: the customer is ready, more than one company was asked, and
 *   the price is a total (a price per kg has none to lower).
 */
function bestPriceEligible(child) {
  return child?.handling?.ready === true &&
    (Number(child?.ask?.count) || 0) > 1 &&
    Number(child?.estimate?.totalCents) > 0 && !child?.estimate?.perKg;
}

/**
 * The best-price ask opened at a child's first price.
 *
 * @param {object} child The child as it will be (with its new estimate).
 * @param {object} args {count (companies asked), maxPercent (the company's
 *   bargaining limit), nowMs}.
 * @return {?object} The `bestPriceAsk`, or null when none is due.
 */
function openBestPriceAsk(child, {count, maxPercent, nowMs}) {
  if (!isHandled(child) || child.handling?.ready !== true) return null;
  if (child.handling?.bestPriceAsk) return null;
  if (!((Number(count) || 0) > 1)) return null;
  const from = Number(child.estimate?.totalCents) || 0;
  if (!(from > 0) || child.estimate?.perKg) return null;
  return {
    askedAtMs: nowMs,
    fromCents: from,
    floorCents: packageBargain.floorCents(from, maxPercent,
        child.estimate?.pickupFeeCents),
    answer: "",
    priceCents: 0,
    answeredAtMs: 0,
    answeredByUid: "",
    answeredByName: "",
  };
}

/**
 * An open best-price ask follows a price change made through the normal
 * editor.
 *
 * @param {?object} bestPriceAsk The stored ask.
 * @param {number} totalCents The new total.
 * @param {number} maxPercent The company's limit.
 * @param {number} pickupFeeCents The fee inside the total.
 * @return {?object} The moved ask, or null when nothing changes.
 */
function movedBestPriceAsk(bestPriceAsk, totalCents, maxPercent,
    pickupFeeCents) {
  if (!bestPriceAsk || bestPriceAsk.answer) return null;
  if (Number(bestPriceAsk.fromCents) === totalCents) return null;
  return {...bestPriceAsk, fromCents: totalCents,
    floorCents: packageBargain.floorCents(totalCents, maxPercent,
        pickupFeeCents)};
}

/**
 * The company answers its best-price ask.
 *
 * @param {object} child The stored child (read in the transaction).
 * @param {object} input {answer: "lower"|"best", cents?}.
 * @param {number} nowMs Now.
 * @return {{code: ?string, answer: string, cents: number,
 *   details: ?object}} `code` the refusal; `answer` "lowered" | "best";
 *   `cents` the total after the answer. Equal to the current price = best.
 */
function bestPriceDecision(child, input, nowMs) {
  const fail = (code, details = null) => ({code, answer: "", cents: 0,
    details});
  const ask = child?.handling?.bestPriceAsk;
  if (!isHandled(child) || !ask) return fail("best_price_not_asked");
  if (ask.answer) return fail("best_price_answered");
  const pr = requests();
  const answerBy = Number(child.ask?.answerByMs) || 0;
  if (child.ask?.state !== "open" || !pr.isOpenStatus(child.status) ||
      child.handling.final === true || (answerBy && nowMs >= answerBy)) {
    return fail("best_price_closed");
  }
  const current = Number(child.estimate?.totalCents) || 0;
  const answer = String(input?.answer || "");
  if (answer === "best") return {code: null, answer: "best", cents: current};
  if (answer !== "lower") return fail("best_price_not_lower");
  const cents = input?.cents;
  if (!isInt(cents) || cents <= 0 || cents > current) {
    return fail("best_price_not_lower");
  }
  if (cents === current) return {code: null, answer: "best", cents: current};
  const floor = Number(ask.floorCents) || 0;
  if (cents < floor) return fail("best_price_too_low", {floorCents: floor});
  return {code: null, answer: "lowered", cents};
}

/**
 * Whether a company's price can still change (docs/LAAWOL_HANDLES.md §2
 * "Finality").
 *
 * @param {object} child The stored child.
 * @param {object} ask Its ask (handling.deadlineMs).
 * @param {number} nowMs Now.
 * @return {{final: boolean, kind: string}} kind "declined" | "no_answer" |
 *   "priced" | "waiting" | "best_price_open".
 */
function finalState(child, ask, nowMs) {
  const pa = asks();
  const state = child?.ask?.state;
  if (state === "declined") return {final: true, kind: "declined"};
  if (state === "no_answer") return {final: true, kind: "no_answer"};
  if (!pa.hasPrice(child)) return {final: false, kind: "waiting"};
  if (child.handling?.final === true) return {final: true, kind: "priced"};
  // A price that arrives once Laawol calls the customer is final at once.
  if (ask?.handling?.state === STATE.NEEDS_CALL) {
    return {final: true, kind: "priced"};
  }
  const deadline = Number(ask?.handling?.deadlineMs) || 0;
  if (deadline && nowMs >= deadline) return {final: true, kind: "priced"};
  if (state !== "open") return {final: true, kind: "priced"};
  if (!bestPriceEligible(child)) return {final: true, kind: "priced"};
  if (child.handling?.bestPriceAsk?.answer) {
    return {final: true, kind: "priced"};
  }
  return {final: false, kind: "best_price_open"};
}

// ---------------------------------------------------------------------------
// Choosing one price.
// ---------------------------------------------------------------------------

/**
 * @param {*} raw A transit as stored.
 * @return {?{minDays: number, maxDays: number}} A real range, or null.
 */
function transitOf(raw) {
  if (!raw || typeof raw !== "object") return null;
  const {minDays, maxDays} = raw;
  if (!isInt(minDays) || !isInt(maxDays) || minDays < 1 ||
      maxDays < minDays) {
    return null;
  }
  return {minDays, maxDays};
}

/**
 * @param {object} child A stored child with a price.
 * @return {object} The offer pickBestPrice reads.
 */
function offerOf(child) {
  const estimate = child?.estimate || {};
  const canMeet = text(estimate.canMeet || child?.canMeet, 10);
  return {
    requestId: String(child?.id || ""),
    totalCents: Number(estimate.totalCents) || 0,
    transit: transitOf(estimate.transit || child?.transit),
    canMeet: ["yes", "maybe", "no"].includes(canMeet) ? canMeet : null,
    partial: (Array.isArray(estimate.pieces) ? estimate.pieces : [])
        .some((row) => row?.declined === true) || Boolean(child?.ask?.leftOut),
  };
}

const neededKey = (value) => {
  const key = typeof value === "string" ? value : text(value?.date, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : "";
};
const mid = (offer) => (offer.transit.minDays + offer.transit.maxDays) / 2;

/**
 * @param {object} a An offer.
 * @param {object} b Another.
 * @return {number} < 0 when a arrives sooner (no range never counts as
 *   sooner and goes last).
 */
function soonerCompare(a, b) {
  if (a.transit && !b.transit) return -1;
  if (!a.transit && b.transit) return 1;
  if (!a.transit && !b.transit) return 0;
  return a.transit.minDays - b.transit.minDays ||
    a.transit.maxDays - b.transit.maxDays;
}
const byPrice = (a, b) => a.totalCents - b.totalCents || soonerCompare(a, b) ||
  a.requestId.localeCompare(b.requestId);
const bySoonest = (a, b) => soonerCompare(a, b) ||
  a.totalCents - b.totalCents || a.requestId.localeCompare(b.requestId);

/**
 * The offers a winner is taken from: full prices before partial ones, then
 * (with a need-by date) can-meet "yes", else "maybe", else the rest.
 *
 * @param {object[]} offers The priced offers.
 * @param {*} neededBy "YYYY-MM-DD" or {date}.
 * @return {object[]} The pool.
 */
function candidatePool(offers, neededBy) {
  const full = offers.filter((o) => !o.partial);
  let pool = full.length ? full : offers;
  if (neededKey(neededBy)) {
    const yes = pool.filter((o) => o.canMeet === "yes");
    const maybe = pool.filter((o) => o.canMeet === "maybe");
    if (yes.length) pool = yes;
    else if (maybe.length) pool = maybe;
  }
  return pool;
}

/**
 * The price for "Both": the cheapest, unless another arrives at least N
 * days sooner (range midpoints) for at most P % more; of those, the
 * soonest.
 *
 * @param {object[]} pool The candidates.
 * @param {number} days N.
 * @param {number} percent P.
 * @return {object} The winner.
 */
function bothWinner(pool, days, percent) {
  const cheapest = [...pool].sort(byPrice)[0];
  if (!cheapest.transit) return cheapest;
  const quick = pool.filter((o) => o !== cheapest && o.transit &&
    mid(cheapest) - mid(o) >= days &&
    o.totalCents * 100 <= cheapest.totalCents * (100 + percent));
  if (!quick.length) return cheapest;
  return quick.sort((a, b) => mid(a) - mid(b) ||
    a.totalCents - b.totalCents || a.requestId.localeCompare(b.requestId))[0];
}

/**
 * The one price the customer gets.
 *
 * @param {object[]} offers [{requestId, totalCents, transit, canMeet,
 *   partial}].
 * @param {object} opts {priority, neededBy, bothDays, bothPercent}.
 * @return {?{requestId: string, tag: string}} tag follows the priority
 *   ("price" | "fast" | "both"), one price too.
 */
function pickBestPrice(offers, opts = {}) {
  const list = (Array.isArray(offers) ? offers : []).filter((o) =>
    o && text(o.requestId) && Number(o.totalCents) > 0)
      .map((o) => ({...o, requestId: String(o.requestId),
        totalCents: Number(o.totalCents), transit: transitOf(o.transit)}));
  if (!list.length) return null;
  const priority = HANDLES.PRIORITIES.includes(opts.priority) ?
    opts.priority : "both";
  const pool = candidatePool(list, opts.neededBy);
  let winner;
  if (priority === "price") {
    winner = [...pool].sort(byPrice)[0];
  } else if (priority === "fast") {
    winner = [...pool].sort(bySoonest)[0];
  } else {
    const days = isInt(opts.bothDays) ? opts.bothDays :
      HANDLES.DEFAULTS.bothDays;
    const percent = isInt(opts.bothPercent) ? opts.bothPercent :
      HANDLES.DEFAULTS.bothPercent;
    winner = bothWinner(pool, days, percent);
  }
  return {requestId: winner.requestId, tag: priority};
}

/**
 * The one-line "why" an admin reads next to the winner.
 *
 * @param {?object} result {requestId, tag}.
 * @param {object[]} offers The priced offers.
 * @param {object} settings {neededBy, bothDays, bothPercent}.
 * @return {{code: string, of: number, days: number, percent: number,
 *   date: string}} code "cheapest" | "fastest" | "faster_for_more" |
 *   "only_price" | "meets_date" ("" without a result).
 */
function whyOf(result, offers, settings = {}) {
  const list = (Array.isArray(offers) ? offers : []).filter((o) =>
    o && Number(o.totalCents) > 0).map((o) => ({...o,
    requestId: String(o.requestId), totalCents: Number(o.totalCents),
    transit: transitOf(o.transit)}));
  const none = {code: "", of: list.length, days: 0, percent: 0, date: ""};
  const winner = result ? list.find((o) =>
    o.requestId === String(result.requestId)) : null;
  if (!winner) return none;
  if (list.length === 1) return {...none, code: "only_price"};
  const needed = neededKey(settings?.neededBy);
  if (needed && winner.canMeet === "yes" &&
      list.some((o) => o !== winner && o.canMeet !== "yes")) {
    return {...none, code: "meets_date", date: needed};
  }
  if (result.tag === "fast") return {...none, code: "fastest"};
  if (result.tag === "both") {
    const cheapest = [...candidatePool(list, settings?.neededBy)]
        .sort(byPrice)[0];
    if (cheapest && cheapest.requestId !== winner.requestId &&
        cheapest.transit && winner.transit) {
      return {...none, code: "faster_for_more",
        days: Math.floor(mid(cheapest) - mid(winner)),
        percent: Math.round((winner.totalCents - cheapest.totalCents) * 100 /
          cheapest.totalCents)};
    }
  }
  return {...none, code: "cheapest"};
}

// ---------------------------------------------------------------------------
// The timers.
// ---------------------------------------------------------------------------

/**
 * What is due now for a handled ask (docs/LAAWOL_HANDLES.md §4.9). Changes
 * state only: the customer and admin messages it adds to the outbox go out
 * from the ten-minute sweep (or Send).
 *
 * @param {object} ask The ask ({id, ...}).
 * @param {object[]} children `{id, ...request}` of every company.
 * @param {*} settings The settings (settingsOf applied here).
 * @param {number} nowMs Now.
 * @return {{expireChildren: {id: string, state: string}[],
 *   childPatches: {id: string, fields: object}[], askPatch: object,
 *   handlingPatch: object, outbox: string[], dueAtMs: number,
 *   end: ?string}} `childPatches` / `askPatch` are top-level (dotted)
 *   fields; `handlingPatch` fields inside `handling`; `outbox` the whole
 *   new outbox; `end` null | "no_choice" | "no_prices".
 */
function handledStep(ask, children, settings, nowMs) {
  const out = {expireChildren: [], childPatches: [], askPatch: {},
    handlingPatch: {}, outbox: [], dueAtMs: 0, end: null};
  const h = ask?.handling;
  if (!h || !isHandled(ask)) return out;
  const pa = asks();
  const s = settingsOf(settings);
  const list = children || [];
  const told = h.told || {};
  const hp = out.handlingPatch;
  const outbox = (Array.isArray(h.outbox) ? h.outbox : [])
      .filter((item) => OUTBOX_ITEMS.includes(item));
  const add = (item) => {
    if (!outbox.includes(item) && !(Number(told[TOLD_FIELD[item]]) > 0)) {
      outbox.push(item);
    }
  };
  const patches = new Map();
  const patch = (id, fields) => patches.set(id, {...(patches.get(id) || {}),
    ...fields});
  const finish = () => {
    const expired = new Set(out.expireChildren.map((e) => e.id));
    out.childPatches = [...patches.entries()]
        .filter(([id]) => !expired.has(id))
        .map(([id, fields]) => ({id, fields}));
    out.outbox = outbox;
    out.dueAtMs = dueAtOf({...ask, ...out.askPatch,
      handling: {...h, ...hp, outbox}}, nowMs);
    return out;
  };
  const state = h.state || STATE.WAITING;
  const status = String(ask.status || "");
  if (status === "cancelled" || status === "ended") {
    if (state !== STATE.CLOSED) hp.state = STATE.CLOSED;
    // Nothing reaches the customer after the end.
    outbox.splice(0, outbox.length, ...outbox.filter((item) =>
      item.startsWith("admin_")));
    return finish();
  }
  if (status === "chosen") {
    if (state !== STATE.CHOSEN) hp.state = STATE.CHOSEN;
    return finish();
  }
  const open = list.filter((c) => c.ask?.state === "open");
  const endsAt = Number(ask.endsAtMs) || 0;
  if (endsAt && nowMs >= endsAt) {
    const priced = open.filter(pa.hasPrice);
    for (const child of open) {
      out.expireChildren.push({id: child.id,
        state: pa.hasPrice(child) ? "no_choice" : "no_answer"});
    }
    out.end = priced.length > 0 ? "no_choice" : "no_prices";
    hp.state = STATE.CLOSED;
    outbox.splice(0, outbox.length, ...outbox.filter((item) =>
      item.startsWith("admin_")));
    return finish();
  }
  const markFinal = (child) => {
    if (child.handling?.final !== true) {
      patch(child.id, {"handling.final": true, "handling.finalAtMs": nowMs});
    }
  };
  const send = (sentBy) => {
    const ends = nowMs + HANDLES.HOLD_AFTER_SEND_MS;
    hp.state = STATE.SENT;
    hp.sentAtMs = nowMs;
    hp.sentBy = sentBy;
    hp.held = null;
    out.askPatch.endsAtMs = ends;
    open.forEach((child) => patch(child.id, {"ask.endsAtMs": ends}));
    add(OUTBOX.RESULT);
  };
  if (state === STATE.WAITING || state === STATE.NEEDS_CALL) {
    const relevant = list.filter((c) => c.ask?.state !== "cancelled");
    const priced = open.filter(pa.hasPrice);
    const deadline = Number(h.deadlineMs) || 0;
    const passed = deadline > 0 && nowMs >= deadline;
    const toReady = () => {
      const result = pickBestPrice(priced.map(offerOf), {
        priority: h.priority, neededBy: ask.neededBy,
        bothDays: s.bothDays, bothPercent: s.bothPercent});
      hp.state = STATE.READY;
      hp.readyAtMs = nowMs;
      hp.result = {...result, computedAtMs: nowMs};
      add(OUTBOX.ADMIN_READY);
    };
    const toNeedsCall = () => {
      hp.state = STATE.NEEDS_CALL;
      hp.needsCallAtMs = nowMs;
      add(OUTBOX.ADMIN_NEEDS_CALL);
    };
    if (passed && priced.length > 0) {
      open.filter((c) => !pa.hasPrice(c)).forEach((c) =>
        out.expireChildren.push({id: c.id, state: "no_answer"}));
      priced.forEach(markFinal);
      toReady();
    } else if (state === STATE.NEEDS_CALL && priced.length > 0) {
      // Laawol is calling the customer: the first price is the result.
      priced.forEach(markFinal);
      toReady();
    } else {
      const finals = new Map(relevant.map((c) =>
        [c.id, finalState(c, ask, nowMs)]));
      priced.filter((c) => finals.get(c.id)?.final).forEach(markFinal);
      const allFinal = relevant.length > 0 &&
        relevant.every((c) => finals.get(c.id).final);
      if (allFinal && priced.length > 0) {
        toReady();
      } else if (allFinal && priced.length === 0) {
        // Everyone said no: nobody is left to answer, no extension.
        if (state !== STATE.NEEDS_CALL) toNeedsCall();
      } else if (passed) {
        if (!(Number(h.extendedAtMs) > 0)) {
          const next = clock.addBusinessHours(deadline,
              Number(h.windowHours) || s.windowHours);
          const ends = next + HANDLES.HOLD_AFTER_SEND_MS;
          hp.deadlineMs = next;
          hp.extendedAtMs = nowMs;
          out.askPatch.answerByMs = next;
          out.askPatch.endsAtMs = ends;
          open.forEach((c) => patch(c.id, {"ask.answerByMs": next,
            "ask.endsAtMs": ends}));
          add(OUTBOX.LATER);
        } else if (state !== STATE.NEEDS_CALL) {
          toNeedsCall();
        }
      }
    }
    const halfway = Number(h.halfwayAtMs) || 0;
    if ((hp.state || state) === STATE.WAITING && h.ready === true &&
        halfway && nowMs >= halfway && !passed &&
        !(Number(told.adminHalfwayAtMs) > 0) &&
        companyCallsDue(ask, list, nowMs).length > 0) {
      add(OUTBOX.ADMIN_HALFWAY);
    }
  }
  if ((hp.state || state) === STATE.READY && s.autoSend && !h.held) {
    send({auto: true});
  }
  return finish();
}

/**
 * Laawol presses Send: the fields of the sent state (the same as the
 * automatic send).
 *
 * @param {object} ask The ask.
 * @param {object[]} children Its children.
 * @param {object} sentBy {uid, name} | {auto: true}.
 * @param {number} nowMs Now.
 * @return {{handlingPatch: object, askPatch: object,
 *   childPatches: {id: string, fields: object}[], outbox: string[]}}
 */
function sentPatch(ask, children, sentBy, nowMs) {
  const h = ask?.handling || {};
  const ends = nowMs + HANDLES.HOLD_AFTER_SEND_MS;
  const outbox = [...(Array.isArray(h.outbox) ? h.outbox : [])];
  if (!outbox.includes(OUTBOX.RESULT) &&
      !(Number(h.told?.resultAtMs) > 0)) {
    outbox.push(OUTBOX.RESULT);
  }
  return {
    handlingPatch: {state: STATE.SENT, sentAtMs: nowMs, sentBy, held: null},
    askPatch: {endsAtMs: ends},
    childPatches: (children || []).filter((c) => c.ask?.state === "open")
        .map((c) => ({id: c.id, fields: {"ask.endsAtMs": ends}})),
    outbox,
  };
}

// ---------------------------------------------------------------------------
// What each side is shown.
// ---------------------------------------------------------------------------

/**
 * @param {object} ask The ask.
 * @return {"waiting"|"result"|"closed"} The customer's phase: result once
 *   the price was sent (or chosen after).
 */
function customerPhase(ask) {
  const h = ask?.handling || {};
  const status = String(ask?.status || "");
  if (status === "chosen" || h.state === STATE.CHOSEN) return "result";
  if (status === "cancelled" || status === "ended" ||
      h.state === STATE.CLOSED) {
    return "closed";
  }
  return h.state === STATE.SENT ? "result" : "waiting";
}

/**
 * The customer's `handling` block of the ask page (§4.3). The customer can
 * read it: no company, no count but the other prices once the result is
 * out.
 *
 * @param {object} ask The ask.
 * @param {object[]} children Its children.
 * @param {*} settings The settings.
 * @param {number} nowMs Now.
 * @return {?object} The block, null for an ask Laawol does not handle.
 */
function customerHandlingView(ask, children, settings, nowMs) {
  if (!isHandled(ask)) return null;
  const h = ask.handling || {};
  const s = settingsOf(settings);
  const phase = customerPhase(ask);
  const priced = (children || []).filter((c) => asks().hasPrice(c));
  const today = clock.dateKeyOf(nowMs);
  return {
    priority: HANDLES.PRIORITIES.includes(h.priority) ? h.priority : "both",
    ready: h.ready === true,
    code: text(h.code, 12),
    phase,
    deadline: iso(h.deadlineMs),
    extended: Number(h.extendedAtMs) > 0,
    pausedKind: clock.closedKind(today),
    callPhoneE164: s.callPhoneE164,
    whatsappE164: HANDLES.WHATSAPP_E164,
    result: phase === "result" && h.result?.requestId ? {
      requestId: text(h.result.requestId, 128),
      tag: ["price", "fast", "both"].includes(h.result.tag) ?
        h.result.tag : "both",
      otherCount: Math.max(0, priced.length - 1),
    } : null,
  };
}

/**
 * @param {object} ask The ask.
 * @param {object[]} children Its children.
 * @param {number} nowMs Now.
 * @return {"needs_call"|"ready"|"waiting"|"sent"} The admin list's tab.
 */
function handledTab(ask, children, nowMs) {
  const h = ask?.handling || {};
  const status = String(ask?.status || "");
  if (status !== "open" || [STATE.SENT, STATE.CHOSEN, STATE.CLOSED]
      .includes(h.state)) {
    return "sent";
  }
  if (h.state === STATE.NEEDS_CALL) return "needs_call";
  if (h.state === STATE.READY) return "ready";
  return "waiting";
}

/**
 * The "Call <Company>" rows: from halfway through the window (business
 * clock), a ready customer's companies that have not priced, or not
 * answered their best-price ask.
 *
 * @param {object} ask The ask.
 * @param {object[]} children Its children.
 * @param {number} nowMs Now.
 * @return {Array<{requestId: string, reason: string}>} reason "no_price" |
 *   "best_price".
 */
function companyCallsDue(ask, children, nowMs) {
  const h = ask?.handling || {};
  const halfway = Number(h.halfwayAtMs) || 0;
  if (h.ready !== true || (h.state || STATE.WAITING) !== STATE.WAITING ||
      !halfway || nowMs < halfway) {
    return [];
  }
  const out = [];
  for (const child of children || []) {
    if (child.ask?.state !== "open") continue;
    if (!asks().hasPrice(child)) {
      out.push({requestId: child.id, reason: "no_price"});
    } else if (!finalState(child, ask, nowMs).final) {
      out.push({requestId: child.id, reason: "best_price"});
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Words.
// ---------------------------------------------------------------------------

/**
 * @param {number} ms An instant.
 * @param {"en"|"fr"} language The language.
 * @return {string} "Fri, Jan 8, 6:00 PM" / "ven. 8 janv., 18:00" (New York).
 */
function timeText(ms, language) {
  return asks().askTimeText(ms, clock.ZONE, language === "fr" ? "fr" : "en");
}

/**
 * The short time of a text message.
 *
 * @param {number} ms An instant.
 * @param {"en"|"fr"} language The language.
 * @return {string} "Mon 6:00 PM" / "lun. 18:00" (New York).
 */
function shortTimeText(ms, language) {
  const parts = new Intl.DateTimeFormat("en-US", {timeZone: clock.ZONE,
    hourCycle: "h23", hour: "numeric", minute: "numeric", weekday: "short"})
      .formatToParts(new Date(ms));
  const pick = (type) => parts.find((p) => p.type === type).value;
  const hour = Number(pick("hour")) % 24;
  const minute = pick("minute").padStart(2, "0");
  const day = pick("weekday").slice(0, 3);
  if (language === "fr") {
    const fr = {Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.",
      Fri: "ven.", Sat: "sam.", Sun: "dim."}[day] || day;
    return `${fr} ${String(hour).padStart(2, "0")}:${minute}`;
  }
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${day} ${h12}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}

/**
 * @param {object} ask The ask.
 * @param {"en"|"fr"} language The language.
 * @param {string} [destinationFr] The destination's French name.
 * @return {string} The destination in that language.
 */
function destinationOf(ask, language, destinationFr = "") {
  const en = text(ask?.destinationCountryName, 80);
  return language === "fr" ? text(destinationFr || en, 80) : en;
}

/**
 * The app notifications of a handled ask (customer and Laawol admins).
 *
 * @param {string} event handled_result | handled_later | admin_ready |
 *   admin_needs_call | admin_halfway.
 * @param {object} ask The ask.
 * @param {"en"|"fr"} language The reader's language.
 * @param {object} [extra] {totalCents (result), destinationFr, count
 *   (halfway)}.
 * @return {{title: string, body: string}} The words.
 */
function pushText(event, ask, language, extra = {}) {
  const fr = language === "fr";
  const lang = fr ? "fr" : "en";
  const code = text(ask?.handling?.code, 12);
  const country = destinationOf(ask, lang, extra?.destinationFr);
  const air = ask?.shipMode === "air";
  switch (event) {
    case "handled_result": {
      const price = requests().moneyText(Number(extra?.totalCents) || 0, lang);
      return fr ? {title: "Votre prix est prêt",
        body: `${price} pour ${country}. Touchez pour accepter.`} :
        {title: "Your price is ready",
          body: `${price} to ${country}. Tap to accept.`};
    }
    case "handled_later": {
      const time = timeText(Number(ask?.handling?.deadlineMs) || 0, lang);
      return fr ? {title: `Votre prix arrivera d'ici ${time}`, body: ""} :
        {title: `Your price will come by ${time}`, body: ""};
    }
    case "admin_ready":
      return fr ? {title: `À vérifier · ${code}`,
        body: `${country} · ${air ? "Avion" : "Bateau"}`} :
        {title: `Ready to check · ${code}`,
          body: `${country} · ${air ? "Air" : "Sea"}`};
    case "admin_needs_call":
      return fr ? {title: `Appeler le client · ${code}`,
        body: "Pas encore de prix."} :
        {title: `Call the customer · ${code}`, body: "No price yet."};
    case "admin_halfway": {
      const n = Math.max(0, Number(extra?.count) || 0);
      return fr ? {title: `Appeler les entreprises · ${code}`,
        body: `${n} n'ont pas répondu.`} :
        {title: `Call companies · ${code}`, body: `${n} have not answered.`};
    }
    default:
      return {title: "Laawol", body: ""};
  }
}

/**
 * The values of the two WhatsApp templates (laawol_price_ready_2lang,
 * laawol_price_later_2lang), by whatsapp_templates VARIABLE name.
 *
 * @param {object} ask The ask.
 * @param {?object} result The result's child (for the price).
 * @param {object} [args] {destinationFr}.
 * @return {object} {name, priceEn, priceFr, destinationEn, destinationFr,
 *   timeEn, timeFr, token}.
 */
function templateValues(ask, result, args = {}) {
  const cents = Number(result?.estimate?.totalCents) || 0;
  const deadline = Number(ask?.handling?.deadlineMs) || 0;
  return {
    name: text(ask?.sender?.name, 60),
    priceEn: cents ? requests().moneyText(cents, "en") : "",
    priceFr: cents ? requests().moneyText(cents, "fr") : "",
    destinationEn: destinationOf(ask, "en"),
    destinationFr: destinationOf(ask, "fr", args.destinationFr),
    timeEn: deadline ? timeText(deadline, "en") : "",
    timeFr: deadline ? timeText(deadline, "fr") : "",
    token: text(ask?.token, 80),
  };
}

/**
 * @param {object} ask The ask.
 * @param {number} nowMs Now (the submit).
 * @return {object} The `handling` of submitPackageRequest's answer.
 */
function submitAnswerHandling(ask, nowMs) {
  const h = ask?.handling || {};
  return {
    code: text(h.code, 12),
    priority: h.priority,
    ready: h.ready === true,
    deadline: iso(h.deadlineMs),
    pausedKind: clock.pausedKindBetween(Number(ask.createdAtMs) || nowMs,
        Number(h.deadlineMs) || nowMs),
  };
}

/**
 * When the price will come, said before Send (the WhatsApp form's last
 * screen and its chat message): "Weekend: your price by Mon 6:00 PM." when
 * the window crosses a closed day.
 *
 * @param {object} args {priority, settings, nowMs, lang, deadlineMs (when
 *   already known)}.
 * @return {{deadlineMs: number, kind: string, text: string}}
 */
function priceByLine({priority, settings, nowMs, lang, deadlineMs = 0}) {
  const s = settingsOf(settings);
  const fr = lang === "fr";
  const hours = priority === "fast" ? s.fastWindowHours : s.windowHours;
  const due = Number(deadlineMs) > 0 ? Number(deadlineMs) :
    clock.windowDeadline(nowMs, hours, priority === "fast");
  const kind = clock.pausedKindBetween(nowMs, due);
  const time = timeText(due, fr ? "fr" : "en");
  const text = kind === "weekend" ? (fr ?
    `Week-end : votre prix d'ici ${time}.` :
    `Weekend: your price by ${time}.`) : kind === "holiday" ? (fr ?
    `Jour férié : votre prix d'ici ${time}.` :
    `Holiday: your price by ${time}.`) : (fr ?
    `Votre prix arrivera d'ici ${time}` :
    `Your price will come by ${time}`);
  return {deadlineMs: due, kind, text};
}

/**
 * The `laawolHandles` block of listPackageRequestOptions.
 *
 * @param {*} settings The settings.
 * @param {boolean} asksOn appConfig/packageAsks.
 * @param {number} nowMs Now.
 * @return {object} {enabled, windowHours, fastWindowHours, closedDays,
 *   callPhoneE164, whatsappE164}.
 */
function optionsBlock(settings, asksOn, nowMs) {
  const s = settingsOf(settings);
  return {
    enabled: s.enabled && asksOn === true,
    windowHours: s.windowHours,
    fastWindowHours: s.fastWindowHours,
    closedDays: clock.closedDays(nowMs, HANDLES.CLOSED_DAYS_AHEAD),
    callPhoneE164: s.callPhoneE164,
    whatsappE164: HANDLES.WHATSAPP_E164,
  };
}

// ---------------------------------------------------------------------------
// Laawol's list and detail (super admins, §4.8).
// ---------------------------------------------------------------------------

/**
 * @param {object} child A child.
 * @return {"waiting"|"priced"|"declined"|"no_answer"} Its state for Laawol.
 */
function companyState(child) {
  const state = child?.ask?.state;
  if (state === "declined" || child?.status === "declined") return "declined";
  if (state === "no_answer") return "no_answer";
  return asks().hasPrice(child) ? "priced" : "waiting";
}

const phoneOf = (phones, businessId) => text(phones?.[businessId], 20);

/**
 * One row of Laawol's list.
 *
 * @param {object} ask `{id, ...ask}`.
 * @param {object} args {children (every child; [] for a sent ask read
 *   without them), resultChild, businessPhones {<businessId>: E.164},
 *   nowMs}.
 * @return {object} The row of §4.8.
 */
function adminRow(ask, {children = [], resultChild = null,
  businessPhones = {}, nowMs = 0} = {}) {
  const h = ask?.handling || {};
  const list = children || [];
  const result = resultChild || list.find((c) => c.id === h.result?.requestId);
  const tab = handledTab(ask, list, nowMs);
  const priced = list.filter((c) => asks().hasPrice(c));
  return {
    askId: text(ask?.id, 128),
    code: text(h.code, 12),
    createdAtMs: Number(ask?.createdAtMs) || 0,
    tab,
    state: text(h.state, 20) || STATE.WAITING,
    priority: HANDLES.PRIORITIES.includes(h.priority) ? h.priority : "both",
    ready: h.ready === true,
    shipMode: ask?.shipMode === "air" ? "air" : "sea",
    destination: {id: text(ask?.destinationCountryId, 80),
      name: text(ask?.destinationCountryName, 120)},
    handoff: text(ask?.handoff, 40),
    customerName: text(ask?.sender?.name, 120),
    customerPhoneE164: text(ask?.sender?.phoneE164, 20),
    deadlineMs: Number(h.deadlineMs) || 0,
    extended: Number(h.extendedAtMs) > 0,
    held: Boolean(h.held),
    result: h.result?.requestId && result ? {
      businessName: text(result.businessName || result.businessId, 160),
      totalCents: Number(result.estimate?.totalCents) || 0,
      tag: h.result.tag,
    } : null,
    sentAtMs: Number(h.sentAtMs) || 0,
    sentAuto: h.sentBy?.auto === true,
    chosen: ask?.status === "chosen" || h.state === STATE.CHOSEN,
    agreed: Boolean(h.agreed),
    reached: h.told?.result && typeof h.told.result === "object" ? {
      push: h.told.result.push === true, sms: h.told.result.sms === true,
      whatsapp: h.told.result.whatsapp === true} : null,
    companyCalls: tab === "sent" ? [] : companyCallsDue(ask, list, nowMs)
        .map((call) => {
          const c = list.find((k) => k.id === call.requestId) || {};
          return {requestId: call.requestId,
            businessName: text(c.businessName || c.businessId, 160),
            businessPhoneE164: phoneOf(businessPhones, c.businessId),
            reason: call.reason};
        }),
    counts: {asked: list.length, priced: priced.length,
      final: list.filter((c) => finalState(c, ask, nowMs).final).length},
  };
}

/**
 * Laawol's detail of one handled ask.
 *
 * @param {object} ask `{id, ...ask}`.
 * @param {object[]} children Every child.
 * @param {object} args {businessPhones, settings, nowMs, arrivalOf (child,
 *   estimate) -> {transit, canMeet, arrival}}.
 * @return {{ask: object, companies: object[], result: ?object}}
 */
function adminDetail(ask, children, {businessPhones = {}, settings = null,
  nowMs = 0, arrivalOf = null} = {}) {
  const h = ask?.handling || {};
  const list = children || [];
  const s = settingsOf(settings);
  const row = adminRow(ask, {children: list, businessPhones, nowMs});
  const widest = list.reduce((best, c) =>
    (c.pieces?.length || 0) > (best?.pieces?.length || 0) ? c : best, null);
  const companies = list.map((c) => {
    const bp = c.handling?.bestPriceAsk;
    const first = Array.isArray(c.estimateHistory) && c.estimateHistory[0] ?
      Number(c.estimateHistory[0].totalCents) || null : null;
    const fields = typeof arrivalOf === "function" && c.estimate ?
      arrivalOf(c, c.estimate) : {transit: null, canMeet: null,
        arrival: null};
    const offer = asks().hasPrice(c) ? offerOf(c) : null;
    return {
      requestId: c.id,
      code: text(c.code, 20),
      businessId: text(c.businessId, 128),
      businessName: text(c.businessName || c.businessId, 160),
      businessPhoneE164: phoneOf(businessPhones, c.businessId),
      status: text(c.status, 40),
      state: companyState(c),
      firstCents: first,
      totalCents: asks().hasPrice(c) ? Number(c.estimate.totalCents) : null,
      bestPrice: bp ? {answer: text(bp.answer, 10),
        priceCents: Number(bp.priceCents) || 0,
        answeredAtMs: Number(bp.answeredAtMs) || 0} : null,
      final: finalState(c, ask, nowMs).final,
      transit: fields.transit || null,
      canMeet: fields.canMeet || null,
      arrival: fields.arrival || null,
      partial: offer ? offer.partial : false,
      isResult: h.result?.requestId === c.id,
    };
  });
  const offers = list.filter((c) => asks().hasPrice(c)).map(offerOf);
  const result = h.result?.requestId ? {requestId: h.result.requestId,
    tag: h.result.tag, why: whyOf(h.result, offers, {
      neededBy: ask?.neededBy, bothDays: s.bothDays,
      bothPercent: s.bothPercent})} : null;
  return {
    ask: {
      ...row,
      receiver: {name: text(ask?.receiver?.name, 120),
        phoneE164: text(ask?.receiver?.phoneE164, 20)},
      pieces: Array.isArray(widest?.pieces) ? widest.pieces :
        (Array.isArray(ask?.input?.pieces) ? ask.input.pieces : []),
      neededBy: ask?.neededBy || null,
      pickupAddress: text(ask?.pickup?.address, 300),
      token: text(ask?.token, 80),
      sentBy: h.sentBy || null,
      held: h.held || null,
      agreed: h.agreed || null,
    },
    companies,
    result,
  };
}

module.exports = {
  priceByLine,
  adminRow,
  adminDetail,
  companyState,
  HANDLES,
  STATE,
  OUTBOX,
  TOLD_FIELD,
  HANDLES_MESSAGES,
  DAY_MS,
  settingsOf,
  validateSettings,
  cleanHandling,
  handlingCode,
  customerCode,
  isHandled,
  newHandling,
  dueAtOf,
  childHandling,
  bestPriceEligible,
  openBestPriceAsk,
  movedBestPriceAsk,
  bestPriceDecision,
  finalState,
  offerOf,
  pickBestPrice,
  whyOf,
  handledStep,
  sentPatch,
  customerPhase,
  customerHandlingView,
  handledTab,
  companyCallsDue,
  timeText,
  shortTimeText,
  pushText,
  templateValues,
  submitAnswerHandling,
  optionsBlock,
};
