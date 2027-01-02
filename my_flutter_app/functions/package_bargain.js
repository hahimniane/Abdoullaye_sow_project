"use strict";

/**
 * "Ask for a better price" (docs/ASK_DISCOUNT.md, owner 2026-12-18): a
 * customer types the price they want on one business's price, once; the
 * business answers yes, a counter, or "this is my best price".
 *
 * Everything here is pure: no Firestore, no clock except the `nowMs` the
 * caller passes. index.js reads, decides with these functions and writes;
 * test/package-bargain.test.js pins every rule.
 *
 * package_requests.js requires this file at load time, so this file loads
 * package_requests.js only inside its functions.
 */

const estimateDisplay = require("./estimate_display");
const priceMode = require("./package_price_mode");

const requests = () => require("./package_requests");

const HOUR_MS = 60 * 60 * 1000;

const BARGAIN = Object.freeze({
  DEFAULT_ON: true,
  DEFAULT_PERCENT: 10,
  MIN_PERCENT: 5,
  MAX_PERCENT: 50,
  // Too-low tries a customer gets per business per request.
  MAX_TOO_LOW: 3,
  // The button hides in the last 2 hours before a comparison ends.
  LATE_MS: 2 * HOUR_MS,
});

const STATE = Object.freeze({
  WAITING: "waiting", YES: "yes", COUNTER: "counter", BEST: "best"});
const ANSWERS = Object.freeze(["yes", "counter", "best"]);

// What a refusal says, in English (merged into REQUEST_MESSAGES). Clients
// show their own copy per code.
const BARGAIN_MESSAGES = Object.freeze({
  bargain_used: "You already asked this business for a better price.",
  bargain_not_lower: "Ask for a price lower than theirs.",
  bargain_too_low: "That is too low for this business. " +
    "Try a higher price.",
  bargain_no_tries: "That is too low for this business. You can still " +
    "choose their price.",
  bargain_off: "This business does not take price requests.",
  bargain_late: "It is too late to ask. You can still choose this price.",
  bargain_no_price: "This business has not sent a price yet.",
  bargain_agreed: "You already agreed to a price, so it cannot be asked " +
    "for less.",
  bargain_answered: "This price request was already answered.",
  bargain_counter_invalid: "Your price must be between what the customer " +
    "asked and your price.",
  bargain_setting_invalid: "Choose on or off, and a percent from 5 to 50.",
  bargain_none: "The customer has not asked for a better price.",
});

const isInt = (value) => typeof value === "number" &&
  Number.isInteger(value);

/**
 * @param {*} raw Stored `packageRequestSettings.bargain` (or anything).
 * @return {{on: boolean, maxPercent: number}} The setting; a business that
 *   never set it has {on: true, maxPercent: 10}.
 */
function bargainSettingsOf(raw) {
  const value = raw && typeof raw === "object" ? raw : {};
  const percent = value.maxPercent;
  return {
    on: typeof value.on === "boolean" ? value.on : BARGAIN.DEFAULT_ON,
    maxPercent: isInt(percent) && percent >= BARGAIN.MIN_PERCENT &&
      percent <= BARGAIN.MAX_PERCENT ? percent : BARGAIN.DEFAULT_PERCENT,
  };
}

/**
 * Validates the `bargain` field the owner saves.
 *
 * @param {*} input {on: boolean, maxPercent: integer 5..50}.
 * @return {{setting: ?object, error: ?string}} The setting to store, or
 *   `bargain_setting_invalid`.
 */
function validateBargainSetting(input) {
  const bad = {setting: null, error: "bargain_setting_invalid"};
  if (!input || typeof input !== "object" || Array.isArray(input)) return bad;
  if (typeof input.on !== "boolean") return bad;
  if (!isInt(input.maxPercent) || input.maxPercent < BARGAIN.MIN_PERCENT ||
      input.maxPercent > BARGAIN.MAX_PERCENT) return bad;
  return {setting: {on: input.on, maxPercent: input.maxPercent},
    error: null};
}

/**
 * The lowest price a customer may ask for:
 * ceil(total * (100 - maxPercent) / 100). The pickup fee is never bargained
 * away: the items keep at least 1 cent, so the floor is at least the fee + 1.
 *
 * @param {number} totalCents The business's current total.
 * @param {number} maxPercent 5..50.
 * @param {number} [pickupFeeCents] The pickup fee inside the total.
 * @return {number} Cents.
 */
function floorCents(totalCents, maxPercent, pickupFeeCents = 0) {
  const total = Math.max(0, Math.trunc(Number(totalCents) || 0));
  const percent = bargainSettingsOf({maxPercent}).maxPercent;
  const floor = Math.floor((total * (100 - percent) + 99) / 100);
  const fee = Math.max(0, Math.trunc(Number(pickupFeeCents) || 0));
  return Math.min(total, Math.max(floor, fee + 1));
}

/**
 * Whether the price can still be bargained, and why not. Shared by asking,
 * answering and the customer's view.
 *
 * @param {object} request A stored request (a single one, or a child of an
 *   ask).
 * @param {number} nowMs Now.
 * @return {{code: string, reason: string}} `code`: the refusal ("" when the
 *   price may be bargained); `reason`: the customer-view reason
 *   (agreed | "").
 */
function gateOf(request, nowMs) {
  const pr = requests();
  const total = Number(request?.estimate?.totalCents) || 0;
  const status = String(request?.status || "");
  const asked = request?.askId ? String(request.ask?.state || "") : "";
  // "Laawol gets my best price" (docs/LAAWOL_HANDLES.md §4.5): Laawol asked
  // each company for its best price, the customer does not bargain.
  if (request?.handledBy === "laawol" || request?.handling?.by === "laawol") {
    return {code: "bargain_laawol", reason: "laawol"};
  }
  // Chosen, or another business was chosen: the customer has agreed (the
  // others close, so this comes before "closed").
  if (asked === "chosen" || asked === "lost") {
    return {code: "bargain_agreed", reason: "agreed"};
  }
  if (!pr.isOpenStatus(status)) {
    return {code: "request_closed", reason: ""};
  }
  if (status === pr.STATUS.CONFIRMED || pr.isCardPaid(request)) {
    return {code: "bargain_agreed", reason: "agreed"};
  }
  if (request?.askId) {
    const state = asked;
    if (state !== "open") return {code: "ask_closed", reason: ""};
    const ends = Number(request.ask?.endsAtMs) || 0;
    if (ends && nowMs >= ends) return {code: "ask_closed", reason: ""};
  }
  // Per kg there is no total to lower yet (docs/PRICE_PER_KG.md).
  if (!(total > 0) || request?.estimate?.perKg) {
    return {code: "bargain_no_price", reason: ""};
  }
  return {code: "", reason: ""};
}

/**
 * @param {object} request A stored request.
 * @return {number} Too-low tries already used on it.
 */
function tooLowCountOf(request) {
  const count = Number(request?.bargainTooLowCount);
  return Number.isInteger(count) && count > 0 ? count : 0;
}

/**
 * What the customer's screen needs about bargaining on one price.
 *
 * @param {object} request A stored request (single, or child of an ask).
 * @param {*} rawSettings The business's `packageRequestSettings.bargain`.
 * @param {number} nowMs Now.
 * @return {{open: boolean, code: string, reason: string, floorCents:
 *   number, maxPercent: number}} `code` is the refusal when not open;
 *   `reason` is late | off | used | tries | agreed | "".
 */
function bargainState(request, rawSettings, nowMs) {
  const settings = bargainSettingsOf(rawSettings);
  const base = {floorCents: 0, maxPercent: settings.maxPercent};
  const gate = gateOf(request, nowMs);
  if (gate.code) return {...base, open: false, ...gate};
  if (request.bargain && typeof request.bargain === "object") {
    return {...base, open: false, code: "bargain_used", reason: "used"};
  }
  if (tooLowCountOf(request) >= BARGAIN.MAX_TOO_LOW) {
    return {...base, open: false, code: "bargain_no_tries", reason: "tries"};
  }
  if (!settings.on) {
    return {...base, open: false, code: "bargain_off", reason: "off"};
  }
  const ends = request.askId ? Number(request.ask?.endsAtMs) || 0 : 0;
  if (ends && nowMs >= ends - BARGAIN.LATE_MS) {
    return {...base, open: false, code: "bargain_late", reason: "late"};
  }
  return {...base, open: true, code: "", reason: "",
    floorCents: floorCents(request.estimate.totalCents, settings.maxPercent,
        request.estimate.pickupFeeCents)};
}

/**
 * The customer asks.
 *
 * @param {object} request The stored request (read in the transaction).
 * @param {*} rawSettings The business's bargain setting.
 * @param {*} cents What the customer typed.
 * @param {number} nowMs Now.
 * @return {{code: ?string, bargain: ?object, details: ?object}} The refusal
 *   code (`bargain_too_low` carries {triesLeft}, never the floor; its
 *   `countTooLow` is true when the caller must store
 *   `bargainTooLowCount + 1` and then refuse), or the `bargain` to store.
 */
function askDecision(request, rawSettings, cents, nowMs) {
  const state = bargainState(request, rawSettings, nowMs);
  if (!isInt(cents) || cents <= 0) {
    return {code: "bargain_too_low", bargain: null, countTooLow: false,
      details: {triesLeft: Math.max(0,
          BARGAIN.MAX_TOO_LOW - tooLowCountOf(request))}};
  }
  if (!state.open) return {code: state.code, bargain: null};
  const total = Number(request.estimate.totalCents) || 0;
  if (cents >= total) return {code: "bargain_not_lower", bargain: null};
  if (cents < state.floorCents) {
    const used = tooLowCountOf(request) + 1;
    return {code: "bargain_too_low", bargain: null, countTooLow: true,
      tooLowCount: used,
      details: {triesLeft: Math.max(0, BARGAIN.MAX_TOO_LOW - used)}};
  }
  return {code: null, bargain: {
    askedCents: cents,
    fromCents: total,
    floorCents: state.floorCents,
    askedAtMs: nowMs,
    state: STATE.WAITING,
  }};
}

/**
 * The estimate body for a lower total: the whole price lowered, the way a
 * discount on everything is stored (docs/DISCOUNT_FOR_EVERYTHING.md): one
 * total shared by the lines; each line keeps its list / normal price, else
 * the price it had, as its normal price, so "normal price / you save" and
 * the page's "Was, now" read right. The pickup fee stays as it was; lines
 * the business cannot take stay refused; a Free line stays free.
 *
 * @param {object} estimate The current estimate.
 * @param {number} newTotalCents The new total (fee included).
 * @return {?object} The new body (no version / sender fields), or null when
 *   nothing is left for the items.
 */
function loweredEstimate(estimate, newTotalCents) {
  const fee = Number(estimate?.pickupFeeCents) || 0;
  const itemsCents = newTotalCents - fee;
  const rows = Array.isArray(estimate?.pieces) ? estimate.pieces : [];
  const shared = rows.filter((row) => row?.declined !== true &&
    row?.free !== true).map((row) => String(row.id));
  if (!isInt(itemsCents) || itemsCents < 1 || shared.length === 0) {
    return null;
  }
  const split = new Map(shared.map((id, i) => [id,
    priceMode.packagePiecePrices(itemsCents, shared, null)[i]]));
  const pieces = rows.map((row) => {
    if (row?.declined === true) {
      return {id: row.id, cents: 0, declined: true};
    }
    if (row?.free === true) return {id: row.id, cents: 0, free: true};
    const normal = estimateDisplay.normalCentsOf(row);
    const had = Number(row?.cents) || 0;
    return {
      id: row.id,
      cents: split.get(String(row.id)),
      ...(Number.isInteger(row?.listCents) ? {listCents: row.listCents} :
        (normal !== null ? {normalCents: normal} :
          (had > 0 ? {normalCents: had} : {}))),
    };
  });
  const body = {
    totalCents: pieces.reduce((sum, row) => sum + row.cents, 0) + fee,
    pieces,
    oneTotal: true,
    pickupFeeCents: fee,
    pickupSchedule: estimate.pickupSchedule || null,
    note: String(estimate.note ?? ""),
  };
  // A discount for everything stays for everything, while there is a saving.
  if (estimate.forAll === true &&
      estimateDisplay.estimateSavings(body).savedCents > 0) {
    body.forAll = true;
  }
  return body;
}

/**
 * The business answers.
 *
 * @param {object} request The stored request (read in the transaction).
 * @param {object} input {answer: "yes"|"counter"|"best", cents?}.
 * @param {object} who {uid, nowMs}.
 * @return {{code: ?string, bargain: ?object, totalCents: ?number}}
 *   `totalCents` is the new total for yes / counter, null for best.
 */
function answerDecision(request, input, {uid, nowMs}) {
  const bargain = request?.bargain && typeof request.bargain === "object" ?
    request.bargain : null;
  const fail = (code) => ({code, bargain: null, totalCents: null});
  if (!bargain) return fail("bargain_none");
  if (bargain.state !== STATE.WAITING) return fail("bargain_answered");
  const gate = gateOf(request, nowMs);
  if (gate.code) return fail(gate.code);
  const answer = String(input?.answer || "");
  if (!ANSWERS.includes(answer)) return fail("bargain_counter_invalid");
  const current = Number(request.estimate.totalCents) || 0;
  let total = null;
  if (answer === "yes") {
    total = bargain.askedCents;
    if (!(total < current)) return fail("bargain_counter_invalid");
  } else if (answer === "counter") {
    total = input?.cents;
    if (!isInt(total) || !(total > bargain.askedCents && total < current)) {
      return fail("bargain_counter_invalid");
    }
  }
  return {
    code: null,
    totalCents: total,
    bargain: {...bargain, state: answer,
      ...(total !== null ? {answeredCents: total} : {}),
      answeredAtMs: nowMs, answeredByUid: String(uid || "")},
  };
}

/**
 * A business sends a new price while a bargain waits: that is its answer.
 * A new total at or below what the customer asked is "yes", a lower one
 * above it is "counter", and a total that is not lower is "best".
 *
 * @param {?object} bargain The request's bargain.
 * @param {number} newTotalCents The new total.
 * @param {object} who {uid, nowMs}.
 * @return {?object} The bargain to store; null when none is waiting.
 */
function implicitAnswer(bargain, newTotalCents, {uid, nowMs}) {
  if (!bargain || bargain.state !== STATE.WAITING) return null;
  const lower = newTotalCents < Number(bargain.fromCents);
  const state = !lower ? STATE.BEST :
    (newTotalCents <= Number(bargain.askedCents) ? STATE.YES : STATE.COUNTER);
  return {...bargain, state,
    ...(lower ? {answeredCents: newTotalCents} : {}),
    answeredAtMs: nowMs, answeredByUid: String(uid || "")};
}

/**
 * @param {*} bargain The stored bargain.
 * @return {?object} What the customer is shown (never the answering
 *   person).
 */
function publicBargain(bargain) {
  if (!bargain || typeof bargain !== "object") return null;
  const out = {
    askedCents: Number(bargain.askedCents) || 0,
    fromCents: Number(bargain.fromCents) || 0,
    askedAtMs: Number(bargain.askedAtMs) || 0,
    state: ["waiting", "yes", "counter", "best"].includes(bargain.state) ?
      bargain.state : "waiting",
  };
  if (Number(bargain.answeredCents) > 0) {
    out.answeredCents = Number(bargain.answeredCents);
  }
  if (Number(bargain.answeredAtMs) > 0) {
    out.answeredAtMs = Number(bargain.answeredAtMs);
  }
  return out;
}

/**
 * The view fields of one price (request view, or an offer of an ask).
 *
 * @param {object} request A stored request.
 * @param {*} rawSettings The business's bargain setting.
 * @param {number} nowMs Now.
 * @return {object} {bargain, bargainOpen, bargainClosedReason}. Never the
 *   floor or the percent: the customer is not shown the business's limit.
 */
function bargainView(request, rawSettings, nowMs) {
  const state = bargainState(request, rawSettings, nowMs);
  return {
    bargain: publicBargain(request?.bargain),
    bargainOpen: state.open,
    bargainClosedReason: state.reason,
  };
}

/**
 * Whole dollars read without cents: $1,000 / 1 000 $.
 *
 * @param {number} cents Cents.
 * @param {"en"|"fr"} language The language.
 * @return {string} The money.
 */
function money(cents, language) {
  const value = Math.max(0, Math.trunc(Number(cents) || 0));
  if (value % 100 !== 0) return requests().moneyText(value, language);
  const group = (n, sep) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return language === "fr" ? `${group(value / 100, " ")} $` :
    `$${group(value / 100, ",")}`;
}

/**
 * The business's push when a customer asks for a better price.
 *
 * @param {object} bargain The bargain {askedCents, fromCents}.
 * @param {"en"|"fr"} language The reader's language.
 * @return {{title: string, body: string}} The words.
 */
function businessPushText(bargain, language) {
  const fr = language === "fr";
  const asked = money(bargain?.askedCents, fr ? "fr" : "en");
  const from = money(bargain?.fromCents, fr ? "fr" : "en");
  return fr ? {
    title: "Un client demande un meilleur prix",
    body: `Un client demande un meilleur prix : ${asked} au lieu de ${from}.`,
  } : {
    title: "A customer asks for a better price",
    body: `A customer asks for a better price: ${asked} instead of ${from}.`,
  };
}

/**
 * The customer's push when the business keeps its price.
 *
 * @param {string} businessName The business's name.
 * @param {number} totalCents The unchanged total.
 * @param {"en"|"fr"} language The reader's language.
 * @return {{title: string, body: string}} The words.
 */
function bestPriceText(businessName, totalCents, language) {
  const fr = language === "fr";
  const who = String(businessName || "").trim() ||
    (fr ? "L'entreprise" : "The business");
  const price = money(totalCents, fr ? "fr" : "en");
  return fr ? {
    title: "Réponse à votre demande de prix",
    body: `${who} dit que ${price} est son meilleur prix. ` +
      "Vous pouvez toujours le choisir.",
  } : {
    title: "Answer to your price request",
    body: `${who} says ${price} is its best price. ` +
      "You can still choose it.",
  };
}

module.exports = {
  BARGAIN,
  STATE,
  ANSWERS,
  BARGAIN_MESSAGES,
  bargainSettingsOf,
  validateBargainSetting,
  floorCents,
  gateOf,
  bargainState,
  tooLowCountOf,
  askDecision,
  loweredEstimate,
  answerDecision,
  implicitAnswer,
  publicBargain,
  bargainView,
  businessPushText,
  bestPriceText,
};
